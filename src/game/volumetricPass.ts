import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const FULLSCREEN_VERT = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Real physically-occluded volumetric scattering (god-rays) in WebGL2 GLSL3:
// - Samples ONE single global DirectionalLight sun shadow map (sampler2DShadow) across ALL 3 Hideout rooms
//   (Main Basement, Shooting Range, Parkour Wing) so rays share 100% identical physical sun direction & occlusion!
// - Reads the actual opaque scene DepthTexture so rays NEVER pass through shelves, crates, pillars, or walls
// - Henyey-Greenstein Mie forward phase scattering + drifting 3D dust density + interleaved gradient jitter
const VOLUMETRIC_RAYMARCH_FRAG = /* glsl */ `
  precision highp float;

  uniform sampler2D tDepth;
  uniform highp sampler2DShadow tSunShadow;

  uniform mat4 uInvProj;
  uniform mat4 uInvView;
  uniform vec3 uCameraPos;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uHaze;
  uniform float uDensity;
  uniform float uNear;
  uniform float uFar;

  uniform vec3 uSunDir;        // Normalized vector pointing TOWARD the sun in the sky
  uniform vec3 uSunColor;
  uniform float uSunPower;
  uniform mat4 uSunShadowMatrix;
  uniform int uHasSunShadow;
  uniform int uMode;           // 0 = hideout rooms, 1 = unrecord rooms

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

  // Henyey-Greenstein phase function (anisotropic Mie scattering toward camera)
  float hgPhase(float cosTheta, float g) {
    float g2 = g * g;
    float denom = max(0.08, 1.0 + g2 - 2.0 * g * cosTheta);
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
  }

  void main() {
    if (uHasSunShadow != 1 || uSunPower <= 0.002 || uDensity <= 0.0001) {
      fragColor = vec4(0.0);
      return;
    }

    float rawDepth = texture(tDepth, vUv).r;
    float zNdc = rawDepth >= 0.99999 ? 0.9995 : (rawDepth * 2.0 - 1.0);
    vec4 clip = vec4(vUv * 2.0 - 1.0, zNdc, 1.0);
    vec4 viewP = uInvProj * clip;
    viewP /= viewP.w;
    vec3 worldHit = (uInvView * viewP).xyz;

    vec3 rayVec = worldHit - uCameraPos;
    float surfaceDist = length(rayVec);
    vec3 rayDir = rayVec / max(0.0001, surfaceDist);

    // Covers Basement (24m), Shooting Range (19m), and Parkour Wing (18m)
    float maxDist = min(surfaceDist, 26.0);
    const int STEPS = 36;
    float stepLen = maxDist / float(STEPS);

    float jitter = ign(gl_FragCoord.xy);
    float t = stepLen * jitter;

    float phase = 0.34 + hgPhase(dot(rayDir, normalize(uSunDir)), 0.62) * 1.45;
    vec3 sunRadiant = uSunColor * uSunPower * phase;

    vec3 accum = vec3(0.0);

    for (int s = 0; s < STEPS; s++) {
      vec3 wp = uCameraPos + rayDir * t;

      // Strictly inside enclosed indoor rooms (never fogging the exterior courtyard!)
      bool inRoom = false;
      if (uMode == 1) {
        bool inVest = (wp.x > -2.42 && wp.x < 2.42 && wp.z > -4.92 && wp.z < -0.05 && wp.y > 1.2 && wp.y < 3.78);
        bool inR2   = (wp.x > -6.34 && wp.x < 6.34 && wp.z > -17.44 && wp.z < -5.06 && wp.y > 1.2 && wp.y < 7.36);
        bool inR3   = (wp.x > -6.34 && wp.x < 6.34 && wp.z > -30.84 && wp.z < -17.76 && wp.y > 4.2 && wp.y < 7.36);
        inRoom = inVest || inR2 || inR3;
      } else {
        bool inBasement = (wp.x > -11.98 && wp.x < 11.98 && wp.z > -8.98 && wp.z < 8.98 && wp.y > 0.02 && wp.y < 3.78);
        bool inRange    = (wp.x >= 11.98 && wp.x < 30.98 && wp.z > -8.63 && wp.z < -3.07 && wp.y > 0.02 && wp.y < 3.78);
        bool inParkour  = (wp.x > -1.58 && wp.x < 10.58 && wp.z >= 8.98 && wp.z < 26.78 && wp.y > 0.02 && wp.y < 5.08);
        inRoom = inBasement || inRange || inParkour;
      }

      if (inRoom) {
        vec4 sc = uSunShadowMatrix * vec4(wp, 1.0);
        if (sc.w > 0.0001) {
          vec3 proj = sc.xyz / sc.w;
          if (proj.x > 0.002 && proj.x < 0.998 && proj.y > 0.002 && proj.y < 0.998 && proj.z > 0.0 && proj.z < 1.0) {
            proj.z -= 0.00024;
            float vis = texture(tSunShadow, proj);
            if (vis > 0.005) {
              float camFade = smoothstep(0.32, 1.15, t);
              float dust = mix(
                0.74,
                1.34,
                vnoise3(wp * 0.85 + vec3(uTime * 0.06, -uTime * 0.04, uTime * 0.05))
              );
              accum += sunRadiant * vis * dust * camFade * stepLen;
            }
          }
        }
      }

      t += stepLen;
    }

    vec3 col = accum * uDensity * uHaze;
    col = col / (1.0 + col * 0.55);
    fragColor = vec4(col, 1.0);
  }
`;

// Depth-aware bilateral blur melts interleaved-gradient dithering into silky smooth volumetric rays
// while keeping razor-sharp occlusion edges against shelves, bars, walls & ceiling beams!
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
  uniform sampler2D tFgMask;
  uniform float uHasFgMask;
  uniform float uVolGain;

  in vec2 vUv;
  out vec4 fragColor;

  void main() {
    vec4 base = texture(tDiffuse, vUv);
    float fg = uHasFgMask > 0.5 ? texture(tFgMask, vUv).r : 0.0;
    float worldMask = 1.0 - smoothstep(0.08, 0.55, fg);
    vec3 vol = uVolGain > 0.001 ? texture(tVol, vUv).rgb * (uVolGain * worldMask) : vec3(0.0);
    fragColor = vec4(base.rgb + vol, base.a);
  }
`;

export class VolumetricLightPass extends Pass {
  private camera: THREE.PerspectiveCamera;
  private depthTex: THREE.DepthTexture;
  private dummyShadowTex: THREE.DepthTexture;
  private dummyFgTex: THREE.DataTexture;
  private sunLight: THREE.DirectionalLight;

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
  public density = 0.068;
  public intensityScale = 1.0;

  private _tmpPos = new THREE.Vector3();
  private _tmpTgt = new THREE.Vector3();
  private _tmpSunDir = new THREE.Vector3();

  constructor(
    camera: THREE.PerspectiveCamera,
    depthTex: THREE.DepthTexture,
    sunLight: THREE.DirectionalLight,
    width: number,
    height: number,
  ) {
    super();
    this.needsSwap = true;
    this.camera = camera;
    this.depthTex = depthTex;
    this.sunLight = sunLight;

    // 1x1 comparison-mode fallback DepthTexture so GLSL3 sampler2DShadow uniform is always valid
    this.dummyShadowTex = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.dummyShadowTex.format = THREE.DepthFormat;
    this.dummyShadowTex.compareFunction = THREE.LessEqualCompare;
    this.dummyShadowTex.minFilter = THREE.LinearFilter;
    this.dummyShadowTex.magFilter = THREE.LinearFilter;
    this.dummyShadowTex.needsUpdate = true;

    // 1x1 black fallback mask so GLSL3 sampler2D tFgMask is always valid
    this.dummyFgTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
    this.dummyFgTex.needsUpdate = true;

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
        tSunShadow: { value: this.dummyShadowTex },
        uInvProj: { value: new THREE.Matrix4() },
        uInvView: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector3() },
        uResolution: { value: new THREE.Vector2(this.halfW, this.halfH) },
        uTime: { value: 0 },
        uHaze: { value: 1.0 },
        uDensity: { value: this.density },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uSunDir: { value: new THREE.Vector3(-0.32, 0.42, -0.85).normalize() },
        uSunColor: { value: new THREE.Color(0xfffbf4) },
        uSunPower: { value: 0 },
        uSunShadowMatrix: { value: new THREE.Matrix4() },
        uHasSunShadow: { value: 0 },
        uMode: { value: 0 },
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
        tFgMask: { value: this.dummyFgTex },
        uHasFgMask: { value: 0.0 },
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

  public indoorMode: 'hideout' | 'unrecord' = 'hideout';

  public setSunLight(sunLight: THREE.DirectionalLight): void {
    this.sunLight = sunLight;
  }

  public setDepthTexture(depthTex: THREE.DepthTexture): void {
    this.depthTex = depthTex;
    this.raymarchMat.uniforms.tDepth.value = depthTex;
    this.blurMat.uniforms.tDepth.value = depthTex;
  }

  public setFgMaskTexture(fgMaskTex: THREE.Texture | null): void {
    this.compMat.uniforms.tFgMask.value = fgMaskTex ?? this.dummyFgTex;
    this.compMat.uniforms.uHasFgMask.value = fgMaskTex ? 1.0 : 0.0;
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
    if (!this.volEnabled || this.intensityScale <= 0.005 || this.sunLight.intensity <= 0.01) {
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
    u.uMode.value = this.indoorMode === 'unrecord' ? 1 : 0;

    this.sunLight.updateMatrixWorld();
    this.sunLight.target.updateMatrixWorld();
    this._tmpPos.setFromMatrixPosition(this.sunLight.matrixWorld);
    this._tmpTgt.setFromMatrixPosition(this.sunLight.target.matrixWorld);
    this._tmpSunDir.subVectors(this._tmpPos, this._tmpTgt).normalize();
    u.uSunDir.value.copy(this._tmpSunDir);
    u.uSunColor.value.copy(this.sunLight.color);
    u.uSunPower.value = this.sunLight.intensity;

    const dt = this.sunLight.shadow?.map?.depthTexture;
    if (dt && dt.compareFunction !== null) {
      u.tSunShadow.value = dt;
      u.uSunShadowMatrix.value.copy(this.sunLight.shadow.matrix);
      u.uHasSunShadow.value = 1;
    } else {
      u.tSunShadow.value = this.dummyShadowTex;
      u.uHasSunShadow.value = 0;
    }

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    renderer.setRenderTarget(this.volRT);
    renderer.clear(true, false, false);
    this.raymarchQuad.render(renderer);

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
    this.dummyFgTex.dispose();
    this.raymarchMat.dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
    this.raymarchQuad.dispose();
    this.blurQuad.dispose();
    this.compQuad.dispose();
  }
}
