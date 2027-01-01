import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { BunkerAudio } from './audio';
import { STATIONS } from './hideoutData';
import { BunkerPhysics, DynamicProp, GROUP_DEFAULT } from './physics';
import { HumanoidRagdoll } from './ragdoll';
import { FACTORY_SPAWNS } from './factoryData';
import type { BuiltFactoryMap } from './factoryMap';
import type { FactoryAIManager } from './factoryAI';
import type { BuiltUnrecordMap } from './unrecordMap';
import type { UnrecordAIManager } from './unrecordAI';
import { CoopAvatar } from './coopAvatar';
import type { CoopClient, CoopPlayerState, CoopShotEvent } from './coopClient';
import { buildHideoutScene, BuiltHideout } from './sceneBuilder';
import { createTextureLibrary, TextureLibrary } from './textures';
import { applyUnifiedSunLight, computeUnifiedLampPower } from './skyLighting';
import {
  createTimeOfDayState,
  evaluateTimeOfDay,
  getLocalRealHour,
} from './timeOfDay';
import { buildTrueBodyRig, TrueBodyRig } from './trueBody';
import { VolumetricLightPass } from './volumetricPass';
import {
  AntiAliasingMode,
  EngineTelemetry,
  FactorySpawnId,
  FallReason,
  FireMode,
  GraphicsSettings,
  InteractTarget,
  MapId,
  ParkourAction,
  ParkourHudState,
  RagdollState,
  RangeHudStats,
  ReloadState,
  ReloadVariantId,
  StationId,
  StationLevels,
  StashItem,
  WeaponHand,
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

// Full Bodycam optical & CMOS sensor shader:
// bounded fisheye barrel distortion, peripheral lens softness, crisp radial chromatic aberration,
// directional/radial camera motion blur, CAS sharpening, warm highlight halation, glass dust/glare,
// muzzle-flash auto-exposure blowout, shadow-weighted ISO sensor noise, filmic split-tone & lens vignette.
function buildLensDirtTexture(): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, S, S);

  let a = 94771 >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  ctx.globalCompositeOperation = 'lighter';

  // Soft subtle edge-only smudges (keep center 65% of lens glass clean for aiming)
  for (let i = 0; i < 12; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = (0.36 + Math.pow(rng(), 0.7) * 0.34) * S;
    const x = S * 0.5 + Math.cos(ang) * dist * 1.15;
    const y = S * 0.5 + Math.sin(ang) * dist * 0.92;
    const r = 24 + rng() * 54;
    const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    const inten = 0.028 + rng() * 0.048;
    g.addColorStop(0, `rgba(255,246,232,${inten})`);
    g.addColorStop(0.55, `rgba(215,210,200,${inten * 0.45})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.55 + rng() * 0.4), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ultra-faint curved wipe smears
  for (let i = 0; i < 4; i++) {
    const y0 = rng() * S;
    ctx.strokeStyle = `rgba(220,215,205,${0.01 + rng() * 0.015})`;
    ctx.lineWidth = 5 + rng() * 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-20, y0);
    ctx.quadraticCurveTo(S * 0.5, y0 + (rng() - 0.5) * 90, S + 20, y0 + (rng() - 0.5) * 55);
    ctx.stroke();
  }

  // Delicate tiny dried water-spot rings (small & sparse near corners — no giant soap bubbles!)
  for (let i = 0; i < 8; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = (0.38 + rng() * 0.32) * S;
    const x = S * 0.5 + Math.cos(ang) * dist * 1.1;
    const y = S * 0.5 + Math.sin(ang) * dist * 0.92;
    const r = 3 + rng() * 8;
    const rim = ctx.createRadialGradient(x, y, r * 0.62, x, y, r);
    rim.addColorStop(0, 'rgba(200,198,192,0.015)');
    rim.addColorStop(0.78, `rgba(255,250,240,${0.055 + rng() * 0.07})`);
    rim.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle small out-of-focus bokeh dust specks (heavier near outer bezel)
  for (let i = 0; i < 22; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 1.6 + rng() * 4.5;
    const distN = Math.hypot((x - S * 0.5) / (S * 0.5), (y - S * 0.5) / (S * 0.5));
    const edgeMask = Math.max(0, Math.min(1, (distN - 0.25) / 0.75));
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,248,236,${(0.06 + rng() * 0.09) * edgeMask})`);
    g.addColorStop(0.8, `rgba(255,242,224,${(0.03 + rng() * 0.05) * edgeMask})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine sparse micro-dust motes
  for (let i = 0; i < 140; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const sz = 0.5 + rng() * 0.9;
    const al = 0.06 + rng() * 0.14;
    ctx.fillStyle = `rgba(255,248,235,${al})`;
    ctx.beginPath();
    ctx.arc(x, y, sz, 0, Math.PI * 2);
    ctx.fill();
  }

  // Delicate outer protective-glass micro-scratches
  for (let i = 0; i < 10; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const len = 10 + rng() * 38;
    const ang = (rng() - 0.5) * 1.4 - 0.35;
    ctx.strokeStyle = `rgba(255,245,230,${0.04 + rng() * 0.065})`;
    ctx.lineWidth = 0.45 + rng() * 0.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const NeuralClarityShader = {
  uniforms: {
    tDiffuse: { value: null },
    tLensDirt: { value: null },
    tAdapt: { value: null },
    uUseAdapt: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSharpness: { value: 0.72 },
    uContrast: { value: 1.16 },
    uGrain: { value: 0.0 },
    uOptics: { value: 0.85 },
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uMotionVel: { value: new THREE.Vector2(0, 0) },
    uLensEffects: { value: 1.0 },
    uLensDirt: { value: 0.78 },
    uLensFlare: { value: 0.72 },
    uFlareLights: {
      value: [
        new THREE.Vector4(0.5, 0.5, 0, 0),
        new THREE.Vector4(0.5, 0.5, 0, 0),
        new THREE.Vector4(0.5, 0.5, 0, 0),
        new THREE.Vector4(0.5, 0.5, 0, 0),
        new THREE.Vector4(0.5, 0.5, 0, 0),
        new THREE.Vector4(0.5, 0.5, 0, 0),
      ],
    },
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
    uniform sampler2D tLensDirt;
    uniform sampler2D tAdapt;
    uniform float uUseAdapt;
    uniform vec2 uResolution;
    uniform float uSharpness;
    uniform float uContrast;
    uniform float uGrain;
    uniform float uOptics;
    uniform float uTime;
    uniform float uFlash;
    uniform vec2 uMotionVel;
    uniform float uLensEffects;
    uniform float uLensDirt;
    uniform float uLensFlare;
    uniform vec4 uFlareLights[6];
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    // Authentic ultra-wide action/bodycam Brown-Conrady fisheye (strictly bounded inside [0,1] -> zero edge smear!)
    vec2 barrelWarp(vec2 uv, float k, float aspect) {
      vec2 p = uv - 0.5;
      p.x *= aspect;
      float r2 = dot(p, p);
      float s1 = k * 0.28;
      float s2 = k * 0.16;
      float maxR2 = 0.25 * aspect * aspect + 0.25;
      float edgeScale = 1.0 / (1.0 + s1 * maxR2 + s2 * maxR2 * maxR2);
      float radial = 1.0 + s1 * r2 + s2 * r2 * r2;
      p = p * radial * edgeScale;
      p.x /= aspect;
      return p + 0.5;
    }

    // Wide bar-proof visibility probe so dark window mullions/crossbars never cause glare strobing
    float sampleLightVis(vec2 uv) {
      vec3 s0 = texture2D(tDiffuse, clamp(uv, vec2(0.002), vec2(0.998))).rgb;
      vec3 s1 = texture2D(tDiffuse, clamp(uv + vec2(-0.026, 0.0), vec2(0.002), vec2(0.998))).rgb;
      vec3 s2 = texture2D(tDiffuse, clamp(uv + vec2(0.026, 0.0), vec2(0.002), vec2(0.998))).rgb;
      vec3 s3 = texture2D(tDiffuse, clamp(uv + vec2(0.0, -0.024), vec2(0.002), vec2(0.998))).rgb;
      vec3 s4 = texture2D(tDiffuse, clamp(uv + vec2(0.0, 0.024), vec2(0.002), vec2(0.998))).rgb;
      vec3 s5 = texture2D(tDiffuse, clamp(uv + vec2(-0.024, -0.020), vec2(0.002), vec2(0.998))).rgb;
      vec3 s6 = texture2D(tDiffuse, clamp(uv + vec2(0.024, -0.020), vec2(0.002), vec2(0.998))).rgb;
      vec3 s7 = texture2D(tDiffuse, clamp(uv + vec2(-0.024, 0.020), vec2(0.002), vec2(0.998))).rgb;
      vec3 s8 = texture2D(tDiffuse, clamp(uv + vec2(0.024, 0.020), vec2(0.002), vec2(0.998))).rgb;
      float l0 = max(s0.r, max(s0.g, s0.b));
      float l1 = max(s1.r, max(s1.g, s1.b));
      float l2 = max(s2.r, max(s2.g, s2.b));
      float l3 = max(s3.r, max(s3.g, s3.b));
      float l4 = max(s4.r, max(s4.g, s4.b));
      float l5 = max(s5.r, max(s5.g, s5.b));
      float l6 = max(s6.r, max(s6.g, s6.b));
      float l7 = max(s7.r, max(s7.g, s7.b));
      float l8 = max(s8.r, max(s8.g, s8.b));
      float m = max(max(max(l0, l1), max(l2, l3)), max(max(l4, l5), max(l6, max(l7, l8))));
      float avg = (l0 + l1 + l2 + l3 + l4 + l5 + l6 + l7 + l8) / 9.0;
      float probe = mix(avg, m, 0.65);
      return smoothstep(0.76, 0.98, probe);
    }

    void main() {
      float aspect = uResolution.x / max(1.0, uResolution.y);
      vec2 centered = vUv - 0.5;
      vec2 cAspect = vec2(centered.x * aspect, centered.y);
      float maxR = length(vec2(0.5 * aspect, 0.5));
      float rNorm = clamp(length(cAspect) / max(0.001, maxR), 0.0, 1.0);

      vec2 uvCenter = barrelWarp(vUv, uOptics, aspect);

      // Subtle realistic wide-lens optical chromatic aberration (stronger only in outer corners!)
      float caAmt = uOptics * 0.0022 * pow(rNorm, 3.0);
      vec2 caDir = centered / max(0.001, length(centered));
      vec2 uvR = clamp(uvCenter + caDir * caAmt, vec2(0.001), vec2(0.999));
      vec2 uvB = clamp(uvCenter - caDir * caAmt, vec2(0.001), vec2(0.999));

      vec3 col;
      col.r = texture2D(tDiffuse, uvR).r;
      col.g = texture2D(tDiffuse, uvCenter).g;
      col.b = texture2D(tDiffuse, uvB).b;

      // Subtle directional/radial camera motion blur (keeps center crosshair sharp!)
      float mvLen = length(uMotionVel);
      if (mvLen > 0.0004) {
        float mbMask = mix(0.28, 1.0, smoothstep(0.14, 0.90, rNorm));
        vec2 stepUv = uMotionVel * mbMask * 0.34;
        vec3 acc = col * 0.32;
        acc += texture2D(tDiffuse, clamp(uvCenter + stepUv * 0.5, vec2(0.001), vec2(0.999))).rgb * 0.22;
        acc += texture2D(tDiffuse, clamp(uvCenter - stepUv * 0.5, vec2(0.001), vec2(0.999))).rgb * 0.22;
        acc += texture2D(tDiffuse, clamp(uvCenter + stepUv, vec2(0.001), vec2(0.999))).rgb * 0.12;
        acc += texture2D(tDiffuse, clamp(uvCenter - stepUv, vec2(0.001), vec2(0.999))).rgb * 0.12;
        col = acc;
      }

      // Raw action-cam digital micro-edge sharpening (CAS) + authentic wide-lens corner softness
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec3 n = texture2D(tDiffuse, clamp(uvCenter + vec2(0.0, texel.y), vec2(0.001), vec2(0.999))).rgb;
      vec3 s = texture2D(tDiffuse, clamp(uvCenter - vec2(0.0, texel.y), vec2(0.001), vec2(0.999))).rgb;
      vec3 e = texture2D(tDiffuse, clamp(uvCenter + vec2(texel.x, 0.0), vec2(0.001), vec2(0.999))).rgb;
      vec3 w = texture2D(tDiffuse, clamp(uvCenter - vec2(texel.x, 0.0), vec2(0.001), vec2(0.999))).rgb;
      vec3 blur = (n + s + e + w) * 0.25;

      vec3 minCol = min(min(n, s), min(e, min(w, col)));
      vec3 maxCol = max(max(n, s), max(e, max(w, col)));
      float localContrast = clamp(1.0 - dot(maxCol - minCol, vec3(0.333)), 0.0, 1.0);
      float edgeSoft = uOptics * smoothstep(0.56, 1.0, rNorm);
      float sharpScale = mix(1.0, 0.12, edgeSoft);
      col = clamp(col + (col - blur) * (uSharpness * 1.48 * localContrast + uSharpness * 0.34) * sharpScale, 0.0, 1.0);

      if (edgeSoft > 0.01) {
        vec2 pOff = caDir * texel * (3.6 * edgeSoft);
        vec3 pBlur = (
          texture2D(tDiffuse, clamp(uvCenter + pOff, vec2(0.001), vec2(0.999))).rgb +
          texture2D(tDiffuse, clamp(uvCenter - pOff, vec2(0.001), vec2(0.999))).rgb
        ) * 0.5;
        col = mix(col, pBlur, edgeSoft * 0.50);
      }

      // Authentic protective-glass milky veiling glare + light-reactive micro-dust (no Hollywood rainbow orbs!)
      if (uLensEffects > 0.01) {
        // 1. Wide soft highlight halation spilling slightly from clipped windows & bulbs into dark shadows
        float hRad = 0.022;
        vec3 hNear = (
          texture2D(tDiffuse, clamp(uvCenter + vec2(hRad, 0.0), vec2(0.001), vec2(0.999))).rgb +
          texture2D(tDiffuse, clamp(uvCenter - vec2(hRad, 0.0), vec2(0.001), vec2(0.999))).rgb +
          texture2D(tDiffuse, clamp(uvCenter + vec2(0.0, hRad * aspect), vec2(0.001), vec2(0.999))).rgb +
          texture2D(tDiffuse, clamp(uvCenter - vec2(0.0, hRad * aspect), vec2(0.001), vec2(0.999))).rgb
        ) * 0.25;
        float hLum = dot(hNear, vec3(0.2126, 0.7152, 0.0722));
        float haloMask = max(hLum - 0.88, 0.0);
        col += mix(vec3(0.96, 0.94, 0.90), vec3(1.0, 0.80, 0.62), 0.30) * haloMask * 0.11 * uLensEffects;

        // 2. Real-world tight optical veil & subtle glass smear from bright windows and bulbs
        vec3 dirtGlare = vec3(1.0, 0.84, 0.66) * (uFlash * 0.85);
        vec3 flareAcc = vec3(1.0, 0.80, 0.54) * uFlash * (0.10 + 0.12 * (1.0 - rNorm));
        vec2 curAsp = vec2(uvCenter.x * aspect, uvCenter.y);

        for (int i = 0; i < 6; i++) {
          vec4 fl = uFlareLights[i];
          if (fl.z <= 0.005) continue;
          float vis = sampleLightVis(fl.xy) * fl.z;
          if (vis <= 0.005) continue;

          vec3 lTint = mix(vec3(0.90, 0.95, 1.0), vec3(1.0, 0.84, 0.60), fl.w);
          vec2 lpAsp = vec2(fl.x * aspect, fl.y);
          vec2 dVec = curAsp - lpAsp;
          float dLen = length(dVec);

          // Subtle tight atmospheric veil around bright light cores only (never washes out the room)
          float veilWide = exp(-dLen * dLen * 4.2) * 0.055 + exp(-dLen * dLen * 1.6) * 0.016;
          float scatter = exp(-dLen * dLen * 10.5) * 0.24 + veilWide;
          dirtGlare += lTint * scatter * vis;

          if (uLensFlare > 0.01) {
            flareAcc += lTint * (exp(-dLen * dLen * 28.0) * 0.065 + veilWide * 0.14) * vis;

            // Delicate horizontal protective-glass micro-scratch streak centered strictly on the light
            float streak = exp(-abs(dVec.y) * 145.0) * exp(-abs(dVec.x) * 4.8);
            flareAcc += mix(vec3(0.84, 0.91, 1.0), lTint, 0.55) * streak * 0.065 * vis;
          }
        }

        // Apply subtle light-reactive outer protective glass dust & faint scratches
        if (uLensDirt > 0.01) {
          float dirtTex = texture2D(tLensDirt, vUv).r;
          float edgeStay = smoothstep(0.56, 0.99, rNorm) * 0.025;
          vec3 ambientLift = mix(col, vec3(0.72, 0.71, 0.66), 0.35) * edgeStay;
          col += (dirtGlare * 0.28 + ambientLift) * dirtTex * uLensDirt * uLensEffects;
        }

        if (uLensFlare > 0.01) {
          col += flareAcc * uLensFlare * uLensEffects;
        }
      }

      // Muzzle-flash CMOS auto-exposure blowout & warm lens veil
      if (uFlash > 0.002) {
        float fCenter = 1.0 - smoothstep(0.0, 0.95, rNorm) * 0.42;
        col = col * (1.0 + uFlash * 0.78 * fCenter) + vec3(1.0, 0.78, 0.52) * (uFlash * 0.14 * fCenter);
        col = clamp(col, 0.0, 1.0);
      }

      // Raw Bodycam compressed dynamic range: deeper crushed shadow toe + bright crisp highlight shoulder
      float c = max(uContrast, 0.7);
      float crush = 0.022 * clamp((c - 0.85) / 0.55, 0.0, 1.0);
      col = max((col - vec3(crush)) / max(0.001, 1.0 - crush), vec3(0.0));
      vec3 sLow = col * col * (3.0 - 2.0 * col);
      float sStrength = clamp((c - 0.86) * 0.78, 0.0, 0.66);
      col = mix(col, sLow, sStrength);
      col = pow(max(col, vec3(0.0)), vec3(mix(1.0, 1.09, clamp((c - 0.98) * 1.18, 0.0, 1.0))));

      // Raw ungraded Axon/body-worn CMOS color science: desaturated earthy mids + subtle cool-olive shadow toe
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float sat = mix(0.96, 0.72, uOptics);
      col = mix(vec3(lum), col, sat);
      float shadowW = 1.0 - smoothstep(0.0, 0.42, lum);
      float hiW = smoothstep(0.58, 1.0, lum);
      col += vec3(-0.011, 0.005, 0.004) * shadowW * uOptics;
      col += vec3(0.008, 0.009, 0.004) * hiW * uOptics;
      col = clamp(col, 0.0, 1.0);

      // Authentic rounded recessed bodycam lens bezel corner falloff
      float vig = 1.0 - smoothstep(0.42, 0.98, rNorm) * (0.24 + 0.44 * uOptics);
      float cornerMask = 1.0 - smoothstep(0.88, 1.04, rNorm) * (0.36 * uOptics);
      col *= clamp(vig * cornerMask, 0.20, 1.0);

      // Continuous authentic low-light CMOS ISO sensor noise driven by live camera auto-gain!
      float liveGain = uUseAdapt > 0.5 ? texture2D(tAdapt, vec2(0.5)).g : 1.0;
      float isoBoost = smoothstep(0.95, 2.20, liveGain);
      // Faint dark-current shadow lift when the bodycam boosts ISO in dark corners
      col = clamp(col + vec3(0.011, 0.014, 0.012) * isoBoost * shadowW * uOptics, 0.0, 1.0);
      float isoBase = uLensEffects * (0.024 + 0.022 * uOptics) * (1.0 + isoBoost * 1.45) * (1.0 - smoothstep(0.04, 0.68, lum));
      float totalGrain = isoBase + uGrain * 0.056 * (0.45 + 0.55 * (1.0 - smoothstep(0.18, 0.88, lum)));
      if (totalGrain > 0.001) {
        float tSeed = fract(uTime * 2.13) * 113.0;
        float nL = hash12(gl_FragCoord.xy + tSeed) - 0.5;
        float nC = hash12(floor(gl_FragCoord.xy * 0.5) + tSeed + 17.3) - 0.5;
        float scanHum = (hash12(vec2(floor(gl_FragCoord.y * 0.5), tSeed * 0.37)) - 0.5) * (0.14 + isoBoost * 0.16) * shadowW;
        col = clamp(col + vec3(nL + nC * 0.26 + scanHum, nL + scanHum * 0.9, nL - nC * 0.24 + scanHum) * totalGrain, 0.0, 1.0);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// Zero-flicker 2-stage GPU temporal Eye Adaptation (Auto-Exposure) pass:
// Stage 1: Downsamples linear HDR scene into an 8x8 log-luminance grid (4x4 bilinear taps per cell = ~4,096 pixels)
//          with per-tap clamping so thin window bars, dust motes & specular glints can NEVER spike exposure.
// Stage 2: Smoothly integrates the 64 tiles into a 1x1 HalfFloat ping-pong target with asymmetric iris speeds
//          and writes both logLum (.r) and live linear exposure gain (.g) for downstream ISO noise coupling.
class EyeAdaptationPass extends Pass {
  private downsampleRT: THREE.WebGLRenderTarget;
  private rtA: THREE.WebGLRenderTarget;
  private rtB: THREE.WebGLRenderTarget;
  private downsampleMat: THREE.ShaderMaterial;
  private measureMat: THREE.ShaderMaterial;
  private applyMat: THREE.ShaderMaterial;
  private downsampleQuad: FullScreenQuad;
  private measureQuad: FullScreenQuad;
  private applyQuad: FullScreenQuad;
  private linkedUniform: THREE.IUniform | null = null;
  public adaptEnabled = true;
  public dt = 0.016;

  constructor() {
    super();
    this.needsSwap = true;

    const tileOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.downsampleRT = new THREE.WebGLRenderTarget(8, 8, tileOpts);
    this.rtA = new THREE.WebGLRenderTarget(1, 1, tileOpts);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, tileOpts);

    // Stage 1: 8x8 tiles x 4x4 bilinear sub-samples = smoothly averaged log-luminance with tight spike clamp
    this.downsampleMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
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
        varying vec2 vUv;

        void main() {
          vec2 tileOrigin = (floor(vUv * 8.0)) / 8.0;
          float sumLog = 0.0;
          for (int iy = 0; iy < 4; iy++) {
            float fy = tileOrigin.y + (float(iy) + 0.5) * (1.0 / 32.0);
            for (int ix = 0; ix < 4; ix++) {
              float fx = tileOrigin.x + (float(ix) + 0.5) * (1.0 / 32.0);
              vec3 c = texture2D(tScene, clamp(vec2(fx, fy), vec2(0.002), vec2(0.998))).rgb;
              float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
              // Clamp extreme single-pixel specular spikes while preserving true bright daylight HDR range
              lum = clamp(lum, 0.012, 18.0);
              sumLog += log2(lum);
            }
          }
          float avgLog = sumLog * (1.0 / 16.0);
          gl_FragColor = vec4(avgLog, avgLog, avgLog, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    // Stage 2: Smoothly integrate all 64 pre-filtered tiles with center weighting & NaN-safe temporal smoothing
    this.measureMat = new THREE.ShaderMaterial({
      uniforms: {
        tTiles: { value: this.downsampleRT.texture },
        tPrevLum: { value: this.rtA.texture },
        uDt: { value: 0.016 },
        uAdaptUp: { value: 3.4 },    // responsive iris stop-down when panning into bright daylight
        uAdaptDown: { value: 1.25 }, // smooth CMOS auto-gain ramp-up in dark concrete corners
        uTargetKey: { value: 0.115 },
        uMinExp: { value: 0.10 },
        uMaxExp: { value: 2.20 },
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
        uniform sampler2D tTiles;
        uniform sampler2D tPrevLum;
        uniform float uDt;
        uniform float uAdaptUp;
        uniform float uAdaptDown;
        uniform float uTargetKey;
        uniform float uMinExp;
        uniform float uMaxExp;
        uniform float uReset;
        varying vec2 vUv;

        void main() {
          float sumLog = 0.0;
          float sumW = 0.0;
          float maxLog = -6.4;
          for (int iy = 0; iy < 8; iy++) {
            float fy = (float(iy) + 0.5) * (1.0 / 8.0);
            for (int ix = 0; ix < 8; ix++) {
              float fx = (float(ix) + 0.5) * (1.0 / 8.0);
              vec2 p = vec2(fx, fy) - 0.5;
              float w = exp(-dot(p, p) * 2.2);
              float tileLog = texture2D(tTiles, vec2(fx, fy)).r;
              sumLog += tileLog * w;
              sumW += w;
              maxLog = max(maxLog, tileLog * mix(0.65, 1.0, w));
            }
          }
          float avgLog = sumLog / max(0.0001, sumW);
          // Highlight-aware metering so bright daylight windows and sunlit floors stop down the camera iris naturally
          float targetLog = clamp(mix(avgLog, maxLog, 0.32), -6.0, 4.2);
          float prevRaw = texture2D(tPrevLum, vec2(0.5)).r;
          // Explicit ternary prevents uninitialized HalfFloat NaN contamination on frame 1
          float prevLog = (uReset > 0.5 || prevRaw != prevRaw) ? targetLog : clamp(prevRaw, -6.0, 4.2);
          float speed = targetLog > prevLog ? uAdaptUp : uAdaptDown;
          float alpha = uReset > 0.5 ? 1.0 : clamp(1.0 - exp(-speed * uDt), 0.0, 1.0);
          float nextLog = uReset > 0.5 ? targetLog : mix(prevLog, targetLog, alpha);
          float adaptedLum = exp2(nextLog);
          float autoExp = clamp(uTargetKey / max(adaptedLum, 0.032), uMinExp, uMaxExp);
          gl_FragColor = vec4(nextLog, autoExp, 0.0, 1.0);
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
        varying vec2 vUv;

        void main() {
          vec4 tex = texture2D(tDiffuse, vUv);
          float rawExp = texture2D(tAdapt, vec2(0.5)).g;
          float autoExp = rawExp != rawExp ? 1.0 : clamp(rawExp, 0.08, 2.6);
          float mult = mix(1.0, autoExp, uEnabled);
          gl_FragColor = vec4(tex.rgb * mult, tex.a);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.downsampleQuad = new FullScreenQuad(this.downsampleMat);
    this.measureQuad = new FullScreenQuad(this.measureMat);
    this.applyQuad = new FullScreenQuad(this.applyMat);
  }

  public setGainUniform(uniform: THREE.IUniform): void {
    this.linkedUniform = uniform;
    this.linkedUniform.value = this.rtA.texture;
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    if (this.adaptEnabled) {
      // Stage 1: Downsample full-res linear HDR frame into smooth 8x8 log-luminance tiles
      this.downsampleMat.uniforms.tScene.value = readBuffer.texture;
      renderer.setRenderTarget(this.downsampleRT);
      this.downsampleQuad.render(renderer);

      // Stage 2: Smooth temporal adaptation into rtB using previous frame's rtA
      this.measureMat.uniforms.tTiles.value = this.downsampleRT.texture;
      this.measureMat.uniforms.tPrevLum.value = this.rtA.texture;
      this.measureMat.uniforms.uDt.value = Math.min(0.05, Math.max(0.001, this.dt));
      renderer.setRenderTarget(this.rtB);
      this.measureQuad.render(renderer);
      this.measureMat.uniforms.uReset.value = 0.0;

      // Swap ping-pong buffers so rtA holds newest adapted luminance & linear exposure gain
      const tmp = this.rtA;
      this.rtA = this.rtB;
      this.rtB = tmp;
    }

    if (this.linkedUniform) {
      this.linkedUniform.value = this.rtA.texture;
    }

    // Stage 3: Apply adapted exposure multiplier to linear HDR buffer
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
    this.downsampleRT.dispose();
    this.rtA.dispose();
    this.rtB.dispose();
    this.downsampleMat.dispose();
    this.measureMat.dispose();
    this.applyMat.dispose();
    this.downsampleQuad.dispose();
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
  private fgMaskRoots: THREE.Object3D[];
  private normalDepthRT: THREE.WebGLRenderTarget;
  private aoRT: THREE.WebGLRenderTarget;
  private aoBlurRT: THREE.WebGLRenderTarget;
  private fgMaskRT: THREE.WebGLRenderTarget;
  private normalMat: THREE.MeshNormalMaterial;
  private fgMaskMat: THREE.MeshBasicMaterial;
  private aoMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private aoQuad: FullScreenQuad;
  private blurQuad: FullScreenQuad;
  private compQuad: FullScreenQuad;
  private hiddenTmp: THREE.Object3D[] = [];
  private _tmpClearColor = new THREE.Color();
  private halfW = 640;
  private halfH = 360;
  public aoEnabled = true;
  public needsDepthOnly = false;

  public get depthTexture(): THREE.DepthTexture {
    return this.normalDepthRT.depthTexture!;
  }

  public get fgMaskTexture(): THREE.Texture {
    return this.fgMaskRT.texture;
  }

  public addSkipRoot(obj: THREE.Object3D): void {
    this.skipRoots.push(obj);
  }

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    skipRoots: THREE.Object3D[],
    fgMaskRoots: THREE.Object3D[] = [],
  ) {
    super();
    this.needsSwap = true;
    this.scene = scene;
    this.camera = camera;
    this.skipRoots = skipRoots;
    this.fgMaskRoots = fgMaskRoots;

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
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.aoRT = new THREE.WebGLRenderTarget(this.halfW, this.halfH, aoOpts);
    this.aoBlurRT = new THREE.WebGLRenderTarget(this.halfW, this.halfH, aoOpts);
    this.fgMaskRT = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width)),
      Math.max(1, Math.floor(height)),
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: true,
        stencilBuffer: false,
      },
    );

    this.normalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
    this.fgMaskMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });

    this.aoMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tNormal: { value: this.normalDepthRT.texture },
        tDepth: { value: depthTex },
        uResolution: { value: new THREE.Vector2(this.halfW, this.halfH) },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uAspect: { value: camera.aspect },
        uTanHalfFov: { value: Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) },
        uRadius: { value: 0.72 },
        uGIRadius: { value: 2.8 },
        uBias: { value: 0.012 },
        uStrength: { value: 1.52 },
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
        uniform sampler2D tNormal;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform float uAspect;
        uniform float uTanHalfFov;
        uniform float uRadius;
        uniform float uGIRadius;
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
            gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
            return;
          }
          float d = linearDepth(rawZ);
          vec3 pos = viewPosFromUv(vUv, d);
          vec3 nEnc = texture2D(tNormal, vUv).rgb * 2.0 - 1.0;
          float nLen = length(nEnc);
          if (nLen < 0.01) {
            gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
            return;
          }
          vec3 normal = nEnc / nLen;

          // Build tangent basis rotated by interleaved gradient noise (zero banding)
          float angle = ign(gl_FragCoord.xy) * 6.2831853;
          vec3 rvec = vec3(cos(angle), sin(angle), 0.0);
          vec3 tangent = normalize(rvec - normal * dot(rvec, normal));
          vec3 bitangent = cross(normal, tangent);

          // 1. Dual-scale 16-tap Hemisphere Contact & Architectural Corner SSAO
          //    Inner 8 taps hug tight contact creases (pillars, barrel belly, table legs, rubble pebbles)
          //    Outer 8 taps soften wall-floor seams, ceiling coves & behind-furniture pockets
          float occNear = 0.0;
          float occFar = 0.0;
          const int AO_NEAR = 8;
          for (int i = 0; i < AO_NEAR; i++) {
            float fi = (float(i) + 0.5) / float(AO_NEAR);
            float phi = float(i) * 2.39996323 + angle * 0.35;
            float rad = sqrt(fi);
            float zH = sqrt(max(0.03, 1.0 - fi * 0.86));
            vec3 hemi = normalize(vec3(cos(phi) * rad, sin(phi) * rad, zH));
            vec3 sampleDir = tangent * hemi.x + bitangent * hemi.y + normal * hemi.z;
            float nearR = uRadius * mix(0.055, 0.28, fi);
            vec3 samplePos = pos + sampleDir * nearR;

            vec2 sUv = projectToUv(samplePos);
            if (sUv.x < 0.002 || sUv.x > 0.998 || sUv.y < 0.002 || sUv.y > 0.998) continue;

            float sRaw = texture2D(tDepth, sUv).r;
            if (sRaw >= 0.9999) continue;
            float occZ = -linearDepth(sRaw);
            float delta = occZ - samplePos.z;
            float distSep = abs(pos.z - occZ);
            float biasNear = 0.007 + d * 0.0018;
            float rangeCheck = 1.0 - smoothstep(nearR * 0.65, nearR * 2.2, distSep);
            occNear += smoothstep(biasNear, biasNear + nearR * 0.55, delta) * rangeCheck;
          }
          const int AO_FAR = 8;
          for (int i = 0; i < AO_FAR; i++) {
            float fi = (float(i) + 0.5) / float(AO_FAR);
            float phi = float(i) * 2.39996323 + 0.82;
            float rad = sqrt(fi);
            float zH = sqrt(max(0.02, 1.0 - fi * 0.88));
            vec3 hemi = normalize(vec3(cos(phi) * rad, sin(phi) * rad, zH));
            vec3 sampleDir = tangent * hemi.x + bitangent * hemi.y + normal * hemi.z;
            float farR = uRadius * mix(0.38, 1.18, fi * fi);
            vec3 samplePos = pos + sampleDir * farR;

            vec2 sUv = projectToUv(samplePos);
            if (sUv.x < 0.002 || sUv.x > 0.998 || sUv.y < 0.002 || sUv.y > 0.998) continue;

            float sRaw = texture2D(tDepth, sUv).r;
            if (sRaw >= 0.9999) continue;
            float occZ = -linearDepth(sRaw);
            float delta = occZ - samplePos.z;
            float distSep = abs(pos.z - occZ);
            float biasFar = uBias + d * 0.0032;
            float rangeCheck = 1.0 - smoothstep(uRadius * 0.5, uRadius * 1.35, distSep);
            occFar += smoothstep(biasFar, biasFar + uRadius * 0.22, delta) * rangeCheck;
          }

          float occCombined = (occNear / float(AO_NEAR)) * 0.58 + (occFar / float(AO_FAR)) * 0.42;
          float ao = 1.0 - occCombined * uStrength;
          ao = mix(ao, 1.0, smoothstep(14.0, 28.0, d));
          ao = clamp(ao, 0.14, 1.0);

          // 2. Smooth 16-tap real-time Screen-Space Color-Bleed GI (SSGI)
          // Samples true HDR surface colors nearby with soft cross-filtering to eliminate polka-dot noise
          vec3 giAccum = vec3(0.0);
          float giWeight = 0.0;
          const int GI_SAMPLES = 16;
          vec2 pOff = 2.0 / max(uResolution, vec2(1.0));
          for (int i = 0; i < GI_SAMPLES; i++) {
            float fi = (float(i) + 0.35) / float(GI_SAMPLES);
            float phi = float(i) * 2.39996323 + angle * 0.5 + 1.1;
            float rad = sqrt(fi);
            float zH = sqrt(max(0.04, 1.0 - fi * 0.85));
            vec3 hemi = normalize(vec3(cos(phi) * rad, sin(phi) * rad, zH));
            vec3 sampleDir = tangent * hemi.x + bitangent * hemi.y + normal * hemi.z;
            float scale = mix(0.24, 1.0, fi);
            vec3 samplePos = pos + sampleDir * (uGIRadius * scale);

            vec2 sUv = projectToUv(samplePos);
            if (sUv.x < 0.004 || sUv.x > 0.996 || sUv.y < 0.004 || sUv.y > 0.996) continue;

            float sRaw = texture2D(tDepth, sUv).r;
            if (sRaw >= 0.9999) continue;
            float sDepth = linearDepth(sRaw);
            vec3 sViewPos = viewPosFromUv(sUv, sDepth);
            vec3 toSample = sViewPos - pos;
            float dist = length(toSample);
            if (dist < 0.08 || dist > uGIRadius * 1.45) continue;

            vec3 dir = toSample / dist;
            float cosRecv = max(0.0, dot(normal, dir));
            if (cosRecv < 0.04) continue;

            vec3 sNormEnc = texture2D(tNormal, sUv).rgb * 2.0 - 1.0;
            float snLen = length(sNormEnc);
            vec3 sNorm = snLen > 0.01 ? (sNormEnc / snLen) : -dir;
            float cosEmit = smoothstep(-0.15, 0.55, dot(sNorm, -dir));
            if (cosEmit < 0.02) continue;

            float atten = 1.0 / (1.0 + dist * dist * 0.55);
            float rangeFade = 1.0 - smoothstep(uGIRadius * 0.72, uGIRadius * 1.45, dist);
            float w = cosRecv * cosEmit * atten * rangeFade;

            // Soft 5-tap radiance average prevents bright flashlight/specular pinpoints from creating blotches
            vec3 sCol = (
              texture2D(tDiffuse, sUv).rgb * 0.4 +
              texture2D(tDiffuse, clamp(sUv + vec2(pOff.x, 0.0), vec2(0.002), vec2(0.998))).rgb * 0.15 +
              texture2D(tDiffuse, clamp(sUv - vec2(pOff.x, 0.0), vec2(0.002), vec2(0.998))).rgb * 0.15 +
              texture2D(tDiffuse, clamp(sUv + vec2(0.0, pOff.y), vec2(0.002), vec2(0.998))).rgb * 0.15 +
              texture2D(tDiffuse, clamp(sUv - vec2(0.0, pOff.y), vec2(0.002), vec2(0.998))).rgb * 0.15
            );
            sCol = min(sCol, vec3(1.15));
            float luma = dot(sCol, vec3(0.2126, 0.7152, 0.0722));
            sCol = max(vec3(0.0), mix(vec3(luma), sCol, 1.32));

            giAccum += sCol * w;
            giWeight += w;
          }

          vec3 gi = giWeight > 0.001 ? (giAccum / max(giWeight, 2.15)) : vec3(0.0);
          gi *= 1.0 - smoothstep(14.0, 26.0, d);
          gl_FragColor = vec4(gi, ao);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tAO: { value: this.aoRT.texture },
        tNormal: { value: this.normalDepthRT.texture },
        tDepth: { value: depthTex },
        uTexel: { value: new THREE.Vector2(1 / this.halfW, 1 / this.halfH) },
        uStep: { value: 1.0 },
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
        uniform sampler2D tNormal;
        uniform sampler2D tDepth;
        uniform vec2 uTexel;
        uniform float uStep;
        uniform float uNear;
        uniform float uFar;
        varying vec2 vUv;

        float linearDepth(float rawZ) {
          float viewZ = (uNear * uFar) / ((uFar - uNear) * rawZ - uFar);
          return -viewZ;
        }

        void main() {
          float centerD = linearDepth(texture2D(tDepth, vUv).r);
          vec3 centerN = normalize(texture2D(tNormal, vUv).rgb * 2.0 - 1.0 + vec3(0.0, 0.0, 1e-4));
          vec3 sumGI = vec3(0.0);
          float sumAO = 0.0;
          float sumW = 0.0;
          vec2 stride = uTexel * uStep;
          for (int y = -2; y <= 2; y++) {
            for (int x = -2; x <= 2; x++) {
              vec2 uv = clamp(vUv + vec2(float(x), float(y)) * stride, vec2(0.001), vec2(0.999));
              float d = linearDepth(texture2D(tDepth, uv).r);
              vec3 n = normalize(texture2D(tNormal, uv).rgb * 2.0 - 1.0 + vec3(0.0, 0.0, 1e-4));
              float dDiff = abs(d - centerD);
              float spatial = exp(-float(x * x + y * y) * 0.30);
              float depthW = exp(-dDiff * 13.5);
              float normW = pow(max(0.0, dot(centerN, n)), 10.0);
              float w = spatial * depthW * max(0.02, normW);
              vec4 s = texture2D(tAO, uv);
              sumGI += s.rgb * w;
              sumAO += s.a * w;
              sumW += w;
            }
          }
          float invW = 1.0 / max(0.0001, sumW);
          gl_FragColor = vec4(sumGI * invW, sumAO * invW);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tAO: { value: this.aoRT.texture },
        tFgMask: { value: this.fgMaskRT.texture },
        uEnabled: { value: 1.0 },
        uPower: { value: 1.32 },
        uGIStrength: { value: 0.48 },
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
        uniform sampler2D tFgMask;
        uniform float uEnabled;
        uniform float uPower;
        uniform float uGIStrength;
        varying vec2 vUv;

        void main() {
          vec4 tex = texture2D(tDiffuse, vUv);
          vec4 s = texture2D(tAO, vUv);
          float ao = clamp(s.a, 0.14, 1.0);
          vec3 gi = max(vec3(0.0), s.rgb);
          float fg = texture2D(tFgMask, vUv).r;
          float worldMask = uEnabled * (1.0 - smoothstep(0.15, 0.65, fg));
          // Exclude foreground weapon/hands/body pixels so background wall depth never bleeds across them
          float aoMult = mix(1.0, pow(ao, uPower), worldMask);
          // Multi-bounce indirect colored light softly wraps onto nearby surfaces without blowing out highlights
          vec3 albedoTint = 0.36 + 0.64 * min(tex.rgb, vec3(1.1));
          vec3 outCol = tex.rgb * aoMult + gi * (uGIStrength * worldMask) * albedoTint;
          gl_FragColor = vec4(outCol, tex.a);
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
    this.fgMaskRT.setSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
    this.aoMat.uniforms.uResolution.value.set(this.halfW, this.halfH);
    this.blurMat.uniforms.uTexel.value.set(1 / this.halfW, 1 / this.halfH);
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    if (this.aoEnabled || this.needsDepthOnly) {
      // Sync live camera projection uniforms (FOV zoom / ADS)
      this.aoMat.uniforms.uAspect.value = this.camera.aspect;
      this.aoMat.uniforms.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      this.aoMat.uniforms.uNear.value = this.camera.near;
      this.aoMat.uniforms.uFar.value = this.camera.far;
      this.blurMat.uniforms.uNear.value = this.camera.near;
      this.blurMat.uniforms.uFar.value = this.camera.far;

      // Temporarily hide weapon viewmodel, body rig, dust, shafts, glass, lines & transparent decals from depth/normal
      this.hiddenTmp.length = 0;
      for (const r of this.skipRoots) {
        if (r.visible) {
          r.visible = false;
          this.hiddenTmp.push(r);
        }
      }
      this.scene.traverse((obj) => {
        if (!obj.visible) return;
        if (
          (obj as THREE.Points).isPoints ||
          (obj as THREE.Sprite).isSprite ||
          (obj as THREE.Line).isLine ||
          (obj as THREE.LineSegments).isLineSegments
        ) {
          obj.visible = false;
          this.hiddenTmp.push(obj);
          return;
        }
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          const mat = mesh.material as THREE.Material;
          if (mat && (mat.transparent || !mat.depthWrite)) {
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

      // Restore hidden objects before foreground mask pass
      for (let i = 0; i < this.hiddenTmp.length; i++) {
        this.hiddenTmp[i].visible = true;
      }
      this.hiddenTmp.length = 0;

      // Build full-res foreground mask for weaponRoot & trueBody so world AO & volumetric god-rays never bleed through them
      if ((this.aoEnabled || this.needsDepthOnly) && this.fgMaskRoots.length > 0) {
        const fgHidden: THREE.Object3D[] = [];
        const activeFg = this.fgMaskRoots.filter((r) => r.visible);
        if (activeFg.length > 0) {
          this.scene.traverse((obj) => {
            if (!obj.visible) return;
            if (obj === this.camera || activeFg.includes(obj)) return;
            if (obj.parent === this.scene || obj.parent === this.camera) {
              obj.visible = false;
              fgHidden.push(obj);
            }
          });
          this.scene.overrideMaterial = this.fgMaskMat;
          renderer.getClearColor(this._tmpClearColor);
          const prevClearAlpha = renderer.getClearAlpha();
          renderer.setClearColor(0x000000, 1);
          renderer.setRenderTarget(this.fgMaskRT);
          renderer.clear(true, true, false);
          renderer.render(this.scene, this.camera);
          renderer.setClearColor(this._tmpClearColor, prevClearAlpha);
          for (let i = 0; i < fgHidden.length; i++) {
            fgHidden[i].visible = true;
          }
        } else {
          renderer.getClearColor(this._tmpClearColor);
          const prevClearAlpha = renderer.getClearAlpha();
          renderer.setClearColor(0x000000, 1);
          renderer.setRenderTarget(this.fgMaskRT);
          renderer.clear(true, false, false);
          renderer.setClearColor(this._tmpClearColor, prevClearAlpha);
        }
      }

      this.scene.overrideMaterial = prevOverride;
      this.scene.background = prevBg;
      this.scene.fog = prevFog;
      renderer.shadowMap.autoUpdate = prevShadow;

      if (this.aoEnabled) {
        // 2. Compute half-res SSAO + real-time Screen-Space Color-Bleed GI from linear HDR color
        this.aoMat.uniforms.tDiffuse.value = readBuffer.texture;
        renderer.setRenderTarget(this.aoRT);
        this.aoQuad.render(renderer);

        // 3. Two-pass ping-pong à-trous bilateral blur (stride 1 then stride 3) for silky-smooth GI bounce
        this.blurMat.uniforms.tAO.value = this.aoRT.texture;
        this.blurMat.uniforms.uStep.value = 1.0;
        renderer.setRenderTarget(this.aoBlurRT);
        this.blurQuad.render(renderer);

        this.blurMat.uniforms.tAO.value = this.aoBlurRT.texture;
        this.blurMat.uniforms.uStep.value = 3.0;
        renderer.setRenderTarget(this.aoRT);
        this.blurQuad.render(renderer);
      }
    }

    // 4. Multiply SSAO directly onto linear HDR buffer (masked off foreground weapon/body)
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
    this.fgMaskRT.dispose();
    this.normalMat.dispose();
    this.fgMaskMat.dispose();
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
const _muzzleWorld = new THREE.Vector3();
const _breechWorld = new THREE.Vector3();
const _barrelDir = new THREE.Vector3();
const _barrelQuat = new THREE.Quaternion();
const _barrelRight = new THREE.Vector3();
const _barrelUp = new THREE.Vector3();
const _pelletDir = new THREE.Vector3();
const _aimTargetWorld = new THREE.Vector3();
const _aimTargetLocal = new THREE.Vector3();

// Per-weapon physical ergonomics: controls how quickly the operator's arms
// can drive the barrel onto the crosshair and how strongly flicks/recoil deflect it.
const WEAPON_HANDLING: Record<
  WeaponId,
  {
    stiffnessHip: number;
    dampingHip: number;
    stiffnessAds: number;
    dampingAds: number;
    maxAngVelHip: number;
    maxAngVelAds: number;
    lagScale: number;
  }
> = {
  makarov: {
    stiffnessHip: 78,
    dampingHip: 9.2,
    stiffnessAds: 165,
    dampingAds: 17.5,
    maxAngVelHip: 5.5,
    maxAngVelAds: 7.0,
    lagScale: 0.78,
  },
  ak74m: {
    stiffnessHip: 56,
    dampingHip: 7.4,
    stiffnessAds: 138,
    dampingAds: 15.2,
    maxAngVelHip: 4.0,
    maxAngVelAds: 5.4,
    lagScale: 1.0,
  },
  toz34: {
    stiffnessHip: 42,
    dampingHip: 6.2,
    stiffnessAds: 110,
    dampingAds: 13.0,
    maxAngVelHip: 3.1,
    maxAngVelAds: 4.2,
    lagScale: 1.28,
  },
  ksvk: {
    stiffnessHip: 26,
    dampingHip: 5.0,
    stiffnessAds: 78,
    dampingAds: 11.0,
    maxAngVelHip: 1.9,
    maxAngVelAds: 3.0,
    lagScale: 1.75,
  },
};

// Physical body recoil profiles per weapon (shared model for player & future NPC shooters)
const BODY_RECOIL: Record<
  WeaponId,
  {
    isShouldered: boolean;
    bodyPushSpeed: number; // horizontal m/s knockback along -barrelDir
    shoulderTwist: number; // yaw torque impulse from shoulder lever arm (rad)
    torsoJolt: number;     // normalized impulse passed into TrueBodyRig.applyRecoil
    camBackKick: number;   // physical chest/head jolt backward (m)
    camRollKick: number;   // shoulder roll kick toward firing side (rad)
    unbracedKnockdown?: boolean;
  }
> = {
  makarov: {
    isShouldered: false,
    bodyPushSpeed: 0.12,
    shoulderTwist: 0.008,
    torsoJolt: 0.28,
    camBackKick: 0.012,
    camRollKick: 0.012,
  },
  ak74m: {
    isShouldered: true,
    bodyPushSpeed: 0.34,
    shoulderTwist: 0.018,
    torsoJolt: 0.62,
    camBackKick: 0.026,
    camRollKick: 0.022,
  },
  toz34: {
    isShouldered: true,
    bodyPushSpeed: 1.05,
    shoulderTwist: 0.038,
    torsoJolt: 1.28,
    camBackKick: 0.056,
    camRollKick: 0.048,
  },
  ksvk: {
    isShouldered: true,
    bodyPushSpeed: 2.65,
    shoulderTwist: 0.085,
    torsoJolt: 2.4,
    camBackKick: 0.095,
    camRollKick: 0.08,
    unbracedKnockdown: true,
  },
};

export interface EngineCallbacks {
  onInteractTarget: (target: InteractTarget | null) => void;
  onInteractPress: (target: InteractTarget) => void;
  onTelemetry: (t: EngineTelemetry) => void;
  onContextLost: () => void;
  onShortcutToggle: (which: 'stash' | 'upgrades' | 'graphics' | 'help' | 'time' | 'factory_map') => void;
  onPointerLockChange: (locked: boolean) => void;
  onHitMarker?: (isMetal: boolean) => void;
  onToast?: (msg: string) => void;
  onTimeChange?: (hour: number) => void;
  onFactoryExtract?: (extractId: string, extractLabel: string) => void;
}

export class HideoutEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private ssaoPass: BunkerSSAOPass | null = null;
  private volumetricPass: VolumetricLightPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private adaptPass: EyeAdaptationPass | null = null;
  private smaaPass: SMAAPass | null = null;
  private fxaaPass: FXAAPass | null = null;
  private clarityPass: ShaderPass | null = null;
  private lensDirtTex: THREE.CanvasTexture | null = null;
  private currentMsaaSamples = 0;
  private softAdaptExposureMult = 1.0;
  private textures: TextureLibrary;
  private hideoutPhysics: BunkerPhysics;
  private factoryPhysics: BunkerPhysics | null = null;
  private physics: BunkerPhysics;
  private built: BuiltHideout;
  private factory: BuiltFactoryMap | null = null;
  private factoryAI: FactoryAIManager | null = null;
  private factoryLoadPromise: Promise<void> | null = null;
  private unrecordPhysics: BunkerPhysics | null = null;
  private unrecord: BuiltUnrecordMap | null = null;
  private unrecordAI: UnrecordAIManager | null = null;
  private unrecordRagdoll: HumanoidRagdoll | null = null;
  private unrecordLoadPromise: Promise<void> | null = null;
  private coopGroup = new THREE.Group();
  private coopAvatars = new Map<string, CoopAvatar>();
  private coopPlayerMaps = new Map<string, MapId>();
  private coopClient: CoopClient | null = null;
  private coopSelfId: string | null = null;
  private impactHandler: NonNullable<BunkerPhysics['onImpact']> | null = null;
  private activeMap: MapId = 'hideout';
  private lastFactorySpawn: FactorySpawnId = 'forklifts';
  private playerHp = 100;
  private damageFlash = 0;
  private hideoutRagdoll!: HumanoidRagdoll;
  private factoryRagdoll: HumanoidRagdoll | null = null;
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
  private aimRaycaster = new THREE.Raycaster();
  private wallRaycaster = new THREE.Raycaster();
  private readonly _leanRaycaster = new THREE.Raycaster();
  private readonly _leanOrigin = new THREE.Vector3();
  private readonly _leanDir = new THREE.Vector3();
  private leanAmount = 0;
  private currentTarget: InteractTarget | null = null;
  private heldProp: DynamicProp | null = null;

  // True Body operator rig + reusable cannon-es skeletal ragdoll + stress / breathing / camera feel
  private trueBody: TrueBodyRig;
  private ragdoll!: HumanoidRagdoll;
  private ragdollState: RagdollState = 'standing';
  private fallReason: FallReason = null;
  private fallTimer = 0;
  private fallImpactPlayed = false;
  private recoverTimer = 0;
  private recoverStartPos = new THREE.Vector3();
  private recoverStartQuat = new THREE.Quaternion();
  private recoverTargetPos = new THREE.Vector3();
  private recoverTargetQuat = new THREE.Quaternion();
  private recoverTargetYaw = 0;
  private slipCooldown = 0;
  private ragdollHeadPos = new THREE.Vector3();
  private ragdollHeadQuat = new THREE.Quaternion();
  private bipodDeployed = false;
  private bipodAnim = 0;
  private canBraceCache = false;
  private stress = 0;
  private heartRateBpm = 70;
  private breathPhase = 0;
  private heartbeatTimer = 0;
  private camRoll = 0;
  private prevYaw = 0;
  private smoothYawVel = 0;
  private prevPitch = 0;
  private smoothPitchVel = 0;
  private muzzleExpFlash = 0;
  private camShake = 0;
  private microTremorPhase = 0;
  private camDriftPhase = 0;
  private stepJoltY = 0;
  private stepJoltYVel = 0;
  private stepJoltPitch = 0;
  private stepJoltPitchVel = 0;
  private stepJoltRoll = 0;
  private stepJoltRollVel = 0;
  private prevFwdSpeed = 0;
  private prevStrafeSpeed = 0;
  private wallTuck = 0;
  private sprintTuck = 0;
  private reloadDipForBody = 0;

  // Parkour mechanics, animation & run timer state
  private parkourAction: ParkourAction = 'none';
  private parkourTimer = 0;
  private parkourDur = 0.4;
  private parkourStartPos = new THREE.Vector3();
  private parkourMidPos = new THREE.Vector3();
  private parkourEndPos = new THREE.Vector3();
  private parkourSlideDir = new THREE.Vector3(0, 0, -1);
  private parkourSlideSpeed = 0;
  private parkourSlideCooldown = 0;
  private peakFallY = 0;
  private currentSupportY = 0;
  private parkourEyeOffset = 1.68;
  private parkourRunActive = false;
  private parkourElapsed = 0;
  private parkourBestSec: number | null = (() => {
    try {
      const raw = localStorage.getItem('pince94_parkour_best');
      const v = raw ? Number(raw) : NaN;
      return Number.isFinite(v) && v > 0 ? v : null;
    } catch {
      return null;
    }
  })();
  private parkourCheckpoint = 0;
  private parkourHint: string | null = null;
  private parkourLastFinishMsgTimer = 0;
  private parkourTuckBlend = 0;
  private parkourCamOffsetRoll = 0;
  private parkourCamOffsetPitch = 0;
  private parkourCamOffsetY = 0;

  // FPS Weapons & Shooting Range state
  private weaponRoot = new THREE.Group();
  private weaponViews: Record<WeaponId, BuiltWeaponView>;
  private equippedWeapon: WeaponId | null = null;
  private ammoByWeapon: Record<WeaponId, number> = { makarov: 8, ak74m: 30, toz34: 2, ksvk: 5 };
  private fireModeByWeapon: Record<WeaponId, FireMode> = {
    makarov: 'semi',
    ak74m: 'auto',
    toz34: 'semi',
    ksvk: 'semi',
  };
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
  private targetConvYaw = 0;
  private targetConvPitch = 0;
  private dominantHand: WeaponHand = 'right';
  private handSide = 1; // smoothed +1 (right shoulder) .. -1 (left shoulder)
  private bodyKickBack = 0;
  private bodyKickBackVel = 0;
  private bodyKickSide = 0;
  private bodyKickSideVel = 0;
  private bodyKickRoll = 0;
  private bodyKickRollVel = 0;
  private pointerDownDist = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDownButton = -1;
  private sessionActive = false;
  private ctrlHintShown = false;
  private shotBloom = 0;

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
  private decalGeo = new THREE.CircleGeometry(0.036, 10);
  private decalMat = new THREE.MeshBasicMaterial({
    color: 0x121210,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  private rangeHits = 0;
  private rangeShots = 0;
  private rangeScore = 0;
  private lastHitLabel: string | null = null;

  // Active state mirrored from React
  private levels: StationLevels;
  private graphics: GraphicsSettings;
  private timeHour = getLocalRealHour();
  private todState = createTimeOfDayState();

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
    this.renderer.domElement.tabIndex = -1;
    this.renderer.domElement.style.outline = 'none';
    container.appendChild(this.renderer.domElement);

    // Deep unlit cellar void so real window & lamp fixtures drive 100% of illumination
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06080a);
    this.scene.fog = new THREE.FogExp2(0x090b0d, 0.02);

    this.camera = new THREE.PerspectiveCamera(this.graphics.fov, w / h, 0.08, 260);
    this.camera.rotation.order = 'YXZ';

    // Physically-matched colored Bunker GI probe (replaces sterile white RoomEnvironment!)
    // Shiny metals, chrome, glazed tiles, oil-paint dado, wet puddles & varnished wood now reflect
    // the ACTUAL colored interior: cool sky windows, Soviet teal dado, terracotta brick, sage med tiles & warm lamps.
    {
      const giEnvScene = new THREE.Scene();
      const envDisposables: { dispose: () => void }[] = [];
      const addEnvPanel = (
        wP: number,
        hP: number,
        px: number,
        py: number,
        pz: number,
        rx: number,
        ry: number,
        color: number,
        emissive = 1.0,
      ) => {
        const g = new THREE.PlaneGeometry(wP, hP);
        const m = new THREE.MeshBasicMaterial({
          color: new THREE.Color(color).multiplyScalar(emissive),
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(g, m);
        mesh.position.set(px, py, pz);
        mesh.rotation.set(rx, ry, 0);
        giEnvScene.add(mesh);
        envDisposables.push(g, m);
      };
      // Concrete floor bounce (-Y)
      addEnvPanel(20, 20, 0, -4, 0, -Math.PI / 2, 0, 0x3b3e3c, 0.72);
      // Dirty plaster ceiling (+Y) + warm tungsten bulb reflectors
      addEnvPanel(20, 20, 0, 4, 0, Math.PI / 2, 0, 0x454642, 0.65);
      addEnvPanel(2.6, 2.6, -4.2, 3.8, -1.2, Math.PI / 2, 0, 0xffd2a0, 3.6);
      addEnvPanel(2.6, 2.6, 4.2, 3.8, -1.2, Math.PI / 2, 0, 0xffdca8, 3.4);
      addEnvPanel(3.2, 1.8, 0, 3.8, 4.0, Math.PI / 2, 0, 0xe8d9be, 2.6);
      // North wall (-Z): cool grey plaster + Soviet teal dado + bright daylight window strips
      addEnvPanel(20, 4.2, 0, 1.9, -9, 0, 0, 0x5c605e, 0.85);
      addEnvPanel(20, 3.8, 0, -2.1, -9, 0, 0, 0x2d6864, 1.05);
      addEnvPanel(3.6, 1.8, -4.8, 1.6, -8.8, 0, 0, 0xd8ecff, 5.2);
      addEnvPanel(3.6, 1.8, 4.8, 1.6, -8.8, 0, 0, 0xd8ecff, 5.0);
      addEnvPanel(1.8, 0.7, 0, 2.8, -8.8, 0, 0, 0x4fd47a, 2.4);
      // West wall (-X): warm terracotta red brick bounce panel
      addEnvPanel(20, 8, -9, 0, 0, 0, Math.PI / 2, 0x7c3e2c, 0.95);
      // South wall (+Z): pale sage-mint ceramic hospital tile reflection
      addEnvPanel(20, 8, 0, 0, 9, 0, Math.PI, 0x566e64, 0.85);
      // East wall (+X): concrete plaster + faint warm amber range spill
      addEnvPanel(20, 8, 9, 0, 0, 0, -Math.PI / 2, 0x565a58, 0.8);
      addEnvPanel(3.2, 3.0, 8.8, 0.2, -3.5, 0, -Math.PI / 2, 0xdca56c, 1.8);

      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(giEnvScene, 0.035).texture;
      this.scene.environmentIntensity = 0.24;
      pmrem.dispose();
      for (const d of envDisposables) d.dispose();
    }

    // Real physical lights + multi-surface colored GI bounce rig (no flat HemisphereLight wash!)

    // Soft neutral-warm tactical FPS flashlight mounted ahead of receiver/sleeve so gun & hand never blow out white
    this.flashlight = new THREE.SpotLight(0xfff4e0, 15.5, 19, Math.PI / 5.5, 0.56, 1.75);
    this.flashlight.castShadow = !this.isSoftwareGl;
    this.flashlight.shadow.mapSize.set(512, 512);
    this.flashlight.shadow.bias = -0.0008;
    this.camera.add(this.flashlight);
    this.flashlight.position.set(0.16, -0.06, -0.62);
    this.camera.add(this.flashlightTarget);
    this.flashlightTarget.position.set(0, -0.04, -5.5);
    this.flashlight.target = this.flashlightTarget;

    // First-person weapon viewmodels mounted cleanly on camera
    this.weaponRoot.rotation.order = 'YXZ';
    this.camera.add(this.weaponRoot);
    this.weaponViews = {
      makarov: buildWeaponViewModel('makarov'),
      ak74m: buildWeaponViewModel('ak74m'),
      toz34: buildWeaponViewModel('toz34'),
      ksvk: buildWeaponViewModel('ksvk'),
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

    // Textures, Hideout physics world, ragdoll, audio & geometry (Factory is lazily built on entry)
    const initialPack = this.graphics.texturePack ?? 'modernarch';
    this.textures = createTextureLibrary(this.renderer, initialPack);
    this.hideoutPhysics = new BunkerPhysics('hideout');
    this.physics = this.hideoutPhysics;
    this.hideoutPhysics.setDebugVisible(Boolean(this.graphics.showColliders));
    this.hideoutRagdoll = new HumanoidRagdoll(
      this.hideoutPhysics.world,
      this.hideoutPhysics.getRagdollMaterial(),
      this.hideoutPhysics.bounds,
      GROUP_DEFAULT,
      'hideout',
    );
    this.ragdoll = this.hideoutRagdoll;
    this.hideoutRagdoll.setDebugVisible(Boolean(this.graphics.showColliders));
    this.scene.add(this.hideoutRagdoll.debugGroup);
    this.audio = new BunkerAudio();
    this.audio.setSettings(
      this.graphics.audioEnabled,
      this.graphics.masterVolume,
      this.graphics.musicEnabled ?? true,
      this.graphics.musicVolume ?? 0.65,
    );
    this.impactHandler = (sound: Parameters<NonNullable<BunkerPhysics['onImpact']>>[0], speed: number, pos?: { x: number; y: number; z: number }) => {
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
    this.hideoutPhysics.onImpact = this.impactHandler;

    this.built = buildHideoutScene(this.textures, this.hideoutPhysics);
    this.scene.add(this.built.root);
    this.scene.add(this.coopGroup);
    this.camera.add(this.built.atmosphere.flashlightCone);
    this.built.applyStationLevels(this.levels, initialStash);
    this.built.dustPoints.visible = this.graphics.dustEnabled;

    // Post-processing composer (GPU only; skipped on software WebGL for smooth frames)
    if (!this.isSoftwareGl) {
      const pr = this.computePixelRatio();
      const aaMode: AntiAliasingMode = this.graphics.antiAliasing ?? 'smaa_msaa';
      this.currentMsaaSamples = this.getDesiredMsaaSamples(aaMode);
      const composerTarget = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples: this.currentMsaaSamples,
      });
      this.composer = new EffectComposer(this.renderer, composerTarget);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.ssaoPass = new BunkerSSAOPass(
        this.scene,
        this.camera,
        w,
        h,
        [
          this.weaponRoot,
          this.trueBody.root,
          this.muzzleFlash,
          this.built.atmosphere.flashlightCone,
          this.built.exterior.root,
          this.hideoutPhysics.debugGroup,
          this.hideoutRagdoll.debugGroup,
        ],
        [this.weaponRoot, this.trueBody.root],
      );
      this.ssaoPass.aoEnabled = this.graphics.ssaoEnabled ?? true;
      this.ssaoPass.needsDepthOnly = true;
      this.composer.addPass(this.ssaoPass);
      // Real shadow-mapped raymarched volumetric god-rays driven by the ONE single global DirectionalLight sun
      if (this.renderer.capabilities.maxTextureSize < 4096) {
        this.built.sunLight.shadow.mapSize.set(2048, 2048);
      }
      this.volumetricPass = new VolumetricLightPass(
        this.camera,
        this.ssaoPass.depthTexture,
        this.built.sunLight,
        w,
        h,
      );
      this.volumetricPass.setFgMaskTexture(this.ssaoPass.fgMaskTexture);
      this.composer.addPass(this.volumetricPass);
      // Adapt camera exposure on true linear HDR scene BEFORE bloom so bright sunlight never explodes into whiteout halos
      this.adaptPass = new EyeAdaptationPass();
      this.adaptPass.adaptEnabled = this.graphics.eyeAdaptation ?? true;
      this.composer.addPass(this.adaptPass);
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.14, 0.36, 1.18);
      this.bloomPass.enabled = this.graphics.bloomEnabled;
      this.composer.addPass(this.bloomPass);
      // SMAAPass operates in linear-srgb and must execute before OutputPass
      this.smaaPass = new SMAAPass();
      this.smaaPass.enabled = aaMode === 'smaa_msaa' || aaMode === 'smaa';
      this.composer.addPass(this.smaaPass);
      this.composer.addPass(new OutputPass());
      this.clarityPass = new ShaderPass(NeuralClarityShader);
      this.lensDirtTex = buildLensDirtTexture();
      this.clarityPass.uniforms.tLensDirt.value = this.lensDirtTex;
      this.clarityPass.uniforms.uUseAdapt.value = (this.graphics.eyeAdaptation ?? true) ? 1.0 : 0.0;
      this.adaptPass.setGainUniform(this.clarityPass.uniforms.tAdapt);
      this.clarityPass.uniforms.uResolution.value.set(w * pr, h * pr);
      this.clarityPass.uniforms.uSharpness.value = this.graphics.sharpness;
      this.clarityPass.uniforms.uContrast.value = this.graphics.contrast ?? 1.16;
      this.clarityPass.uniforms.uGrain.value = this.graphics.filmGrain;
      this.clarityPass.uniforms.uOptics.value = this.graphics.bodycamOptics ?? 0.85;
      this.clarityPass.uniforms.uLensEffects.value = (this.graphics.lensEffects ?? true) ? 1.0 : 0.0;
      this.clarityPass.uniforms.uLensDirt.value = this.graphics.lensDirt ?? 0.45;
      this.clarityPass.uniforms.uLensFlare.value = this.graphics.lensFlare ?? 0.55;
      this.composer.addPass(this.clarityPass);
      // FXAAPass operates in sRGB (runs after OutputPass & barrel warp when selected)
      this.fxaaPass = new FXAAPass();
      this.fxaaPass.enabled = aaMode === 'fxaa';
      this.composer.addPass(this.fxaaPass);
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }

    this.bindEvents();
    this.updateCameraTransform(0);
    this.lastFrameTs = performance.now();
    this.tick();
  }

  private getDesiredMsaaSamples(mode: AntiAliasingMode): number {
    if (this.isSoftwareGl || mode !== 'smaa_msaa') return 0;
    const caps = this.renderer.capabilities;
    if (!caps.isWebGL2) return 0;
    return Math.min(4, caps.maxSamples || 0);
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
    if (!blocked) {
      this.sessionActive = true;
    } else {
      this.keys.clear();
      this.isFiring = false;
      this.isAiming = false;
      this.isDraggingLook = false;
      this.pointerDownButton = -1;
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
    if (next.timeOfDayMode === 'manual' && typeof next.timeOfDayHour === 'number') {
      this.timeHour = ((next.timeOfDayHour % 24) + 24) % 24;
    } else if (next.timeOfDayMode === 'realtime') {
      this.timeHour = getLocalRealHour();
    }
    this.renderer.toneMappingExposure = next.exposure;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && next.shadowsEnabled;
    this.camera.fov = next.fov;
    this.camera.updateProjectionMatrix();
    this.built.dustPoints.visible = next.dustEnabled;
    this.physics.setDebugVisible(Boolean(next.showColliders));
    this.ragdoll.setDebugVisible(Boolean(next.showColliders));
    this.audio.setSettings(
      next.audioEnabled,
      next.masterVolume,
      next.musicEnabled ?? true,
      next.musicVolume ?? 0.65,
    );
    const desiredPack = next.texturePack ?? 'modernarch';
    this.textures.setTexturePack(desiredPack);
    this.factory?.setTexturePack(desiredPack);

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const pr = this.computePixelRatio();
    const aaMode: AntiAliasingMode = next.antiAliasing ?? 'smaa_msaa';
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    if (this.composer) {
      const desiredSamples = this.getDesiredMsaaSamples(aaMode);
      if (desiredSamples !== this.currentMsaaSamples) {
        this.currentMsaaSamples = desiredSamples;
        const nextTarget = new THREE.WebGLRenderTarget(w, h, {
          type: THREE.HalfFloatType,
          samples: desiredSamples,
        });
        this.composer.reset(nextTarget);
      }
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
    if (this.smaaPass) {
      this.smaaPass.enabled = aaMode === 'smaa_msaa' || aaMode === 'smaa';
    }
    if (this.fxaaPass) {
      this.fxaaPass.enabled = aaMode === 'fxaa';
    }
    if (this.clarityPass) {
      this.clarityPass.uniforms.uSharpness.value = next.sharpness;
      this.clarityPass.uniforms.uContrast.value = next.contrast ?? 1.16;
      this.clarityPass.uniforms.uGrain.value = next.filmGrain;
      this.clarityPass.uniforms.uOptics.value = next.bodycamOptics ?? 0.85;
      this.clarityPass.uniforms.uLensEffects.value = (next.lensEffects ?? true) ? 1.0 : 0.0;
      this.clarityPass.uniforms.uLensDirt.value = next.lensDirt ?? 0.45;
      this.clarityPass.uniforms.uLensFlare.value = next.lensFlare ?? 0.55;
      this.clarityPass.uniforms.uUseAdapt.value = (next.eyeAdaptation ?? true) ? 1.0 : 0.0;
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
    this.parkourAction = 'none';
    this.currentSupportY = 0;
    this.peakFallY = 0;
    this.parkourEyeOffset = this.crouching ? 1.1 : 1.68;
    this.playerPos.set(s.x, this.parkourEyeOffset, s.z);
    this.yaw = s.yaw;
    this.pitch = s.pitch;
    this.playerVel.set(0, 0, 0);
    if (stationId === 'range' && !this.equippedWeapon) {
      this.equipWeapon('ak74m');
    }
  }

  public teleportToParkour(): void {
    const start = this.built.parkourCourse.startSpawn;
    this.parkourAction = 'none';
    this.parkourTimer = 0;
    this.crouching = false;
    this.bipodDeployed = false;
    this.onGround = true;
    this.currentSupportY = 0;
    this.peakFallY = 0;
    this.parkourEyeOffset = 1.68;
    this.playerPos.set(start.x, 1.68, start.z);
    this.yaw = start.yaw;
    this.pitch = start.pitch;
    this.playerVel.set(0, 0, 0);
    this.parkourRunActive = true;
    this.parkourElapsed = 0;
    this.parkourCheckpoint = 0;
    this.parkourHint = this.built.parkourCourse.checkpoints[0]?.hint ?? null;
    this.built.parkourCourse.setActiveCheckpoint(0, true);
    this.audio.unlock();
    this.audio.playCheckpoint();
    this.callbacks.onToast?.('Parkour pálya indítva! Shift: futás · Space: ugrás/vault · C: csúszás');
  }

  private getCurrentEyeHeight(): number {
    if (this.parkourAction === 'slide') return 0.72;
    if (this.parkourAction === 'roll') return 0.78;
    if (this.bipodDeployed) return 0.92;
    if (this.crouching) return 1.1;
    return 1.68;
  }

  private triggerVaultOrMantle(cand: {
    kind: 'vault' | 'mantle';
    targetTopY: number;
    midPos: THREE.Vector3;
    landingPos: THREE.Vector3;
  }): void {
    this.bipodDeployed = false;
    this.crouching = false;
    this.isAiming = false;
    this.parkourAction = cand.kind;
    this.parkourTimer = 0;
    this.parkourDur = cand.kind === 'vault' ? 0.42 : 0.54;
    this.parkourStartPos.copy(this.playerPos);
    const eyeH = 1.68;
    this.parkourMidPos.set(cand.midPos.x, cand.midPos.y + eyeH * 0.88, cand.midPos.z);
    this.parkourEndPos.set(cand.landingPos.x, cand.landingPos.y + eyeH, cand.landingPos.z);
    this.onGround = false;
    this.peakFallY = cand.landingPos.y;
    this.stress = Math.min(1, this.stress + 0.08);
    if (cand.kind === 'vault') this.audio.playVault();
    else this.audio.playMantle();
  }

  private triggerSlide(): void {
    const hSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (hSpeed > 0.2) {
      this.parkourSlideDir.set(this.playerVel.x / hSpeed, 0, this.playerVel.z / hSpeed);
    } else {
      this.parkourSlideDir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    }
    this.bipodDeployed = false;
    this.crouching = true;
    this.isAiming = false;
    this.parkourAction = 'slide';
    this.parkourTimer = 0;
    this.parkourDur = 0.78;
    this.parkourSlideSpeed = Math.max(6.4, Math.min(7.8, hSpeed + 1.8));
    this.parkourSlideCooldown = 0.92;
    this.stress = Math.min(1, this.stress + 0.07);
    this.audio.playSlideStart();
    const p = new THREE.Vector3(this.playerPos.x, this.currentSupportY + 0.08, this.playerPos.z);
    this.built.atmosphere.spawnDustBurst(p, new THREE.Vector3(0, 1, 0), 6, 0.18, 0.65, 0xc8bfa9, 0.26, 0.8, 1.8, 0.12);
  }

  private triggerLandingRoll(dropHeight: number): void {
    this.parkourAction = 'roll';
    this.parkourTimer = 0;
    this.parkourDur = 0.56;
    this.isAiming = false;
    this.crouching = false;
    this.audio.playLandingRoll();
    const p = new THREE.Vector3(this.playerPos.x, this.currentSupportY + 0.08, this.playerPos.z);
    this.built.atmosphere.spawnDustBurst(
      p,
      new THREE.Vector3(0, 1, 0),
      12,
      0.28,
      1.15,
      0xc9c0b0,
      0.38,
      1.05,
      2.3,
      0.16,
    );
    this.built.atmosphere.spawnGritBurst(p, new THREE.Vector3(0, 1, 0), 20, 1.5, 2.2, 0.6, 1.6);
    if (dropHeight > 2.0) {
      this.callbacks.onToast?.(`Taktikai gurulás! (${dropHeight.toFixed(1)} m)`);
    }
  }

  private getParkourHudState(): ParkourHudState {
    const inside = this.built.parkourCourse.isInsideCourse(this.playerPos);
    return {
      active: inside || this.parkourRunActive || this.parkourAction !== 'none' || this.parkourLastFinishMsgTimer > 0,
      action: this.parkourAction,
      running: this.parkourRunActive,
      elapsedSec: this.parkourElapsed,
      bestSec: this.parkourBestSec,
      checkpoint: this.parkourCheckpoint,
      totalCheckpoints: this.built.parkourCourse.checkpoints.length,
      hint: this.parkourHint,
    };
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
    this.bipodDeployed = false;
    this.bipodAnim = 0;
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
      // Start slightly low-ready so the operator physically raises the barrel onto the crosshair
      this.freeAimYaw = 0.08;
      this.freeAimPitch = -0.24;
      this.freeAimYawVel = 0;
      this.freeAimPitchVel = 0;
      this.recoilKickZ = 0;
      this.recoilRotX = 0;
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
    const isScoped = Boolean(spec.id === 'ksvk' && this.adsBlend > 0.65 && this.ragdollState === 'standing');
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
      requiresBrace: Boolean(spec.requiresBrace),
      bipodDeployed: this.bipodDeployed,
      canBrace: this.canBraceCache,
      scoped: isScoped,
    };
  }

  private checkBraceSupport(): boolean {
    if (!this.onGround || this.ragdollState !== 'standing') return false;
    // Crouching plants bipod firmly on the concrete floor
    if (this.crouching) return true;
    // Otherwise allow bracing on low cover, benches, crates, tables or the shooting range counter
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const probeX = this.playerPos.x + fwdX * 0.78;
    const probeZ = this.playerPos.z + fwdZ * 0.78;
    for (const rec of this.physics.staticRecords) {
      if (!rec.active) continue;
      if (rec.maxY < 0.42 || rec.maxY > 1.38) continue;
      if (probeX >= rec.minX - 0.35 && probeX <= rec.maxX + 0.35 && probeZ >= rec.minZ - 0.35 && probeZ <= rec.maxZ + 0.35) {
        return true;
      }
    }
    for (const prop of this.physics.props) {
      if (prop.mass < 6) continue;
      const dx = prop.body.position.x - probeX;
      const dz = prop.body.position.z - probeZ;
      if (Math.hypot(dx, dz) < prop.approxRadius + 0.38 && prop.body.position.y > 0.25 && prop.body.position.y < 1.25) {
        return true;
      }
    }
    return false;
  }

  public toggleBipod(): void {
    if (this.ragdollState !== 'standing') return;
    if (!this.equippedWeapon || !WEAPON_SPECS[this.equippedWeapon].requiresBrace) return;
    if (this.bipodDeployed) {
      this.bipodDeployed = false;
      this.audio.playBipodToggle(false);
      this.callbacks.onToast?.('Villa behajtva');
      return;
    }
    if (!this.checkBraceSupport()) {
      this.audio.playClick();
      this.callbacks.onToast?.('Guggolj le (C) vagy állj asztal/fedezék mellé a letámasztáshoz!');
      return;
    }
    this.bipodDeployed = true;
    this.playerVel.x *= 0.15;
    this.playerVel.z *= 0.15;
    this.audio.playBipodToggle(true);
    this.callbacks.onToast?.('KSVK-94 letámasztva (Z: feloldás)');
  }

  public triggerKnockdown(
    reason: 'recoil' | 'slip',
    impulseDir: THREE.Vector3,
    impulseStrength: number,
    hand?: WeaponHand,
    slipSide?: 'left' | 'right',
  ): void {
    if (this.ragdollState !== 'standing') return;
    this.ragdollState = 'falling';
    this.fallReason = reason;
    this.fallTimer = 0;
    this.fallImpactPlayed = false;
    this.bipodDeployed = false;
    this.isAiming = false;
    this.isFiring = false;
    this.reloading = false;
    this.leanAmount = 0;
    this.stress = Math.min(1, this.stress + (reason === 'recoil' ? 0.52 : 0.42));

    if (this.heldProp) {
      this.physics.setPropHeld(this.heldProp, false);
      this.heldProp = null;
    }

    const eyeH = this.crouching ? 1.1 : 1.68;
    const feetPos = new THREE.Vector3(this.playerPos.x, Math.max(0, this.playerPos.y - eyeH), this.playerPos.z);

    this.physics.setPlayerActive(false);
    this.ragdoll.activate({
      feetPos,
      yaw: this.yaw,
      pitch: this.pitch,
      crouching: this.crouching,
      baseVelocity: this.playerVel,
      reason,
      impulseDir,
      impulseStrength,
      hand,
      slipSide,
    });
    this.trueBody.syncFromRagdoll(this.ragdoll);
  }

  private startRecovery(): void {
    if (this.ragdollState !== 'down') return;
    this.ragdollState = 'recovering';
    this.recoverTimer = 0;
    this.slipCooldown = 1.65;
    this.audio.playGetUp();

    this.ragdoll.getHeadCameraPose(this.recoverStartPos, this.recoverStartQuat, 0);
    const recoverYaw = this.ragdoll.getRecoveryPose(this.recoverTargetPos);
    const pelvisPos = this.ragdoll.bones.pelvis.body.position;
    const recoverFloorY = this.physics.getSupportHeight(
      this.recoverTargetPos.x,
      this.recoverTargetPos.z,
      pelvisPos.y + 0.6,
      0.38,
      0.55,
    );
    const standEye = 1.68;
    this.recoverTargetPos.y = recoverFloorY + standEye;
    this.currentSupportY = recoverFloorY;
    this.recoverTargetYaw = recoverYaw;
    this.recoverTargetQuat.setFromEuler(new THREE.Euler(-0.04, recoverYaw, 0, 'YXZ'));
    this.crouching = false;

    this.ragdoll.deactivate();
    this.trueBody.resetFromRagdoll();
    this.physics.setPlayerActive(true);
    this.playerPos.copy(this.recoverTargetPos);
    this.playerVel.set(0, 0, 0);
    this.physics.resolvePlayerPosition(this.playerPos, 0.38, standEye, this.playerVel);
    this.recoverTargetPos.copy(this.playerPos);
    this.yaw = this.recoverTargetYaw;
    this.pitch = -0.04;
    this.onGround = true;
    this.fallReason = null;
  }

  public toggleFlashlight(): void {
    this.flashlightOn = !this.flashlightOn;
    // Keep visible/castShadow true so Three.js never recompiles MeshPhysicalMaterial shaders on toggle
    this.flashlight.intensity = this.flashlightOn ? 15.5 : 0;
    this.flashlight.shadow.autoUpdate = this.flashlightOn;
    this.audio.unlock();
    this.audio.playClick();
  }

  public toggleDominantHand(): void {
    this.dominantHand = this.dominantHand === 'right' ? 'left' : 'right';
    this.audio.unlock();
    this.audio.playClick();
    this.callbacks.onToast?.(
      this.dominantHand === 'right' ? 'Tartás: Jobb kéz / jobb váll (X)' : 'Tartás: Bal kéz / bal váll (X)',
    );
  }

  public setDominantHand(hand: WeaponHand): void {
    this.dominantHand = hand;
  }

  public toggleColliderDebug(): boolean {
    const next = !this.graphics.showColliders;
    this.graphics = { ...this.graphics, showColliders: next };
    this.physics.setDebugVisible(next);
    this.ragdoll.setDebugVisible(next);
    return next;
  }

  public resetProps(): void {
    this.heldProp = null;
    this.physics.resetProps();
  }

  private async ensureFactoryBuilt(): Promise<void> {
    if (this.factory && this.factoryPhysics && this.factoryRagdoll && this.factoryAI) return;
    if (this.factoryLoadPromise) {
      await this.factoryLoadPromise;
      return;
    }
    this.callbacks.onToast?.('Factory betöltése...');
    this.factoryLoadPromise = (async () => {
      const [{ buildFactoryMap }, { FactoryAIManager }] = await Promise.all([
        import('./factoryMap'),
        import('./factoryAI'),
      ]);
      if (this.disposed) return;
      const pack = this.graphics.texturePack ?? 'modernarch';
      this.factoryPhysics = new BunkerPhysics('factory');
      this.factoryPhysics.setDebugVisible(false);
      this.factoryPhysics.onImpact = this.impactHandler ?? undefined;
      this.factoryRagdoll = new HumanoidRagdoll(
        this.factoryPhysics.world,
        this.factoryPhysics.getRagdollMaterial(),
        this.factoryPhysics.bounds,
        GROUP_DEFAULT,
        'factory',
      );
      this.factoryRagdoll.setDebugVisible(false);
      this.scene.add(this.factoryRagdoll.debugGroup);
      this.scene.add(this.factoryPhysics.debugGroup);
      this.ssaoPass?.addSkipRoot(this.factoryPhysics.debugGroup);
      this.ssaoPass?.addSkipRoot(this.factoryRagdoll.debugGroup);

      this.factory = buildFactoryMap(
        this.textures,
        this.factoryPhysics,
        this.isSoftwareGl,
        this.renderer,
        pack,
      );
      this.factory.root.visible = false;
      this.scene.add(this.factory.root);

      this.factoryAI = new FactoryAIManager(this.factoryPhysics, this.isSoftwareGl);
      this.factoryAI.root.visible = false;
      this.scene.add(this.factoryAI.root);
    })();
    try {
      await this.factoryLoadPromise;
    } finally {
      this.factoryLoadPromise = null;
    }
  }

  public travelToFactory(spawnId: FactorySpawnId = 'forklifts'): void {
    if (!this.factory || !this.factoryAI || !this.factoryPhysics || !this.factoryRagdoll) {
      void this.ensureFactoryBuilt().then(() => {
        if (!this.disposed && this.factory && this.factoryAI && this.factoryPhysics && this.factoryRagdoll) {
          this.travelToFactory(spawnId);
        }
      });
      return;
    }
    const factory = this.factory;
    const factoryAI = this.factoryAI;
    const factoryPhysics = this.factoryPhysics;
    const factoryRagdoll = this.factoryRagdoll;
    const sp = FACTORY_SPAWNS.find((s) => s.id === spawnId) ?? FACTORY_SPAWNS[0];
    if (this.heldProp) {
      this.physics.setPropHeld(this.heldProp, false);
      this.heldProp = null;
    }
    this.activeMap = 'factory';
    this.lastFactorySpawn = sp.id;
    this.playerHp = 100;
    this.damageFlash = 0;
    this.built.root.visible = false;
    if (this.unrecord) this.unrecord.root.visible = false;
    if (this.unrecordAI) {
      this.unrecordAI.root.visible = false;
      this.unrecordAI.deactivateRagdolls();
    }
    this.built.sunLight.visible = true;
    factory.root.visible = true;
    factoryAI.root.visible = true;
    factoryAI.resetAll();
    this.physics = factoryPhysics;
    this.ragdoll = factoryRagdoll;
    const showDbg = Boolean(this.graphics.showColliders);
    this.hideoutPhysics.setDebugVisible(false);
    this.hideoutRagdoll.setDebugVisible(false);
    factoryPhysics.setDebugVisible(showDbg);
    factoryRagdoll.setDebugVisible(showDbg);
    this.camera.far = 160;
    this.camera.updateProjectionMatrix();
    const fog = this.scene.fog as THREE.FogExp2;
    fog.density = 0.0095;

    this.ragdollState = 'standing';
    this.parkourAction = 'none';
    this.parkourRunActive = false;
    this.bipodDeployed = false;
    this.playerPos.set(sp.pos[0], sp.pos[1], sp.pos[2]);
    this.currentSupportY = sp.pos[1] - 1.68;
    this.peakFallY = this.currentSupportY;
    this.playerVel.set(0, 0, 0);
    this.yaw = sp.yaw;
    this.prevYaw = sp.yaw;
    this.pitch = -0.02;
    this.onGround = true;
    this.crouching = false;
    this.leanAmount = 0;
    this.currentTarget = null;
    this.callbacks.onInteractTarget(null);
    this.clearDecals();
    this.audio.unlock();
    this.callbacks.onToast?.(`Factory · ${sp.label}`);
  }

  private respawnPlayerInFactory(): void {
    const sp = FACTORY_SPAWNS.find((s) => s.id === this.lastFactorySpawn) ?? FACTORY_SPAWNS[0];
    this.ragdoll.deactivate();
    this.ragdollState = 'standing';
    this.parkourAction = 'none';
    this.playerHp = 100;
    this.damageFlash = 0.85;
    this.stress = 0.2;
    this.playerPos.set(sp.pos[0], sp.pos[1], sp.pos[2]);
    this.currentSupportY = sp.pos[1] - 1.68;
    this.peakFallY = this.currentSupportY;
    this.playerVel.set(0, 0, 0);
    this.yaw = sp.yaw;
    this.prevYaw = sp.yaw;
    this.pitch = -0.02;
    this.onGround = true;
    this.crouching = false;
    this.leanAmount = 0;
    this.clearDecals();
    this.callbacks.onToast?.(`Elesett! Újraéledés: ${sp.label}`);
  }

  public returnToHideout(extractLabel?: string): void {
    if (this.heldProp) {
      this.physics.setPropHeld(this.heldProp, false);
      this.heldProp = null;
    }
    this.activeMap = 'hideout';
    this.playerHp = 100;
    this.damageFlash = 0;
    this.factory && (this.factory.root.visible = false);
    if (this.unrecord) this.unrecord.root.visible = false;
    if (this.factoryAI) {
      this.factoryAI.root.visible = false;
      this.factoryAI.deactivateRagdolls();
    }
    if (this.unrecordAI) {
      this.unrecordAI.root.visible = false;
      this.unrecordAI.deactivateRagdolls();
    }
    this.built.root.visible = true;
    this.built.sunLight.visible = true;
    this.physics = this.hideoutPhysics;
    this.ragdoll = this.hideoutRagdoll;
    const showDbg = Boolean(this.graphics.showColliders);
    this.factoryPhysics?.setDebugVisible(false);
    this.factoryRagdoll?.setDebugVisible(false);
    this.unrecordPhysics?.setDebugVisible(false);
    this.unrecordRagdoll?.setDebugVisible(false);
    this.hideoutPhysics.setDebugVisible(showDbg);
    this.hideoutRagdoll.setDebugVisible(showDbg);
    this.camera.far = 60;
    this.camera.updateProjectionMatrix();
    const fog = this.scene.fog as THREE.FogExp2;
    fog.density = 0.02;

    this.ragdollState = 'standing';
    this.parkourAction = 'none';
    this.bipodDeployed = false;
    this.playerPos.set(0, 1.68, -4.6);
    this.currentSupportY = 0;
    this.peakFallY = 0;
    this.playerVel.set(0, 0, 0);
    this.yaw = Math.PI;
    this.prevYaw = Math.PI;
    this.pitch = -0.04;
    this.onGround = true;
    this.crouching = false;
    this.leanAmount = 0;
    this.currentTarget = null;
    this.callbacks.onInteractTarget(null);
    this.clearDecals();
    if (extractLabel) {
      this.callbacks.onToast?.(`Kivonulás kész: ${extractLabel} → Pince-94`);
    } else {
      this.callbacks.onToast?.('Visszatértél a Pince-94 búvóhelyre.');
    }
  }

  private getActiveShootableWalls(): THREE.Object3D[] {
    if (this.activeMap === 'factory' && this.factory) return this.factory.shootableWalls;
    if (this.activeMap === 'unrecord' && this.unrecord) return this.unrecord.shootableWalls;
    return this.built.shootableWalls;
  }

  private async ensureUnrecordBuilt(): Promise<void> {
    if (this.unrecord && this.unrecordPhysics && this.unrecordRagdoll && this.unrecordAI) return;
    if (this.unrecordLoadPromise) {
      await this.unrecordLoadPromise;
      return;
    }
    this.callbacks.onToast?.('Unrecord: Bejárat betöltése...');
    this.unrecordLoadPromise = (async () => {
      const [{ buildUnrecordMap }, { UnrecordAIManager }] = await Promise.all([
        import('./unrecordMap'),
        import('./unrecordAI'),
      ]);
      if (this.disposed) return;
      this.unrecordPhysics = new BunkerPhysics('unrecord');
      this.unrecordPhysics.setDebugVisible(false);
      this.unrecordPhysics.onImpact = this.impactHandler ?? undefined;
      this.unrecordRagdoll = new HumanoidRagdoll(
        this.unrecordPhysics.world,
        this.unrecordPhysics.getRagdollMaterial(),
        this.unrecordPhysics.bounds,
        GROUP_DEFAULT,
        'factory',
      );
      this.unrecordRagdoll.setDebugVisible(false);
      this.scene.add(this.unrecordRagdoll.debugGroup);
      this.scene.add(this.unrecordPhysics.debugGroup);
      this.ssaoPass?.addSkipRoot(this.unrecordPhysics.debugGroup);
      this.ssaoPass?.addSkipRoot(this.unrecordRagdoll.debugGroup);

      this.unrecord = buildUnrecordMap(this.unrecordPhysics);
      this.unrecord.root.visible = false;
      this.scene.add(this.unrecord.root);

      this.unrecordAI = new UnrecordAIManager(this.unrecordPhysics, this.isSoftwareGl);
      this.unrecordAI.root.visible = false;
      this.unrecordAI.onCallout = (msg) => this.callbacks.onToast?.(msg);
      this.unrecordAI.onParkour = (kind, pos) => {
        if (pos.distanceTo(this.playerPos) < 22) {
          if (kind === 'vault') this.audio.playVault();
          else if (kind === 'mantle') this.audio.playMantle();
          else this.audio.playJumpLand(0.62);
        }
      };
      this.unrecordAI.onFall = (event, pos) => {
        if (pos.distanceTo(this.playerPos) < 26) {
          if (event === 'slip') {
            this.audio.playSlip();
            this.audio.playBodyFall(0.9);
          } else if (event === 'recoil') {
            this.audio.playBodyFall(1.1);
          } else {
            this.audio.playGetUp();
          }
        }
      };
      this.scene.add(this.unrecordAI.root);
    })();
    try {
      await this.unrecordLoadPromise;
    } finally {
      this.unrecordLoadPromise = null;
    }
  }

  private respawnPlayerInUnrecord(): void {
    if (!this.unrecord) return;
    const sp = this.unrecord.spawn;
    this.ragdoll.deactivate();
    this.ragdollState = 'standing';
    this.parkourAction = 'none';
    this.playerHp = 100;
    this.damageFlash = 0.85;
    this.stress = 0.2;
    this.playerPos.set(sp.pos[0], sp.pos[1], sp.pos[2]);
    this.currentSupportY = sp.pos[1] - 1.68;
    this.peakFallY = this.currentSupportY;
    this.playerVel.set(0, 0, 0);
    this.yaw = sp.yaw;
    this.prevYaw = sp.yaw;
    this.pitch = sp.pitch;
    this.onGround = true;
    this.crouching = false;
    this.leanAmount = 0;
    this.clearDecals();
    this.callbacks.onToast?.('Elesett! Újraéledés: Unrecord Bejárat');
  }

  public travelToUnrecord(): void {
    if (!this.unrecord || !this.unrecordPhysics || !this.unrecordRagdoll || !this.unrecordAI) {
      void this.ensureUnrecordBuilt().then(() => {
        if (!this.disposed && this.unrecord && this.unrecordPhysics && this.unrecordRagdoll && this.unrecordAI) {
          this.travelToUnrecord();
        }
      });
      return;
    }
    if (this.heldProp) {
      this.physics.setPropHeld(this.heldProp, false);
      this.heldProp = null;
    }
    this.activeMap = 'unrecord';
    this.playerHp = 100;
    this.damageFlash = 0;
    this.built.root.visible = false;
    this.built.sunLight.visible = false;
    if (this.factory) this.factory.root.visible = false;
    if (this.factoryAI) {
      this.factoryAI.root.visible = false;
      this.factoryAI.deactivateRagdolls();
    }
    this.unrecord.root.visible = true;
    this.unrecord.sunLight.visible = true;
    this.unrecordAI.root.visible = true;
    this.unrecordAI.resetAll();
    this.physics = this.unrecordPhysics;
    this.ragdoll = this.unrecordRagdoll;
    const showDbg = Boolean(this.graphics.showColliders);
    this.hideoutPhysics.setDebugVisible(false);
    this.hideoutRagdoll.setDebugVisible(false);
    this.factoryPhysics?.setDebugVisible(false);
    this.factoryRagdoll?.setDebugVisible(false);
    this.unrecordPhysics.setDebugVisible(showDbg);
    this.unrecordRagdoll.setDebugVisible(showDbg);

    this.camera.far = 260;
    this.camera.updateProjectionMatrix();
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(this.todState.fogColor);
    fog.density = 0.011;
    this.scene.environmentIntensity = Math.max(0.16, this.todState.envIntensity * 1.65);
    this.unrecord.setDaylight(
      this.todState,
      (performance.now() - this.startTs) / 1000,
      computeUnifiedLampPower(this.levels.generator, this.todState),
    );

    this.ragdollState = 'standing';
    this.parkourAction = 'none';
    this.parkourRunActive = false;
    this.bipodDeployed = false;
    const sp = this.unrecord.spawn;
    this.playerPos.set(sp.pos[0], sp.pos[1], sp.pos[2]);
    this.currentSupportY = 0;
    this.peakFallY = 0;
    this.playerVel.set(0, 0, 0);
    this.yaw = sp.yaw;
    this.prevYaw = sp.yaw;
    this.pitch = sp.pitch;
    this.onGround = true;
    this.crouching = false;
    this.leanAmount = 0;
    this.currentTarget = null;
    this.callbacks.onInteractTarget(null);
    this.clearDecals();
    this.audio.unlock();
    this.callbacks.onToast?.('Unrecord · 1. szoba: Bejárati udvar');
  }

  public attachCoopClient(client: CoopClient | null): void {
    this.coopClient = client;
    if (!client) {
      this.coopSelfId = null;
      this.clearCoopAvatars();
    }
  }

  public clearCoopAvatars(): void {
    for (const av of this.coopAvatars.values()) {
      this.coopGroup.remove(av.root);
      av.dispose();
    }
    this.coopAvatars.clear();
    this.coopPlayerMaps.clear();
  }

  public syncCoopPlayers(players: CoopPlayerState[], selfId: string | null): void {
    this.coopSelfId = selfId;
    const alive = new Set<string>();
    for (const p of players) {
      if (p.id === selfId) continue;
      alive.add(p.id);
      this.applyRemotePlayerMove(p);
    }
    for (const id of [...this.coopAvatars.keys()]) {
      if (!alive.has(id)) this.removeRemotePlayer(id);
    }
  }

  public applyRemotePlayerMove(player: CoopPlayerState): void {
    if (player.id === this.coopSelfId) return;
    this.coopPlayerMaps.set(player.id, player.mapId);
    let av = this.coopAvatars.get(player.id);
    if (!av) {
      av = new CoopAvatar(player);
      this.coopAvatars.set(player.id, av);
      this.coopGroup.add(av.root);
    } else {
      av.applyTarget(player, false);
    }
    av.root.visible = player.mapId === this.activeMap;
  }

  public removeRemotePlayer(id: string): void {
    const av = this.coopAvatars.get(id);
    if (!av) return;
    this.coopGroup.remove(av.root);
    av.dispose();
    this.coopAvatars.delete(id);
    this.coopPlayerMaps.delete(id);
  }

  public playRemoteShot(shot: CoopShotEvent): void {
    if (shot.id === this.coopSelfId || shot.mapId !== this.activeMap) return;
    const origin = new THREE.Vector3(shot.ox, shot.oy, shot.oz);
    const dir = new THREE.Vector3(shot.dx, shot.dy, shot.dz).normalize();
    const end = origin.clone().addScaledVector(dir, 30);
    const tGeo = new THREE.BufferGeometry().setFromPoints([origin, end]);
    const tMat = new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.78 });
    const line = new THREE.Line(tGeo, tMat);
    this.scene.add(line);
    this.activeTracers.push({ line, life: 0.08, maxLife: 0.08 });
    const dist = origin.distanceTo(this.playerPos);
    if (dist < 42 && shot.weapon) {
      this.audio.playGunshot(shot.weapon);
    }
  }

  private clearDecals(): void {
    while (this.worldDecals.length > 0) {
      this.scene.remove(this.worldDecals.pop()!);
    }
  }

  public getActiveMap(): MapId {
    return this.activeMap;
  }

  private getCurrentZoneName(): string {
    if (this.activeMap === 'factory' && this.factory) {
      return this.factory.zoneNameAt(this.playerPos);
    }
    if (this.activeMap === 'unrecord' && this.unrecord) {
      return this.unrecord.zoneNameAt(this.playerPos);
    }
    const x = this.playerPos.x;
    const z = this.playerPos.z;
    if (this.built.parkourCourse.isInsideCourse(this.playerPos)) return 'Parkour kiképző pálya';
    if (x > 11.4 && z >= -8.7 && z <= -3.0) return 'Pincei lőtér (5–15 m)';
    if (x < -5.5 && z > 3.6) return 'Generátor fülke';
    if (x < -6.5) return 'Raktár (Stash)';
    if (x > 6.5 && z > 3.8) return 'Orvosi sarok';
    if (x > 6.5) return 'Műhely';
    if (z < -5.2) return 'Páncélajtó / Kijárat';
    if (z > 5.8) return 'Szellőző zóna';
    return 'Központi pincecsarnok';
  }

  private static readonly BLOCKED_BROWSER_CODES = new Set([
    'Tab',
    'Backspace',
    'Space',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Home',
    'End',
    'PageUp',
    'PageDown',
    'AltLeft',
    'AltRight',
    'ControlLeft',
    'ControlRight',
    'MetaLeft',
    'MetaRight',
    'ContextMenu',
    'Slash',
    'Quote',
    'F1',
    'F2',
    'F3',
    'F4',
    'F5',
    'F6',
    'F7',
    'F8',
    'F9',
    'F10',
    'F11',
    'F12',
  ]);

  private onKeyDown = (e: KeyboardEvent) => {
    const hasModifier = e.ctrlKey || e.metaKey || e.altKey;

    if (e.code === 'Tab') {
      e.preventDefault();
      if (!e.repeat && !hasModifier) {
        this.callbacks.onShortcutToggle('stash');
      }
      return;
    }

    if (!hasModifier && !e.repeat) {
      if (e.code === 'KeyI') {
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
      if (e.code === 'KeyN') {
        this.callbacks.onShortcutToggle('time');
        return;
      }
      if (e.code === 'KeyM') {
        this.callbacks.onShortcutToggle('factory_map');
        return;
      }
    }

    if (this.inputBlocked) return;

    // Block browser shortcuts & navigation keys during active gameplay (do NOT return early
    // because Left Ctrl is bound to crouch/slide, so Ctrl+W/A/S/D/R/F/etc. must still play!).
    if (hasModifier || HideoutEngine.BLOCKED_BROWSER_CODES.has(e.code)) {
      e.preventDefault();
      e.stopPropagation();
    }

    this.keys.add(e.code);
    if (this.ragdollState !== 'standing') {
      if (this.ragdollState === 'down' && (e.code === 'Space' || e.code === 'KeyW' || e.code === 'KeyE')) {
        this.startRecovery();
      }
      return;
    }

    if (e.code === 'Digit1') {
      this.equipWeapon('makarov');
    } else if (e.code === 'Digit2') {
      this.equipWeapon('ak74m');
    } else if (e.code === 'Digit3') {
      this.equipWeapon('toz34');
    } else if (e.code === 'Digit4') {
      this.equipWeapon('ksvk');
    } else if (e.code === 'Digit0') {
      if (this.equippedWeapon) this.equipWeapon(null);
    } else if (e.code === 'KeyR') {
      this.startReload();
    } else if (e.code === 'KeyZ') {
      if (!e.repeat) this.toggleBipod();
    } else if (e.code === 'KeyV' && this.equippedWeapon && WEAPON_SPECS[this.equippedWeapon].canToggleAuto) {
      if (e.repeat) return;
      const next: FireMode = this.fireModeByWeapon[this.equippedWeapon] === 'auto' ? 'semi' : 'auto';
      this.fireModeByWeapon[this.equippedWeapon] = next;
      this.audio.playClick();
      this.callbacks.onToast?.(`Tűzmód: ${next === 'auto' ? 'Sorozat' : 'Egyes lövés'}`);
    } else if (e.code === 'KeyT' && this.built.shootingRange.isInsideRange(this.playerPos)) {
      if (!e.repeat) this.cycleRangeDistance();
    } else if (e.code === 'KeyY' && this.built.shootingRange.isInsideRange(this.playerPos)) {
      if (!e.repeat) this.resetRange();
    } else if (e.code === 'KeyF') {
      if (!e.repeat) this.toggleFlashlight();
    } else if (e.code === 'KeyX') {
      if (!e.repeat) this.toggleDominantHand();
    } else if (e.code === 'KeyK') {
      if (!e.repeat) this.toggleColliderDebug();
    } else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      const delta = e.code === 'BracketRight' ? 1.0 : -1.0;
      this.timeHour = ((this.timeHour + delta) % 24 + 24) % 24;
      this.graphics = { ...this.graphics, timeOfDayMode: 'manual', timeOfDayHour: this.timeHour };
      evaluateTimeOfDay(this.timeHour, this.todState);
      this.callbacks.onTimeChange?.(this.timeHour);
      this.callbacks.onToast?.(`Napszak: ${this.todState.formattedClock} · ${this.todState.label}`);
    } else if (e.code === 'ControlLeft') {
      // Do not bind crouch to Ctrl — Ctrl+W closes the browser tab immediately in iframes & Firefox.
      if (!e.repeat && !this.ctrlHintShown) {
        this.ctrlHintShown = true;
        this.callbacks.onToast?.('Guggolás / csúszás: C (a Ctrl+W bezárja a böngészőlapot)');
      }
    } else if (e.code === 'KeyC') {
      // Ignore OS key-repeat so holding C never rapidly toggles crouch (causing violent shaking),
      // and ignore mid-parkour/mid-slide so crouch state cannot get corrupted during transitions.
      if (e.repeat || this.parkourAction !== 'none') {
        return;
      }
      const hSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
      if (this.onGround && hSpeed >= 3.55 && this.parkourSlideCooldown <= 0 && !this.crouching) {
        this.triggerSlide();
        return;
      }
      if (this.crouching) {
        // Prevent standing up if directly under a low slide-under hazard duct
        const feetY = this.currentSupportY;
        const ceilY = this.physics.ceilingClearanceAt(this.playerPos.x, this.playerPos.z, feetY, 0.38);
        if (ceilY - feetY < 1.74) {
          return;
        }
      }
      const nextCrouch = !this.crouching;
      if (this.bipodDeployed && nextCrouch) this.bipodDeployed = false;
      this.crouching = nextCrouch;
    } else if (e.code === 'Space') {
      if (e.repeat) return;
      this.audio.unlock();
      // Slide-jump cancel into energetic sprint leap
      if (this.parkourAction === 'slide') {
        const feetY = this.currentSupportY;
        const ceilY = this.physics.ceilingClearanceAt(this.playerPos.x, this.playerPos.z, feetY, 0.38);
        if (ceilY - feetY >= 1.74) {
          this.parkourAction = 'none';
          this.crouching = false;
          this.playerVel.y = 5.8;
          this.onGround = false;
          this.audio.playVault();
        }
        return;
      }
      if (this.parkourAction !== 'none') return;

      // Try vault or ledge mantle first when facing an obstacle/platform
      _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const eyeH = this.getCurrentEyeHeight();
      const cand = this.physics.detectVaultOrMantle(this.playerPos, eyeH, _forward, 0.38);
      if (cand) {
        this.triggerVaultOrMantle(cand);
        return;
      }

      if (this.onGround) {
        if (this.bipodDeployed) this.bipodDeployed = false;
        this.playerVel.y = 5.85;
        this.onGround = false;
      }
    } else if (e.code === 'KeyE') {
      if (e.repeat) return;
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
        } else if (this.currentTarget.kind === 'extract' && this.currentTarget.extractId) {
          this.audio.playUpgrade();
          this.callbacks.onFactoryExtract?.(this.currentTarget.extractId, this.currentTarget.label);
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
    if (!this.inputBlocked && (e.code === 'AltLeft' || e.code === 'AltRight' || e.code === 'F10' || e.code === 'ContextMenu')) {
      e.preventDefault();
      e.stopPropagation();
    }
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.inputBlocked || this.ragdollState !== 'standing') return;
    const isKsvkScope = this.equippedWeapon === 'ksvk' && this.isAiming;
    const sens = 0.0021 * this.graphics.sensitivity * (isKsvkScope ? 0.28 : this.isAiming ? 0.62 : 1.0);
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

    // Camera responds directly to mouse (accurate crosshair look), while hands & weapon
    // physically resist instantaneous rotation and swing back onto the crosshair target.
    this.yaw += dYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, -1.32, 1.32);

    const lagScale = this.isAiming ? 0.42 : 1.0;
    if (this.equippedWeapon) {
      const h = WEAPON_HANDLING[this.equippedWeapon];
      const inertiaShare = this.isAiming ? 0.24 : 0.56;
      this.freeAimYaw = THREE.MathUtils.clamp(this.freeAimYaw - dYaw * inertiaShare, -0.44, 0.44);
      this.freeAimPitch = THREE.MathUtils.clamp(this.freeAimPitch - dPitch * inertiaShare, -0.34, 0.34);
      this.freeAimYawVel = THREE.MathUtils.clamp(
        this.freeAimYawVel + rawDx * 0.0085 * lagScale * h.lagScale,
        -h.maxAngVelHip,
        h.maxAngVelHip,
      );
      this.freeAimPitchVel = THREE.MathUtils.clamp(
        this.freeAimPitchVel + rawDy * 0.007 * lagScale * h.lagScale,
        -h.maxAngVelHip,
        h.maxAngVelHip,
      );
    } else {
      this.freeAimYawVel += THREE.MathUtils.clamp(rawDx * 0.0115 * lagScale, -3.2, 3.2);
      this.freeAimPitchVel += THREE.MathUtils.clamp(rawDy * 0.0095 * lagScale, -2.6, 2.6);
    }
    this.handLagVelX += THREE.MathUtils.clamp(-rawDx * 0.0062 * lagScale, -1.75, 1.75);
    this.handLagVelY += THREE.MathUtils.clamp(rawDy * 0.0052 * lagScale, -1.45, 1.45);
    this.handRollVel += THREE.MathUtils.clamp(-rawDx * 0.0165 * lagScale, -3.1, 3.1);

    this.swayX = THREE.MathUtils.clamp(this.swayX - rawDx * 0.0005, -0.05, 0.05);
    this.swayY = THREE.MathUtils.clamp(this.swayY + rawDy * 0.00042, -0.04, 0.04);
  };

  // Use mousedown/mouseup instead of pointerdown/pointerup: by the W3C Pointer Events spec,
  // pressing LMB while RMB is already held only emits pointermove (with updated buttons mask),
  // NOT pointerdown — which prevented shooting while aiming (ADS).
  private onMouseDown = (e: MouseEvent) => {
    if (this.inputBlocked) return;
    this.renderer.domElement.focus({ preventScroll: true });
    window.focus();
    if (e.button === 0 || e.button === 1 || e.button === 2 || e.button === 3 || e.button === 4) {
      e.preventDefault();
    }
    if (this.ragdollState !== 'standing') return;
    this.audio.unlock();

    if (e.button === 2) {
      if (this.heldProp) {
        this.throwHeldProp();
        return;
      }
      if (this.equippedWeapon && !this.reloading) {
        this.isAiming = true;
      }
      return;
    }

    if (e.button === 0) {
      this.pointerDownButton = 0;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.pointerDownDist = 0;

      if (this.heldProp && this.pointerLocked) {
        this.throwHeldProp();
        return;
      }

      if (this.equippedWeapon && (this.pointerLocked || this.isAiming)) {
        this.isFiring = true;
        this.tryFireShot();
        return;
      }

      if (!this.pointerLocked) {
        this.isDraggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
    }
  };

  private onContextMenu = (e: MouseEvent) => {
    if (!this.inputBlocked || e.target === this.renderer.domElement) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  private onAuxClick = (e: MouseEvent) => {
    if (!this.inputBlocked || e.target === this.renderer.domElement) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.inputBlocked && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
    }
  };

  private onWindowBlur = () => {
    this.keys.clear();
    this.isFiring = false;
    this.isAiming = false;
    this.isDraggingLook = false;
    this.pointerDownButton = -1;
  };

  private onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (this.sessionActive) {
      e.preventDefault();
      e.returnValue = '';
    }
  };

  private static readonly LOCKED_KEYBOARD_CODES = [
    'KeyA', 'KeyB', 'KeyC', 'KeyD', 'KeyE', 'KeyF', 'KeyG', 'KeyH', 'KeyI', 'KeyJ',
    'KeyK', 'KeyL', 'KeyM', 'KeyN', 'KeyO', 'KeyP', 'KeyQ', 'KeyR', 'KeyS', 'KeyT',
    'KeyU', 'KeyV', 'KeyW', 'KeyX', 'KeyY', 'KeyZ',
    'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4',
    'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9',
    'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
    'Tab', 'Space', 'Backspace', 'Minus', 'Equal', 'BracketLeft', 'BracketRight',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Home', 'End', 'PageUp', 'PageDown',
    'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight',
    'ContextMenu',
  ];

  public async lockKeyboard(): Promise<'locked' | 'iframe' | 'unsupported' | 'denied'> {
    const kb = (navigator as Navigator & {
      keyboard?: {
        lock?: (keyCodes?: string[]) => Promise<void>;
        unlock?: () => void;
      };
    }).keyboard;
    if (!kb?.lock) return 'unsupported';
    if (!document.fullscreenElement) return 'denied';
    try {
      await kb.lock(HideoutEngine.LOCKED_KEYBOARD_CODES);
      return 'locked';
    } catch {
      return window.self !== window.top ? 'iframe' : 'denied';
    }
  }

  private syncKeyboardLock = () => {
    const kb = (navigator as Navigator & {
      keyboard?: {
        lock?: (keyCodes?: string[]) => Promise<void>;
        unlock?: () => void;
      };
    }).keyboard;
    if (!kb) return;
    if (document.fullscreenElement) {
      void this.lockKeyboard();
    } else {
      kb.unlock?.();
    }
  };

  private onFullscreenChange = () => {
    this.syncKeyboardLock();
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      // Allow crisp single-click firing in drag-look mode when pointer lock is unavailable
      if (
        !this.pointerLocked &&
        !this.isFiring &&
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
      this.pointerDownButton = -1;
    } else if (e.button === 2) {
      this.isAiming = false;
    }
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (this.pointerLocked) {
      this.renderer.domElement.focus({ preventScroll: true });
      window.focus();
    }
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
    if (!this.equippedWeapon || this.reloading || this.fireCooldown > 0 || this.ragdollState !== 'standing') return;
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
    const shotStress = spec.id === 'ksvk' ? 0.42 : spec.id === 'toz34' ? 0.25 : spec.id === 'makarov' ? 0.11 : 0.07;
    const emptyBonus = this.ammoByWeapon[this.equippedWeapon] === 0 ? 0.18 : 0;
    this.stress = Math.min(1, this.stress + shotStress + emptyBonus);

    // Ensure world matrices reflect current barrel tilt BEFORE sampling muzzle & chamber
    this.camera.updateMatrixWorld(true);
    const view = this.weaponViews[this.equippedWeapon];
    view.muzzlePoint.getWorldPosition(_muzzleWorld);
    view.muzzlePoint.getWorldQuaternion(_barrelQuat);
    _barrelDir.set(0, 0, -1).applyQuaternion(_barrelQuat).normalize();

    // Chamber/breech point along barrel axis so a barrel pressed into cover cannot shoot through it
    _breechWorld.set(0, view.muzzlePoint.position.y, -0.04);
    view.group.localToWorld(_breechWorld);
    const barrelLen = _breechWorld.distanceTo(_muzzleWorld);

    // Recoil kick + bolt blowback + shoulder/hand-dependent body pushback & twist
    const bracedFactor = spec.requiresBrace && this.bipodDeployed ? 0.14 : 1.0;
    const adsFactor = (this.isAiming ? 0.68 : 1.0) * (spec.requiresBrace && this.bipodDeployed ? 0.28 : 1.0);
    const bodyProfile = BODY_RECOIL[spec.id];
    const handSign = this.dominantHand === 'right' ? 1 : -1;
    // Unbraced mid-air gets full Newton 3rd-law shove; crouched stance absorbs more
    const stanceMult = !this.onGround ? 1.45 : this.crouching ? 0.78 : 1.0;
    // Shouldered long guns transmit more linear push directly into the chest when ADS
    const braceTwistMult = this.isAiming && bodyProfile.isShouldered ? 0.72 : 1.0;

    this.recoilKickZ = Math.min(0.18, this.recoilKickZ + spec.recoilKickBack * (spec.requiresBrace && this.bipodDeployed ? 0.45 : 1.0));
    this.recoilRotX = Math.min(0.32, this.recoilRotX + spec.recoilPitch * 1.45 * adsFactor);
    this.boltKick = 1.0;
    this.camRecoilPitch += spec.recoilPitch * adsFactor;
    // Shoulder lever arm twists torso & aim slightly toward the firing shoulder
    this.camRecoilYaw +=
      (-handSign * bodyProfile.shoulderTwist * braceTwistMult +
        (Math.random() - 0.5) * 2 * spec.recoilYaw * adsFactor) *
      bracedFactor;

    // Push shooter's physical body opposite the real barrel direction (+ slight shoulder lateral drift)
    const knockX = -_barrelDir.x;
    const knockZ = -_barrelDir.z;
    const knockLen = Math.hypot(knockX, knockZ);
    const knockVec = new THREE.Vector3(knockX, 0, knockZ);
    if (knockLen > 0.001) {
      const nX = knockX / knockLen;
      const nZ = knockZ / knockLen;
      knockVec.set(nX, 0, nZ);
      const pushDv = bodyProfile.bodyPushSpeed * stanceMult * bracedFactor;
      const latSign = handSign * (bodyProfile.isShouldered ? 0.14 : 0.06);
      // Horizontal right perpendicular to forward (-nX, -nZ) is (nZ, -nX)
      this.playerVel.x += nX * pushDv - nZ * pushDv * latSign;
      this.playerVel.z += nZ * pushDv + nX * pushDv * latSign;
    }

    // Physical head/chest jolt & roll toward firing shoulder
    this.bodyKickBackVel += bodyProfile.camBackKick * 22 * stanceMult * bracedFactor;
    this.bodyKickSideVel += handSign * bodyProfile.camBackKick * 5.2 * stanceMult * bracedFactor;
    this.bodyKickRollVel += -handSign * bodyProfile.camRollKick * 12 * braceTwistMult * stanceMult * bracedFactor;

    // Drive visible operator torso/shoulder/arm rig (same API usable by future NPC rigs)
    this.trueBody.applyRecoil(
      bodyProfile.torsoJolt * stanceMult * bracedFactor,
      bodyProfile.isShouldered,
      this.dominantHand,
    );

    // Muzzle flash placement (matches rotated free-aim barrel tip & direction precisely)
    const mLocal = view.muzzlePoint.position.clone().applyEuler(this.weaponRoot.rotation);
    this.muzzleFlash.position.copy(this.weaponRoot.position).add(mLocal);
    this.muzzleFlash.rotation.copy(this.weaponRoot.rotation);
    this.muzzleFlash.rotateZ(Math.random() * Math.PI * 2);
    const fScale = spec.id === 'ksvk' ? 2.5 : spec.id === 'toz34' ? 1.7 : spec.id === 'ak74m' ? 1.15 : 0.72;
    this.muzzleFlash.scale.setScalar(fScale * (0.85 + Math.random() * 0.3));
    this.muzzleFlash.visible = true;
    this.muzzleLight.intensity = spec.id === 'ksvk' ? 28 : spec.id === 'toz34' ? 18 : spec.id === 'ak74m' ? 12 : 7;
    this.muzzleLight.position.copy(this.muzzleFlash.position);
    this.muzzleFlashTimer = spec.id === 'ksvk' ? 0.075 : 0.045;
    // Brief CMOS auto-exposure blowout & chest-camera shockwave shake on discharge
    const flashPow = spec.id === 'ksvk' ? 1.0 : spec.id === 'toz34' ? 0.78 : spec.id === 'ak74m' ? 0.42 : 0.28;
    this.muzzleExpFlash = Math.min(1.0, this.muzzleExpFlash + flashPow);
    this.camShake = Math.min(1.0, this.camShake + (spec.id === 'ksvk' ? 0.95 : spec.id === 'toz34' ? 0.65 : spec.id === 'ak74m' ? 0.26 : 0.16));

    // If a heavy anti-materiel weapon is fired WITHOUT bracing its bipod, knock the shooter straight into ragdoll!
    const shouldKnockdown = Boolean(bodyProfile.unbracedKnockdown && !this.bipodDeployed);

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

    // True barrel ballistics: dynamic spread scales with movement, stance, bipod & sustained fire bloom
    // so stock weapons are noticeably imperfect and future attachments can improve precision meaningfully.
    const baseSpread = this.isAiming ? spec.spreadAds : spec.spreadHip;
    const hSpeedNow = Math.hypot(this.playerVel.x, this.playerVel.z);
    const moveSpreadMult = 1 + Math.min(1, hSpeedNow / 4.2) * (this.isAiming ? 0.55 : 0.35);
    const stanceSpreadMult = spec.requiresBrace && this.bipodDeployed ? 0.36 : this.crouching ? 0.8 : 1.0;
    const bloomAdd = this.shotBloom * (this.isAiming ? 0.018 : 0.028);
    const spread = baseSpread * moveSpreadMult * stanceSpreadMult + bloomAdd;
    this.shotBloom = Math.min(
      1.0,
      this.shotBloom + (spec.id === 'ak74m' ? 0.24 : spec.id === 'makarov' ? 0.32 : 0.55),
    );
    const muzzleWorld = _muzzleWorld.clone();
    const barrelDir = _barrelDir.clone();

    // Orthogonal basis around barrel axis for mechanical spread
    _barrelRight.crossVectors(barrelDir, _up);
    if (_barrelRight.lengthSq() < 0.0001) {
      _barrelRight.set(1, 0, 0).applyQuaternion(_barrelQuat);
    }
    _barrelRight.normalize();
    _barrelUp.crossVectors(_barrelRight, barrelDir).normalize();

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

    // Punchy elastic recoil kick on the hands (drives the actual barrel off target physically!)
    const recScale = spec.id === 'toz34' ? 1.95 : spec.id === 'ak74m' ? 1.15 : 0.85;
    const adsRec = this.isAiming ? 0.62 : 1.0;
    this.handLagVelZ += 0.68 * recScale * adsRec;
    this.handLagVelY += 0.24 * recScale * adsRec;
    this.handLagVelX += (Math.random() - 0.5) * 0.26 * recScale * adsRec;
    this.freeAimPitchVel += 1.5 * recScale * adsRec;
    this.freeAimYawVel += (Math.random() - 0.5) * 1.15 * recScale * adsRec;
    this.handRollVel += (Math.random() - 0.5) * 2.2 * recScale * adsRec;

    const propMeshes = this.physics.props.map((p) => p.mesh);
    const rangeTargets = this.getActiveShootableWalls();

    // Anti-wall-clipping check between receiver and muzzle
    let shotOrigin = muzzleWorld;
    if (barrelLen > 0.05) {
      this.shotRaycaster.set(_breechWorld, barrelDir);
      this.shotRaycaster.far = barrelLen;
      const boreWall = this.shotRaycaster.intersectObjects(rangeTargets, false)[0];
      const boreProp = this.shotRaycaster.intersectObjects(propMeshes, true)[0];
      if (boreWall || boreProp) {
        shotOrigin = _breechWorld.clone();
      }
    }

    if (this.activeMap === 'factory' && this.factoryAI) {
      this.factoryAI.notifyGunshot(shotOrigin);
    } else if (this.activeMap === 'unrecord' && this.unrecordAI) {
      this.unrecordAI.notifyGunshot(shotOrigin);
    }
    this.coopClient?.sendShoot({
      weapon: this.equippedWeapon,
      ox: shotOrigin.x,
      oy: shotOrigin.y,
      oz: shotOrigin.z,
      dx: barrelDir.x,
      dy: barrelDir.y,
      dz: barrelDir.z,
    });

    const baseDamage =
      spec.id === 'ksvk' ? 160 : spec.id === 'ak74m' ? 38 : spec.id === 'toz34' ? 20 : 28;
    let anyRangeHit = false;
    let anyEnemyHit = false;
    let anyEnemyHead = false;
    let anyMetal = false;
    let anyGong = false;
    let anyPaper = false;
    const nowSec = performance.now() / 1000;

    for (let p = 0; p < spec.pellets; p++) {
      const sx = (Math.random() - 0.5) * 2 * spread;
      const sy = (Math.random() - 0.5) * 2 * spread;
      _pelletDir
        .copy(barrelDir)
        .addScaledVector(_barrelRight, sx)
        .addScaledVector(_barrelUp, sy)
        .normalize();
      this.shotRaycaster.set(shotOrigin, _pelletDir);
      this.shotRaycaster.far = 48;

      const wallHits = this.shotRaycaster.intersectObjects(rangeTargets, false);
      const propHits = this.shotRaycaster.intersectObjects(propMeshes, true);
      const activeAI =
        this.activeMap === 'factory'
          ? this.factoryAI
          : this.activeMap === 'unrecord'
            ? this.unrecordAI
            : null;
      const enemyHits = activeAI ? this.shotRaycaster.intersectObjects(activeAI.hitMeshes, false) : [];

      const bestWall = wallHits[0];
      const bestProp = propHits[0];
      const bestEnemy = enemyHits[0];
      const bestWorldDist = Math.min(
        bestWall ? bestWall.distance : Infinity,
        bestProp ? bestProp.distance : Infinity,
      );
      const hitEnemyCloser = Boolean(bestEnemy && bestEnemy.distance < bestWorldDist);
      const hitPropCloser = Boolean(
        !hitEnemyCloser && bestProp && (!bestWall || bestProp.distance < bestWall.distance),
      );

      let endPoint = shotOrigin
        .clone()
        .addScaledVector(_pelletDir, 36);

      if (hitEnemyCloser && bestEnemy && activeAI) {
        const res = activeAI.tryHitEnemy(
          bestEnemy.object,
          bestEnemy.point,
          this.shotRaycaster.ray.direction,
          baseDamage,
          spec.impulse,
        );
        if (res) {
          endPoint.copy(res.point);
          this.spawnSparks(
            res.point,
            res.hitCorpse ? 0x8d2b25 : res.zone === 'head' ? 0xe84d3d : 0xa62a22,
            res.hitCorpse ? 4 : 6,
          );
          if (!res.hitCorpse) {
            anyEnemyHit = true;
            if (res.zone === 'head') anyEnemyHead = true;
            if (res.killed) {
              this.callbacks.onToast?.(
                res.zone === 'head' ? `Fejlövés! · ${res.enemyName}` : `Kiiktatva: ${res.enemyName}`,
              );
            }
          }
        }
      } else if (hitPropCloser && bestProp) {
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
          ? bestWall.face.normal.clone().transformDirection(bestWall.object.matrixWorld).normalize()
          : this.shotRaycaster.ray.direction.clone().negate();
        if (hitNormal.dot(this.shotRaycaster.ray.direction) > 0) hitNormal.negate();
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
            decal.position.copy(bestWall.point).addScaledVector(hitNormal, 0.012);
            decal.lookAt(decal.position.clone().add(hitNormal));
            this.scene.add(decal);
            this.worldDecals.push(decal);
            if (this.worldDecals.length > 120) {
              this.scene.remove(this.worldDecals.shift()!);
            }
          }
        }
      }

      // Fast golden tracer line from true shot origin
      const tGeo = new THREE.BufferGeometry().setFromPoints([shotOrigin, endPoint]);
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
    } else if (anyEnemyHit) {
      this.callbacks.onHitMarker?.(anyEnemyHead);
    }
    if (anyMetal) {
      this.audio.playSteelHit(anyGong);
    } else if (anyPaper) {
      this.audio.playPaperHit();
    }

    if (shouldKnockdown) {
      this.callbacks.onToast?.('A 12,7 mm visszarúgása fellökött! (Z: villa letámasztása)');
      this.triggerKnockdown('recoil', knockVec, stanceMult * 1.18, this.dominantHand);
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
    const combatTension =
      this.activeMap === 'unrecord' && this.unrecordAI
        ? this.unrecordAI.getCombatTension(this.playerPos)
        : this.activeMap === 'factory' && this.factoryAI
          ? this.factoryAI.getCombatTension(this.playerPos)
          : 0;
    const lowHpFloor =
      this.activeMap === 'unrecord' || this.activeMap === 'factory'
        ? Math.max(0, (55 - this.playerHp) / 55) * 0.42
        : 0;
    const stressFloor = Math.min(0.68, Math.max(lowHpFloor, combatTension * 0.68));

    if (isSprinting) {
      this.stress = Math.min(1, this.stress + dt * 0.14);
    } else if (this.stress < stressFloor) {
      // Being actively hunted or wounded steadily pulls heart rate up
      this.stress = Math.min(stressFloor, this.stress + dt * 0.16);
    } else {
      const decay = hSpeed < 0.3 ? 0.105 : 0.064;
      this.stress = Math.max(stressFloor, this.stress - dt * decay);
    }

    // Derive natural smoothed BPM (68 resting -> 178 full combat adrenaline)
    const targetBpm = 68 + this.stress * 110 + (isSprinting ? 8 : 0);
    const bpmRate = targetBpm > this.heartRateBpm ? 4.2 : 2.8;
    this.heartRateBpm += (targetBpm - this.heartRateBpm) * (1 - Math.exp(-bpmRate * dt));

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

    if (this.shotBloom > 0) {
      this.shotBloom = Math.max(0, this.shotBloom - dt * 1.35);
    }

    // Handle full-auto firing while mouse button is held
    if (
      this.isFiring &&
      (this.pointerLocked || this.isAiming) &&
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
      const activeWalls = this.getActiveShootableWalls();
      const wHits = this.wallRaycaster.intersectObjects(activeWalls, false);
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
    this.weaponRoot.visible = this.ragdollState === 'standing' || this.ragdollState === 'recovering';
    if (this.equippedWeapon) {
      const wid = this.equippedWeapon;
      const spec = WEAPON_SPECS[wid];
      const view = this.weaponViews[wid];

      this.canBraceCache = Boolean(spec.requiresBrace && this.checkBraceSupport());
      // Smoothly deploy / fold KSVK articulated bipod legs
      this.bipodAnim = THREE.MathUtils.damp(this.bipodAnim, this.bipodDeployed ? 1 : 0, 12, dt);
      if (view.bipodLegs) {
        const foldX = -Math.PI * 0.49;
        const openX = 0.06;
        view.bipodLegs[0].rotation.x = THREE.MathUtils.lerp(foldX, openX, this.bipodAnim);
        view.bipodLegs[1].rotation.x = THREE.MathUtils.lerp(foldX, openX, this.bipodAnim);
        view.bipodLegs[0].rotation.z = THREE.MathUtils.lerp(-0.04, -0.34, this.bipodAnim);
        view.bipodLegs[1].rotation.z = THREE.MathUtils.lerp(0.04, 0.34, this.bipodAnim);
      }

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

      // Crosshair aim convergence: raycast from eye center to find what the player is looking at,
      // then drive the barrel toward that point using weapon-specific spring-damper physics.
      this.camera.updateMatrixWorld(true);
      this.aimRaycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
      this.aimRaycaster.far = 45;
      const activeAimWalls = this.getActiveShootableWalls();
      const aimWall = this.aimRaycaster.intersectObjects(activeAimWalls, false)[0];
      const aimProp = this.aimRaycaster.intersectObjects(
        this.physics.props.map((p) => p.mesh),
        true,
      )[0];
      const hitDist =
        aimWall && aimProp
          ? Math.min(aimWall.distance, aimProp.distance)
          : aimWall
            ? aimWall.distance
            : aimProp
              ? aimProp.distance
              : 24.0;
      const convDist = THREE.MathUtils.clamp(hitDist, 1.25, 32.0);
      _aimTargetWorld
        .copy(this.aimRaycaster.ray.origin)
        .addScaledVector(this.aimRaycaster.ray.direction, convDist);
      _aimTargetLocal.copy(_aimTargetWorld);
      this.camera.worldToLocal(_aimTargetLocal);

      // Smoothly transition weapon anchor between right (+1) and left (-1) shoulder
      const desiredHandSide = this.dominantHand === 'right' ? 1 : -1;
      this.handSide = THREE.MathUtils.damp(this.handSide, desiredHandSide, 11, dt);
      const hipX = spec.hipPos[0] * this.handSide;

      // Hipfire converges the barrel onto the live crosshair target (clamped to realistic wrist limits);
      // ADS holds a true 10 m zero so iron sights stay readable with real height-over-bore parallax!
      const muzzleY = view.muzzlePoint.position.y;
      const hipDx = _aimTargetLocal.x - hipX;
      const hipDy = _aimTargetLocal.y - (spec.hipPos[1] + muzzleY);
      const hipDz = Math.min(-0.25, _aimTargetLocal.z - spec.hipPos[2]);
      const hipConvYaw = THREE.MathUtils.clamp(Math.atan2(-hipDx, -hipDz), -0.38, 0.38);
      const hipConvPitch = THREE.MathUtils.clamp(
        Math.atan2(hipDy, Math.hypot(hipDx, hipDz)),
        -0.28,
        0.28,
      );

      const zeroDist = 10.0;
      const adsZeroPitch = Math.atan2(
        -(spec.adsPos[1] + muzzleY),
        Math.max(1.0, zeroDist + spec.adsPos[2]),
      );
      const targetConvYaw = THREE.MathUtils.lerp(hipConvYaw, 0, this.adsBlend);
      const targetConvPitch = THREE.MathUtils.lerp(hipConvPitch, adsZeroPitch, this.adsBlend);
      this.targetConvYaw = targetConvYaw;
      this.targetConvPitch = targetConvPitch;

      // Under-damped elastic spring-damper with weapon mass & capped angular velocity
      const handling = WEAPON_HANDLING[wid];
      const strafeAxis =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      const adsScale = 1 - this.adsBlend * 0.68;
      const targetLagX = -strafeAxis * 0.022 * adsScale;
      const targetLagY = this.onGround
        ? 0
        : THREE.MathUtils.clamp(-this.playerVel.y * 0.008, -0.04, 0.032) * adsScale;
      const targetLagZ = 0;
      const targetHandRoll = -strafeAxis * 0.078 * adsScale;

      const kPos = this.isAiming ? 120 : 52;
      const dPos = this.isAiming ? 13.5 : 6.8;
      const kRot = THREE.MathUtils.lerp(handling.stiffnessHip, handling.stiffnessAds, this.adsBlend);
      const dRot = THREE.MathUtils.lerp(handling.dampingHip, handling.dampingAds, this.adsBlend);
      const maxAngVel = THREE.MathUtils.lerp(
        handling.maxAngVelHip,
        handling.maxAngVelAds,
        this.adsBlend,
      );
      const kZ = this.isAiming ? 145 : 78;
      const dZ = this.isAiming ? 15.0 : 8.5;

      // Sub-step spring integration so stiff ADS & lower frame rates remain silky-smooth
      const clampedDt = Math.min(dt, 0.05);
      const steps = clampedDt > 0.018 ? 2 : 1;
      const stepDt = clampedDt / steps;
      for (let s = 0; s < steps; s++) {
        this.handLagVelX += ((targetLagX - this.handLagX) * kPos - this.handLagVelX * dPos) * stepDt;
        this.handLagVelY += ((targetLagY - this.handLagY) * kPos - this.handLagVelY * dPos) * stepDt;
        this.handLagVelZ += ((targetLagZ - this.handLagZ) * kZ - this.handLagVelZ * dZ) * stepDt;

        this.freeAimYawVel += ((targetConvYaw - this.freeAimYaw) * kRot - this.freeAimYawVel * dRot) * stepDt;
        this.freeAimPitchVel += ((targetConvPitch - this.freeAimPitch) * kRot - this.freeAimPitchVel * dRot) * stepDt;
        this.freeAimYawVel = THREE.MathUtils.clamp(this.freeAimYawVel, -maxAngVel, maxAngVel);
        this.freeAimPitchVel = THREE.MathUtils.clamp(this.freeAimPitchVel, -maxAngVel, maxAngVel);

        this.handRollVel += ((targetHandRoll - this.handRoll) * (kRot * 0.85) - this.handRollVel * (dRot * 0.9)) * stepDt;

        this.handLagX = THREE.MathUtils.clamp(this.handLagX + this.handLagVelX * stepDt, -0.075, 0.075);
        this.handLagY = THREE.MathUtils.clamp(this.handLagY + this.handLagVelY * stepDt, -0.055, 0.055);
        this.handLagZ = THREE.MathUtils.clamp(this.handLagZ + this.handLagVelZ * stepDt, -0.045, 0.11);
        this.freeAimYaw = THREE.MathUtils.clamp(this.freeAimYaw + this.freeAimYawVel * stepDt, -0.44, 0.44);
        this.freeAimPitch = THREE.MathUtils.clamp(this.freeAimPitch + this.freeAimPitchVel * stepDt, -0.34, 0.34);
        this.handRoll = THREE.MathUtils.clamp(this.handRoll + this.handRollVel * stepDt, -0.22, 0.22);
      }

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

      // Base hip/ADS placement (mirrored across chest when swapped to left shoulder)
      const tPosX = THREE.MathUtils.lerp(hipX, spec.adsPos[0], this.adsBlend);
      const tPosY = THREE.MathUtils.lerp(spec.hipPos[1], spec.adsPos[1], this.adsBlend);
      const tPosZ = THREE.MathUtils.lerp(spec.hipPos[2], spec.adsPos[2], this.adsBlend);

      const bobScale = (1 - this.adsBlend * 0.78) * Math.min(1, hSpeed / 3.8);
      const bobX = (Math.cos(this.headBobPhase * 0.5) * 0.014 + Math.sin(this.headBobPhase * 0.5 + 0.65) * 0.004) * bobScale;
      const bobY = (Math.sin(this.headBobPhase) * 0.0115 - Math.abs(Math.sin(this.headBobPhase * 0.5)) * 0.0045) * bobScale;

      const breathSwayScale = (1 - this.adsBlend * 0.66) * (0.55 + this.stress * 1.05);
      const breathX = (Math.cos(this.breathPhase * 0.5) * 0.0038 + Math.sin(this.camDriftPhase * 1.13) * 0.0018) * breathSwayScale;
      const breathY = (Math.sin(this.breathPhase) * 0.0052 + Math.cos(this.camDriftPhase * 0.87) * 0.0022) * breathSwayScale;
      const tremor =
        this.stress > 0.3 ? Math.sin(this.breathPhase * 11.7) * 0.0022 * (this.stress - 0.3) : 0;

      // Sprint weapon tuck across chest (mirrors cleanly with dominant shoulder)
      const spX = -0.1 * this.sprintTuck * this.handSide;
      const spY = -0.055 * this.sprintTuck;
      const spZ = 0.03 * this.sprintTuck;
      const spRotY = 0.58 * this.sprintTuck * this.handSide;
      const spRotX = -0.22 * this.sprintTuck;
      const spRotZ = -0.18 * this.sprintTuck * this.handSide;

      // Close-wall barrel tuck (pulls back & tilts muzzle up/inward so concrete never clips!)
      const wtX = -0.04 * this.wallTuck * this.handSide;
      const wtY = -0.04 * this.wallTuck;
      const wtZ = 0.16 * this.wallTuck;
      const wtRotX = 0.68 * this.wallTuck;
      const wtRotZ = 0.25 * this.wallTuck * this.handSide;

      const adsFreeScale = 1 - this.adsBlend * 0.74;
      const breathRotX = (Math.sin(this.breathPhase) * (0.004 + this.stress * 0.01) + Math.sin(this.camDriftPhase * 1.37) * 0.0022) * (1 - this.adsBlend * 0.6);
      const breathRotY = (Math.cos(this.breathPhase * 0.5) * (0.003 + this.stress * 0.0072) + Math.cos(this.camDriftPhase * 0.79) * 0.002) * (1 - this.adsBlend * 0.6);
      const yawLag = this.freeAimYaw - this.targetConvYaw;

      // Parkour weapon tuck (lowers rifle cleanly out of frame during vault, mantle, slide, roll & wall-run)
      const wantParkourTuck = this.parkourAction !== 'none' ? 1 : 0;
      this.parkourTuckBlend = THREE.MathUtils.damp(this.parkourTuckBlend, wantParkourTuck, 12, dt);
      const pkX = -0.08 * this.parkourTuckBlend * this.handSide;
      const pkY = -0.14 * this.parkourTuckBlend;
      const pkZ = 0.08 * this.parkourTuckBlend;
      const pkRotX = -0.45 * this.parkourTuckBlend;
      const pkRotZ = -0.32 * this.parkourTuckBlend * this.handSide;

      this.weaponRoot.position.set(
        tPosX + bobX * 1.55 + breathX * 1.35 + tremor + this.handLagX * adsFreeScale + reloadPosX + spX + wtX + pkX,
        tPosY + bobY * 1.65 + breathY * 1.35 + this.handLagY * adsFreeScale + reloadPosY + spY + wtY + pkY,
        tPosZ + this.recoilKickZ + this.handLagZ + reloadPosZ + spZ + wtZ + pkZ,
      );
      this.weaponRoot.rotation.set(
        this.recoilRotX + this.freeAimPitch + this.handLagY * 0.78 * adsFreeScale + breathRotX + reloadRotX + spRotX + wtRotX + pkRotX,
        this.freeAimYaw + this.handLagX * 0.68 * adsFreeScale + breathRotY + reloadRotY + spRotY,
        reloadRotZ + this.handRoll * adsFreeScale - yawLag * 0.54 * adsFreeScale + spRotZ + wtRotZ + pkRotZ,
      );

      // Flashlight follows weapon side & physical arm orientation
      this.flashlight.position.x = 0.18 * this.handSide;
      const fLagX = THREE.MathUtils.clamp(this.freeAimYaw * 0.45, -0.22, 0.22);
      const fLagY = THREE.MathUtils.clamp(this.freeAimPitch * 0.45, -0.18, 0.18);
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
        view.slideOrBolt.position.z =
          kick * (spec.id === 'ksvk' ? 0.088 : spec.id === 'ak74m' ? 0.068 : 0.036);
      }
      // Hide 3D scope viewmodel when fully zoomed into the optical Mil-Dot reticle
      if (spec.id === 'ksvk') {
        view.group.visible = this.adsBlend < 0.65 && this.ragdollState === 'standing';
      }
    } else {
      this.canBraceCache = false;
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
      if (sh.mesh.position.y < this.currentSupportY + 0.014) {
        sh.mesh.position.y = this.currentSupportY + 0.014;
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
    window.addEventListener('keydown', this.onKeyDown, { capture: true });
    window.addEventListener('keyup', this.onKeyUp, { capture: true });
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu, { capture: true });
    window.addEventListener('auxclick', this.onAuxClick, { capture: true });
    window.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('beforeunload', this.onBeforeUnload);
    window.addEventListener('resize', this.onResize);
    dom.addEventListener('mousedown', this.onMouseDown);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown, { capture: true });
    window.removeEventListener('keyup', this.onKeyUp, { capture: true });
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu, { capture: true });
    window.removeEventListener('auxclick', this.onAuxClick, { capture: true });
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('beforeunload', this.onBeforeUnload);
    window.removeEventListener('resize', this.onResize);
    dom.removeEventListener('mousedown', this.onMouseDown);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
  }

  private updatePlayer(dt: number): void {
    if (this.slipCooldown > 0) this.slipCooldown = Math.max(0, this.slipCooldown - dt);

    // Handle active skeleton ragdoll fall / settled / recovery lifecycle
    if (this.ragdollState === 'falling' || this.ragdollState === 'down') {
      this.fallTimer += dt;
      this.ragdoll.update(dt, (x, z, y) => this.physics.getSupportHeight(x, z, y + 0.35, 0.25, 0.2));
      const speed = this.ragdoll.getHeadSpeed();
      const p = this.ragdoll.bones.pelvis.body.position;
      const pelvisFloorY = this.physics.getSupportHeight(p.x, p.z, p.y + 0.4, 0.25, 0.2);
      if (!this.fallImpactPlayed && this.fallTimer > 0.24 && p.y - pelvisFloorY < 0.36) {
        this.fallImpactPlayed = true;
        this.audio.playBodyFall(Math.min(1.2, 0.6 + speed * 0.14));
        this.built.atmosphere.spawnDustBurst(
          new THREE.Vector3(p.x, pelvisFloorY + 0.08, p.z),
          new THREE.Vector3(0, 1, 0),
          10,
          0.3,
          1.1,
          0xc8bfa9,
          0.38,
          1.0,
          2.2,
          0.16,
        );
      }
      if (this.ragdollState === 'falling' && this.fallTimer > 0.9 && speed < 0.45) {
        this.ragdollState = 'down';
      } else if (this.ragdollState === 'falling' && this.fallTimer > 1.8) {
        this.ragdollState = 'down';
      }
      if (this.ragdollState === 'down' && this.fallTimer > 3.2) {
        this.startRecovery();
      }
      return;
    }

    if (this.ragdollState === 'recovering') {
      this.recoverTimer += dt;
      const t = Math.min(1, this.recoverTimer / 0.65);
      if (t >= 1) {
        this.ragdollState = 'standing';
      }
      return;
    }

    if (this.parkourSlideCooldown > 0) this.parkourSlideCooldown = Math.max(0, this.parkourSlideCooldown - dt);
    if (this.parkourLastFinishMsgTimer > 0) this.parkourLastFinishMsgTimer = Math.max(0, this.parkourLastFinishMsgTimer - dt);

    // Update parkour timer & checkpoint progression
    if (this.parkourRunActive) {
      this.parkourElapsed += dt;
    }
    const cps = this.built.parkourCourse.checkpoints;
    if (this.parkourCheckpoint < cps.length) {
      const cp = cps[this.parkourCheckpoint];
      const distCp = Math.hypot(this.playerPos.x - cp.pos.x, this.playerPos.z - cp.pos.z);
      if (distCp < cp.radius && Math.abs(this.playerPos.y - 1.2 - cp.pos.y) < 1.65) {
        if (!this.parkourRunActive && this.parkourCheckpoint === 0) {
          this.parkourRunActive = true;
          this.parkourElapsed = 0;
        }
        this.parkourCheckpoint += 1;
        if (this.parkourCheckpoint >= cps.length) {
          // Course Finished!
          this.parkourRunActive = false;
          const finishedTime = this.parkourElapsed;
          const isBest = this.parkourBestSec === null || finishedTime < this.parkourBestSec;
          if (isBest) {
            this.parkourBestSec = finishedTime;
            try {
              localStorage.setItem('pince94_parkour_best', String(finishedTime.toFixed(2)));
            } catch {
              // ignore storage failures
            }
          }
          this.parkourHint = `Kész! ${finishedTime.toFixed(2)} mp${isBest ? ' (ÚJ REKORD!)' : ''}`;
          this.parkourLastFinishMsgTimer = 4.0;
          this.audio.playCourseFinish();
          this.callbacks.onToast?.(
            `Parkour cél: ${finishedTime.toFixed(2)} mp${isBest ? ' — új egyéni rekord!' : ''}`,
          );
          this.built.parkourCourse.setActiveCheckpoint(cps.length, false);
        } else {
          this.parkourHint = cps[this.parkourCheckpoint].hint;
          this.audio.playCheckpoint();
          this.built.parkourCourse.setActiveCheckpoint(this.parkourCheckpoint, true);
        }
      } else if (!this.parkourRunActive && this.built.parkourCourse.isInsideCourse(this.playerPos) && this.parkourLastFinishMsgTimer <= 0) {
        this.parkourHint = cp.hint;
      }
    }

    // Active scripted parkour transitions: Vault / Mantle / Landing Roll
    if (this.parkourAction === 'vault' || this.parkourAction === 'mantle') {
      this.parkourTimer += dt;
      const u = Math.min(1, this.parkourTimer / this.parkourDur);
      const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const inv = 1 - ease;
      // Smooth quadratic Bézier arc from launch -> top edge -> landing platform/floor
      this.playerPos.set(
        inv * inv * this.parkourStartPos.x + 2 * inv * ease * this.parkourMidPos.x + ease * ease * this.parkourEndPos.x,
        inv * inv * this.parkourStartPos.y + 2 * inv * ease * this.parkourMidPos.y + ease * ease * this.parkourEndPos.y,
        inv * inv * this.parkourStartPos.z + 2 * inv * ease * this.parkourMidPos.z + ease * ease * this.parkourEndPos.z,
      );
      const fwd = this.parkourEndPos.clone().sub(this.parkourStartPos);
      fwd.y = 0;
      if (fwd.lengthSq() > 0.001) {
        fwd.normalize();
        this.playerVel.set(fwd.x * (this.parkourAction === 'vault' ? 4.4 : 2.6), 0, fwd.z * (this.parkourAction === 'vault' ? 4.4 : 2.6));
      }
      if (u >= 1) {
        this.currentSupportY = this.physics.getSupportHeight(this.playerPos.x, this.playerPos.z, this.playerPos.y - 1.68, 0.38, 0.5);
        this.parkourAction = 'none';
        this.onGround = true;
        this.peakFallY = this.currentSupportY;
      }
      this.parkourEyeOffset = THREE.MathUtils.damp(this.parkourEyeOffset, 1.68, 14, dt);
      return;
    }

    if (this.parkourAction === 'roll') {
      this.parkourTimer += dt;
      const u = Math.min(1, this.parkourTimer / this.parkourDur);
      _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const rollSpeed = THREE.MathUtils.lerp(4.6, 1.8, u);
      this.playerVel.x = _forward.x * rollSpeed;
      this.playerVel.z = _forward.z * rollSpeed;
      this.playerPos.x += this.playerVel.x * dt;
      this.playerPos.z += this.playerVel.z * dt;
      this.currentSupportY = this.physics.getSupportHeight(this.playerPos.x, this.playerPos.z, this.playerPos.y - this.parkourEyeOffset, 0.38, 0.45);
      this.parkourEyeOffset = THREE.MathUtils.damp(this.parkourEyeOffset, 0.78, 14, dt);
      this.playerPos.y = this.currentSupportY + this.parkourEyeOffset;
      this.physics.resolvePlayerPosition(this.playerPos, 0.38, this.parkourEyeOffset, this.playerVel);
      if (u >= 1) {
        this.parkourAction = 'none';
        this.parkourEyeOffset = 1.15;
        this.onGround = true;
      }
      return;
    }

    // Active momentum Sprint-Slide
    if (this.parkourAction === 'slide') {
      this.parkourTimer += dt;
      const u = Math.min(1, this.parkourTimer / this.parkourDur);
      const speedNow = THREE.MathUtils.lerp(this.parkourSlideSpeed, 2.2, u * u);
      this.playerVel.x = this.parkourSlideDir.x * speedNow;
      this.playerVel.z = this.parkourSlideDir.z * speedNow;
      this.playerVel.y -= 14.5 * dt;
      this.playerPos.x += this.playerVel.x * dt;
      this.playerPos.z += this.playerVel.z * dt;
      this.playerPos.y += this.playerVel.y * dt;

      this.parkourEyeOffset = THREE.MathUtils.damp(this.parkourEyeOffset, 0.72, 16, dt);
      const supportY = this.physics.getSupportHeight(
        this.playerPos.x,
        this.playerPos.z,
        this.playerPos.y - this.parkourEyeOffset,
        0.38,
        0.42,
      );
      this.currentSupportY = supportY;
      const floorEyeY = supportY + this.parkourEyeOffset;
      if (this.playerPos.y <= floorEyeY) {
        this.playerPos.y = floorEyeY;
        this.playerVel.y = 0;
        this.onGround = true;
      }
      this.physics.resolvePlayerPosition(this.playerPos, 0.38, this.parkourEyeOffset, this.playerVel);

      if (u >= 1) {
        this.parkourAction = 'none';
        const ceilY = this.physics.ceilingClearanceAt(this.playerPos.x, this.playerPos.z, supportY, 0.38);
        // Stay crouched seamlessly if exiting directly beneath the low slide beam
        this.crouching = ceilY - supportY < 1.74;
      }
      return;
    }

    const prevEyeOffset = this.parkourEyeOffset;
    const targetEye = this.getCurrentEyeHeight();
    // Auto-uncrouch safety if standing up outside low duct is prevented while crouched
    this.parkourEyeOffset = THREE.MathUtils.damp(this.parkourEyeOffset, targetEye, 13, dt);
    if (Math.abs(this.parkourEyeOffset - targetEye) < 0.0005) {
      this.parkourEyeOffset = targetEye;
    }
    const isSprinting =
      !this.bipodDeployed && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !this.crouching;
    const moveSpeed = this.bipodDeployed ? 0.2 : this.crouching ? 2.4 : isSprinting ? 5.65 : 3.75;

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.crossVectors(_forward, _up).normalize();
    _moveDir.set(0, 0, 0);

    if (!this.inputBlocked) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) _moveDir.add(_forward);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) _moveDir.sub(_forward);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) _moveDir.add(_right);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) _moveDir.sub(_right);
    }

    if (_moveDir.lengthSq() > 0) {
      _moveDir.normalize();
      if (this.bipodDeployed && (this.keys.has('ShiftLeft') || this.keys.has('KeyS'))) {
        this.bipodDeployed = false;
        this.audio.playBipodToggle(false);
      }
    }

    const accel = this.bipodDeployed ? 18 : this.onGround ? 14 : 4.5;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, _moveDir.x * moveSpeed, accel, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, _moveDir.z * moveSpeed, accel, dt);

    // Move horizontally first, then resolve grounded snap vs. airborne gravity cleanly
    // so standing/walking never oscillates against downward gravity + asymptotic damp.
    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;

    // Platform & floor height support query (enables walking on scaffolding, crates, beams & mats!)
    const prevOnGround = this.onGround;
    const prevFeetY = this.playerPos.y - prevEyeOffset;
    const prevSupportY = this.currentSupportY;
    if (!this.onGround) {
      this.peakFallY = Math.max(this.peakFallY, prevFeetY);
    }

    const supportY = this.physics.getSupportHeight(
      this.playerPos.x,
      this.playerPos.z,
      prevFeetY,
      0.38,
      prevOnGround ? 0.44 : 0.24,
    );
    this.currentSupportY = supportY;
    const targetWorldEyeY = supportY + this.parkourEyeOffset;

    if (prevOnGround && this.playerVel.y <= 0 && supportY >= prevFeetY - 0.16) {
      const stepDelta = supportY - prevSupportY;
      if (stepDelta > 0.03 && stepDelta <= 0.44) {
        // Keep physical feet snapped while easing the camera up over steps/crates
        this.parkourCamOffsetY = Math.max(-0.44, this.parkourCamOffsetY - stepDelta);
      }
      this.playerPos.y = targetWorldEyeY;
      this.playerVel.y = 0;
      this.onGround = true;
      this.peakFallY = supportY;
    } else {
      this.onGround = false;
      this.playerVel.y -= 14.5 * dt;
      this.playerPos.y += this.playerVel.y * dt;

      if (this.playerPos.y <= targetWorldEyeY) {
        const dropHeight = this.peakFallY - supportY;
        if (!prevOnGround && dropHeight > 2.0 && !this.bipodDeployed) {
          this.playerPos.y = targetWorldEyeY;
          this.playerVel.y = 0;
          this.onGround = true;
          this.peakFallY = supportY;
          this.triggerLandingRoll(dropHeight);
          return;
        }
        if (!prevOnGround && this.playerVel.y < -2.2) {
          const landStrength = Math.min(1.6, Math.abs(this.playerVel.y) * 0.22);
          this.audio.playJumpLand(Math.abs(this.playerVel.y) * 0.25);
          // Visceral chest-rig & weapon landing compression thud
          this.stepJoltYVel -= 1.05 * landStrength;
          this.stepJoltPitchVel -= 0.58 * landStrength;
          this.stepJoltRollVel += (Math.random() - 0.5) * 0.52 * landStrength;
          this.handLagVelY -= 0.34 * landStrength;
          this.freeAimPitchVel -= 0.95 * landStrength;
          const landP = new THREE.Vector3(this.playerPos.x, supportY + 0.09, this.playerPos.z);
          this.built.atmosphere.spawnDustBurst(landP, new THREE.Vector3(0, 1, 0), 9, 0.26, 1.05, 0xc9c0b0, 0.34, 1.0, 2.25, 0.14);
          this.built.atmosphere.spawnGritBurst(landP, new THREE.Vector3(0, 1, 0), 22, 1.65, 2.4, 0.7, 1.8);
        }
        this.playerPos.y = targetWorldEyeY;
        this.playerVel.y = 0;
        this.onGround = true;
        this.peakFallY = supportY;
      }
    }

    // Clamp head against low overhead ducts/ceiling
    const ceilY = this.physics.ceilingClearanceAt(this.playerPos.x, this.playerPos.z, supportY, 0.38);
    if (this.playerPos.y > ceilY - 0.08 && !this.onGround) {
      this.playerPos.y = ceilY - 0.08;
      this.playerVel.y = Math.min(0, this.playerVel.y);
    }

    this.physics.resolvePlayerPosition(this.playerPos, 0.38, this.parkourEyeOffset, this.playerVel);

    // Sprint slip-and-fall hazard: stepping onto a dynamic physics object while sprinting kicks your feet out!
    if (this.onGround && isSprinting && this.slipCooldown <= 0) {
      const slip = this.physics.checkFootSlip(
        this.playerPos,
        this.playerVel,
        this.parkourEyeOffset,
        true,
        this.heldProp?.id ?? null,
      );
      if (slip) {
        this.audio.playSlip();
        this.callbacks.onToast?.(`Megcsúsztál ezen: ${slip.prop.label}!`);
        this.triggerKnockdown('slip', slip.slipDir, 1.05, undefined, slip.side);
        return;
      }
    }

    // Head bob & synced footsteps (+ visceral chest-rig heel-strike jolts & kicked-up boot dust!)
    const hSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.onGround && hSpeed > 0.35) {
      const cadence = isSprinting ? 12.4 : this.crouching ? 6.0 : 8.4;
      this.headBobPhase += dt * cadence;
      const sinVal = Math.sin(this.headBobPhase);
      if (sinVal > 0 && this.lastFootstepSign <= 0) {
        this.audio.playFootstep(isSprinting, this.crouching);
        this.footSide *= -1;
        const stepMag = isSprinting ? 1.38 : this.crouching ? 0.38 : 0.85;
        // Authentic Unrecord chest-harness heel-strike impact impulse
        this.stepJoltYVel -= 0.42 * stepMag;
        this.stepJoltPitchVel -= 0.25 * stepMag;
        this.stepJoltRollVel += this.footSide * 0.28 * stepMag;
        // Decoupled weapon dip & wrist cant lagging behind the planted boot
        this.handLagVelY -= 0.14 * stepMag;
        this.handRollVel += this.footSide * 0.38 * stepMag;
        const stepPos = new THREE.Vector3(
          this.playerPos.x + Math.cos(this.yaw) * this.footSide * 0.16,
          supportY + 0.08,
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
      this.lastFootstepSign = 0;
    }
  }

  private updateCameraTransform(dt: number): void {
    // When ragdolling, ride the physical head bone directly so falls feel visceral & grounded
    if (this.ragdollState === 'falling' || this.ragdollState === 'down') {
      const hp = this.ragdoll.bones.head.body.position;
      const headFloorY = this.physics.getSupportHeight(hp.x, hp.z, hp.y + 0.35, 0.2, 0.2);
      this.ragdoll.getHeadCameraPose(this.ragdollHeadPos, this.ragdollHeadQuat, headFloorY);
      this.camera.position.lerp(this.ragdollHeadPos, Math.min(1, dt * 18 + 0.18));
      this.camera.quaternion.slerp(this.ragdollHeadQuat, Math.min(1, dt * 16 + 0.16));
      if (Math.abs(this.camera.fov - this.graphics.fov) > 0.2 && dt > 0) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, this.graphics.fov + 8, 8, dt);
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.ragdollState === 'recovering') {
      const s = smoothRange(0, 0.65, this.recoverTimer);
      this.camera.position.lerpVectors(this.recoverStartPos, this.recoverTargetPos, s);
      this.camera.quaternion.slerpQuaternions(this.recoverStartQuat, this.recoverTargetQuat, s);
      return;
    }

    const hSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const speedFactor = this.onGround ? Math.min(1, hSpeed / 4.2) : 0;
    const bobAmp = speedFactor * (this.crouching ? 0.015 : 0.028);
    const bobY = Math.sin(this.headBobPhase) * bobAmp;
    const bobX = Math.cos(this.headBobPhase * 0.5) * bobAmp * 0.72;
    const breathCamPitch = Math.sin(this.breathPhase) * (0.0028 + this.stress * 0.0055);

    // Bodycam-style independent chest-camera roll, heel-strike springs, acceleration inertia & living handheld drift
    const safeDt = Math.max(0.001, Math.min(dt, 0.05));
    const rawYawVel = THREE.MathUtils.clamp((this.yaw - this.prevYaw) / safeDt, -5.0, 5.0);
    const rawPitchVel = THREE.MathUtils.clamp((this.pitch - this.prevPitch) / safeDt, -4.0, 4.0);
    this.prevYaw = this.yaw;
    this.prevPitch = this.pitch;
    this.smoothYawVel = THREE.MathUtils.damp(this.smoothYawVel, rawYawVel, 10, safeDt);
    this.smoothPitchVel = THREE.MathUtils.damp(this.smoothPitchVel, rawPitchVel, 10, safeDt);
    this.microTremorPhase += safeDt * (1.35 + speedFactor * 2.8 + this.stress * 3.0);
    this.camDriftPhase += safeDt * (0.9 + speedFactor * 0.6 + this.stress * 0.5);
    this.camShake = Math.max(0, this.camShake - safeDt * 5.8);
    const opticsAmt = this.graphics.bodycamOptics ?? 0.85;
    const adsStanceDamp =
      this.equippedWeapon === 'ksvk' && this.bipodDeployed ? 0.35 : this.crouching ? 0.72 : 1.0;
    const adsDamp = this.isAiming
      ? (this.equippedWeapon === 'ksvk' ? 0.18 : 0.42) * adsStanceDamp
      : 1.0;

    // Torso acceleration/deceleration inertia (feels the officer's body weight starting & stopping!)
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const fwdSpeed = this.playerVel.x * fwdX + this.playerVel.z * fwdZ;
    const strafeSpeed = this.playerVel.x * rightX + this.playerVel.z * rightZ;
    const fwdAccel = THREE.MathUtils.clamp((fwdSpeed - this.prevFwdSpeed) / safeDt, -18, 18);
    const strafeAccel = THREE.MathUtils.clamp((strafeSpeed - this.prevStrafeSpeed) / safeDt, -18, 18);
    this.prevFwdSpeed = fwdSpeed;
    this.prevStrafeSpeed = strafeSpeed;
    this.stepJoltPitchVel -= fwdAccel * 0.0085 * opticsAmt;
    this.stepJoltRollVel -= strafeAccel * 0.011 * opticsAmt;

    // Multi-frequency irrational handheld drift (never looks like a robotic sine loop!)
    const driftScale = (0.0024 + this.stress * 0.0046 + speedFactor * 0.0032) * opticsAmt * adsDamp;
    const driftP = Math.sin(this.camDriftPhase * 1.37) * 0.55 + Math.cos(this.camDriftPhase * 2.29) * 0.30 + Math.sin(this.camDriftPhase * 4.13) * 0.15;
    const driftY = Math.cos(this.camDriftPhase * 0.73) * 0.55 + Math.sin(this.camDriftPhase * 1.91) * 0.30 + Math.cos(this.camDriftPhase * 3.67) * 0.15;
    const driftR = Math.sin(this.camDriftPhase * 0.97) * 0.60 + Math.cos(this.camDriftPhase * 2.11) * 0.40;

    const tremorAmp = (0.0018 + this.stress * 0.0042 + speedFactor * 0.0026) * opticsAmt * adsDamp;
    const trP = Math.sin(this.microTremorPhase * 2.7) * 0.6 + Math.sin(this.microTremorPhase * 6.3) * 0.4;
    const trY = Math.cos(this.microTremorPhase * 2.1) * 0.6 + Math.sin(this.microTremorPhase * 5.7) * 0.4;
    const shakeP = this.camShake > 0.01 ? (Math.random() - 0.5) * 0.022 * this.camShake : 0;
    const shakeY = this.camShake > 0.01 ? (Math.random() - 0.5) * 0.016 * this.camShake : 0;
    const shakeR = this.camShake > 0.01 ? (Math.random() - 0.5) * 0.028 * this.camShake : 0;
    const strafeRoll =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft')
        ? 0.036
        : this.keys.has('KeyD') || this.keys.has('ArrowRight')
          ? -0.036
          : 0;
    const walkRoll = speedFactor * Math.sin(this.headBobPhase * 0.5) * 0.024;
    const breathRoll = Math.sin(this.breathPhase * 0.5) * (0.0055 + this.stress * 0.010);

    // Sub-step spring-damper for chest-rig heel-strikes, landing thuds & shoulder recoil
    const jSteps = safeDt > 0.018 ? 2 : 1;
    const jDt = safeDt / jSteps;
    for (let s = 0; s < jSteps; s++) {
      this.bodyKickBackVel += ((0 - this.bodyKickBack) * 115 - this.bodyKickBackVel * 14) * jDt;
      this.bodyKickSideVel += ((0 - this.bodyKickSide) * 105 - this.bodyKickSideVel * 13.5) * jDt;
      this.bodyKickRollVel += ((0 - this.bodyKickRoll) * 95 - this.bodyKickRollVel * 12.5) * jDt;
      this.bodyKickBack = THREE.MathUtils.clamp(this.bodyKickBack + this.bodyKickBackVel * jDt, -0.015, 0.09);
      this.bodyKickSide = THREE.MathUtils.clamp(this.bodyKickSide + this.bodyKickSideVel * jDt, -0.04, 0.04);
      this.bodyKickRoll = THREE.MathUtils.clamp(this.bodyKickRoll + this.bodyKickRollVel * jDt, -0.08, 0.08);

      this.stepJoltYVel += (-this.stepJoltY * 128 - this.stepJoltYVel * 14.5) * jDt;
      this.stepJoltPitchVel += (-this.stepJoltPitch * 96 - this.stepJoltPitchVel * 11.8) * jDt;
      this.stepJoltRollVel += (-this.stepJoltRoll * 84 - this.stepJoltRollVel * 10.6) * jDt;
      this.stepJoltY = THREE.MathUtils.clamp(this.stepJoltY + this.stepJoltYVel * jDt, -0.14, 0.06);
      this.stepJoltPitch = THREE.MathUtils.clamp(this.stepJoltPitch + this.stepJoltPitchVel * jDt, -0.09, 0.06);
      this.stepJoltRoll = THREE.MathUtils.clamp(this.stepJoltRoll + this.stepJoltRollVel * jDt, -0.085, 0.085);
    }

    const targetRoll = THREE.MathUtils.clamp(
      (this.smoothYawVel * 0.022 + strafeRoll + walkRoll + breathRoll) * (0.45 + 0.55 * adsDamp) + driftR * driftScale * 1.4,
      -0.095,
      0.095,
    );
    this.camRoll = THREE.MathUtils.damp(this.camRoll, targetRoll, 6.2, safeDt);

    // Parkour tactical camera animations (vault hip-shift, mantle heave, slide bank, 360° landing roll)
    let tgtPkRoll = 0;
    let tgtPkPitch = 0;
    let tgtPkY = 0;
    if (this.parkourAction === 'vault') {
      const u = Math.min(1, this.parkourTimer / Math.max(0.01, this.parkourDur));
      const arc = Math.sin(u * Math.PI);
      tgtPkRoll = -0.19 * arc;
      tgtPkPitch = -0.14 * arc;
      tgtPkY = 0.06 * arc;
    } else if (this.parkourAction === 'mantle') {
      const u = Math.min(1, this.parkourTimer / Math.max(0.01, this.parkourDur));
      const arc = Math.sin(u * Math.PI);
      tgtPkRoll = Math.sin(u * Math.PI * 2) * 0.09;
      tgtPkPitch = -0.22 * arc;
      tgtPkY = -0.11 * arc;
    } else if (this.parkourAction === 'slide') {
      const u = Math.min(1, this.parkourTimer / Math.max(0.01, this.parkourDur));
      const env = Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.85);
      tgtPkRoll = 0.145 * env;
      tgtPkPitch = 0.05 * env;
    } else if (this.parkourAction === 'roll') {
      const u = Math.min(1, this.parkourTimer / Math.max(0.01, this.parkourDur));
      // Full crisp 360° forward tuck roll around pitch axis
      const ease = u * u * (3 - 2 * u);
      tgtPkPitch = -ease * Math.PI * 2;
      tgtPkRoll = Math.sin(u * Math.PI) * 0.16;
    }

    const pkRate = this.parkourAction === 'roll' ? 28 : 13;
    if (this.parkourAction === 'roll') {
      this.parkourCamOffsetPitch = tgtPkPitch;
    } else {
      this.parkourCamOffsetPitch = THREE.MathUtils.damp(this.parkourCamOffsetPitch, tgtPkPitch, pkRate, Math.max(0.001, dt));
    }
    this.parkourCamOffsetRoll = THREE.MathUtils.damp(this.parkourCamOffsetRoll, tgtPkRoll, pkRate, Math.max(0.001, dt));
    this.parkourCamOffsetY = THREE.MathUtils.damp(this.parkourCamOffsetY, tgtPkY, pkRate, Math.max(0.001, dt));

    // Tactical Q (left) / E (right) leaning with wall-clipping raycast clamp
    const isLeanSprint =
      !this.bipodDeployed && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !this.crouching && hSpeed > 3.8;
    const canLean = !this.inputBlocked && this.ragdollState === 'standing' && this.parkourAction === 'none' && !isLeanSprint;
    const targetLean = canLean ? (this.keys.has('KeyE') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0) : 0;
    this.leanAmount = THREE.MathUtils.damp(this.leanAmount, targetLean, 10.5, safeDt);
    if (Math.abs(this.leanAmount) < 0.0008 && targetLean === 0) {
      this.leanAmount = 0;
    }

    const baseCamY = this.playerPos.y + bobY + this.stepJoltY * adsDamp + this.parkourCamOffsetY;
    let leanOffsetX = 0;
    let leanOffsetZ = 0;
    let leanOffsetY = 0;
    let leanRoll = 0;
    if (Math.abs(this.leanAmount) > 0.001) {
      const LEAN_MAX_OFFSET = 0.36;
      const LEAN_WALL_PAD = 0.16;
      const LEAN_MAX_DROP = 0.055;
      const LEAN_MAX_ROLL = 0.21;
      const leanDir = Math.sign(this.leanAmount);
      const rawShift = Math.abs(this.leanAmount) * LEAN_MAX_OFFSET;

      this._leanOrigin.set(this.playerPos.x, baseCamY, this.playerPos.z);
      this._leanDir.set(rightX * leanDir, 0, rightZ * leanDir).normalize();
      this._leanRaycaster.set(this._leanOrigin, this._leanDir);
      this._leanRaycaster.near = 0.01;
      this._leanRaycaster.far = rawShift + LEAN_WALL_PAD;
      const activeWalls = this.getActiveShootableWalls();
      const lHits = this._leanRaycaster.intersectObjects(activeWalls, false);
      const clampedShift = lHits[0]
        ? Math.min(rawShift, Math.max(0, lHits[0].distance - LEAN_WALL_PAD))
        : rawShift;

      const safeFrac = rawShift > 0.0001 ? Math.min(1, clampedShift / rawShift) : 0;
      const absFrac = clampedShift / LEAN_MAX_OFFSET;
      leanOffsetX = this._leanDir.x * clampedShift;
      leanOffsetZ = this._leanDir.z * clampedShift;
      leanOffsetY = -LEAN_MAX_DROP * absFrac;
      leanRoll = -this.leanAmount * (0.18 + 0.82 * safeFrac) * LEAN_MAX_ROLL;
    }

    this.camera.position.set(
      this.playerPos.x + bobX - fwdX * this.bodyKickBack + rightX * this.bodyKickSide + leanOffsetX,
      baseCamY + leanOffsetY,
      this.playerPos.z - fwdZ * this.bodyKickBack + rightZ * this.bodyKickSide + leanOffsetZ,
    );
    this.camera.rotation.y = this.yaw + trY * tremorAmp + driftY * driftScale + shakeY;
    this.camera.rotation.x = this.pitch + breathCamPitch + this.stepJoltPitch * adsDamp + this.parkourCamOffsetPitch + trP * tremorAmp + driftP * driftScale + shakeP;
    this.camera.rotation.z = this.camRoll + leanRoll + this.stepJoltRoll * adsDamp + this.bodyKickRoll + this.parkourCamOffsetRoll + shakeR;

    // Ultra-wide bodycam lens FOV compensation (so fisheye barrel warp bends edges without cropping the view!) + sprint & ADS zoom
    const opticsFovBoost = this.isAiming ? 0 : opticsAmt * 13.0;
    const sprintBoost = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && hSpeed > 3.8 && !this.isAiming ? 4.5 : 0;
    const adsZoom = this.isAiming && this.equippedWeapon ? (this.equippedWeapon === 'ksvk' ? -46 : -11) : 0;
    const targetFov = Math.max(24, Math.min(110, this.graphics.fov + opticsFovBoost + sprintBoost + adsZoom));
    if (Math.abs(this.camera.fov - targetFov) > 0.05 && dt > 0) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 10, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateEnvironment(t: number, dt: number): void {
    const genLvl = this.levels.generator;
    const ventLvl = this.levels.ventilation;

    // Advance real-world clock, accelerated 24h cycle, or manual scrubbing
    const todMode = this.graphics.timeOfDayMode ?? 'realtime';
    if (todMode === 'realtime') {
      this.timeHour = getLocalRealHour();
    } else if (todMode === 'cycle') {
      const speed = this.graphics.timeCycleSpeed ?? 0.25;
      this.timeHour = (this.timeHour + dt * speed) % 24;
    } else if (typeof this.graphics.timeOfDayHour === 'number') {
      this.timeHour = ((this.graphics.timeOfDayHour % 24) + 24) % 24;
    }
    const tod = evaluateTimeOfDay(this.timeHour, this.todState);

    // Apply physical solar lighting, subtle dusty glass tint, live 3D courtyard & beam sweep across the cellar
    this.built.windowGlassMat.color.copy(tod.skyColor);
    this.built.windowGlassMat.emissive.copy(tod.skyColor);
    this.built.windowGlassMat.emissiveIntensity = Math.min(0.14, tod.windowEmissiveIntensity * 0.075);
    this.built.exterior.update(tod, t);

    // Unified global sun lock (shared by Hideout basement & every future map)
    applyUnifiedSunLight(
      this.built.sunLight,
      this.built.sunTarget,
      9.5,
      1.5,
      8.9,
      this.built.baseSunIntensity,
      tod,
      60,
    );

    for (let i = 0; i < this.built.daylightWindows.length; i++) {
      const w = this.built.daylightWindows[i];
      const facing = THREE.MathUtils.clamp(w.outwardNormal.dot(tod.sunDir), 0, 1);
      w.bounce.color.copy(tod.bounceColor);
      // Shaded windows still emit gentle cool sky bounce, sunlit ones are slightly brighter
      w.bounce.intensity = w.baseBounceIntensity * tod.bounceIntensityScale * (0.55 + 0.65 * facing);
    }
    this.built.parkourCourse.setDaylight(
      tod.skyColor,
      tod.windowEmissiveIntensity,
      tod.sunDir,
      tod.spotIntensityScale,
    );
    this.built.shootingRange.setDaylight(
      tod.skyColor,
      tod.windowEmissiveIntensity,
      tod.sunDir,
      tod.spotIntensityScale,
    );

    // Unified fog color & IBL environment intensity across ALL maps (Hideout, Factory, Unrecord & future maps)
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(tod.fogColor);
    this.scene.environmentIntensity = Math.max(0.16, tod.envIntensity * 1.65);

    // Unified ceiling/fixture lamp brightness curve across ALL maps
    const genPower = computeUnifiedLampPower(genLvl, tod);
    if (this.unrecord && this.activeMap === 'unrecord') {
      this.unrecord.setDaylight(tod, t, genPower);
    }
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

    // Sync multi-surface colored GI bounce lights with solar daylight & generator lamp output
    for (let i = 0; i < this.built.giBounceLights.length; i++) {
      const gb = this.built.giBounceLights[i];
      if (gb.driver === 'daylight') {
        gb.light.intensity = gb.baseIntensity * Math.max(0.12, tod.bounceIntensityScale);
        if (gb.syncTodColor) gb.light.color.copy(tod.bounceColor);
      } else if (gb.driver === 'lamp') {
        gb.light.intensity = gb.baseIntensity * genPower;
      }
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
      daylightShaftColor: tod.shaftColor,
      daylightShaftScale: tod.shaftOpacityScale,
      daylightDustColor: tod.dustColor,
      sunOffsetX: tod.sunOffsetX,
      sunReachZ: tod.sunReachZ,
      sunDir: tod.sunDir,
    });
    if (this.volumetricPass) {
      const hazeFactor = ventLvl === 1 ? 1.15 : ventLvl === 2 ? 0.78 : 0.48;
      if (this.activeMap === 'unrecord' && this.unrecord) {
        this.volumetricPass.volEnabled = true;
        this.volumetricPass.setSunLight(this.unrecord.sunLight);
        this.volumetricPass.indoorMode = 'unrecord';
      } else {
        this.volumetricPass.volEnabled = this.activeMap === 'hideout';
        this.volumetricPass.setSunLight(this.built.sunLight);
        this.volumetricPass.indoorMode = 'hideout';
      }
      this.volumetricPass.time = t;
      this.volumetricPass.haze = hazeFactor;
      this.volumetricPass.intensityScale = tod.shaftOpacityScale;
    }

    // Ambient bunker audio + pulse-driven adaptive music + shooting range animations
    const genDist = this.playerPos.distanceTo(this.built.stations.generator.focusPoint);
    this.audio.updateAmbience(dt, genLvl, ventLvl, genDist);
    this.audio.updateMusic(dt, this.stress, this.heartRateBpm);
    this.built.shootingRange.update(dt, t, genLvl, this.levels.range ?? 1);
    this.built.parkourCourse.update(dt, t, genLvl);
    if (this.activeMap === 'factory' && this.factory && this.factoryAI) {
      this.factory.setDaylight(
        tod.skyColor,
        tod.windowEmissiveIntensity,
        tod.spotColor,
        tod.spotIntensityScale,
        tod.sunOffsetX,
        tod.sunReachZ,
        tod.sunDir,
      );
      this.factory.update(t, dt);
      if (this.damageFlash > 0) {
        this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
      }
      const daylightFactor = THREE.MathUtils.clamp((tod.sunElevationDeg + 6) / 42, 0, 1);
      this.factoryAI.update(
        dt,
        this.playerPos,
        this.playerHp > 0 && this.ragdollState !== 'recovering',
        daylightFactor,
        this.factory.shootableWalls,
        (ev) => {
          const dist = ev.shooterPos.distanceTo(this.playerPos);
          if (dist < 38) {
            this.audio.playGunshot('ak74m');
          }
          const tGeo = new THREE.BufferGeometry().setFromPoints([ev.origin, ev.endPoint]);
          const tMat = new THREE.LineBasicMaterial({
            color: 0xffaa55,
            transparent: true,
            opacity: 0.78,
          });
          const line = new THREE.Line(tGeo, tMat);
          this.scene.add(line);
          this.activeTracers.push({ line, life: 0.065, maxLife: 0.065 });
          if (ev.hitPlayer) {
            if (this.ragdollState === 'falling' || this.ragdollState === 'down') {
              const incomingDir = ev.endPoint.clone().sub(ev.origin).normalize();
              this.ragdoll.applyBulletImpulse('torso', ev.endPoint, incomingDir, 7.4);
            }
            this.playerHp = Math.max(0, this.playerHp - ev.damage);
            this.damageFlash = 1.0;
            this.camShake = Math.min(1.0, this.camShake + 0.55);
            this.muzzleExpFlash = Math.min(1.0, this.muzzleExpFlash + 0.25);
            this.stress = Math.min(1, this.stress + 0.24);
            this.handLagVelZ += 0.35;
            this.freeAimPitchVel += (Math.random() - 0.5) * 0.9;
            this.handRollVel += (Math.random() - 0.5) * 1.4;
            if (this.playerHp <= 0) {
              this.respawnPlayerInFactory();
            }
          } else {
            if (dist < 16) {
              this.muzzleExpFlash = Math.min(1.0, this.muzzleExpFlash + (1 - dist / 16) * 0.22);
            }
            this.spawnSparks(ev.endPoint, 0xd8b878, 3);
          }
        },
      );
    } else if (this.activeMap === 'unrecord' && this.unrecord && this.unrecordAI) {
      if (this.damageFlash > 0) {
        this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
      }
      const daylightFactor = THREE.MathUtils.clamp((tod.sunElevationDeg + 6) / 42, 0, 1);
      this.unrecordAI.update(
        dt,
        this.playerPos,
        this.playerHp > 0 && this.ragdollState !== 'recovering',
        daylightFactor,
        this.unrecord.shootableWalls,
        (ev) => {
          const dist = ev.shooterPos.distanceTo(this.playerPos);
          if (dist < 44 && ev.weaponId) {
            this.audio.playGunshot(ev.weaponId);
          }
          const tGeo = new THREE.BufferGeometry().setFromPoints([ev.origin, ev.endPoint]);
          const tMat = new THREE.LineBasicMaterial({
            color: ev.weaponId === 'ksvk' ? 0xffe08a : 0xffaa55,
            transparent: true,
            opacity: 0.78,
          });
          const line = new THREE.Line(tGeo, tMat);
          this.scene.add(line);
          this.activeTracers.push({ line, life: 0.065, maxLife: 0.065 });
          if (ev.hitPlayer) {
            if (this.ragdollState === 'falling' || this.ragdollState === 'down') {
              const incomingDir = ev.endPoint.clone().sub(ev.origin).normalize();
              this.ragdoll.applyBulletImpulse('torso', ev.endPoint, incomingDir, ev.impulse ?? 7.4);
            }
            this.playerHp = Math.max(0, this.playerHp - ev.damage);
            this.damageFlash = 1.0;
            this.camShake = Math.min(1.0, this.camShake + 0.55);
            this.muzzleExpFlash = Math.min(1.0, this.muzzleExpFlash + 0.25);
            this.stress = Math.min(1, this.stress + 0.24);
            this.handLagVelZ += 0.35;
            this.freeAimPitchVel += (Math.random() - 0.5) * 0.9;
            this.handRollVel += (Math.random() - 0.5) * 1.4;
            if (this.playerHp <= 0) {
              this.respawnPlayerInUnrecord();
            }
          } else {
            if (dist < 16) {
              this.muzzleExpFlash = Math.min(1.0, this.muzzleExpFlash + (1 - dist / 16) * 0.22);
            }
            this.spawnSparks(ev.endPoint, 0xd8b878, 3);
          }
        },
      );
    }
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

    // Check active map interactables first (Hideout stations OR Factory extraction gates)
    const activeInteractables =
      this.activeMap === 'factory' && this.factory
        ? this.factory.interactables
        : this.activeMap === 'unrecord' && this.unrecord
          ? this.unrecord.interactables
          : this.built.interactables;
    const stationHits = this.raycaster.intersectObjects(activeInteractables, false);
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
      if (bestStation.object.userData.interactKind === 'extract') {
        next = {
          kind: 'extract',
          id: `extract_${bestStation.object.userData.extractId as string}`,
          extractId: bestStation.object.userData.extractId as string,
          label: bestStation.object.userData.extractLabel as string,
          sublabel: bestStation.object.userData.extractSublabel as string,
        };
      } else if (bestStation.object.userData.interactKind === 'range_control') {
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

    const eyeH = this.parkourEyeOffset;
    const isSprinting =
      !this.bipodDeployed && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !this.crouching;
    this.physics.step(dt, this.playerPos, this.playerVel, eyeH, this.heldProp?.id ?? null, targetPos, this.camera.quaternion);
    this.updateWeaponsAndFx(dt);
    const parkourPhase = Math.min(1, this.parkourTimer / Math.max(0.01, this.parkourDur));
    if (this.ragdollState === 'falling' || this.ragdollState === 'down') {
      this.trueBody.syncFromRagdoll(this.ragdoll);
    } else {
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
        this.parkourAction,
        parkourPhase,
      );
    }
    this.updateEnvironment(elapsed, dt);

    // Sync online co-op remote avatars & stream local movement
    for (const [id, av] of this.coopAvatars) {
      const visible = this.coopPlayerMaps.get(id) === this.activeMap;
      av.root.visible = visible;
      if (visible) av.update(dt);
    }
    this.coopClient?.sendMove({
      mapId: this.activeMap,
      x: this.playerPos.x,
      y: this.playerPos.y,
      z: this.playerPos.z,
      yaw: this.yaw,
      pitch: this.pitch,
      crouching: this.crouching,
      lean: this.leanAmount,
      flashlightOn: this.flashlightOn,
      weapon: this.equippedWeapon,
    });

    this.raycastTimer += dt;
    if (this.raycastTimer >= 0.08) {
      this.raycastTimer = 0;
      this.updateInteractRaycast();
    }

    if (this.adaptPass) {
      this.adaptPass.dt = dt;
    } else if (this.graphics.eyeAdaptation ?? true) {
      // Lightweight fallback eye adaptation on software WebGL (daylight + directional heuristic)
      this.camera.getWorldDirection(_camDir);
      const lookDayWin = Math.max(0, -_camDir.x) * 0.45 + Math.max(0, -_camDir.z) * 0.45;
      const liveScale = this.todState.spotIntensityScale;
      const daylightLoad = THREE.MathUtils.clamp((liveScale - 0.35) * 0.55, 0, 0.65);
      const rangeDark = this.activeMap === 'hideout' && this.playerPos.x > 11.5 ? -0.35 : 0;
      const targetMult = THREE.MathUtils.clamp(1.02 - lookDayWin * 0.45 - daylightLoad * 0.5 - rangeDark * 0.85, 0.38, 1.65);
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

    this.muzzleExpFlash *= Math.exp(-dt * 14.5);
    if (this.clarityPass) {
      this.clarityPass.uniforms.uTime.value = elapsed;
      this.clarityPass.uniforms.uFlash.value = (this.graphics.lensEffects ?? true) ? this.muzzleExpFlash : 0;
      if (this.graphics.motionBlur ?? true) {
        const mvX = THREE.MathUtils.clamp(-this.smoothYawVel * 0.0085, -0.028, 0.028);
        const mvY = THREE.MathUtils.clamp(this.smoothPitchVel * 0.0085, -0.024, 0.024);
        this.clarityPass.uniforms.uMotionVel.value.set(mvX, mvY);
      } else {
        this.clarityPass.uniforms.uMotionVel.value.set(0, 0);
      }

      // Project visible bright Hideout windows & ceiling lamps into screen UV (6 slots: zero swapping flicker!)
      const flareArr = this.clarityPass.uniforms.uFlareLights.value as THREE.Vector4[];
      for (let i = 0; i < 6; i++) flareArr[i].set(0.5, 0.5, 0, 0);
      if (this.activeMap === 'hideout' && (this.graphics.lensEffects ?? true)) {
        const candidates: { u: number; v: number; w: number; warm: number; score: number }[] = [];
        const tmpV = new THREE.Vector3();
        const pushSource = (obj: THREE.Object3D, warm: number, power: number, priority: number) => {
          obj.getWorldPosition(tmpV);
          const dist = tmpV.distanceTo(this.camera.position);
          if (dist < 0.8 || dist > 28) return;
          tmpV.project(this.camera);
          if (tmpV.z < -1 || tmpV.z > 1) return;
          const u = tmpV.x * 0.5 + 0.5;
          const v = tmpV.y * 0.5 + 0.5;
          if (u < -0.25 || u > 1.25 || v < -0.25 || v > 1.25) return;
          const edge = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5));
          const edgeFade = 1 - smoothRange(0.32, 0.72, edge);
          const w = edgeFade * power;
          if (w > 0.01) {
            candidates.push({ u, v, w, warm, score: priority + w * (1 - edge * 0.45) });
          }
        };
        for (const win of this.built.daylightWindows) {
          // Project window group center right on the glass pane (stronger flare when sun enters this wall)
          if (this.built.sunLight.intensity > 0.15) {
            const facing = THREE.MathUtils.clamp(win.outwardNormal.dot(this.todState.sunDir), 0, 1);
            const flarePower = 0.28 + 0.38 * facing;
            pushSource(win.anchor, 0.0, flarePower, 2.0);
          }
        }
        for (const lamp of this.built.lampLights) {
          if (lamp.light.intensity > 2.0) pushSource(lamp.light, 1.0, 0.55, 0.0);
        }
        candidates.sort((a, b) => b.score - a.score);
        const count = Math.min(6, candidates.length);
        for (let i = 0; i < count; i++) {
          const c = candidates[i];
          flareArr[i].set(c.u, c.v, c.w, c.warm);
        }
      }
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
          inRange: this.activeMap === 'hideout' && this.built.shootingRange.isInsideRange(this.playerPos),
          hits: this.rangeHits,
          shots: this.rangeShots,
          score: this.rangeScore,
          targetDistance: this.built.shootingRange.getDistance(),
          lastHitLabel: this.lastHitLabel,
        },
        ragdollState: this.ragdollState,
        fallReason: this.fallReason,
        dominantHand: this.dominantHand,
        parkour: this.activeMap === 'hideout' ? this.getParkourHudState() : undefined,
        timeOfDayLabel: this.todState.label,
        timeOfDayClock: this.todState.formattedClock,
        timeOfDayHour: this.todState.hour,
        sunElevationDeg: Math.round(this.todState.sunElevationDeg),
        activeMap: this.activeMap,
        playerMapPos:
          this.activeMap === 'factory'
            ? {
                x: this.playerPos.x,
                y: this.playerPos.y,
                z: this.playerPos.z,
                yaw: this.yaw,
              }
            : undefined,
        playerHp:
          this.activeMap === 'factory' || this.activeMap === 'unrecord' ? this.playerHp : undefined,
        enemyAlive:
          this.activeMap === 'factory'
            ? this.factoryAI?.getAliveCount()
            : this.activeMap === 'unrecord'
              ? this.unrecordAI?.getAliveCount()
              : undefined,
        enemyTotal:
          this.activeMap === 'factory'
            ? this.factoryAI?.getTotalCount()
            : this.activeMap === 'unrecord'
              ? this.unrecordAI?.getTotalCount()
              : undefined,
        enemyKills:
          this.activeMap === 'factory'
            ? this.factoryAI?.kills
            : this.activeMap === 'unrecord'
              ? this.unrecordAI?.kills
              : undefined,
        damageFlash:
          this.activeMap === 'factory' || this.activeMap === 'unrecord' ? this.damageFlash : 0,
        coopRoomCode: this.coopClient?.getRoom()?.code ?? null,
        coopPlayerCount: this.coopClient?.getRoom()?.players.length ?? 0,
        heartRateBpm: Math.round(this.heartRateBpm),
        musicTier: this.audio.getMusicStatus().tier,
        musicTrack: this.audio.getMusicStatus().trackTitle || undefined,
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
    this.hideoutRagdoll.dispose();
    this.factoryRagdoll?.dispose();
    this.unrecordRagdoll?.dispose();
    this.hideoutPhysics.dispose();
    this.factoryPhysics?.dispose();
    this.unrecordPhysics?.dispose();
    this.clearCoopAvatars();
    for (const id of WEAPON_ORDER) this.weaponViews[id].dispose();
    this.trueBody.dispose();
    this.sparkGeo.dispose();
    this.shellGeo.dispose();
    this.decalGeo.dispose();
    this.decalMat.dispose();
    this.factoryAI?.dispose();
    this.unrecordAI?.dispose();
    this.factory?.dispose();
    this.unrecord?.dispose();
    this.built.dispose();
    this.textures.dispose();
    this.ssaoPass?.dispose();
    this.volumetricPass?.dispose();
    this.adaptPass?.dispose();
    this.smaaPass?.dispose();
    this.fxaaPass?.dispose();
    this.lensDirtTex?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
