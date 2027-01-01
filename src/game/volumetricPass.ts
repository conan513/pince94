import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

export interface VolumetricSpotSource {
  spot: THREE.SpotLight;
  target: THREE.Object3D;
}

const MAX_LIGHTS = 4;

const FULLSCREEN_VERT = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Real physically-occluded volumetric scattering (god-rays) in WebGL2 GLSL3:
// - Reads the actual opaque scene DepthTexture so rays NEVER pass through shelves, crates, pillars, or walls
// - Samples each window SpotLight's REAL hardware shadow map (sampler2DShadow) so iron window bars,
//   mullions, Stash rack posts, wooden shelves, medkits, crates & ceiling beams carve crisp real shadows in mid-air!
// - Henyey-Greenstein Mie forward phase scattering + drifting 3D dust density + interleaved gradient jitter
const VOLUMETRIC_RAYMARCH_FRAG = /* glsl */ `
  precision highp float;

  uniform sampler2D tDepth;
  uniform sampler2DShadow tShadow0;
  uniform sampler2DShadow tShadow1;
  uniform sampler2DShadow tShadow2;
  uniform sampler2DShadow tShadow3;

  uniform mat4 uInvProj;
  uniform mat4 uInvView;
  uniform vec3 uCameraPos;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uHaze;
  uniform float uDensity;
  uniform float uNear;
  uniform float uFar;
  uniform int uLightCount;

  uniform vec3 uLightPos[${MAX_LIGHTS}];
  uniform vec3 uLightDir[${MAX_LIGHTS}];
  uniform vec3 uLightColor[${MAX_LIGHTS}];
  uniform float uLightCosOuter[${MAX_LIGHTS}];
  uniform float uLightCosInner[${MAX_LIGHTS}];
  uniform float uLightRange[${MAX_LIGHTS}];
  uniform float uLightPower[${MAX_LIGHTS}];
  uniform mat4 uShadowMatrix[${MAX_LIGHTS}];
  uniform int uHasShadow[${MAX_LIGHTS}];

  in vec2 vUv;
  out vec4 fragColor;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  float vnoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash12(i.xy + i.z * 37.0);
    float n100 = hash12(i.xy + vec2(1.0, 0.0) + i.z * 37.0);
    float n010 = hash12(i.xy + vec2(0.0, 1.0) + i.z * 37.0);
    float n110 = hash12(i.xy + vec2(1.0, 1.0) + i.z * 37.0);
    float z1 = i.z + 1.0;
    float n001 = hash12(i.xy + z1 * 37.0);
    float n101 = hash12(i.xy + vec2(1.0, 0.0) + z1 * 37.0);
    float n011 = hash12(i.xy + vec2(0.0, 1.0) + z1 * 37.0);
    float n111 = hash12(i.xy + vec2(1.0, 1.0) + z1 * 37.0);
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }

  float sampleShadow(int idx, vec3 worldPos) {
    if (uHasShadow[idx] == 0) return 1.0;
    vec4 sc = uShadowMatrix[idx] * vec4(worldPos, 1.0);
    if (sc.w <= 0.0001) return 0.0;
    vec3 proj = sc.xyz / sc.w;
    if (proj.x < 0.002 || proj.x > 0.998 || proj.y < 0.002 || proj.y > 0.998 || proj.z < 0.0 || proj.z > 1.0) {
      return 0.0;
    }
    proj.z -= 0.0009;
    if (idx == 0) return texture(tShadow0, proj);
    if (idx == 1) return texture(tShadow1, proj);
    if (idx == 2) return texture(tShadow2, proj);
    return texture(tShadow3, proj);
  }

  // Henyey-Greenstein phase function (anisotropic Mie scattering toward camera)
  float hgPhase(float cosTheta, float g) {
    float g2 = g * g;
    float denom = max(0.08, 1.0 + g2 - 2.0 * g * cosTheta);
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
  }

  void main() {
    if (uLightCount <= 0 || uDensity <= 0.001) {
      fragColor = vec4(0.0);
      return;
    }

    float rawDepth = texture(tDepth, vUv).r;
    // Reconstruct exact world-space surface distance from the camera
    float zNdc = rawDepth >= 0.99999 ? 0.9995 : (rawDepth * 2.0 - 1.0);
    vec4 clip = vec4(vUv * 2.0 - 1.0, zNdc, 1.0);
    vec4 viewP = uInvProj * clip;
    viewP /= viewP.w;
    vec3 worldHit = (uInvView * viewP).xyz;

    vec3 rayVec = worldHit - uCameraPos;
    float surfaceDist = length(rayVec);
    vec3 rayDir = rayVec / max(0.0001, surfaceDist);

    // Clamp max march distance strictly to the basement room span
    float maxDist = min(surfaceDist, 19.0);
    const int STEPS = 28;
    float stepLen = maxDist / float(STEPS);

    // Per-pixel interleaved gradient noise dithering eliminates slice banding completely
    float jitter = ign(gl_FragCoord.xy);
    float t = stepLen * jitter;

    vec3 accum = vec3(0.0);
    float phaseG = 0.58;

    for (int s = 0; s < STEPS; s++) {
      vec3 wp = uCameraPos + rayDir * t;

      // Keep volumetric scattering strictly INSIDE the bunker volume (never fogging the exterior courtyard!)
      bool insideBunker = (
        wp.x > -11.98 && wp.x < 11.98 &&
        wp.z > -8.98 && wp.z < 8.98 &&
        wp.y > 0.02 && wp.y < 3.78
      );

      if (insideBunker) {
        // Gentle close-to-camera fade so the weapon barrel & face stay clean
        float camFade = smoothstep(0.32, 1.15, t);
        // Subtle drifting dusty air turbulence
        float dust = mix(
          0.74,
          1.34,
          vnoise3(wp * 0.85 + vec3(uTime * 0.06, -uTime * 0.04, uTime * 0.05))
        );

        vec3 stepLight = vec3(0.0);
        for (int i = 0; i < MAX_LIGHTS; i++) {
          if (i >= uLightCount) break;
          if (uLightPower[i] <= 0.002) continue;

          vec3 toSample = wp - uLightPos[i];
          float d = length(toSample);
          if (d >= uLightRange[i] || d < 0.15) continue;

          vec3 lDir = toSample / d;
          float cosAng = dot(lDir, uLightDir[i]);
          if (cosAng < uLightCosOuter[i]) continue;

          float cone = smoothstep(uLightCosOuter[i], uLightCosInner[i], cosAng);
          float att = 1.0 / (1.0 + 0.09 * d * d);
          float rangeFade = 1.0 - smoothstep(uLightRange[i] * 0.55, uLightRange[i], d);

          // Real hardware shadow-map test: stops light behind bars, shelves, crates, pillars & beams!
          float vis = sampleShadow(i, wp);
          if (vis <= 0.005) continue;

          // Forward Mie scattering peaks when gazing toward the sunlit window opening
          float cosTheta = dot(rayDir, -lDir);
          float phase = 0.28 + hgPhase(cosTheta, phaseG) * 1.65;

          stepLight += uLightColor[i] * uLightPower[i] * cone * att * rangeFade * vis * phase;
        }
        accum += stepLight * dust * camFade * stepLen;
      }

      t += stepLen;
    }

    vec3 col = accum * uDensity * uHaze;
    // Soft cinematic HDR rolloff keeps near-window shafts velvety without washing out the outdoor courtyard
    col = col / (1.0 + col * 0.55);
    fragColor = vec4(col, 1.0);
  }
`;

// Depth-aware bilateral blur melts interleaved-gradient dithering into silky smooth volumetric rays
// while keeping razor-sharp occlusion edges against the Stash shelf posts, bars, walls & ceiling beams!
const BILATERAL_BLUR_FRAG = /* glsl */ `
  precision highp float;

  uniform sampler2D tVol;
  uniform sampler2D tDepth;
  uniform vec2 uTexelDir;
  uniform float uNear;
  uniform float uFar;

  in vec2 vUv;
  out vec4 fragColor;

  float linearDepth(float rawZ) {
    float viewZ = (uNear * uFar) / ((uFar - uNear) * rawZ - uFar);
    return -viewZ;
  }

  void main() {
    float cRaw = texture(tDepth, vUv).r;
    float cDepth = cRaw >= 0.99999 ? uFar : linearDepth(cRaw);
    vec3 sum = texture(tVol, vUv).rgb * 0.28;
    float wSum = 0.28;

    const float offsets[4] = float[4](-2.5, -1.25, 1.25, 2.5);
    const float gWeights[4] = float[4](0.12, 0.24, 0.24, 0.12);

    for (int i = 0; i < 4; i++) {
      vec2 suv = clamp(vUv + uTexelDir * offsets[i], vec2(0.001), vec2(0.999));
      float sRaw = texture(tDepth, suv).r;
      float sDepth = sRaw >= 0.99999 ? uFar : linearDepth(sRaw);
      float dz = abs(sDepth - cDepth);
      float depthEdge = exp(-dz * dz * 14.0);
      float w = gWeights[i] * depthEdge;
      sum += texture(tVol, suv).rgb * w;
      wSum += w;
    }

    fragColor = vec4(sum / max(0.001, wSum), 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  precision highp float;

  uniform sampler2D tDiffuse;
  uniform sampler2D tVol;
  uniform float uVolGain;

  in vec2 vUv;
  out vec4 fragColor;

  void main() {
    vec4 base = texture(tDiffuse, vUv);
    vec3 vol = uVolGain > 0.001 ? texture(tVol, vUv).rgb * uVolGain : vec3(0.0);
    fragColor = vec4(base.rgb + vol, base.a);
  }
`;

export class VolumetricLightPass extends Pass {
  private camera: THREE.PerspectiveCamera;
  private depthTex: THREE.DepthTexture;
  private dummyShadowTex: THREE.DepthTexture;
  private sources: VolumetricSpotSource[];

  private volRT: THREE.WebGLRenderTarget;
  private blurRT: THREE.WebGLRenderTarget;
  private raymarchMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private raymarchQuad: FullScreenQuad;
  private blurQuad: FullScreenQuad;
  private compQuad: FullScreenQuad;

  private halfW = 640;
  private halfH = 360;

  public volEnabled = true;
  public haze = 1.0;
  public time = 0;
  public density = 0.0046;
  public intensityScale = 1.0;

  private _posArr: THREE.Vector3[] = [];
  private _dirArr: THREE.Vector3[] = [];
  private _colArr: THREE.Color[] = [];
  private _matArr: THREE.Matrix4[] = [];
  private _cosOuter = new Array<number>(MAX_LIGHTS).fill(0.5);
  private _cosInner = new Array<number>(MAX_LIGHTS).fill(0.8);
  private _range = new Array<number>(MAX_LIGHTS).fill(22);
  private _power = new Array<number>(MAX_LIGHTS).fill(0);
  private _hasShadow = new Array<number>(MAX_LIGHTS).fill(0);
  private _tmpPos = new THREE.Vector3();
  private _tmpTgt = new THREE.Vector3();
  private _tmpDir = new THREE.Vector3();

  constructor(
    camera: THREE.PerspectiveCamera,
    depthTex: THREE.DepthTexture,
    sources: VolumetricSpotSource[],
    width: number,
    height: number,
  ) {
    super();
    this.needsSwap = true;
    this.camera = camera;
    this.depthTex = depthTex;
    this.sources = sources;

    // 1x1 comparison-mode fallback DepthTexture so GLSL3 sampler2DShadow uniforms are always valid
    this.dummyShadowTex = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.dummyShadowTex.format = THREE.DepthFormat;
    this.dummyShadowTex.compareFunction = THREE.LessEqualCompare;
    this.dummyShadowTex.minFilter = THREE.LinearFilter;
    this.dummyShadowTex.magFilter = THREE.LinearFilter;
    this.dummyShadowTex.needsUpdate = true;

    for (let i = 0; i < MAX_LIGHTS; i++) {
      this._posArr.push(new THREE.Vector3());
      this._dirArr.push(new THREE.Vector3(0, -1, 0));
      this._colArr.push(new THREE.Color(0xffffff));
      this._matArr.push(new THREE.Matrix4());
    }

    this.halfW = Math.max(1, Math.floor(width * 0.5));
    this.halfH = Math.max(1, Math.floor(height * 0.5));

    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.volRT = new THREE.WebGLRenderTarget(this.halfW, this.halfH, rtOpts);
    this.blurRT = new THREE.WebGLRenderTarget(this.halfW, this.halfH, rtOpts);

    this.raymarchMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        tDepth: { value: this.depthTex },
        tShadow0: { value: this.dummyShadowTex },
        tShadow1: { value: this.dummyShadowTex },
        tShadow2: { value: this.dummyShadowTex },
        tShadow3: { value: this.dummyShadowTex },
        uInvProj: { value: new THREE.Matrix4() },
        uInvView: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector3() },
        uResolution: { value: new THREE.Vector2(this.halfW, this.halfH) },
        uTime: { value: 0 },
        uHaze: { value: 1.0 },
        uDensity: { value: this.density },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uLightCount: { value: 0 },
        uLightPos: { value: this._posArr },
        uLightDir: { value: this._dirArr },
        uLightColor: { value: this._colArr },
        uLightCosOuter: { value: this._cosOuter },
        uLightCosInner: { value: this._cosInner },
        uLightRange: { value: this._range },
        uLightPower: { value: this._power },
        uShadowMatrix: { value: this._matArr },
        uHasShadow: { value: this._hasShadow },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: VOLUMETRIC_RAYMARCH_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        tVol: { value: this.volRT.texture },
        tDepth: { value: this.depthTex },
        uTexelDir: { value: new THREE.Vector2(1 / this.halfW, 0) },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BILATERAL_BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.compMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        tDiffuse: { value: null },
        tVol: { value: this.volRT.texture },
        uVolGain: { value: 1.0 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.raymarchQuad = new FullScreenQuad(this.raymarchMat);
    this.blurQuad = new FullScreenQuad(this.blurMat);
    this.compQuad = new FullScreenQuad(this.compMat);
  }

  public setDepthTexture(depthTex: THREE.DepthTexture): void {
    this.depthTex = depthTex;
    this.raymarchMat.uniforms.tDepth.value = depthTex;
    this.blurMat.uniforms.tDepth.value = depthTex;
  }

  public override setSize(width: number, height: number): void {
    this.halfW = Math.max(1, Math.floor(width * 0.5));
    this.halfH = Math.max(1, Math.floor(height * 0.5));
    this.volRT.setSize(this.halfW, this.halfH);
    this.blurRT.setSize(this.halfW, this.halfH);
    this.raymarchMat.uniforms.uResolution.value.set(this.halfW, this.halfH);
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    if (!this.volEnabled || this.sources.length === 0 || this.intensityScale <= 0.005) {
      this.compMat.uniforms.tDiffuse.value = readBuffer.texture;
      this.compMat.uniforms.uVolGain.value = 0.0;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.compQuad.render(renderer);
      return;
    }

    const u = this.raymarchMat.uniforms;
    u.uInvProj.value.copy(this.camera.projectionMatrixInverse);
    u.uInvView.value.copy(this.camera.matrixWorld);
    u.uCameraPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    u.uTime.value = this.time;
    u.uHaze.value = this.haze;
    u.uDensity.value = this.density * this.intensityScale;
    u.uNear.value = this.camera.near;
    u.uFar.value = this.camera.far;

    const count = Math.min(MAX_LIGHTS, this.sources.length);
    u.uLightCount.value = count;

    for (let i = 0; i < MAX_LIGHTS; i++) {
      const shadowUniform = i === 0 ? u.tShadow0 : i === 1 ? u.tShadow1 : i === 2 ? u.tShadow2 : u.tShadow3;
      if (i < count) {
        const src = this.sources[i];
        const spot = src.spot;
        spot.updateMatrixWorld();
        src.target.updateMatrixWorld();
        this._tmpPos.setFromMatrixPosition(spot.matrixWorld);
        this._tmpTgt.setFromMatrixPosition(src.target.matrixWorld);
        this._tmpDir.subVectors(this._tmpTgt, this._tmpPos).normalize();

        this._posArr[i].copy(this._tmpPos);
        this._dirArr[i].copy(this._tmpDir);
        this._colArr[i].copy(spot.color);
        this._cosOuter[i] = Math.cos(spot.angle);
        this._cosInner[i] = Math.cos(spot.angle * (1 - spot.penumbra));
        this._range[i] = spot.distance > 0 ? spot.distance : 24;
        this._power[i] = spot.intensity;

        const dt = spot.shadow?.map?.depthTexture;
        if (dt && dt.compareFunction !== null) {
          shadowUniform.value = dt;
          this._matArr[i].copy(spot.shadow.matrix);
          this._hasShadow[i] = 1;
        } else {
          shadowUniform.value = this.dummyShadowTex;
          this._hasShadow[i] = 0;
        }
      } else {
        shadowUniform.value = this.dummyShadowTex;
        this._power[i] = 0;
        this._hasShadow[i] = 0;
      }
    }

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    // 1. Half-res raymarch with real shadow-map occlusion
    renderer.setRenderTarget(this.volRT);
    renderer.clear(true, false, false);
    this.raymarchQuad.render(renderer);

    // 2. Separable depth-aware bilateral blur (horizontal -> vertical)
    this.blurMat.uniforms.uNear.value = this.camera.near;
    this.blurMat.uniforms.uFar.value = this.camera.far;

    this.blurMat.uniforms.tVol.value = this.volRT.texture;
    this.blurMat.uniforms.uTexelDir.value.set(1 / this.halfW, 0);
    renderer.setRenderTarget(this.blurRT);
    renderer.clear(true, false, false);
    this.blurQuad.render(renderer);

    this.blurMat.uniforms.tVol.value = this.blurRT.texture;
    this.blurMat.uniforms.uTexelDir.value.set(0, 1 / this.halfH);
    renderer.setRenderTarget(this.volRT);
    renderer.clear(true, false, false);
    this.blurQuad.render(renderer);

    // 3. Composite linearly onto HDR scene buffer
    this.compMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compMat.uniforms.tVol.value = this.volRT.texture;
    this.compMat.uniforms.uVolGain.value = 1.0;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    renderer.clear(false, false, false);
    this.compQuad.render(renderer);

    renderer.autoClear = prevAutoClear;
  }

  public override dispose(): void {
    this.volRT.dispose();
    this.blurRT.dispose();
    this.dummyShadowTex.dispose();
    this.raymarchMat.dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
    this.raymarchQuad.dispose();
    this.blurQuad.dispose();
    this.compQuad.dispose();
  }
}
