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
    sky: 0x162238,
    winEm: 0.24,
    spot: 0x5c7eb8,
    spotMul: 0.14,
    bounce: 0x3b5582,
    bounceMul: 0.2,
    shaft: 0x4f70aa,
    shaftMul: 0.18,
    dust: 0x7698cf,
    fog: 0x05070c,
    env: 0.032,
    lamp: 1.24,
  },
  {
    h: 4.5,
    sky: 0x1f2d4a,
    winEm: 0.34,
    spot: 0x6b88bd,
    spotMul: 0.19,
    bounce: 0x4b6594,
    bounceMul: 0.24,
    shaft: 0x6180b5,
    shaftMul: 0.22,
    dust: 0x8ea7d1,
    fog: 0x06080e,
    env: 0.038,
    lamp: 1.2,
  },
  {
    h: 5.75, // Hajnal (civil dawn / sunrise)
    sky: 0xe6946c,
    winEm: 1.35,
    spot: 0xffa66b,
    spotMul: 0.92,
    bounce: 0xd9927a,
    bounceMul: 0.72,
    shaft: 0xffb27d,
    shaftMul: 0.96,
    dust: 0xffc699,
    fog: 0x0d090a,
    env: 0.058,
    lamp: 1.08,
  },
  {
    h: 7.5, // Reggel
    sky: 0xffe4c4,
    winEm: 1.78,
    spot: 0xffe7c2,
    spotMul: 1.18,
    bounce: 0xdce4ed,
    bounceMul: 0.94,
    shaft: 0xffe7c7,
    shaftMul: 1.08,
    dust: 0xfff0d4,
    fog: 0x0b0b0c,
    env: 0.072,
    lamp: 0.96,
  },
  {
    h: 12.0, // Dél (high crisp daylight)
    sky: 0xeaf4ff,
    winEm: 1.95,
    spot: 0xfffcf5,
    spotMul: 1.38,
    bounce: 0xd6e6f5,
    bounceMul: 1.15,
    shaft: 0xe6f0fa,
    shaftMul: 1.0,
    dust: 0xf0f4fa,
    fog: 0x090b0d,
    env: 0.095,
    lamp: 0.86,
  },
  {
    h: 16.0, // Délután
    sky: 0xf4eee0,
    winEm: 1.82,
    spot: 0xfff2dc,
    spotMul: 1.24,
    bounce: 0xdde3eb,
    bounceMul: 0.98,
    shaft: 0xffecd1,
    shaftMul: 1.08,
    dust: 0xffeed6,
    fog: 0x0a0b0c,
    env: 0.078,
    lamp: 0.94,
  },
  {
    h: 17.85, // Aranyóra (golden hour)
    sky: 0xf5ab62,
    winEm: 1.68,
    spot: 0xffaa59,
    spotMul: 1.14,
    bounce: 0xde9e6d,
    bounceMul: 0.84,
    shaft: 0xffb366,
    shaftMul: 1.25,
    dust: 0xffcc8f,
    fog: 0x0e0a07,
    env: 0.064,
    lamp: 1.05,
  },
  {
    h: 19.35, // Alkonyat (sunset dusk)
    sky: 0x8f6282,
    winEm: 1.02,
    spot: 0xd9806c,
    spotMul: 0.56,
    bounce: 0x85668c,
    bounceMul: 0.5,
    shaft: 0xc97b7f,
    shaftMul: 0.62,
    dust: 0xdca09f,
    fog: 0x09070b,
    env: 0.048,
    lamp: 1.16,
  },
  {
    h: 20.6, // Kék óra (blue hour)
    sky: 0x2a4575,
    winEm: 0.56,
    spot: 0x6285c4,
    spotMul: 0.28,
    bounce: 0x456296,
    bounceMul: 0.34,
    shaft: 0x5c7eb8,
    shaftMul: 0.34,
    dust: 0x8ca9db,
    fog: 0x06080e,
    env: 0.038,
    lamp: 1.22,
  },
  {
    h: 24.0,
    sky: 0x162238,
    winEm: 0.24,
    spot: 0x5c7eb8,
    spotMul: 0.14,
    bounce: 0x3b5582,
    bounceMul: 0.2,
    shaft: 0x4f70aa,
    shaftMul: 0.18,
    dust: 0x7698cf,
    fog: 0x05070c,
    env: 0.032,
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
