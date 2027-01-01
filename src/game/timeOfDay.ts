import * as THREE from 'three';

export type TimeOfDayMode = 'realtime' | 'cycle' | 'manual';

export interface TimeOfDayPreset {
  id: string;
  label: string;
  hour: number;
}

export const TIME_OF_DAY_PRESETS: TimeOfDayPreset[] = [
  { id: 'dawn', label: 'Hajnal', hour: 5.75 },
  { id: 'morning', label: 'Reggel', hour: 8.5 },
  { id: 'noon', label: 'Dél', hour: 12.5 },
  { id: 'golden', label: 'Aranyóra', hour: 17.75 },
  { id: 'dusk', label: 'Alkonyat', hour: 19.5 },
  { id: 'night', label: 'Éjszaka', hour: 23.5 },
];

export interface TimeOfDayState {
  hour: number;
  formattedClock: string;
  label: string;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  isNight: boolean;
  skyColor: THREE.Color;
  windowEmissiveIntensity: number;
  spotColor: THREE.Color;
  spotIntensityScale: number;
  bounceColor: THREE.Color;
  bounceIntensityScale: number;
  shaftColor: THREE.Color;
  shaftOpacityScale: number;
  dustColor: THREE.Color;
  fogColor: THREE.Color;
  envIntensity: number;
  lampBoost: number;
  sunOffsetX: number;
  sunReachZ: number;
  sunDir: THREE.Vector3;
}

interface Keyframe {
  h: number;
  sky: number;
  winEm: number;
  spot: number;
  spotMul: number;
  bounce: number;
  bounceMul: number;
  shaft: number;
  shaftMul: number;
  dust: number;
  fog: number;
  env: number;
  lamp: number;
}

// Physically inspired atmospheric lighting curve for a Central European (~47.5° N) cellar
const KEYFRAMES: Keyframe[] = [
  {
    h: 0.0,
    sky: 0x16294f,
    winEm: 0.26,
    spot: 0x5e8be0,
    spotMul: 0.16,
    bounce: 0x395c9e,
    bounceMul: 0.22,
    shaft: 0x4f7ad1,
    shaftMul: 0.2,
    dust: 0x7aa4eb,
    fog: 0x050810,
    env: 0.034,
    lamp: 1.24,
  },
  {
    h: 4.5,
    sky: 0x203563,
    winEm: 0.36,
    spot: 0x6f94db,
    spotMul: 0.21,
    bounce: 0x4a6da8,
    bounceMul: 0.26,
    shaft: 0x6389cf,
    shaftMul: 0.24,
    dust: 0x91b0eb,
    fog: 0x060912,
    env: 0.04,
    lamp: 1.2,
  },
  {
    h: 5.75, // Hajnal (civil dawn / sunrise)
    sky: 0xf2875a,
    winEm: 1.42,
    spot: 0xff9a52,
    spotMul: 0.96,
    bounce: 0xe58a72,
    bounceMul: 0.76,
    shaft: 0xffa666,
    shaftMul: 1.0,
    dust: 0xffbe88,
    fog: 0x120a09,
    env: 0.062,
    lamp: 1.06,
  },
  {
    h: 7.5, // Reggel
    sky: 0x9ecbff,
    winEm: 1.84,
    spot: 0xffd79e,
    spotMul: 1.22,
    bounce: 0xbcd4f2,
    bounceMul: 0.98,
    shaft: 0xffda9e,
    shaftMul: 1.12,
    dust: 0xffe4b8,
    fog: 0x0b0e13,
    env: 0.076,
    lamp: 0.94,
  },
  {
    h: 12.0, // Dél (crisp azure sky & warm sunlit beams)
    sky: 0x9fd0ff,
    winEm: 2.02,
    spot: 0xfff0cc,
    spotMul: 1.42,
    bounce: 0x9ec8f5,
    bounceMul: 1.18,
    shaft: 0xfff1d1,
    shaftMul: 1.06,
    dust: 0xfff2d6,
    fog: 0x0b1017,
    env: 0.102,
    lamp: 0.84,
  },
  {
    h: 16.0, // Délután
    sky: 0xbdd8f5,
    winEm: 1.88,
    spot: 0xffde9e,
    spotMul: 1.28,
    bounce: 0xbfd4ed,
    bounceMul: 1.02,
    shaft: 0xffe2ad,
    shaftMul: 1.12,
    dust: 0xffe8c2,
    fog: 0x0c0e12,
    env: 0.082,
    lamp: 0.92,
  },
  {
    h: 17.85, // Aranyóra (golden hour)
    sky: 0xff9b4d,
    winEm: 1.74,
    spot: 0xff993d,
    spotMul: 1.18,
    bounce: 0xe89458,
    bounceMul: 0.88,
    shaft: 0xffa74d,
    shaftMul: 1.3,
    dust: 0xffc478,
    fog: 0x130c07,
    env: 0.068,
    lamp: 1.04,
  },
  {
    h: 19.35, // Alkonyat (sunset dusk)
    sky: 0x9b5a8a,
    winEm: 1.08,
    spot: 0xe8735a,
    spotMul: 0.6,
    bounce: 0x9160a3,
    bounceMul: 0.54,
    shaft: 0xd9737e,
    shaftMul: 0.68,
    dust: 0xe899a4,
    fog: 0x0c0810,
    env: 0.052,
    lamp: 1.16,
  },
  {
    h: 20.6, // Kék óra (blue hour)
    sky: 0x264b91,
    winEm: 0.6,
    spot: 0x5c8ef0,
    spotMul: 0.3,
    bounce: 0x3e66b8,
    bounceMul: 0.36,
    shaft: 0x5686db,
    shaftMul: 0.36,
    dust: 0x8cb4f5,
    fog: 0x060a14,
    env: 0.042,
    lamp: 1.22,
  },
  {
    h: 24.0,
    sky: 0x16294f,
    winEm: 0.26,
    spot: 0x5e8be0,
    spotMul: 0.16,
    bounce: 0x395c9e,
    bounceMul: 0.22,
    shaft: 0x4f7ad1,
    shaftMul: 0.2,
    dust: 0x7aa4eb,
    fog: 0x050810,
    env: 0.034,
    lamp: 1.24,
  },
];

const _cA = new THREE.Color();
const _cB = new THREE.Color();

function smooth01(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerpHex(out: THREE.Color, hexA: number, hexB: number, t: number): void {
  _cA.setHex(hexA);
  _cB.setHex(hexB);
  out.copy(_cA).lerp(_cB, t);
}

export function getLocalRealHour(): number {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

export function formatHourClock(hour: number): string {
  const wrapped = ((hour % 24) + 24) % 24;
  const hh = Math.floor(wrapped);
  const mm = Math.floor((wrapped - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getTimeOfDayLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h < 4.75) return 'Éjszaka';
  if (h < 6.75) return 'Hajnal';
  if (h < 10.5) return 'Reggel';
  if (h < 13.75) return 'Dél';
  if (h < 16.75) return 'Délután';
  if (h < 18.7) return 'Aranyóra';
  if (h < 20.1) return 'Alkonyat';
  if (h < 21.4) return 'Kék óra';
  return 'Éjszaka';
}

export function createTimeOfDayState(): TimeOfDayState {
  return {
    hour: 12,
    formattedClock: '12:00',
    label: 'Dél',
    sunElevationDeg: 50,
    sunAzimuthDeg: 180,
    isNight: false,
    skyColor: new THREE.Color(0xeaf4ff),
    windowEmissiveIntensity: 2.0,
    spotColor: new THREE.Color(0xfffbf4),
    spotIntensityScale: 1.0,
    bounceColor: new THREE.Color(0xdce8f2),
    bounceIntensityScale: 1.0,
    shaftColor: new THREE.Color(0xdbe5ef),
    shaftOpacityScale: 1.0,
    dustColor: new THREE.Color(0xf0f4fa),
    fogColor: new THREE.Color(0x090b0d),
    envIntensity: 0.06,
    lampBoost: 1.0,
    sunOffsetX: 0,
    sunReachZ: 5.4,
    sunDir: new THREE.Vector3(-0.32, 0.42, -0.85).normalize(),
  };
}

/**
 * Updates `out` in-place with physically derived solar geometry and color temperatures
 * for the requested hour (0..24) with zero allocations.
 */
export function evaluateTimeOfDay(hourRaw: number, out: TimeOfDayState): TimeOfDayState {
  const h = ((hourRaw % 24) + 24) % 24;
  out.hour = h;
  out.formattedClock = formatHourClock(h);
  out.label = getTimeOfDayLabel(h);

  // Solar elevation for Central Europe (~47.5° N), solar declination ~+10°
  const lat = THREE.MathUtils.degToRad(47.5);
  const decl = THREE.MathUtils.degToRad(10.0);
  const hourAngle = THREE.MathUtils.degToRad((h - 12.0) * 15.0);
  const sinEl = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle);
  const elRad = Math.asin(THREE.MathUtils.clamp(sinEl, -1, 1));
  out.sunElevationDeg = THREE.MathUtils.radToDeg(elRad);
  out.sunAzimuthDeg = (180 + (h - 12.0) * 15.0 + 360) % 360;
  out.isNight = out.sunElevationDeg < -2.0;

  // Locate bracketing keyframes
  let a = KEYFRAMES[0];
  let b = KEYFRAMES[KEYFRAMES.length - 1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (h >= KEYFRAMES[i].h && h <= KEYFRAMES[i + 1].h) {
      a = KEYFRAMES[i];
      b = KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, b.h - a.h);
  const t = smooth01(THREE.MathUtils.clamp((h - a.h) / span, 0, 1));

  lerpHex(out.skyColor, a.sky, b.sky, t);
  out.windowEmissiveIntensity = THREE.MathUtils.lerp(a.winEm, b.winEm, t);
  lerpHex(out.spotColor, a.spot, b.spot, t);
  out.spotIntensityScale = THREE.MathUtils.lerp(a.spotMul, b.spotMul, t);
  lerpHex(out.bounceColor, a.bounce, b.bounce, t);
  out.bounceIntensityScale = THREE.MathUtils.lerp(a.bounceMul, b.bounceMul, t);
  lerpHex(out.shaftColor, a.shaft, b.shaft, t);
  out.shaftOpacityScale = THREE.MathUtils.lerp(a.shaftMul, b.shaftMul, t);
  lerpHex(out.dustColor, a.dust, b.dust, t);
  lerpHex(out.fogColor, a.fog, b.fog, t);
  out.envIntensity = THREE.MathUtils.lerp(a.env, b.env, t);
  out.lampBoost = THREE.MathUtils.lerp(a.lamp, b.lamp, t);

  // Subtle physical sunbeam sweep across the concrete cellar floor & crates
  // Morning pushes shafts West/South; late afternoon swings them East/farther inward
  const dayFactor = THREE.MathUtils.clamp((out.sunElevationDeg + 6) / 56, 0, 1);
  out.sunOffsetX = -Math.sin(hourAngle) * 2.15;
  out.sunReachZ = THREE.MathUtils.lerp(7.2, 4.1, dayFactor);

  // Unified global sun direction vector (pointing TOWARD the sun in the sky)
  // Clamped elevation (0.16..0.56) keeps midday rays raking dramatically through the half-sunken cellar windows
  const azRad = THREE.MathUtils.degToRad(out.sunAzimuthDeg + 180);
  const sunElRad = THREE.MathUtils.degToRad(Math.max(-15, out.sunElevationDeg));
  const cosEl = Math.cos(sunElRad);
  const sy = THREE.MathUtils.clamp(Math.sin(sunElRad), 0.16, 0.56);
  out.sunDir
    .set(Math.sin(azRad) * cosEl, sy, Math.cos(azRad) * cosEl * -0.55 - 0.55)
    .normalize();

  return out;
}
