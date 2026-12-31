import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { BunkerAudio } from './audio';
import { STATIONS } from './hideoutData';
import { BunkerPhysics, DynamicProp } from './physics';
import { BuiltHideout, buildHideoutScene } from './sceneBuilder';
import { createTextureLibrary, TextureLibrary } from './textures';
import { buildTrueBodyRig, TrueBodyRig } from './trueBody';
import {
  EngineTelemetry,
  FireMode,
  GraphicsSettings,
  InteractTarget,
  RangeHudStats,
  ReloadState,
  ReloadVariantId,
  StationId,
  StationLevels,
  StashItem,
  WeaponHudState,
  WeaponId,
} from './types';
import { BuiltWeaponView, WEAPON_ORDER, WEAPON_SPECS, buildWeaponViewModel } from './weapons';

const RELOAD_VARIANTS: Record<
  ReloadVariantId,
  { state: ReloadState; label: string; durationMult: number }
> = {
  tactical_calm: { state: 'calm', label: 'Nyugodt tárcsere', durationMult: 1.0 },
  deliberate_rock: { state: 'calm', label: 'Pontos illesztés', durationMult: 1.1 },
  smooth_breech: { state: 'calm', label: 'Tiszta újratöltés', durationMult: 0.96 },
  magwell_miss: { state: 'stressed', label: 'Mellécsúszott tár', durationMult: 1.38 },
  slippery_grip: { state: 'stressed', label: 'Megcsúszott fogás', durationMult: 1.32 },
  short_stroke: { state: 'stressed', label: 'Dupla felhúzás', durationMult: 1.44 },
  panic_slap: { state: 'stressed', label: 'Kapott tárcsere', durationMult: 0.94 },
};

const CALM_VARIANTS: ReloadVariantId[] = ['tactical_calm', 'deliberate_rock', 'smooth_breech'];
const STRESSED_VARIANTS: ReloadVariantId[] = ['magwell_miss', 'slippery_grip', 'short_stroke', 'panic_slap'];

function smoothRange(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / Math.max(0.0001, b - a)));
  return t * t * (3 - 2 * t);
}

function bellCurve(a: number, peak: number, b: number, x: number): number {
  if (x <= a || x >= b) return 0;
  if (x < peak) return smoothRange(a, peak, x);
  return 1 - smoothRange(peak, b, x);
}

// Clean Bodycam optical shader: mathematically bounded barrel fisheye (ZERO edge clamping/smear),
// crisp subtle radial chromatic aberration only at outer corners, full-frame CAS sharpening,
// high-contrast filmic S-curve with deep toe crush, subtle cool/warm split-tone, dramatic lens vignette
const NeuralClarityShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSharpness: { value: 0.72 },
    uContrast: { value: 1.12 },
    uGrain: { value: 0.0 },
    uOptics: { value: 0.78 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uSharpness;
    uniform float uContrast;
    uniform float uGrain;
    uniform float uOptics;
    uniform float uTime;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    // Mathematically bounded barrel distortion: always maps [0,1]x[0,1] strictly inside [0,1]x[0,1]
    // so edges NEVER clamp, stretch, or smear into stripes!
    vec2 barrelWarp(vec2 uv, float k, float aspect) {
      vec2 p = uv - 0.5;
      p.x *= aspect;
      float r2 = dot(p, p);
      float strength = k * 0.18;
      float maxR2 = 0.25 * aspect * aspect + 0.25;
      float edgeScale = 1.0 / (1.0 + strength * maxR2);
      float radial = 1.0 + strength * r2;
      p = p * radial * edgeScale;
      p.x /= aspect;
      return p + 0.5;
    }

    void main() {
      float aspect = uResolution.x / max(1.0, uResolution.y);
      vec2 centered = vUv - 0.5;
      vec2 cAspect = vec2(centered.x * aspect, centered.y);
      float maxR = length(vec2(0.5 * aspect, 0.5));
      float rNorm = clamp(length(cAspect) / max(0.001, maxR), 0.0, 1.0);

      vec2 uvCenter = barrelWarp(vUv, uOptics, aspect);

      // Subtle, crisp optical chromatic aberration only at outer periphery (zero rainbow oil drums!)
      float caAmt = uOptics * 0.0026 * pow(rNorm, 2.8);
      vec2 caDir = centered / max(0.001, length(centered));
      vec2 uvR = clamp(uvCenter + caDir * caAmt, vec2(0.001), vec2(0.999));
      vec2 uvB = clamp(uvCenter - caDir * caAmt, vec2(0.001), vec2(0.999));

      vec3 col;
      col.r = texture2D(tDiffuse, uvR).r;
      col.g = texture2D(tDiffuse, uvCenter).g;
      col.b = texture2D(tDiffuse, uvB).b;

      // Full-frame crisp Contrast-Adaptive Sharpening + local micro-contrast
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec3 n = texture2D(tDiffuse, clamp(uvCenter + vec2(0.0, texel.y), vec2(0.001), vec2(0.999))).rgb;
      vec3 s = texture2D(tDiffuse, clamp(uvCenter - vec2(0.0, texel.y), vec2(0.001), vec2(0.999))).rgb;
      vec3 e = texture2D(tDiffuse, clamp(uvCenter + vec2(texel.x, 0.0), vec2(0.001), vec2(0.999))).rgb;
      vec3 w = texture2D(tDiffuse, clamp(uvCenter - vec2(texel.x, 0.0), vec2(0.001), vec2(0.999))).rgb;
      vec3 blur = (n + s + e + w) * 0.25;

      vec3 minCol = min(min(n, s), min(e, min(w, col)));
      vec3 maxCol = max(max(n, s), max(e, max(w, col)));
      float localContrast = clamp(1.0 - dot(maxCol - minCol, vec3(0.333)), 0.0, 1.0);
      col = clamp(col + (col - blur) * (uSharpness * 1.08 * localContrast + uSharpness * 0.24), 0.0, 1.0);

      // Natural photographic S-curve (soft shadow roll-off preserves real bounce-light detail!)
      float c = max(uContrast, 0.7);
      float crush = 0.008 * clamp((c - 0.9) / 0.55, 0.0, 1.0);
      col = max((col - vec3(crush)) / max(0.001, 1.0 - crush), vec3(0.0));
      vec3 sLow = col * col * (3.0 - 2.0 * col);
      float sStrength = clamp((c - 0.96) * 0.62, 0.0, 0.45);
      col = mix(col, sLow, sStrength);
      col = pow(max(col, vec3(0.0)), vec3(mix(1.0, 1.06, clamp((c - 1.0) * 1.1, 0.0, 1.0))));

      // True-to-life natural color balance (no heavy artificial blue/yellow filter!)
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(lum), col, 0.98);
      col = clamp(col, 0.0, 1.0);

      // Gentle optical corner vignette framing the lens naturally
      float vig = 1.0 - smoothstep(0.50, 1.04, rNorm) * (0.18 + 0.30 * uOptics);
      col *= clamp(vig, 0.38, 1.0);

      if (uGrain > 0.001) {
        float midMask = smoothstep(0.06, 0.35, lum) * smoothstep(0.98, 0.55, lum);
        float noise = hash12(gl_FragCoord.xy + fract(uTime * 1.37) * 97.0) - 0.5;
        col = clamp(col + noise * uGrain * 0.045 * midMask, 0.0, 1.0);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// Zero-readback GPU temporal Eye Adaptation (Auto-Exposure) pass.
// Samples a center-weighted 7x7 grid of the linear HDR buffer into a ping-pong 1x1 log-luminance RT,
// smoothly adapts with asymmetric human iris speeds (fast stop-down in bright light, slower dark dilation),
// then multiplies linear HDR scene color before ACES Filmic tone mapping.
class EyeAdaptationPass extends Pass {
  private rtA: THREE.WebGLRenderTarget;
  private rtB: THREE.WebGLRenderTarget;
  private measureMat: THREE.ShaderMaterial;
  private applyMat: THREE.ShaderMaterial;
  private measureQuad: FullScreenQuad;
  private applyQuad: FullScreenQuad;
  public adaptEnabled = true;
  public dt = 0.016;

  constructor() {
    super();
    this.needsSwap = true;

    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.rtA = new THREE.WebGLRenderTarget(1, 1, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, rtOpts);

    // Initialize both 1x1 targets near neutral bunker log-luminance (~0.18 -> enc ~0.39)
    this.measureMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tPrevLum: { value: this.rtA.texture },
        uDt: { value: 0.016 },
        uAdaptUp: { value: 3.6 },   // fast pupil constriction toward bright light/windows
        uAdaptDown: { value: 1.0 }, // slower pupil dilation in dark shadows/range
        uReset: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene;
        uniform sampler2D tPrevLum;
        uniform float uDt;
        uniform float uAdaptUp;
        uniform float uAdaptDown;
        uniform float uReset;
        varying vec2 vUv;

        const float LOG_MIN = -7.0;
        const float LOG_MAX = 5.0;

        float decodeLogLum(float enc) {
          return mix(LOG_MIN, LOG_MAX, enc);
        }

        float encodeLogLum(float logLum) {
          return clamp((logLum - LOG_MIN) / (LOG_MAX - LOG_MIN), 0.0, 1.0);
        }

        void main() {
          float sumLog = 0.0;
          float sumW = 0.0;
          for (int iy = 0; iy < 7; iy++) {
            float fy = 0.12 + float(iy) * (0.76 / 6.0);
            for (int ix = 0; ix < 7; ix++) {
              float fx = 0.12 + float(ix) * (0.76 / 6.0);
              vec2 p = vec2(fx, fy) - 0.5;
              // Center-weighted metering emulating foveal vision
              float w = exp(-dot(p, p) * 5.2);
              vec3 c = texture2D(tScene, vec2(fx, fy)).rgb;
              float lum = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.004);
              // Clamp extreme single-pixel specular spikes so one pixel can't crush exposure
              lum = min(lum, 6.0);
              sumLog += log2(lum) * w;
              sumW += w;
            }
          }
          float avgLog = sumLog / max(0.0001, sumW);
          float prevLog = decodeLogLum(texture2D(tPrevLum, vec2(0.5)).r);
          float speed = avgLog > prevLog ? uAdaptUp : uAdaptDown;
          float alpha = uReset > 0.5 ? 1.0 : clamp(1.0 - exp(-speed * uDt), 0.0, 1.0);
          float nextLog = mix(prevLog, avgLog, alpha);
          float enc = encodeLogLum(nextLog);
          gl_FragColor = vec4(enc, enc, enc, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.applyMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tAdapt: { value: this.rtB.texture },
        uEnabled: { value: 1.0 },
        uTargetKey: { value: 0.18 },
        uMinExp: { value: 0.58 },
        uMaxExp: { value: 2.65 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tAdapt;
        uniform float uEnabled;
        uniform float uTargetKey;
        uniform float uMinExp;
        uniform float uMaxExp;
        varying vec2 vUv;

        void main() {
          vec4 tex = texture2D(tDiffuse, vUv);
          float enc = texture2D(tAdapt, vec2(0.5)).r;
          float avgLum = exp2(mix(-7.0, 5.0, enc));
          float autoExp = clamp(uTargetKey / max(avgLum, 0.045), uMinExp, uMaxExp);
          float mult = mix(1.0, autoExp, uEnabled);
          gl_FragColor = vec4(tex.rgb * mult, tex.a);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.measureQuad = new FullScreenQuad(this.measureMat);
    this.applyQuad = new FullScreenQuad(this.applyMat);
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    // 1. Update adapted luminance into rtB using previous frame's rtA
    if (this.adaptEnabled) {
      this.measureMat.uniforms.tScene.value = readBuffer.texture;
      this.measureMat.uniforms.tPrevLum.value = this.rtA.texture;
      this.measureMat.uniforms.uDt.value = this.dt;
      renderer.setRenderTarget(this.rtB);
      this.measureQuad.render(renderer);
      this.measureMat.uniforms.uReset.value = 0.0;

      // Swap ping-pong buffers so rtA holds the newest adapted luminance
      const tmp = this.rtA;
      this.rtA = this.rtB;
      this.rtB = tmp;
    }

    // 2. Apply adapted exposure multiplier to linear HDR buffer
    this.applyMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.applyMat.uniforms.tAdapt.value = this.rtA.texture;
    this.applyMat.uniforms.uEnabled.value = this.adaptEnabled ? 1.0 : 0.0;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this.applyQuad.render(renderer);
  }

  public override dispose(): void {
    this.rtA.dispose();
    this.rtB.dispose();
    this.measureMat.dispose();
    this.applyMat.dispose();
    this.measureQuad.dispose();
    this.applyQuad.dispose();
  }
}

// Fast zero-dependency half-res Screen-Space Ambient Occlusion pass:
// 1. Half-res normal + DepthTexture pre-pass (skips weapon viewmodel, dust & transparent decals)
// 2. 12-sample interleaved-gradient-rotated hemisphere AO kernel in view space
// 3. 5x5 depth-aware cross-bilateral blur so flat walls stay silky smooth while corners stay crisp
// 4. Multiplies linear HDR color directly before bloom & ACES tone mapping
class BunkerSSAOPass extends Pass {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private skipRoots: THREE.Object3D[];
  private normalDepthRT: THREE.WebGLRenderTarget;
  private aoRT: THREE.WebGLRenderTarget;
  private aoBlurRT: THREE.WebGLRenderTarget;
  private normalMat: THREE.MeshNormalMaterial;
  private aoMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private aoQuad: FullScreenQuad;
  private blurQuad: FullScreenQuad;
  private compQuad: FullScreenQuad;
  private hiddenTmp: THREE.Object3D[] = [];
  private halfW = 640;
  private halfH = 360;
  public aoEnabled = true;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number, skipRoots: THREE.Object3D[]) {
    super();
    this.needsSwap = true;
    this.scene = scene;
    this.camera = camera;
    this.skipRoots = skipRoots;

    this.halfW = Math.max(1, Math.floor(width * 0.5));
    this.halfH = Math.max(1, Math.floor(height * 0.5));

    const depthTex = new THREE.DepthTexture(this.halfW, this.halfH);
    depthTex.type = THREE.UnsignedIntType;
    depthTex.minFilter = THREE.NearestFilter;
    depthTex.magFilter = THREE.NearestFilter;

    this.normalDepthRT = new THREE.WebGLRenderTarget(this.halfW, this.halfH, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthTexture: depthTex,
      depthBuffer: true,
      stencilBuffer: false,
    });

    const aoOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.aoRT = new THREE.WebGLRenderTarget(this.halfW, this.halfH, aoOpts);
    this.aoBlurRT = new THREE.WebGLRenderTarget(this.halfW, this.halfH, aoOpts);

    this.normalMat = new THREE.MeshNormalMaterial({ side: THREE.FrontSide });

    this.aoMat = new THREE.ShaderMaterial({
      uniforms: {
        tNormal: { value: this.normalDepthRT.texture },
        tDepth: { value: depthTex },
        uResolution: { value: new THREE.Vector2(this.halfW, this.halfH) },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uAspect: { value: camera.aspect },
        uTanHalfFov: { value: Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) },
        uRadius: { value: 0.62 },
        uBias: { value: 0.032 },
        uStrength: { value: 1.55 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tNormal;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform float uAspect;
        uniform float uTanHalfFov;
        uniform float uRadius;
        uniform float uBias;
        uniform float uStrength;
        varying vec2 vUv;

        float linearDepth(float rawZ) {
          float viewZ = (uNear * uFar) / ((uFar - uNear) * rawZ - uFar);
          return -viewZ;
        }

        vec3 viewPosFromUv(vec2 uv, float d) {
          vec2 ndc = uv * 2.0 - 1.0;
          return vec3(ndc * uTanHalfFov * vec2(uAspect, 1.0) * d, -d);
        }

        vec2 projectToUv(vec3 p) {
          float invZ = 1.0 / max(0.05, -p.z);
          vec2 ndc = p.xy * invZ / (uTanHalfFov * vec2(uAspect, 1.0));
          return ndc * 0.5 + 0.5;
        }

        float ign(vec2 p) {
          return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
        }

        void main() {
          float rawZ = texture2D(tDepth, vUv).r;
          if (rawZ >= 0.9999) {
            gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0);
            return;
          }
          float d = linearDepth(rawZ);
          vec3 pos = viewPosFromUv(vUv, d);
          vec3 nEnc = texture2D(tNormal, vUv).rgb * 2.0 - 1.0;
          float nLen = length(nEnc);
          if (nLen < 0.01) {
            gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0);
            return;
          }
          vec3 normal = nEnc / nLen;

          // Build tangent basis rotated by interleaved gradient noise (zero banding)
          float angle = ign(gl_FragCoord.xy) * 6.2831853;
          vec3 rvec = vec3(cos(angle), sin(angle), 0.0);
          vec3 tangent = normalize(rvec - normal * dot(rvec, normal));
          vec3 bitangent = cross(normal, tangent);

          float occ = 0.0;
          const int SAMPLES = 12;
          for (int i = 0; i < SAMPLES; i++) {
            float fi = (float(i) + 0.5) / float(SAMPLES);
            float phi = float(i) * 2.39996323; // golden angle
            float rad = sqrt(fi);
            float zH = sqrt(max(0.02, 1.0 - fi * 0.88));
            vec3 hemi = normalize(vec3(cos(phi) * rad, sin(phi) * rad, zH));
            vec3 sampleDir = tangent * hemi.x + bitangent * hemi.y + normal * hemi.z;
            float scale = mix(0.18, 1.0, fi * fi);
            vec3 samplePos = pos + sampleDir * (uRadius * scale);

            vec2 sUv = projectToUv(samplePos);
            if (sUv.x < 0.002 || sUv.x > 0.998 || sUv.y < 0.002 || sUv.y > 0.998) continue;

            float sRaw = texture2D(tDepth, sUv).r;
            if (sRaw >= 0.9999) continue;
            float occZ = -linearDepth(sRaw);
            float delta = occZ - samplePos.z;
            float rangeCheck = smoothstep(0.0, 1.0, uRadius / max(0.001, abs(pos.z - occZ)));
            occ += smoothstep(uBias, uBias + uRadius * 0.16, delta) * rangeCheck;
          }

          float ao = 1.0 - (occ / float(SAMPLES)) * uStrength;
          // Subtle distance fade so far background doesn't over-darken
          ao = mix(ao, 1.0, smoothstep(14.0, 26.0, d));
          ao = clamp(ao, 0.12, 1.0);
          gl_FragColor = vec4(ao, ao, ao, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tAO: { value: this.aoRT.texture },
        tDepth: { value: depthTex },
        uTexel: { value: new THREE.Vector2(1 / this.halfW, 1 / this.halfH) },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tAO;
        uniform sampler2D tDepth;
        uniform vec2 uTexel;
        uniform float uNear;
        uniform float uFar;
        varying vec2 vUv;

        float linearDepth(float rawZ) {
          float viewZ = (uNear * uFar) / ((uFar - uNear) * rawZ - uFar);
          return -viewZ;
        }

        void main() {
          float centerD = linearDepth(texture2D(tDepth, vUv).r);
          float sumAO = 0.0;
          float sumW = 0.0;
          for (int y = -2; y <= 2; y++) {
            for (int x = -2; x <= 2; x++) {
              vec2 uv = clamp(vUv + vec2(float(x), float(y)) * uTexel, vec2(0.001), vec2(0.999));
              float d = linearDepth(texture2D(tDepth, uv).r);
              float dDiff = abs(d - centerD);
              float spatial = exp(-float(x * x + y * y) * 0.24);
              float depthW = exp(-dDiff * 4.5);
              float w = spatial * depthW;
              sumAO += texture2D(tAO, uv).r * w;
              sumW += w;
            }
          }
          float ao = sumAO / max(0.0001, sumW);
          gl_FragColor = vec4(ao, ao, ao, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tAO: { value: this.aoBlurRT.texture },
        uEnabled: { value: 1.0 },
        uPower: { value: 1.35 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tAO;
        uniform float uEnabled;
        uniform float uPower;
        varying vec2 vUv;

        void main() {
          vec4 tex = texture2D(tDiffuse, vUv);
          float ao = clamp(texture2D(tAO, vUv).r, 0.12, 1.0);
          float mult = mix(1.0, pow(ao, uPower), uEnabled);
          gl_FragColor = vec4(tex.rgb * mult, tex.a);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.aoQuad = new FullScreenQuad(this.aoMat);
    this.blurQuad = new FullScreenQuad(this.blurMat);
    this.compQuad = new FullScreenQuad(this.compMat);
  }

  public override setSize(width: number, height: number): void {
    this.halfW = Math.max(1, Math.floor(width * 0.5));
    this.halfH = Math.max(1, Math.floor(height * 0.5));
    this.normalDepthRT.setSize(this.halfW, this.halfH);
    this.aoRT.setSize(this.halfW, this.halfH);
    this.aoBlurRT.setSize(this.halfW, this.halfH);
    this.aoMat.uniforms.uResolution.value.set(this.halfW, this.halfH);
    this.blurMat.uniforms.uTexel.value.set(1 / this.halfW, 1 / this.halfH);
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    if (this.aoEnabled) {
      // Sync live camera projection uniforms (FOV zoom / ADS)
      this.aoMat.uniforms.uAspect.value = this.camera.aspect;
      this.aoMat.uniforms.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      this.aoMat.uniforms.uNear.value = this.camera.near;
      this.aoMat.uniforms.uFar.value = this.camera.far;
      this.blurMat.uniforms.uNear.value = this.camera.near;
      this.blurMat.uniforms.uFar.value = this.camera.far;

      // Temporarily hide weapon viewmodel, body rig, dust, shafts & transparent decals from depth/normal
      this.hiddenTmp.length = 0;
      for (const r of this.skipRoots) {
        if (r.visible) {
          r.visible = false;
          this.hiddenTmp.push(r);
        }
      }
      this.scene.traverse((obj) => {
        if (!obj.visible) return;
        if ((obj as THREE.Points).isPoints || (obj as THREE.Sprite).isSprite) {
          obj.visible = false;
          this.hiddenTmp.push(obj);
          return;
        }
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          const mat = mesh.material as THREE.Material;
          if (mat && mat.transparent && !mat.depthWrite) {
            obj.visible = false;
            this.hiddenTmp.push(obj);
          }
        }
      });

      const prevOverride = this.scene.overrideMaterial;
      const prevBg = this.scene.background;
      const prevFog = this.scene.fog;
      const prevShadow = renderer.shadowMap.autoUpdate;

      this.scene.overrideMaterial = this.normalMat;
      this.scene.background = null;
      this.scene.fog = null;
      renderer.shadowMap.autoUpdate = false;

      renderer.setRenderTarget(this.normalDepthRT);
      renderer.clear(true, true, false);
      renderer.render(this.scene, this.camera);

      this.scene.overrideMaterial = prevOverride;
      this.scene.background = prevBg;
      this.scene.fog = prevFog;
      renderer.shadowMap.autoUpdate = prevShadow;

      for (let i = 0; i < this.hiddenTmp.length; i++) {
        this.hiddenTmp[i].visible = true;
      }
      this.hiddenTmp.length = 0;

      // 2. Compute half-res SSAO
      renderer.setRenderTarget(this.aoRT);
      this.aoQuad.render(renderer);

      // 3. Bilateral edge-preserving blur
      renderer.setRenderTarget(this.aoBlurRT);
      this.blurQuad.render(renderer);
    }

    // 4. Multiply SSAO directly onto linear HDR buffer
    this.compMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compMat.uniforms.uEnabled.value = this.aoEnabled ? 1.0 : 0.0;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this.compQuad.render(renderer);
  }

  public override dispose(): void {
    this.normalDepthRT.depthTexture?.dispose();
    this.normalDepthRT.dispose();
    this.aoRT.dispose();
    this.aoBlurRT.dispose();
    this.normalMat.dispose();
    this.aoMat.dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
    this.aoQuad.dispose();
    this.blurQuad.dispose();
    this.compQuad.dispose();
  }
}

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _holdTarget = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export interface EngineCallbacks {
  onInteractTarget: (target: InteractTarget | null) => void;
  onInteractPress: (target: InteractTarget) => void;
  onTelemetry: (t: EngineTelemetry) => void;
  onContextLost: () => void;
  onShortcutToggle: (which: 'stash' | 'upgrades' | 'graphics' | 'help') => void;
  onPointerLockChange: (locked: boolean) => void;
  onHitMarker?: (isMetal: boolean) => void;
  onToast?: (msg: string) => void;
}

export class HideoutEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private ssaoPass: BunkerSSAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private adaptPass: EyeAdaptationPass | null = null;
  private clarityPass: ShaderPass | null = null;
  private softAdaptExposureMult = 1.0;
  private textures: TextureLibrary;
  private physics: BunkerPhysics;
  private built: BuiltHideout;
  private audio: BunkerAudio;
  private callbacks: EngineCallbacks;

  public readonly isSoftwareGl: boolean;
  private readonly rendererLabel: string;

  // Player FPS state
  private playerPos = new THREE.Vector3(0, 1.68, 5.2);
  private playerVel = new THREE.Vector3();
  private yaw = 0; // looking -Z (toward North blast door & central table)
  private pitch = -0.05;
  private onGround = true;
  private crouching = false;
  private flashlightOn = true;
  private flashlight: THREE.SpotLight;
  private flashlightTarget = new THREE.Object3D();
  private headBobPhase = 0;
  private lastFootstepSign = 0;
  private footSide = 1;

  // Controls & input
  private keys = new Set<string>();
  private pointerLocked = false;
  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private inputBlocked = false;

  // Interaction & physics grab
  private raycaster = new THREE.Raycaster();
  private shotRaycaster = new THREE.Raycaster();
  private wallRaycaster = new THREE.Raycaster();
  private currentTarget: InteractTarget | null = null;
  private heldProp: DynamicProp | null = null;

  // True Body operator rig + stress / breathing / camera feel
  private trueBody: TrueBodyRig;
  private stress = 0;
  private breathPhase = 0;
  private heartbeatTimer = 0;
  private camRoll = 0;
  private prevYaw = 0;
  private wallTuck = 0;
  private sprintTuck = 0;
  private reloadDipForBody = 0;

  // FPS Weapons & Shooting Range state
  private weaponRoot = new THREE.Group();
  private weaponViews: Record<WeaponId, BuiltWeaponView>;
  private equippedWeapon: WeaponId | null = null;
  private ammoByWeapon: Record<WeaponId, number> = { makarov: 8, ak74m: 30, toz34: 2 };
  private fireModeByWeapon: Record<WeaponId, FireMode> = { makarov: 'semi', ak74m: 'auto', toz34: 'semi' };
  private fireCooldown = 0;
  private isFiring = false;
  private isAiming = false;
  private adsBlend = 0;
  private reloading = false;
  private reloadElapsed = 0;
  private reloadTotal = 1;
  private reloadState: ReloadState | null = null;
  private reloadVariant: ReloadVariantId = 'tactical_calm';
  private lastReloadVariant: ReloadVariantId | null = null;
  private reloadCues = {
    magOut: false,
    pouch: false,
    fumble: false,
    magIn: false,
    rackPull: false,
    rackRelease: false,
    rack2Pull: false,
    rack2Release: false,
    ammoRefilled: false,
  };
  private recoilKickZ = 0;
  private recoilRotX = 0;
  private boltKick = 0;
  private camRecoilPitch = 0;
  private camRecoilYaw = 0;
  private swayX = 0;
  private swayY = 0;
  // Rubber/elastic spring-damper hand follow physics (weapon tracks crosshair with physical lag & overshoot)
  private freeAimYaw = 0;
  private freeAimPitch = 0;
  private freeAimYawVel = 0;
  private freeAimPitchVel = 0;
  private handLagX = 0;
  private handLagY = 0;
  private handLagZ = 0;
  private handLagVelX = 0;
  private handLagVelY = 0;
  private handLagVelZ = 0;
  private handRoll = 0;
  private handRollVel = 0;
  private pointerDownDist = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDownButton = -1;

  // Muzzle flash, smoking barrel, tracers, shell casings, sparks & bullet decals
  private muzzleFlash: THREE.Group;
  private muzzleLight: THREE.PointLight;
  private muzzleFlashTimer = 0;
  private barrelSmokeTimer = 0;
  private barrelSmokeTick = 0;
  private activeTracers: { line: THREE.Line; life: number; maxLife: number }[] = [];
  private activeSparks: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number }[] = [];
  private activeShells: { mesh: THREE.Mesh; vel: THREE.Vector3; rotVel: THREE.Vector3; life: number }[] = [];
  private worldDecals: THREE.Mesh[] = [];
  private sparkGeo = new THREE.BoxGeometry(0.025, 0.025, 0.025);
  private shellGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.044, 6);
  private decalGeo = new THREE.CircleGeometry(0.024, 8);
  private decalMat = new THREE.MeshBasicMaterial({
    color: 0x151513,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  private rangeHits = 0;
  private rangeShots = 0;
  private rangeScore = 0;
  private lastHitLabel: string | null = null;

  // Active state mirrored from React
  private levels: StationLevels;
  private graphics: GraphicsSettings;

  // Loop & perf
  private frameId = 0;
  private disposed = false;
  private lastFrameTs = 0;
  private startTs = performance.now();
  private fpsAccum = 0;
  private fpsFrames = 0;
  private telemetryTimer = 0;
  private raycastTimer = 0;
  private lastFps = 60;
  private lastFrameMs = 16.6;

  constructor(
    container: HTMLElement,
    initialLevels: StationLevels,
    initialStash: StashItem[],
    initialGraphics: GraphicsSettings,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.levels = { ...initialLevels };
    this.graphics = { ...initialGraphics };
    this.callbacks = callbacks;

    // Software WebGL probe per Three.js directives
    const probe = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return { sw: true, label: 'WebGL fallback' };
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return {
        sw: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu),
        label: gpu.replace(/ANGLE \((.*?)\)/, '$1').slice(0, 48),
      };
    })();
    this.isSoftwareGl = probe.sw;
    this.rendererLabel = probe.label;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.graphics.exposure;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.graphics.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.computePixelRatio());
    container.appendChild(this.renderer.domElement);

    // Deep unlit cellar void so real window & lamp fixtures drive 100% of illumination
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06080a);
    this.scene.fog = new THREE.FogExp2(0x090b0d, 0.02);

    this.camera = new THREE.PerspectiveCamera(this.graphics.fov, w / h, 0.08, 60);
    this.camera.rotation.order = 'YXZ';

    // Whisper-subtle reflection map only (0.06) so blued steel doesn't turn dead black,
    // with ZERO global ambient wash flooding unlit corners or ceilings
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.06;
    pmrem.dispose();

    // No global HemisphereLight / Sun / fake bounce DirectionalLights:
    // ONLY real cellar windows, hanging lamps, heater glow, and flashlight illuminate the room!

    // Soft neutral-warm tactical FPS flashlight attached to camera
    this.flashlight = new THREE.SpotLight(0xfff5e4, 24, 19, Math.PI / 5.5, 0.52, 1.7);
    this.flashlight.castShadow = !this.isSoftwareGl;
    this.flashlight.shadow.mapSize.set(512, 512);
    this.flashlight.shadow.bias = -0.0008;
    this.camera.add(this.flashlight);
    this.flashlight.position.set(0.18, -0.14, 0.05);
    this.camera.add(this.flashlightTarget);
    this.flashlightTarget.position.set(0, -0.04, -5);
    this.flashlight.target = this.flashlightTarget;

    // First-person weapon viewmodels mounted cleanly on camera
    this.camera.add(this.weaponRoot);
    this.weaponViews = {
      makarov: buildWeaponViewModel('makarov'),
      ak74m: buildWeaponViewModel('ak74m'),
      toz34: buildWeaponViewModel('toz34'),
    };
    for (const id of WEAPON_ORDER) {
      this.weaponViews[id].group.visible = false;
      this.weaponRoot.add(this.weaponViews[id].group);
    }

    // Muzzle flash crossed planes + transient warm flash light
    this.muzzleFlash = new THREE.Group();
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const fp1 = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), flashMat);
    const fp2 = fp1.clone();
    fp2.rotation.y = Math.PI / 2;
    this.muzzleFlash.add(fp1, fp2);
    this.muzzleFlash.visible = false;
    this.camera.add(this.muzzleFlash);

    this.muzzleLight = new THREE.PointLight(0xffb454, 0, 8.5, 1.8);
    this.muzzleLight.position.set(0.2, -0.1, -0.65);
    this.camera.add(this.muzzleLight);

    this.scene.add(this.camera);

    // Connected world-space True Body operator rig (chest rig, mag pouches, thighs, knees, boots)
    this.trueBody = buildTrueBodyRig();
    this.scene.add(this.trueBody.root);
    this.prevYaw = this.yaw;

    // Textures, physics, audio, scene geometry
    this.textures = createTextureLibrary(this.renderer);
    this.physics = new BunkerPhysics();
    this.physics.setDebugVisible(Boolean(this.graphics.showColliders));
    this.audio = new BunkerAudio();
    this.audio.setSettings(this.graphics.audioEnabled, this.graphics.masterVolume);
    this.physics.onImpact = (sound, speed, pos) => {
      this.audio.playImpact(sound, speed);
      if (pos && speed > 1.2) {
        const strength = Math.min(1.0, (speed - 1.1) / 5.2);
        const hitP = new THREE.Vector3(pos.x, Math.max(0.08, pos.y - 0.14), pos.z);
        this.built?.atmosphere.spawnDustBurst(
          hitP,
          new THREE.Vector3(0, 1, 0),
          Math.max(2, Math.round(strength * 7)),
          0.16 + strength * 0.18,
          0.55 + strength * 0.85,
          sound === 'metal' ? 0xb8b2a4 : 0xcbc2b3,
          0.22 + strength * 0.18,
          0.85,
          2.1,
          0.14,
        );
        this.built?.atmosphere.spawnGritBurst(
          hitP,
          new THREE.Vector3(0, 1, 0),
          Math.max(4, Math.round(strength * 14)),
          0.85 + strength * 1.1,
          2.4,
          0.55,
          1.45,
        );
      }
    };

    this.built = buildHideoutScene(this.textures, this.physics);
    this.scene.add(this.built.root);
    this.camera.add(this.built.atmosphere.flashlightCone);
    this.built.applyStationLevels(this.levels, initialStash);
    this.built.dustPoints.visible = this.graphics.dustEnabled;

    // Post-processing composer (GPU only; skipped on software WebGL for smooth frames)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.ssaoPass = new BunkerSSAOPass(this.scene, this.camera, w, h, [
        this.weaponRoot,
        this.trueBody.root,
        this.muzzleFlash,
        this.built.atmosphere.flashlightCone,
        this.physics.debugGroup,
      ]);
      this.ssaoPass.aoEnabled = this.graphics.ssaoEnabled ?? true;
      this.composer.addPass(this.ssaoPass);
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.06, 0.18, 1.85);
      this.bloomPass.enabled = this.graphics.bloomEnabled;
      this.composer.addPass(this.bloomPass);
      this.adaptPass = new EyeAdaptationPass();
      this.adaptPass.adaptEnabled = this.graphics.eyeAdaptation ?? true;
      this.composer.addPass(this.adaptPass);
      this.composer.addPass(new OutputPass());
      this.clarityPass = new ShaderPass(NeuralClarityShader);
      this.clarityPass.uniforms.uResolution.value.set(w * this.computePixelRatio(), h * this.computePixelRatio());
      this.clarityPass.uniforms.uSharpness.value = this.graphics.sharpness;
      this.clarityPass.uniforms.uContrast.value = this.graphics.contrast ?? 1.12;
      this.clarityPass.uniforms.uGrain.value = this.graphics.filmGrain;
      this.clarityPass.uniforms.uOptics.value = this.graphics.bodycamOptics ?? 0.78;
      this.composer.addPass(this.clarityPass);
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.updateCameraTransform(0);
    this.lastFrameTs = performance.now();
    this.tick();
  }

  private computePixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const base = Math.min(window.devicePixelRatio || 1, 2);
    const scale =
      this.graphics.upscaleMode === 'ultra'
        ? 1.0
        : this.graphics.upscaleMode === 'quality'
          ? 0.92
          : this.graphics.upscaleMode === 'balanced'
            ? 0.78
            : 0.65;
    return Math.max(0.6, base * scale);
  }

  public requestPointerLock(): void {
    this.audio.unlock();
    try {
      const el = this.renderer.domElement;
      if (document.pointerLockElement !== el && el.requestPointerLock) {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Pointer lock may be blocked in embedded previews; drag look remains active
          });
        }
      }
    } catch {
      // ignore
    }
  }

  public exitPointerLock(): void {
    try {
      if (document.pointerLockElement && document.exitPointerLock) {
        document.exitPointerLock();
      }
    } catch {
      // ignore
    }
  }

  public setInputBlocked(blocked: boolean): void {
    this.inputBlocked = blocked;
    if (blocked) {
      this.keys.clear();
      this.isDraggingLook = false;
      this.exitPointerLock();
    }
  }

  public syncState(levels: StationLevels, stash: StashItem[]): void {
    this.levels = { ...levels };
    this.built.applyStationLevels(this.levels, stash);
    // Update crisp atmospheric depth haze density when ventilation upgrades (no floor fog planes)
    const fog = this.scene.fog as THREE.FogExp2;
    fog.density = levels.ventilation === 1 ? 0.02 : levels.ventilation === 2 ? 0.014 : 0.009;
    fog.color.setHex(levels.ventilation === 1 ? 0x090b0d : levels.ventilation === 2 ? 0x07090b : 0x060708);
  }

  public playUpgradeSound(): void {
    this.audio.unlock();
    this.audio.playUpgrade();
  }

  public applyGraphics(next: GraphicsSettings): void {
    this.graphics = { ...next };
    this.renderer.toneMappingExposure = next.exposure;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && next.shadowsEnabled;
    this.camera.fov = next.fov;
    this.camera.updateProjectionMatrix();
    this.built.dustPoints.visible = next.dustEnabled;
    this.physics.setDebugVisible(Boolean(next.showColliders));
    this.audio.setSettings(next.audioEnabled, next.masterVolume);

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const pr = this.computePixelRatio();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
    if (this.ssaoPass) {
      this.ssaoPass.aoEnabled = next.ssaoEnabled ?? true;
    }
    if (this.bloomPass) {
      this.bloomPass.enabled = next.bloomEnabled;
    }
    if (this.adaptPass) {
      this.adaptPass.adaptEnabled = next.eyeAdaptation ?? true;
    }
    if (this.clarityPass) {
      this.clarityPass.uniforms.uSharpness.value = next.sharpness;
      this.clarityPass.uniforms.uContrast.value = next.contrast ?? 1.12;
      this.clarityPass.uniforms.uGrain.value = next.filmGrain;
      this.clarityPass.uniforms.uOptics.value = next.bodycamOptics ?? 0.78;
      this.clarityPass.uniforms.uResolution.value.set(w * pr, h * pr);
    }
  }

  public teleportToStation(stationId: StationId): void {
    const spots: Record<StationId, { x: number; z: number; yaw: number; pitch: number }> = {
      generator: { x: -6.4, z: 5.5, yaw: 1.25, pitch: -0.14 },
      stash: { x: -8.2, z: -0.6, yaw: Math.PI / 2, pitch: -0.08 },
      workbench: { x: 8.4, z: -1.2, yaw: -Math.PI / 2, pitch: -0.16 },
      medstation: { x: 7.1, z: 5.2, yaw: -2.4, pitch: -0.18 },
      ventilation: { x: 0, z: 5.6, yaw: Math.PI, pitch: 0.05 },
      security: { x: 0, z: -5.4, yaw: 0, pitch: -0.02 },
      range: { x: 13.2, z: -5.85, yaw: -Math.PI / 2, pitch: -0.04 },
    };
    const s = spots[stationId];
    this.playerPos.set(s.x, this.crouching ? 1.12 : 1.68, s.z);
    this.yaw = s.yaw;
    this.pitch = s.pitch;
    this.playerVel.set(0, 0, 0);
    if (stationId === 'range' && !this.equippedWeapon) {
      this.equipWeapon('ak74m');
    }
  }

  private resetWeaponParts(id: WeaponId): void {
    const view = this.weaponViews[id];
    if (view.magazine) {
      view.magazine.visible = true;
      view.magazine.position.copy(view.magRestPos);
      view.magazine.rotation.copy(view.magRestRot);
    }
    if (view.barrelHinge) {
      view.barrelHinge.rotation.set(0, 0, 0);
    }
    if (view.breechShells) {
      view.breechShells.visible = true;
      view.breechShells.position.set(0, 0, -0.02);
    }
    view.leftHand.position.copy(view.leftHandRestPos);
    view.leftHand.rotation.copy(view.leftHandRestRot);
    if (view.slideOrBolt) {
      view.slideOrBolt.position.z = 0;
    }
  }

  public equipWeapon(id: WeaponId | null): void {
    if (id !== null && this.equippedWeapon === id) {
      id = null; // pressing same slot holsters weapon
    }
    if (id !== null && this.heldProp) {
      this.physics.setPropHeld(this.heldProp, false);
      this.heldProp = null;
    }
    if (this.equippedWeapon) {
      this.resetWeaponParts(this.equippedWeapon);
    }
    this.equippedWeapon = id;
    this.reloading = false;
    this.reloadElapsed = 0;
    this.reloadState = null;
    this.reloadDipForBody = 0;
    this.isAiming = false;
    this.isFiring = false;
    for (const wid of WEAPON_ORDER) {
      this.weaponViews[wid].group.visible = wid === id;
      if (wid === id) this.resetWeaponParts(wid);
    }
    this.audio.unlock();
    this.audio.playClick();
    if (id) {
      const spec = WEAPON_SPECS[id];
      this.weaponRoot.position.set(spec.hipPos[0], spec.hipPos[1] - 0.14, spec.hipPos[2]);
    }
  }

  public cycleRangeDistance(): void {
    const cur = this.built.shootingRange.getDistance();
    const next: 5 | 10 | 15 = cur === 5 ? 10 : cur === 10 ? 15 : 5;
    this.built.shootingRange.setDistance(next);
    this.syncRangeScoreboard();
    this.audio.unlock();
    this.audio.playClick();
    this.callbacks.onToast?.(`Céltábla távolság: ${next} m`);
  }

  public resetRange(): void {
    this.built.shootingRange.resetTargets();
    this.rangeHits = 0;
    this.rangeShots = 0;
    this.rangeScore = 0;
    this.lastHitLabel = null;
    this.syncRangeScoreboard();
    this.audio.unlock();
    this.audio.playClick();
    this.callbacks.onToast?.('Lőtér céltáblái és pontszám visszaállítva.');
  }

  private syncRangeScoreboard(): void {
    this.built.shootingRange.scoreboardUpdate({
      inRange: this.built.shootingRange.isInsideRange(this.playerPos),
      hits: this.rangeHits,
      shots: this.rangeShots,
      score: this.rangeScore,
      targetDistance: this.built.shootingRange.getDistance(),
      lastHitLabel: this.lastHitLabel,
    });
  }

  private startReload(): void {
    if (!this.equippedWeapon || this.reloading) return;
    const spec = WEAPON_SPECS[this.equippedWeapon];
    if (this.ammoByWeapon[this.equippedWeapon] >= spec.magSize) return;

    const isStressed = this.stress >= 0.42;
    const pool = isStressed ? STRESSED_VARIANTS : CALM_VARIANTS;
    const choices = pool.filter((v) => v !== this.lastReloadVariant);
    const chosen = choices[Math.floor(Math.random() * choices.length)] ?? pool[0];

    this.reloadVariant = chosen;
    this.lastReloadVariant = chosen;
    this.reloadState = RELOAD_VARIANTS[chosen].state;
    const emptyBonus = this.ammoByWeapon[this.equippedWeapon] === 0 ? 0.14 : 0;
    this.reloadTotal = spec.reloadSec * RELOAD_VARIANTS[chosen].durationMult + emptyBonus;
    this.reloadElapsed = 0;
    this.reloading = true;
    this.reloadCues = {
      magOut: false,
      pouch: false,
      fumble: false,
      magIn: false,
      rackPull: false,
      rackRelease: false,
      rack2Pull: false,
      rack2Release: false,
      ammoRefilled: false,
    };
    this.isFiring = false;
    this.isAiming = false;
    this.audio.unlock();
  }

  private getWeaponHudState(): WeaponHudState | null {
    if (!this.equippedWeapon) return null;
    const spec = WEAPON_SPECS[this.equippedWeapon];
    const progress = this.reloading ? Math.min(1, this.reloadElapsed / Math.max(0.01, this.reloadTotal)) : 0;
    return {
      weaponId: this.equippedWeapon,
      name: spec.name,
      caliber: spec.caliber,
      ammo: this.ammoByWeapon[this.equippedWeapon],
      magSize: spec.magSize,
      fireMode: this.fireModeByWeapon[this.equippedWeapon],
      canToggleAuto: spec.canToggleAuto,
      reloading: this.reloading,
      reloadState: this.reloading ? this.reloadState : null,
      reloadVariantLabel: this.reloading ? RELOAD_VARIANTS[this.reloadVariant].label : null,
      reloadProgress: progress,
      stress: this.stress,
      aiming: this.isAiming,
    };
  }

  public toggleFlashlight(): void {
    this.flashlightOn = !this.flashlightOn;
    this.flashlight.visible = this.flashlightOn;
    this.audio.unlock();
    this.audio.playClick();
  }

  public toggleColliderDebug(): boolean {
    const next = !this.graphics.showColliders;
    this.graphics = { ...this.graphics, showColliders: next };
    this.physics.setDebugVisible(next);
    return next;
  }

  public resetProps(): void {
    this.heldProp = null;
    this.physics.resetProps();
  }

  private getCurrentZoneName(): string {
    const x = this.playerPos.x;
    const z = this.playerPos.z;
    if (x > 11.4 && z >= -8.7 && z <= -3.0) return 'Pincei lőtér (5–15 m)';
    if (x < -5.5 && z > 3.6) return 'Generátor fülke';
    if (x < -6.5) return 'Raktár (Stash)';
    if (x > 6.5 && z > 3.8) return 'Orvosi sarok';
    if (x > 6.5) return 'Műhely';
    if (z < -5.2) return 'Páncélajtó / Kijárat';
    if (z > 5.8) return 'Szellőző zóna';
    return 'Központi pincecsarnok';
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Tab' || e.code === 'KeyI') {
      e.preventDefault();
      this.callbacks.onShortcutToggle('stash');
      return;
    }
    if (e.code === 'KeyB') {
      this.callbacks.onShortcutToggle('upgrades');
      return;
    }
    if (e.code === 'KeyO') {
      this.callbacks.onShortcutToggle('graphics');
      return;
    }
    if (e.code === 'KeyH') {
      this.callbacks.onShortcutToggle('help');
      return;
    }
    if (this.inputBlocked) return;

    this.keys.add(e.code);
    if (e.code === 'Digit1') {
      this.equipWeapon('makarov');
    } else if (e.code === 'Digit2') {
      this.equipWeapon('ak74m');
    } else if (e.code === 'Digit3') {
      this.equipWeapon('toz34');
    } else if (e.code === 'Digit0' || e.code === 'KeyQ') {
      if (this.equippedWeapon) this.equipWeapon(null);
    } else if (e.code === 'KeyR') {
      this.startReload();
    } else if (e.code === 'KeyV' && this.equippedWeapon && WEAPON_SPECS[this.equippedWeapon].canToggleAuto) {
      const next: FireMode = this.fireModeByWeapon[this.equippedWeapon] === 'auto' ? 'semi' : 'auto';
      this.fireModeByWeapon[this.equippedWeapon] = next;
      this.audio.playClick();
      this.callbacks.onToast?.(`Tűzmód: ${next === 'auto' ? 'Sorozat' : 'Egyes lövés'}`);
    } else if (e.code === 'KeyT' && this.built.shootingRange.isInsideRange(this.playerPos)) {
      this.cycleRangeDistance();
    } else if (e.code === 'KeyY' && this.built.shootingRange.isInsideRange(this.playerPos)) {
      this.resetRange();
    } else if (e.code === 'KeyF') {
      this.toggleFlashlight();
    } else if (e.code === 'KeyK') {
      this.toggleColliderDebug();
    } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
      this.crouching = !this.crouching;
    } else if (e.code === 'Space' && this.onGround) {
      this.playerVel.y = 5.4;
      this.onGround = false;
      this.audio.unlock();
    } else if (e.code === 'KeyE') {
      if (this.heldProp) {
        this.physics.setPropHeld(this.heldProp, false);
        this.heldProp = null;
        this.audio.playClick();
        this.updateInteractRaycast();
        return;
      }
      if (this.currentTarget) {
        if (this.currentTarget.kind === 'prop') {
          this.toggleGrabProp(this.currentTarget.id);
        } else if (this.currentTarget.kind === 'range_control') {
          if (this.currentTarget.action === 'cycle_dist') this.cycleRangeDistance();
          else if (this.currentTarget.action === 'reset_targets') this.resetRange();
        } else {
          this.audio.playClick();
          this.callbacks.onInteractPress(this.currentTarget);
        }
      }
    } else if (e.code === 'KeyG') {
      if (this.heldProp) {
        this.throwHeldProp();
      } else if (this.currentTarget?.kind === 'prop') {
        this.toggleGrabProp(this.currentTarget.id);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.inputBlocked) return;
    const sens = 0.0021 * this.graphics.sensitivity * (this.isAiming ? 0.62 : 1.0);
    let rawDx = 0;
    let rawDy = 0;
    if (this.pointerLocked) {
      rawDx = e.movementX;
      rawDy = e.movementY;
    } else if (this.isDraggingLook) {
      rawDx = e.clientX - this.lastPointerX;
      rawDy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.pointerDownDist += Math.hypot(rawDx, rawDy);
      rawDx *= 1.4;
      rawDy *= 1.4;
    } else {
      return;
    }

    const dYaw = -rawDx * sens;
    const dPitch = -rawDy * sens;

    // Camera responds directly to mouse (accurate crosshair aiming), while hands & weapon
    // lag behind on elastic rubber springs and swing smoothly back onto the crosshair!
    this.yaw += dYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, -1.32, 1.32);

    const lagScale = this.isAiming ? 0.42 : 1.0;
    this.freeAimYawVel += THREE.MathUtils.clamp(rawDx * 0.0115 * lagScale, -3.2, 3.2);
    this.freeAimPitchVel += THREE.MathUtils.clamp(rawDy * 0.0095 * lagScale, -2.6, 2.6);
    this.handLagVelX += THREE.MathUtils.clamp(-rawDx * 0.0062 * lagScale, -1.75, 1.75);
    this.handLagVelY += THREE.MathUtils.clamp(rawDy * 0.0052 * lagScale, -1.45, 1.45);
    this.handRollVel += THREE.MathUtils.clamp(-rawDx * 0.0165 * lagScale, -3.1, 3.1);

    this.swayX = THREE.MathUtils.clamp(this.swayX - rawDx * 0.0005, -0.05, 0.05);
    this.swayY = THREE.MathUtils.clamp(this.swayY + rawDy * 0.00042, -0.04, 0.04);
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.inputBlocked) return;
    this.audio.unlock();
    this.pointerDownButton = e.button;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.pointerDownDist = 0;

    if (this.heldProp && (e.button === 2 || (e.button === 0 && this.pointerLocked))) {
      this.throwHeldProp();
      return;
    }

    if (e.button === 2 && this.equippedWeapon && !this.reloading) {
      this.isAiming = true;
      return;
    }

    if (e.button === 0 && this.equippedWeapon && this.pointerLocked) {
      this.isFiring = true;
      this.tryFireShot();
      return;
    }

    if (!this.pointerLocked && e.button === 0) {
      this.isDraggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button === 0) {
      // Allow crisp single-click firing in drag-look mode when pointer lock is unavailable
      if (
        !this.pointerLocked &&
        this.equippedWeapon &&
        !this.heldProp &&
        this.pointerDownButton === 0 &&
        this.pointerDownDist < 6 &&
        !this.inputBlocked
      ) {
        this.tryFireShot();
      }
      this.isFiring = false;
      this.isDraggingLook = false;
    } else if (e.button === 2) {
      this.isAiming = false;
    }
    this.pointerDownButton = -1;
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.callbacks.onPointerLockChange(this.pointerLocked);
  };

  private onResize = () => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const pr = this.computePixelRatio();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
    if (this.ssaoPass) {
      this.ssaoPass.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
    if (this.clarityPass) {
      this.clarityPass.uniforms.uResolution.value.set(w * pr, h * pr);
    }
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost();
  };

  private toggleGrabProp(propId: string): void {
    if (this.heldProp) {
      this.physics.setPropHeld(this.heldProp, false);
      this.heldProp = null;
      this.audio.playClick();
      this.updateInteractRaycast();
      return;
    }
    const found = this.physics.props.find((p) => p.id === propId);
    if (found) {
      if (this.equippedWeapon) this.equipWeapon(null);
      this.heldProp = found;
      this.physics.setPropHeld(found, true);
      this.audio.playClick();
      this.updateInteractRaycast();
    }
  }

  private tryFireShot(): void {
    if (!this.equippedWeapon || this.reloading || this.fireCooldown > 0) return;
    const spec = WEAPON_SPECS[this.equippedWeapon];
    if (this.ammoByWeapon[this.equippedWeapon] <= 0) {
      this.audio.playDryFire();
      this.stress = Math.min(1, this.stress + 0.14);
      this.fireCooldown = 0.25;
      this.startReload();
      return;
    }

    this.ammoByWeapon[this.equippedWeapon] -= 1;
    this.fireCooldown = 60 / spec.rpm;
    this.audio.playGunshot(spec.id);

    // Adrenaline/stress spike from recoil & emptying magazine
    const shotStress = spec.id === 'toz34' ? 0.25 : spec.id === 'makarov' ? 0.11 : 0.07;
    const emptyBonus = this.ammoByWeapon[this.equippedWeapon] === 0 ? 0.18 : 0;
    this.stress = Math.min(1, this.stress + shotStress + emptyBonus);

    // Recoil kick + bolt blowback + camera punch
    this.recoilKickZ = Math.min(0.16, this.recoilKickZ + spec.recoilKickBack);
    this.recoilRotX = Math.min(0.28, this.recoilRotX + spec.recoilPitch * 2.1);
    this.boltKick = 1.0;
    const adsFactor = this.isAiming ? 0.68 : 1.0;
    this.camRecoilPitch += spec.recoilPitch * adsFactor;
    this.camRecoilYaw += (Math.random() - 0.5) * 2 * spec.recoilYaw * adsFactor;

    // Muzzle flash placement (matches rotated free-aim barrel tip precisely)
    const view = this.weaponViews[this.equippedWeapon];
    const mLocal = view.muzzlePoint.position.clone().applyEuler(this.weaponRoot.rotation);
    this.muzzleFlash.position.copy(this.weaponRoot.position).add(mLocal);
    this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    const fScale = spec.id === 'toz34' ? 1.7 : spec.id === 'ak74m' ? 1.15 : 0.72;
    this.muzzleFlash.scale.setScalar(fScale * (0.85 + Math.random() * 0.3));
    this.muzzleFlash.visible = true;
    this.muzzleLight.intensity = spec.id === 'toz34' ? 18 : spec.id === 'ak74m' ? 12 : 7;
    this.muzzleLight.position.copy(this.muzzleFlash.position);
    this.muzzleFlashTimer = 0.045;

    // Eject brass/red shell casing from ejection port
    const ejectWorld = new THREE.Vector3();
    view.ejectPoint.getWorldPosition(ejectWorld);
    const shellMat = new THREE.MeshStandardMaterial({
      color: spec.shellColor,
      roughness: 0.28,
      metalness: spec.id === 'toz34' ? 0.2 : 0.88,
    });
    const shell = new THREE.Mesh(this.shellGeo, shellMat);
    shell.position.copy(ejectWorld);
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const shellVel = camRight
      .clone()
      .multiplyScalar(2.1 + Math.random() * 1.1)
      .addScaledVector(camUp, 1.3 + Math.random() * 0.6);
    this.scene.add(shell);
    this.activeShells.push({
      mesh: shell,
      vel: shellVel,
      rotVel: new THREE.Vector3(Math.random() * 18, Math.random() * 18, Math.random() * 18),
      life: 1.6,
    });
    if (this.activeShells.length > 24) {
      const old = this.activeShells.shift()!;
      this.scene.remove(old.mesh);
      (old.mesh.material as THREE.Material).dispose();
    }

    // Track shots when inside range
    if (this.built.shootingRange.isInsideRange(this.playerPos)) {
      this.rangeShots += 1;
    }

    // Ballistic raycast per pellet (stays aimed cleanly at the center crosshair!)
    const spread = this.isAiming ? spec.spreadAds : spec.spreadHip;
    const muzzleWorld = new THREE.Vector3();
    view.muzzlePoint.getWorldPosition(muzzleWorld);
    const barrelDir = new THREE.Vector3();
    this.camera.getWorldDirection(barrelDir);

    // Rich lingering cordite / gunpowder smoke cloud + post-shot barrel wisp trail!
    this.barrelSmokeTimer = spec.id === 'toz34' ? 1.95 : spec.id === 'ak74m' ? 1.25 : 0.95;
    this.barrelSmokeTick = 0;
    this.built.atmosphere.spawnDustBurst(
      muzzleWorld.clone().addScaledVector(barrelDir, 0.16),
      barrelDir,
      spec.id === 'toz34' ? 9 : spec.id === 'ak74m' ? 5 : 4,
      spec.id === 'toz34' ? 0.30 : 0.19,
      spec.id === 'toz34' ? 1.45 : 0.95,
      0xcfcac0,
      spec.id === 'toz34' ? 0.42 : 0.28,
      spec.id === 'toz34' ? 1.9 : 1.35,
      spec.id === 'toz34' ? 3.8 : 2.75,
      0.28,
    );
    this.built.atmosphere.spawnGritBurst(
      muzzleWorld.clone().addScaledVector(barrelDir, 0.12),
      barrelDir,
      spec.id === 'toz34' ? 16 : 6,
      spec.id === 'toz34' ? 2.4 : 1.5,
      0.85,
      0.45,
      1.25,
    );

    // Punchy elastic rubber recoil kick on the hands (oscillates back onto the crosshair!)
    const recScale = spec.id === 'toz34' ? 1.95 : spec.id === 'ak74m' ? 1.15 : 0.85;
    const adsRec = this.isAiming ? 0.62 : 1.0;
    this.handLagVelZ += 0.68 * recScale * adsRec;
    this.handLagVelY += 0.24 * recScale * adsRec;
    this.handLagVelX += (Math.random() - 0.5) * 0.26 * recScale * adsRec;
    this.freeAimPitchVel += 1.55 * recScale * adsRec;
    this.freeAimYawVel += (Math.random() - 0.5) * 1.15 * recScale * adsRec;
    this.handRollVel += (Math.random() - 0.5) * 2.2 * recScale * adsRec;

    const propMeshes = this.physics.props.map((p) => p.mesh);
    const rangeTargets = this.built.shootableWalls;
    let anyRangeHit = false;
    let anyMetal = false;
    let anyGong = false;
    let anyPaper = false;
    const nowSec = performance.now() / 1000;

    for (let p = 0; p < spec.pellets; p++) {
      const sx = (Math.random() - 0.5) * 2 * spread;
      const sy = (Math.random() - 0.5) * 2 * spread;
      this.shotRaycaster.setFromCamera(new THREE.Vector2(sx, sy), this.camera);
      this.shotRaycaster.far = 48;

      const wallHits = this.shotRaycaster.intersectObjects(rangeTargets, false);
      const propHits = this.shotRaycaster.intersectObjects(propMeshes, true);

      const bestWall = wallHits[0];
      const bestProp = propHits[0];
      const hitPropCloser = Boolean(bestProp && (!bestWall || bestProp.distance < bestWall.distance));

      let endPoint = this.shotRaycaster.ray.origin
        .clone()
        .addScaledVector(this.shotRaycaster.ray.direction, 36);

      if (hitPropCloser && bestProp) {
        endPoint.copy(bestProp.point);
        let obj: THREE.Object3D | null = bestProp.object;
        let matched: DynamicProp | undefined;
        while (obj && !matched) {
          matched = this.physics.props.find((pr) => pr.mesh === obj);
          obj = obj.parent;
        }
        if (matched) {
          this.physics.applyBulletImpulse(
            matched,
            bestProp.point,
            this.shotRaycaster.ray.direction,
            spec.impulse,
          );
          if (matched.sound === 'metal') anyMetal = true;
          this.audio.playImpact(matched.sound, 4.2);
          const oppDir = this.shotRaycaster.ray.direction.clone().negate();
          this.spawnSparks(bestProp.point, matched.sound === 'metal' ? 0xffcb66 : 0xb8a98a, 5);
          this.built.atmosphere.spawnDustBurst(
            bestProp.point,
            oppDir,
            matched.sound === 'metal' ? 4 : 6,
            0.22,
            0.95,
            matched.sound === 'metal' ? 0xd6cfc2 : 0xc6b497,
            0.34,
            1.1,
            2.45,
            0.2,
          );
          this.built.atmosphere.spawnGritBurst(bestProp.point, oppDir, 12, 2.1, 2.6, 0.55, 1.45);
        }
      } else if (bestWall) {
        endPoint.copy(bestWall.point);
        const meta = this.built.shootingRange.targetMetaByMesh.get(bestWall.object);
        const hitNormal = bestWall.face
          ? bestWall.face.normal.clone().transformDirection(bestWall.object.matrixWorld)
          : this.shotRaycaster.ray.direction.clone().negate();
        if (meta) {
          anyRangeHit = true;
          const res = this.built.shootingRange.registerHit(meta, bestWall.point, undefined, nowSec);
          this.rangeScore += res.points;
          this.lastHitLabel = res.label;
          if (res.isMetal) {
            anyMetal = true;
            if (res.isGong) anyGong = true;
            this.spawnSparks(bestWall.point, 0xffd27a, 7);
            this.built.atmosphere.spawnDustBurst(bestWall.point, hitNormal, 4, 0.18, 0.85, 0xd8d1c4, 0.28, 0.75, 1.7, 0.22);
            this.built.atmosphere.spawnGritBurst(bestWall.point, hitNormal, 10, 2.2, 2.8, 0.4, 1.0);
          } else {
            anyPaper = true;
            this.spawnSparks(bestWall.point, 0xd8cdb4, 3);
            this.built.atmosphere.spawnDustBurst(bestWall.point, hitNormal, 5, 0.20, 0.78, 0xd9cdb5, 0.30, 0.9, 2.1, 0.16);
            this.built.atmosphere.spawnGritBurst(bestWall.point, hitNormal, 9, 1.65, 2.2, 0.5, 1.25);
          }
        } else {
          // Stamp concrete/brick bullet decal + punchy lingering plaster dust plume & debris flecks
          this.spawnSparks(bestWall.point, 0xd1b88a, 5);
          this.built.atmosphere.spawnDustBurst(bestWall.point, hitNormal, 8, 0.26, 1.15, 0xd0c9bc, 0.40, 1.6, 3.2, 0.14);
          this.built.atmosphere.spawnGritBurst(bestWall.point, hitNormal, 16, 2.35, 3.1, 0.6, 1.75);
          if (bestWall.face) {
            const decal = new THREE.Mesh(this.decalGeo, this.decalMat);
            decal.position.copy(bestWall.point).addScaledVector(hitNormal, 0.008);
            decal.lookAt(decal.position.clone().add(hitNormal));
            this.scene.add(decal);
            this.worldDecals.push(decal);
            if (this.worldDecals.length > 60) {
              this.scene.remove(this.worldDecals.shift()!);
            }
          }
        }
      }

      // Fast golden tracer line
      const tGeo = new THREE.BufferGeometry().setFromPoints([muzzleWorld, endPoint]);
      const tMat = new THREE.LineBasicMaterial({
        color: 0xffdd88,
        transparent: true,
        opacity: 0.72,
      });
      const line = new THREE.Line(tGeo, tMat);
      this.scene.add(line);
      this.activeTracers.push({ line, life: 0.075, maxLife: 0.075 });
    }

    if (anyRangeHit) {
      this.rangeHits += 1;
      this.callbacks.onHitMarker?.(anyMetal);
      this.syncRangeScoreboard();
    }
    if (anyMetal) {
      this.audio.playSteelHit(anyGong);
    } else if (anyPaper) {
      this.audio.playPaperHit();
    }
  }

  private spawnSparks(pos: THREE.Vector3, colorHex: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.copy(pos);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 4.5,
        1.2 + Math.random() * 2.8,
        (Math.random() - 0.5) * 4.5,
      );
      this.scene.add(m);
      this.activeSparks.push({ mesh: m, vel, life: 0.24 + Math.random() * 0.18 });
    }
  }

  private updateWeaponsAndFx(dt: number): void {
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    const hSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const isSprinting =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !this.crouching && hSpeed > 3.6;

    // Adrenaline / Stress dynamics & organic breathing cycle
    if (isSprinting) {
      this.stress = Math.min(1, this.stress + dt * 0.13);
    } else {
      const decay = hSpeed < 0.3 ? 0.115 : 0.068;
      this.stress = Math.max(0, this.stress - dt * decay);
    }
    this.breathPhase += dt * (1.85 + this.stress * 2.8);

    // Subtle heartbeat foley when adrenaline is elevated
    if (this.stress > 0.52) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        const intensity = Math.min(1, (this.stress - 0.52) / 0.48);
        this.audio.playHeartbeat(intensity);
        this.heartbeatTimer = THREE.MathUtils.lerp(0.92, 0.46, intensity);
      }
    } else {
      this.heartbeatTimer = 0.25;
    }

    // Handle full-auto firing while mouse button is held
    if (
      this.isFiring &&
      this.pointerLocked &&
      this.equippedWeapon &&
      !this.reloading &&
      this.fireModeByWeapon[this.equippedWeapon] === 'auto' &&
      this.fireCooldown <= 0
    ) {
      this.tryFireShot();
    }

    // Smooth camera recoil application & recovery
    if (Math.abs(this.camRecoilPitch) > 0.0001 || Math.abs(this.camRecoilYaw) > 0.0001) {
      const pStep = this.camRecoilPitch * Math.min(1, dt * 18);
      const yStep = this.camRecoilYaw * Math.min(1, dt * 18);
      this.pitch = THREE.MathUtils.clamp(this.pitch + pStep, -1.32, 1.32);
      this.yaw += yStep;
      this.camRecoilPitch -= pStep;
      this.camRecoilYaw -= yStep;
    }

    // Close-wall barrel tuck raycast so weapon never clips into concrete walls
    let targetWallTuck = 0;
    if (this.equippedWeapon) {
      this.wallRaycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
      this.wallRaycaster.far = 0.85;
      const wHits = this.wallRaycaster.intersectObjects(this.built.shootableWalls, false);
      if (wHits[0]) {
        targetWallTuck = THREE.MathUtils.clamp((0.85 - wHits[0].distance) / 0.5, 0, 1);
      }
    }
    this.wallTuck = THREE.MathUtils.damp(this.wallTuck, targetWallTuck, 12, dt);
    this.sprintTuck = THREE.MathUtils.damp(
      this.sprintTuck,
      isSprinting && !this.isAiming && !this.reloading ? 1 : 0,
      9,
      dt,
    );

    // Weapon viewmodel transform + multi-phase calm/stressed reload animation
    if (this.equippedWeapon) {
      const wid = this.equippedWeapon;
      const spec = WEAPON_SPECS[wid];
      const view = this.weaponViews[wid];

      this.adsBlend = THREE.MathUtils.damp(
        this.adsBlend,
        this.isAiming && !this.reloading && this.wallTuck < 0.35 ? 1 : 0,
        14,
        dt,
      );
      this.recoilKickZ = THREE.MathUtils.damp(this.recoilKickZ, 0, 16, dt);
      this.recoilRotX = THREE.MathUtils.damp(this.recoilRotX, 0, 15, dt);
      this.boltKick = THREE.MathUtils.damp(this.boltKick, 0, 22, dt);
      this.swayX = THREE.MathUtils.damp(this.swayX, 0, 5.2, dt);
      this.swayY = THREE.MathUtils.damp(this.swayY, 0, 5.2, dt);

      // Under-damped elastic "rubber" spring-damper pulling weapon & hands smoothly back to crosshair!
      const strafeAxis =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      const adsScale = 1 - this.adsBlend * 0.68;
      const targetLagX = -strafeAxis * 0.022 * adsScale;
      const targetLagY = THREE.MathUtils.clamp(-this.playerVel.y * 0.008, -0.04, 0.032) * adsScale;
      const targetLagZ = 0;
      const targetHandRoll = -strafeAxis * 0.078 * adsScale;

      // Sub-step spring integration (safe even at lower frame rates) for silky rubbery bounce & settle
      const kPos = this.isAiming ? 120 : 52;
      const dPos = this.isAiming ? 13.5 : 6.8;
      const kRot = this.isAiming ? 135 : 58;
      const dRot = this.isAiming ? 14.5 : 7.2;
      const kZ = this.isAiming ? 145 : 78;
      const dZ = this.isAiming ? 15.0 : 8.5;
      const subDt = Math.min(dt, 0.033);

      this.handLagVelX += ((targetLagX - this.handLagX) * kPos - this.handLagVelX * dPos) * subDt;
      this.handLagVelY += ((targetLagY - this.handLagY) * kPos - this.handLagVelY * dPos) * subDt;
      this.handLagVelZ += ((targetLagZ - this.handLagZ) * kZ - this.handLagVelZ * dZ) * subDt;
      this.freeAimYawVel += ((0 - this.freeAimYaw) * kRot - this.freeAimYawVel * dRot) * subDt;
      this.freeAimPitchVel += ((0 - this.freeAimPitch) * kRot - this.freeAimPitchVel * dRot) * subDt;
      this.handRollVel += ((targetHandRoll - this.handRoll) * (kRot * 0.85) - this.handRollVel * (dRot * 0.9)) * subDt;

      this.handLagX = THREE.MathUtils.clamp(this.handLagX + this.handLagVelX * subDt, -0.075, 0.075);
      this.handLagY = THREE.MathUtils.clamp(this.handLagY + this.handLagVelY * subDt, -0.055, 0.055);
      this.handLagZ = THREE.MathUtils.clamp(this.handLagZ + this.handLagVelZ * subDt, -0.045, 0.11);
      this.freeAimYaw = THREE.MathUtils.clamp(this.freeAimYaw + this.freeAimYawVel * subDt, -0.145, 0.145);
      this.freeAimPitch = THREE.MathUtils.clamp(this.freeAimPitch + this.freeAimPitchVel * subDt, -0.11, 0.11);
      this.handRoll = THREE.MathUtils.clamp(this.handRoll + this.handRollVel * subDt, -0.22, 0.22);

      let reloadPosX = 0;
      let reloadPosY = 0;
      let reloadPosZ = 0;
      let reloadRotX = 0;
      let reloadRotY = 0;
      let reloadRotZ = 0;
      let boltOverride = 0;
      let dipBody = 0;

      if (this.reloading) {
        this.reloadElapsed += dt;
        const u = Math.min(1, this.reloadElapsed / Math.max(0.01, this.reloadTotal));
        const v = this.reloadVariant;
        const isStressed = this.reloadState === 'stressed';
        const jitter = isStressed ? Math.sin(this.reloadElapsed * 38) * 0.0055 * (0.5 + this.stress * 0.5) : 0;

        dipBody = bellCurve(0.0, 0.25, 0.96, u);

        if (wid === 'toz34') {
          // Break-open double barrel TOZ-34 choreography
          const openAmt = bellCurve(0.06, 0.22, 0.86, u) * (v === 'panic_slap' ? 1.15 : 1.0);
          reloadPosX = -0.055 * openAmt + jitter;
          reloadPosY = -0.065 * openAmt;
          reloadPosZ = 0.04 * openAmt;
          reloadRotX = -0.22 * openAmt;
          reloadRotZ = 0.36 * openAmt;

          if (view.barrelHinge) {
            view.barrelHinge.rotation.x = -0.78 * bellCurve(0.12, 0.26, 0.82, u);
          }
          if (view.breechShells) {
            // Eject old shells, fumble slightly if stressed, slide fresh shells in
            if (u >= 0.2 && u < 0.56) {
              const slideOut = smoothRange(0.2, 0.34, u);
              view.breechShells.position.z = -0.02 + slideOut * 0.14;
              view.breechShells.visible = u < 0.36;
            } else if (u >= 0.56 && u < 0.78) {
              view.breechShells.visible = true;
              const missBump =
                v === 'magwell_miss' || v === 'slippery_grip'
                  ? Math.sin((u - 0.56) * 28) * 0.025 * bellCurve(0.56, 0.65, 0.74, u)
                  : 0;
              const slideIn = smoothRange(0.58, 0.74, u);
              view.breechShells.position.z = 0.11 * (1 - slideIn) - 0.02 + missBump;
            } else {
              view.breechShells.visible = true;
              view.breechShells.position.z = -0.02;
            }
          }

          // Left hand drops to chest rig pouch, brings shells to breech, then snaps forend closed
          const reachPouch = bellCurve(0.22, 0.4, 0.58, u);
          const loadBreech = bellCurve(0.46, 0.66, 0.84, u);
          view.leftHand.position.set(
            view.leftHandRestPos.x - 0.08 * reachPouch + 0.015 * loadBreech + jitter,
            view.leftHandRestPos.y - 0.24 * reachPouch + 0.06 * loadBreech,
            view.leftHandRestPos.z + 0.22 * reachPouch + 0.18 * loadBreech,
          );
          view.leftHand.rotation.set(
            view.leftHandRestRot.x - 0.5 * reachPouch + 0.2 * loadBreech,
            view.leftHandRestRot.y,
            view.leftHandRestRot.z + 0.3 * loadBreech,
          );

          // Synchronized TOZ-34 foley cues
          if (u >= 0.14 && !this.reloadCues.magOut) {
            this.reloadCues.magOut = true;
            this.audio.playReloadEvent('breech_open');
          }
          if (u >= 0.28 && !this.reloadCues.pouch) {
            this.reloadCues.pouch = true;
            this.audio.playReloadEvent('shell_drop');
          }
          if ((v === 'magwell_miss' || v === 'slippery_grip') && u >= 0.6 && !this.reloadCues.fumble) {
            this.reloadCues.fumble = true;
            this.audio.playReloadEvent('fumble_scrape');
          }
          if (u >= 0.72 && !this.reloadCues.magIn) {
            this.reloadCues.magIn = true;
            this.audio.playReloadEvent('mag_in');
          }
          if (u >= 0.8 && !this.reloadCues.ammoRefilled) {
            this.reloadCues.ammoRefilled = true;
            this.ammoByWeapon[wid] = spec.magSize;
          }
          if (u >= 0.84 && !this.reloadCues.rackRelease) {
            this.reloadCues.rackRelease = true;
            this.audio.playReloadEvent('breech_close');
            reloadRotX += 0.08;
          }
        } else {
          // Magazine-fed choreography (AK-74M & PM Makarov)
          const cantWave = bellCurve(0.0, 0.18, 0.94, u);
          const isAK = wid === 'ak74m';
          const rushMul = v === 'panic_slap' ? 1.28 : isStressed ? 1.15 : 1.0;

          reloadPosX = -0.045 * cantWave + jitter;
          reloadPosY = -0.085 * cantWave;
          reloadPosZ = 0.03 * cantWave;
          reloadRotX = -0.26 * cantWave * rushMul;
          reloadRotY = 0.18 * cantWave;
          reloadRotZ = (isAK ? 0.52 : 0.44) * cantWave;

          // Bolt / slide rack timing (single clean rack OR stressed double short-stroke rack!)
          if (v === 'short_stroke') {
            boltOverride =
              bellCurve(0.74, 0.78, 0.82, u) * 0.62 + bellCurve(0.86, 0.91, 0.95, u) * 1.0;
          } else {
            boltOverride = bellCurve(0.76, 0.82, 0.89, u) * 1.0;
          }

          // Magazine detach / pouch / optional fumble / rock-and-lock insert
          if (view.magazine) {
            const outP = smoothRange(0.12, 0.28, u);
            if (u < 0.12) {
              view.magazine.visible = true;
              view.magazine.position.copy(view.magRestPos);
              view.magazine.rotation.copy(view.magRestRot);
            } else if (u < 0.36) {
              view.magazine.visible = true;
              view.magazine.position.set(
                view.magRestPos.x - 0.04 * outP,
                view.magRestPos.y - 0.32 * outP,
                view.magRestPos.z + (isAK ? -0.08 * outP : 0.04 * outP),
              );
              view.magazine.rotation.set(
                view.magRestRot.x - (isAK ? 0.55 : 0.15) * outP,
                view.magRestRot.y,
                view.magRestRot.z + 0.18 * outP,
              );
            } else if (u < 0.46) {
              view.magazine.visible = false;
            } else if (u < 0.72) {
              view.magazine.visible = true;
              let missX = 0;
              let missY = 0;
              let missRotZ = 0;
              if (v === 'magwell_miss') {
                const miss = bellCurve(0.56, 0.62, 0.68, u);
                missX = 0.038 * miss;
                missY = -0.025 * miss;
                missRotZ = -0.28 * miss;
              } else if (v === 'slippery_grip') {
                const slip = bellCurve(0.54, 0.6, 0.67, u);
                missY = -0.055 * slip;
                missX = -0.018 * slip;
              }
              const seat = smoothRange(0.46, v === 'magwell_miss' || v === 'slippery_grip' ? 0.7 : 0.62, u);
              view.magazine.position.set(
                view.magRestPos.x - 0.05 * (1 - seat) + missX + jitter,
                view.magRestPos.y - 0.3 * (1 - seat) + missY,
                view.magRestPos.z - (isAK ? 0.06 * (1 - seat) : 0),
              );
              view.magazine.rotation.set(
                view.magRestRot.x - (isAK ? 0.42 * (1 - seat) : 0),
                view.magRestRot.y,
                view.magRestRot.z + missRotZ,
              );
            } else {
              view.magazine.visible = true;
              view.magazine.position.copy(view.magRestPos);
              view.magazine.rotation.copy(view.magRestRot);
            }
          }

          // Left hand dynamically travels: magwell -> chest rig pouch -> magwell -> charging handle / slide
          const grabMag = bellCurve(0.06, 0.22, 0.34, u);
          const pouchReach = bellCurve(0.28, 0.42, 0.56, u);
          const seatMag = bellCurve(0.48, 0.62, 0.74, u);
          const rackReach =
            v === 'short_stroke'
              ? bellCurve(0.7, 0.78, 0.85, u) + bellCurve(0.84, 0.91, 0.98, u)
              : bellCurve(0.72, 0.82, 0.94, u);

          const magLocalX = view.magRestPos.x - 0.02;
          const magLocalY = view.magRestPos.y - 0.06;
          const magLocalZ = view.magRestPos.z + 0.02;
          const rackLocalX = isAK ? 0.055 : 0.015;
          const rackLocalY = isAK ? 0.08 : 0.095;
          const rackLocalZ = isAK ? -0.02 : 0.04;

          let lhX = view.leftHandRestPos.x;
          let lhY = view.leftHandRestPos.y;
          let lhZ = view.leftHandRestPos.z;
          let lhRotX = view.leftHandRestRot.x;
          let lhRotZ = view.leftHandRestRot.z;

          if (grabMag > 0) {
            lhX = THREE.MathUtils.lerp(lhX, magLocalX, grabMag);
            lhY = THREE.MathUtils.lerp(lhY, magLocalY - 0.05, grabMag);
            lhZ = THREE.MathUtils.lerp(lhZ, magLocalZ, grabMag);
          }
          if (pouchReach > 0) {
            lhX = THREE.MathUtils.lerp(lhX, -0.14, pouchReach);
            lhY = THREE.MathUtils.lerp(lhY, -0.28, pouchReach);
            lhZ = THREE.MathUtils.lerp(lhZ, 0.14, pouchReach);
            lhRotX -= 0.55 * pouchReach;
          }
          if (seatMag > 0) {
            const fumbleDip =
              v === 'magwell_miss' || v === 'slippery_grip'
                ? bellCurve(0.55, 0.62, 0.69, u) * -0.045
                : 0;
            lhX = THREE.MathUtils.lerp(lhX, magLocalX + jitter, seatMag);
            lhY = THREE.MathUtils.lerp(lhY, magLocalY + fumbleDip, seatMag);
            lhZ = THREE.MathUtils.lerp(lhZ, magLocalZ, seatMag);
          }
          if (rackReach > 0) {
            lhX = THREE.MathUtils.lerp(lhX, rackLocalX + jitter, Math.min(1, rackReach));
            lhY = THREE.MathUtils.lerp(lhY, rackLocalY, Math.min(1, rackReach));
            lhZ = THREE.MathUtils.lerp(lhZ, rackLocalZ + boltOverride * 0.05, Math.min(1, rackReach));
            lhRotZ += 0.35 * Math.min(1, rackReach);
          }
          view.leftHand.position.set(lhX, lhY, lhZ);
          view.leftHand.rotation.set(lhRotX, view.leftHandRestRot.y, lhRotZ);

          // Synchronized magazine-fed audio foley cues
          if (u >= 0.14 && !this.reloadCues.magOut) {
            this.reloadCues.magOut = true;
            this.audio.playReloadEvent('mag_out');
          }
          if (u >= 0.34 && !this.reloadCues.pouch) {
            this.reloadCues.pouch = true;
            this.audio.playReloadEvent('pouch_rustle');
          }
          if ((v === 'magwell_miss' || v === 'slippery_grip') && u >= 0.56 && !this.reloadCues.fumble) {
            this.reloadCues.fumble = true;
            this.audio.playReloadEvent('fumble_scrape');
          }
          const seatTime = v === 'magwell_miss' || v === 'slippery_grip' ? 0.68 : 0.61;
          if (u >= seatTime && !this.reloadCues.magIn) {
            this.reloadCues.magIn = true;
            this.audio.playReloadEvent('mag_in');
            reloadPosY += 0.016; // tactile slap bump!
          }
          if (u >= seatTime + 0.02 && !this.reloadCues.ammoRefilled) {
            this.reloadCues.ammoRefilled = true;
            this.ammoByWeapon[wid] = spec.magSize;
          }
          if (v === 'short_stroke') {
            if (u >= 0.74 && !this.reloadCues.rackPull) {
              this.reloadCues.rackPull = true;
              this.audio.playReloadEvent('fumble_scrape');
            }
            if (u >= 0.81 && !this.reloadCues.rackRelease) {
              this.reloadCues.rackRelease = true;
              this.audio.playReloadEvent('rack_pull');
            }
            if (u >= 0.87 && !this.reloadCues.rack2Pull) {
              this.reloadCues.rack2Pull = true;
              this.audio.playReloadEvent('rack_pull');
            }
            if (u >= 0.93 && !this.reloadCues.rack2Release) {
              this.reloadCues.rack2Release = true;
              this.audio.playReloadEvent('rack_release');
            }
          } else {
            if (u >= 0.76 && !this.reloadCues.rackPull) {
              this.reloadCues.rackPull = true;
              this.audio.playReloadEvent('rack_pull');
            }
            if (u >= 0.85 && !this.reloadCues.rackRelease) {
              this.reloadCues.rackRelease = true;
              this.audio.playReloadEvent('rack_release');
            }
          }
        }

        if (u >= 1) {
          this.reloading = false;
          this.reloadState = null;
          this.ammoByWeapon[wid] = spec.magSize;
          this.resetWeaponParts(wid);
        }
      }

      this.reloadDipForBody = THREE.MathUtils.damp(this.reloadDipForBody, dipBody, 12, dt);

      // Base hip/ADS placement + organic breathing + stress tremor + sprint & close-wall tuck
      const tPosX = THREE.MathUtils.lerp(spec.hipPos[0], spec.adsPos[0], this.adsBlend);
      const tPosY = THREE.MathUtils.lerp(spec.hipPos[1], spec.adsPos[1], this.adsBlend);
      const tPosZ = THREE.MathUtils.lerp(spec.hipPos[2], spec.adsPos[2], this.adsBlend);

      const bobScale = (1 - this.adsBlend * 0.74) * Math.min(1, hSpeed / 3.8);
      const bobX = Math.cos(this.headBobPhase * 0.5) * 0.0085 * bobScale;
      const bobY = Math.sin(this.headBobPhase) * 0.0072 * bobScale;

      const breathSwayScale = (1 - this.adsBlend * 0.62) * (0.4 + this.stress * 0.95);
      const breathX = Math.cos(this.breathPhase * 0.5) * 0.0028 * breathSwayScale;
      const breathY = Math.sin(this.breathPhase) * 0.0042 * breathSwayScale;
      const tremor =
        this.stress > 0.35 ? Math.sin(this.breathPhase * 11.7) * 0.0018 * (this.stress - 0.35) : 0;

      // Sprint weapon tuck across chest
      const spX = -0.1 * this.sprintTuck;
      const spY = -0.055 * this.sprintTuck;
      const spZ = 0.03 * this.sprintTuck;
      const spRotY = 0.58 * this.sprintTuck;
      const spRotX = -0.22 * this.sprintTuck;
      const spRotZ = -0.18 * this.sprintTuck;

      // Close-wall barrel tuck (pulls back & tilts muzzle up/inward so concrete never clips!)
      const wtX = -0.04 * this.wallTuck;
      const wtY = -0.04 * this.wallTuck;
      const wtZ = 0.16 * this.wallTuck;
      const wtRotX = 0.68 * this.wallTuck;
      const wtRotZ = 0.25 * this.wallTuck;

      const adsFreeScale = 1 - this.adsBlend * 0.72;
      this.weaponRoot.position.set(
        tPosX + bobX * 1.4 + breathX * 1.3 + tremor + this.handLagX * adsFreeScale + reloadPosX + spX + wtX,
        tPosY + bobY * 1.45 + breathY * 1.3 + this.handLagY * adsFreeScale + reloadPosY + spY + wtY,
        tPosZ + this.recoilKickZ + this.handLagZ + reloadPosZ + spZ + wtZ,
      );
      this.weaponRoot.rotation.set(
        this.recoilRotX + this.freeAimPitch * (1 - this.adsBlend * 0.58) + this.handLagY * 1.15 * adsFreeScale + reloadRotX + spRotX + wtRotX,
        this.freeAimYaw * (1 - this.adsBlend * 0.58) + this.handLagX * 0.95 * adsFreeScale + reloadRotY + spRotY,
        reloadRotZ + this.handRoll * adsFreeScale - this.freeAimYaw * 0.35 * adsFreeScale + spRotZ + wtRotZ,
      );

      // Flashlight subtly lags on the same elastic rubber follow and settles cleanly back onto center
      const fLagX = this.freeAimYaw * 0.42;
      const fLagY = this.freeAimPitch * 0.42;
      this.flashlightTarget.position.set(-Math.sin(fLagX) * 5, -0.04 + Math.sin(fLagY) * 5, -5);
      this.built.atmosphere.flashlightCone.rotation.set(fLagY * 0.85, fLagX * 0.85, 0);

      // Post-shot lingering smoking barrel wisp trail!
      if (this.barrelSmokeTimer > 0) {
        this.barrelSmokeTimer -= dt;
        this.barrelSmokeTick -= dt;
        if (this.barrelSmokeTick <= 0) {
          this.barrelSmokeTick = 0.085 + Math.random() * 0.06;
          const mPos = new THREE.Vector3();
          view.muzzlePoint.getWorldPosition(mPos);
          const fadeK = THREE.MathUtils.clamp(this.barrelSmokeTimer / 1.4, 0.25, 1.0);
          this.built.atmosphere.spawnDustBurst(
            mPos,
            new THREE.Vector3(0, 1, 0),
            1,
            0.09 + Math.random() * 0.05,
            0.22,
            0xd0ccc2,
            0.2 * fadeK,
            0.9,
            1.8,
            0.34,
          );
        }
      }

      if (view.slideOrBolt) {
        const kick = Math.max(this.boltKick, boltOverride);
        view.slideOrBolt.position.z = kick * (spec.id === 'ak74m' ? 0.068 : 0.036);
      }
    } else {
      this.reloadDipForBody = THREE.MathUtils.damp(this.reloadDipForBody, 0, 12, dt);
      this.flashlightTarget.position.set(0, -0.04, -5);
      this.built.atmosphere.flashlightCone.rotation.set(0, 0, 0);
    }

    // Muzzle flash timer
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlash.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Tracers fade
    for (let i = this.activeTracers.length - 1; i >= 0; i--) {
      const tr = this.activeTracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.activeTracers.splice(i, 1);
      } else {
        (tr.line.material as THREE.LineBasicMaterial).opacity = (tr.life / tr.maxLife) * 0.75;
      }
    }

    // Sparks ballistic arc
    for (let i = this.activeSparks.length - 1; i >= 0; i--) {
      const sp = this.activeSparks[i];
      sp.life -= dt;
      sp.vel.y -= 11.5 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.activeSparks.splice(i, 1);
      }
    }

    // Ejected shell casings bouncing off concrete floor
    for (let i = this.activeShells.length - 1; i >= 0; i--) {
      const sh = this.activeShells[i];
      sh.life -= dt;
      sh.vel.y -= 9.8 * dt;
      sh.mesh.position.addScaledVector(sh.vel, dt);
      sh.mesh.rotation.x += sh.rotVel.x * dt;
      sh.mesh.rotation.y += sh.rotVel.y * dt;
      sh.mesh.rotation.z += sh.rotVel.z * dt;
      if (sh.mesh.position.y < 0.014) {
        sh.mesh.position.y = 0.014;
        sh.vel.y = Math.abs(sh.vel.y) * 0.36;
        sh.vel.x *= 0.6;
        sh.vel.z *= 0.6;
        sh.rotVel.multiplyScalar(0.5);
      }
      if (sh.life <= 0) {
        this.scene.remove(sh.mesh);
        (sh.mesh.material as THREE.Material).dispose();
        this.activeShells.splice(i, 1);
      }
    }
  }

  private throwHeldProp(): void {
    if (!this.heldProp) return;
    this.camera.getWorldDirection(_camDir);
    this.physics.throwProp(this.heldProp, _camDir);
    this.heldProp = null;
    this.audio.playClick();
    this.updateInteractRaycast();
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('resize', this.onResize);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('resize', this.onResize);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private updatePlayer(dt: number): void {
    const targetEye = this.crouching ? 1.1 : 1.68;
    const isSprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !this.crouching;
    const moveSpeed = this.crouching ? 2.4 : isSprinting ? 5.6 : 3.7;

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.crossVectors(_forward, _up).normalize();
    _moveDir.set(0, 0, 0);

    if (!this.inputBlocked) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) _moveDir.add(_forward);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) _moveDir.sub(_forward);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) _moveDir.add(_right);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) _moveDir.sub(_right);
    }

    if (_moveDir.lengthSq() > 0) _moveDir.normalize();

    // Realistic acceleration & damping inertia
    const accel = this.onGround ? 14 : 4;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, _moveDir.x * moveSpeed, accel, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, _moveDir.z * moveSpeed, accel, dt);

    // Gravity
    this.playerVel.y -= 14.5 * dt;
    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;
    this.playerPos.y += this.playerVel.y * dt;

    if (this.playerPos.y <= targetEye) {
      if (!this.onGround && this.playerVel.y < -2.2) {
        this.audio.playJumpLand(Math.abs(this.playerVel.y) * 0.25);
        const landP = new THREE.Vector3(this.playerPos.x, 0.09, this.playerPos.z);
        this.built.atmosphere.spawnDustBurst(landP, new THREE.Vector3(0, 1, 0), 9, 0.26, 1.05, 0xc9c0b0, 0.34, 1.0, 2.25, 0.14);
        this.built.atmosphere.spawnGritBurst(landP, new THREE.Vector3(0, 1, 0), 22, 1.65, 2.4, 0.7, 1.8);
      }
      this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, targetEye, 14, dt);
      this.playerVel.y = Math.max(0, this.playerVel.y);
      this.onGround = true;
    }

    this.physics.resolvePlayerPosition(this.playerPos, 0.38, targetEye, this.playerVel);

    // Head bob & synced footsteps (+ real boot-level kicked-up dust puffs & glittering grit motes!)
    const hSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.onGround && hSpeed > 0.35) {
      const cadence = isSprinting ? 12.2 : this.crouching ? 6.0 : 8.4;
      this.headBobPhase += dt * cadence;
      const sinVal = Math.sin(this.headBobPhase);
      if (sinVal > 0 && this.lastFootstepSign <= 0) {
        this.audio.playFootstep(isSprinting, this.crouching);
        this.footSide *= -1;
        const stepPos = new THREE.Vector3(
          this.playerPos.x + Math.cos(this.yaw) * this.footSide * 0.16,
          0.08,
          this.playerPos.z - Math.sin(this.yaw) * this.footSide * 0.16,
        );
        const kickStrength = isSprinting ? 1.0 : this.crouching ? 0.35 : 0.65;
        this.built.atmosphere.spawnDustBurst(
          stepPos,
          new THREE.Vector3(0, 1, 0),
          isSprinting ? 4 : this.crouching ? 1 : 2,
          0.13 + kickStrength * 0.08,
          0.35 + kickStrength * 0.45,
          0xc8bfa9,
          0.16 + kickStrength * 0.14,
          0.75,
          1.75,
          0.11,
        );
        this.built.atmosphere.spawnGritBurst(
          stepPos,
          new THREE.Vector3(0, 1, 0),
          isSprinting ? 12 : this.crouching ? 3 : 6,
          0.55 + kickStrength * 0.8,
          1.55,
          0.65,
          1.75,
        );
      }
      this.lastFootstepSign = sinVal;
    } else {
      this.headBobPhase = 0;
      this.lastFootstepSign = 0;
    }
  }

  private updateCameraTransform(dt: number): void {
    const hSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const bobAmp = this.onGround ? Math.min(1, hSpeed / 4.2) * (this.crouching ? 0.02 : 0.042) : 0;
    const bobY = Math.sin(this.headBobPhase) * bobAmp;
    const bobX = Math.cos(this.headBobPhase * 0.5) * bobAmp * 0.5;
    const breathCamPitch = Math.sin(this.breathPhase) * (0.0018 + this.stress * 0.0042);

    // Bodycam-style independent chest-camera roll + strafe bank + subtle breathing figure-8
    const yawVel = dt > 0 ? (this.yaw - this.prevYaw) / dt : 0;
    this.prevYaw = this.yaw;
    const strafeRoll =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft')
        ? 0.028
        : this.keys.has('KeyD') || this.keys.has('ArrowRight')
          ? -0.028
          : 0;
    const walkRoll = this.onGround ? Math.sin(this.headBobPhase * 0.5) * Math.min(1, hSpeed / 4.2) * 0.016 : 0;
    const breathRoll = Math.sin(this.breathPhase * 0.5) * (0.004 + this.stress * 0.008);
    const targetRoll = THREE.MathUtils.clamp(yawVel * 0.0125 + strafeRoll + walkRoll + breathRoll, -0.064, 0.064);
    this.camRoll = THREE.MathUtils.damp(this.camRoll, targetRoll, 7.5, Math.max(0.001, dt));

    this.camera.position.set(this.playerPos.x + bobX, this.playerPos.y + bobY, this.playerPos.z);
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch + breathCamPitch;
    this.camera.rotation.z = this.camRoll;

    // Slight dynamic sprint FOV widening + ADS zoom
    const sprintBoost = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && hSpeed > 3.8 && !this.isAiming ? 4.5 : 0;
    const adsZoom = this.isAiming && this.equippedWeapon ? -11 : 0;
    const targetFov = this.graphics.fov + sprintBoost + adsZoom;
    if (Math.abs(this.camera.fov - targetFov) > 0.05 && dt > 0) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 10, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateEnvironment(t: number, dt: number): void {
    const genLvl = this.levels.generator;
    const ventLvl = this.levels.ventilation;

    // Ceiling lamps brightness + authentic flicker when generator is Lv 1
    const genPower = genLvl === 1 ? 0.68 : genLvl === 2 ? 1.05 : 1.38;
    for (const lamp of this.built.lampLights) {
      let flicker = 1.0;
      if (genLvl === 1) {
        const wave = Math.sin(t * 7.5 + lamp.flickerSeed) * Math.sin(t * 23.0 + lamp.flickerSeed * 2);
        flicker = wave > 0.84 ? 0.42 : 0.94 + Math.sin(t * 3.1 + lamp.flickerSeed) * 0.06;
      } else if (genLvl === 2) {
        flicker = 0.98 + Math.sin(t * 4.5 + lamp.flickerSeed) * 0.025;
      }
      lamp.light.intensity = lamp.baseIntensity * genPower * flicker;
      lamp.bulbMat.emissiveIntensity = 1.6 * genPower * flicker;
    }

    // Spinning ventilation exhaust fan blades
    const fanSpeed = ventLvl === 1 ? 1.8 : ventLvl === 2 ? 5.2 : 9.4;
    for (const blade of this.built.fanBlades) {
      blade.rotation.z += dt * fanSpeed;
    }

    // Analog voltage meter needle trembling on generator breaker box
    const targetAngle = genLvl === 1 ? 0.7 : genLvl === 2 ? 0.0 : -0.6;
    this.built.meterNeedle.rotation.z = targetAngle + Math.sin(t * 9.0) * (genLvl === 1 ? 0.08 : 0.02);

    // Subtle vintage radio amber glow pulse
    this.built.radioLed.emissiveIntensity = 1.3 + Math.sin(t * 3.4) * 0.18;
    this.built.heaterGlow.emissiveIntensity = 1.9 + Math.sin(t * 6.2) * 0.25;

    // Update volumetric shafts, lamp cones, sparkling GPU-lit dust, wake airflow & smoke/grit pools
    const flashWorldPos = new THREE.Vector3();
    const flashWorldDir = new THREE.Vector3();
    this.flashlight.getWorldPosition(flashWorldPos);
    this.flashlightTarget.getWorldPosition(flashWorldDir);
    flashWorldDir.sub(flashWorldPos).normalize();
    const muzzleWorldPos = new THREE.Vector3();
    if (this.muzzleLight.intensity > 0.01) {
      this.muzzleLight.getWorldPosition(muzzleWorldPos);
    }
    this.built.atmosphere.update({
      time: t,
      dt,
      cameraPos: this.camera.position,
      playerPos: this.playerPos,
      playerVel: this.playerVel,
      flashPos: flashWorldPos,
      flashDir: flashWorldDir,
      flashOn: this.flashlightOn,
      muzzlePos: muzzleWorldPos,
      muzzleIntensity: Math.min(1.8, this.muzzleLight.intensity / 10),
      ventilationLevel: ventLvl,
      generatorLevel: genLvl,
      lampIntensities: this.built.lampLights.map((l) => l.light.intensity),
      dustEnabled: this.graphics.dustEnabled,
    });

    // Ambient bunker audio + shooting range animations
    const genDist = this.playerPos.distanceTo(this.built.stations.generator.focusPoint);
    this.audio.updateAmbience(dt, genLvl, ventLvl, genDist);
    this.built.shootingRange.update(dt, t, genLvl, this.levels.range ?? 1);
  }

  private updateInteractRaycast(): void {
    if (this.inputBlocked) {
      if (this.currentTarget !== null) {
        this.currentTarget = null;
        this.callbacks.onInteractTarget(null);
      }
      return;
    }

    if (this.heldProp) {
      const next: InteractTarget = {
        kind: 'prop',
        id: this.heldProp.id,
        label: this.heldProp.label,
        sublabel: 'E: elengedés · G / Klikk: dobás',
      };
      if (next.id !== this.currentTarget?.id || next.sublabel !== this.currentTarget?.sublabel) {
        this.currentTarget = next;
        this.callbacks.onInteractTarget(next);
      }
      return;
    }

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    this.raycaster.far = 4.2;

    // Check station proxies first
    const stationHits = this.raycaster.intersectObjects(this.built.interactables, false);
    const propMeshes = this.physics.props.map((p) => p.mesh);
    const propHits = this.raycaster.intersectObjects(propMeshes, true);

    const bestStation = stationHits[0];
    const bestProp = propHits[0];

    let next: InteractTarget | null = null;
    if (bestProp && (!bestStation || bestProp.distance < bestStation.distance)) {
      let obj: THREE.Object3D | null = bestProp.object;
      let matched: DynamicProp | undefined;
      while (obj && !matched) {
        matched = this.physics.props.find((p) => p.mesh === obj);
        obj = obj.parent;
      }
      if (matched) {
        next = {
          kind: 'prop',
          id: matched.id,
          label: matched.label,
          sublabel: 'E: felvétel (fizikai tárgy)',
        };
      }
    } else if (bestStation) {
      if (bestStation.object.userData.interactKind === 'range_control') {
        const action = bestStation.object.userData.action as 'cycle_dist' | 'reset_targets';
        next = {
          kind: 'range_control',
          id: `range_${action}`,
          action,
          label: action === 'cycle_dist' ? 'Távolság állítása (5 / 10 / 15 m)' : 'Céltáblák alaphelyzetbe',
          sublabel: action === 'cycle_dist' ? `Jelenlegi: ${this.built.shootingRange.getDistance()} m (gyorsgomb: T)` : 'Találatok és bukócélok törlése (Y)',
        };
      } else {
        const stationId = bestStation.object.userData.stationId as StationId;
        const def = STATIONS[stationId];
        next = {
          kind: stationId === 'security' ? 'raid_door' : 'station',
          id: stationId,
          stationId,
          label: def.name,
          sublabel: `${def.interactionHint} · Szint ${this.levels[stationId]}`,
        };
      }
    }

    if (next?.id !== this.currentTarget?.id || next?.sublabel !== this.currentTarget?.sublabel) {
      this.currentTarget = next;
      this.callbacks.onInteractTarget(next);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
    this.lastFrameTs = now;
    const elapsed = (now - this.startTs) / 1000;

    this.updatePlayer(dt);
    this.updateCameraTransform(dt);

    // Hold target positioned in front of FPS camera
    let targetPos: THREE.Vector3 | null = null;
    if (this.heldProp) {
      this.camera.getWorldDirection(_camDir);
      _holdTarget.copy(this.camera.position).addScaledVector(_camDir, 1.55);
      _holdTarget.y = Math.max(0.28, _holdTarget.y - 0.12);
      targetPos = _holdTarget;
    }

    const eyeH = this.crouching ? 1.1 : 1.68;
    const isSprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !this.crouching;
    this.physics.step(dt, this.playerPos, this.playerVel, eyeH, this.heldProp?.id ?? null, targetPos, this.camera.quaternion);
    this.updateWeaponsAndFx(dt);
    this.trueBody.update(
      dt,
      this.playerPos,
      eyeH,
      this.yaw,
      this.pitch,
      this.playerVel,
      this.headBobPhase,
      this.crouching,
      isSprinting,
      this.stress,
      this.breathPhase,
      this.reloadDipForBody,
    );
    this.updateEnvironment(elapsed, dt);

    this.raycastTimer += dt;
    if (this.raycastTimer >= 0.08) {
      this.raycastTimer = 0;
      this.updateInteractRaycast();
    }

    if (this.adaptPass) {
      this.adaptPass.dt = dt;
    } else if (this.graphics.eyeAdaptation ?? true) {
      // Lightweight fallback eye adaptation on software WebGL (directional brightness heuristic)
      this.camera.getWorldDirection(_camDir);
      const lookWestWin = Math.max(0, -_camDir.x) * 0.55;
      const rangeDark = this.playerPos.x > 11.5 ? -0.35 : 0;
      const targetMult = THREE.MathUtils.clamp(1.05 - lookWestWin * 0.55 - rangeDark * 0.85, 0.58, 1.65);
      const speed = targetMult < this.softAdaptExposureMult ? 3.2 : 1.0;
      this.softAdaptExposureMult = THREE.MathUtils.lerp(
        this.softAdaptExposureMult,
        targetMult,
        1 - Math.exp(-speed * dt),
      );
      this.renderer.toneMappingExposure = this.graphics.exposure * this.softAdaptExposureMult;
    } else {
      this.renderer.toneMappingExposure = this.graphics.exposure;
    }

    if (this.clarityPass) {
      this.clarityPass.uniforms.uTime.value = elapsed;
    }

    if (!this.isSoftwareGl && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Throttled telemetry update for Settings panel & subtle HUD
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    this.telemetryTimer += dt;
    if (this.telemetryTimer >= 0.16) {
      this.lastFps = Math.round(this.fpsFrames / Math.max(0.001, this.fpsAccum));
      this.lastFrameMs = (this.fpsAccum / Math.max(1, this.fpsFrames)) * 1000;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      this.telemetryTimer = 0;
      this.callbacks.onTelemetry({
        fps: this.lastFps,
        frameMs: this.lastFrameMs,
        rendererLabel: this.rendererLabel,
        isSoftwareGl: this.isSoftwareGl,
        propCount: this.physics.props.length,
        flashlightOn: this.flashlightOn,
        crouching: this.crouching,
        pointerLocked: this.pointerLocked,
        holdingPropLabel: this.heldProp?.label ?? null,
        playerZone: this.getCurrentZoneName(),
        weapon: this.getWeaponHudState(),
        rangeStats: {
          inRange: this.built.shootingRange.isInsideRange(this.playerPos),
          hits: this.rangeHits,
          shots: this.rangeShots,
          score: this.rangeScore,
          targetDistance: this.built.shootingRange.getDistance(),
          lastHitLabel: this.lastHitLabel,
        },
      });
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.unbindEvents();
    this.audio.dispose();
    this.physics.dispose();
    for (const id of WEAPON_ORDER) this.weaponViews[id].dispose();
    this.trueBody.dispose();
    this.sparkGeo.dispose();
    this.shellGeo.dispose();
    this.decalGeo.dispose();
    this.decalMat.dispose();
    this.built.dispose();
    this.textures.dispose();
    this.ssaoPass?.dispose();
    this.adaptPass?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
