import * as THREE from 'three';
import { TimeOfDayState } from './timeOfDay';

export type TrackDisposable = <T extends { dispose: () => void }>(x: T) => T;

export interface SharedSkyDomeHandle {
  mesh: THREE.Mesh;
  update: (tod: TimeOfDayState, time: number) => void;
}

const _nightSky = new THREE.Color(0x0b162e);
const _dayZenith = new THREE.Color(0x2462b0);
const _sunsetHorizon = new THREE.Color(0xff7f36);
const _overcastTint = new THREE.Color(0xe8edf5);
const _horizon = new THREE.Color();
const _zenith = new THREE.Color();
const _sunCol = new THREE.Color();
const _cloudCol = new THREE.Color();
const _groundBase = new THREE.Color(0x282924);
const _groundCol = new THREE.Color();

/**
 * Shared celestial sky dome matching the Hideout basement exterior courtyard.
 * Every outdoor/co-op map uses this so time-of-day, sun disc, clouds, moon,
 * and stars stay 100% consistent across all maps.
 */
export function createSharedSkyDome(
  track: TrackDisposable,
  radius = 200,
): SharedSkyDomeHandle {
  const skyUniforms = {
    uTime: { value: 0 },
    uZenithColor: { value: new THREE.Color(0x5d82aa) },
    uHorizonColor: { value: new THREE.Color(0xd2dde6) },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uSunDir: { value: new THREE.Vector3(-0.35, 0.45, -0.82).normalize() },
    uCloudColor: { value: new THREE.Color(0xeef2f5) },
    uStarAmount: { value: 0.0 },
    uDayAmount: { value: 1.0 },
  };

  const skyMat = track(
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 clipPos = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position = vec4(clipPos.xy, clipPos.w * 0.99999, clipPos.w);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform vec3 uCloudColor;
        uniform float uStarAmount;
        uniform float uDayAmount;
        varying vec3 vDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = r * p * 2.03 + vec2(13.2, 7.8);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vDir);
          vec3 sunDir = normalize(uSunDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.54));

          float sunDot = max(dot(dir, sunDir), 0.0);
          float lowSun = 1.0 - smoothstep(0.08, 0.58, sunDir.y);
          float horizonBand = exp(-abs(dir.y) * 5.2);
          col += uSunColor * pow(sunDot, 4.0) * (0.10 + 0.26 * lowSun) * (0.35 + 0.65 * horizonBand) * clamp(uDayAmount * 1.25, 0.04, 1.0);

          float mieWide = pow(sunDot, 28.0) * 0.36;
          float mieCore = pow(sunDot, 320.0) * 1.65;
          float sunDisc = smoothstep(0.99980, 0.99993, sunDot) * 5.2;
          float sunPower = clamp(uDayAmount * 1.25, 0.0, 1.0);

          float cloudDensity = 0.0;
          vec3 cloudCol = uCloudColor;
          if (dir.y > 0.015) {
            vec2 cloudUv = dir.xz / (dir.y + 0.19) * 1.25 + vec2(uTime * 0.0085, uTime * 0.004);
            float c1 = fbm(cloudUv);
            float c2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.012, 0.0));
            float density = smoothstep(0.42, 0.78, c1 * 0.72 + c2 * 0.28);
            float horizonFade = smoothstep(0.015, 0.18, dir.y);
            cloudDensity = density * horizonFade * 0.80;
            float silver = pow(sunDot, 8.0) * (1.0 - density * 0.55) * 0.72 + c2 * 0.34;
            cloudCol = mix(uCloudColor * 0.76, uCloudColor * 1.15 + uSunColor * 0.42, silver);
          }

          float sunOcclusion = 1.0 - cloudDensity * 0.82;
          col += uSunColor * (mieWide + mieCore + sunDisc * sunOcclusion) * sunPower;
          col = mix(col, cloudCol, cloudDensity);

          if (uStarAmount > 0.01) {
            vec3 moonDir = normalize(vec3(-sunDir.x * 0.65, max(0.28, abs(sunDir.y) * 0.85 + 0.2), -0.62));
            float moonDot = max(dot(dir, moonDir), 0.0);
            float moonHalo = pow(moonDot, 36.0) * 0.16 + pow(moonDot, 240.0) * 0.35;
            float moonDisc = smoothstep(0.99972, 0.99988, moonDot) * 1.25;
            col += vec3(0.72, 0.82, 1.0) * (moonHalo + moonDisc * (1.0 - cloudDensity * 0.85)) * uStarAmount;

            if (dir.y > 0.06) {
              vec2 starUv = floor(dir.xz / (dir.y + 0.35) * 95.0);
              float sr = hash21(starUv);
              if (sr > 0.992) {
                float tw = 0.65 + 0.35 * sin(uTime * 2.4 + sr * 120.0);
                col += vec3(0.82, 0.88, 1.0) * tw * uStarAmount * (1.0 - cloudDensity) * smoothstep(0.06, 0.32, dir.y) * 0.78;
              }
            }
          }

          if (dir.y < 0.0) {
            col = mix(uHorizonColor * 0.52, vec3(0.07, 0.08, 0.09), smoothstep(0.0, -0.25, dir.y));
          }

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );

  const mesh = new THREE.Mesh(track(new THREE.SphereGeometry(radius, 40, 24)), skyMat);
  mesh.name = 'shared_sky_dome';
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  const update = (tod: TimeOfDayState, time: number) => {
    skyUniforms.uTime.value = time;
    const dayAmt = THREE.MathUtils.clamp((tod.sunElevationDeg + 6) / 36, 0, 1);
    const goldenAmt =
      Math.max(0, 1 - Math.abs(tod.sunElevationDeg - 6) / 14) *
      THREE.MathUtils.clamp((tod.sunElevationDeg + 10) / 12, 0, 1);
    const nightAmt = 1 - THREE.MathUtils.clamp((tod.sunElevationDeg + 10) / 16, 0, 1);

    _horizon.copy(tod.skyColor);
    if (goldenAmt > 0.01) _horizon.lerp(_sunsetHorizon, goldenAmt * 0.56);
    _zenith.copy(_nightSky).lerp(_dayZenith, dayAmt).lerp(tod.skyColor, 0.14);
    _sunCol.copy(tod.spotColor).multiplyScalar(THREE.MathUtils.lerp(0.22, 1.05, dayAmt));
    _cloudCol.copy(_overcastTint).lerp(tod.spotColor, dayAmt * 0.16).lerp(tod.skyColor, 0.22).lerp(_nightSky, nightAmt * 0.78);

    skyUniforms.uZenithColor.value.copy(_zenith);
    skyUniforms.uHorizonColor.value.copy(_horizon);
    skyUniforms.uSunColor.value.copy(_sunCol);
    skyUniforms.uSunDir.value.copy(tod.sunDir);
    skyUniforms.uCloudColor.value.copy(_cloudCol);
    skyUniforms.uStarAmount.value = nightAmt;
    skyUniforms.uDayAmount.value = dayAmt;
  };

  return { mesh, update };
}

/**
 * Shared generator/time-of-day artificial lamp power curve matching Hideout basement.
 */
export function computeUnifiedLampPower(generatorLevel: number, tod: TimeOfDayState): number {
  const genMult = generatorLevel === 1 ? 0.68 : generatorLevel === 2 ? 1.05 : 1.38;
  return genMult * tod.lampBoost;
}

/**
 * Locks any map's global DirectionalLight sun to the exact same basement solar curve.
 */
export function applyUnifiedSunLight(
  sunLight: THREE.DirectionalLight,
  sunTarget: THREE.Object3D,
  targetX: number,
  targetY: number,
  targetZ: number,
  baseIntensity: number,
  tod: TimeOfDayState,
  distance = 60,
): void {
  sunTarget.position.set(targetX, targetY, targetZ);
  sunLight.position.copy(sunTarget.position).addScaledVector(tod.sunDir, distance);
  sunLight.color.copy(tod.spotColor);
  sunLight.intensity = baseIntensity * tod.spotIntensityScale;
}

/**
 * Syncs an outdoor map's hemisphere fill light to the exact same basement time-of-day curve.
 */
export function applyUnifiedHemisphereFill(
  hemi: THREE.HemisphereLight,
  tod: TimeOfDayState,
): void {
  const dayAmt = THREE.MathUtils.clamp((tod.sunElevationDeg + 6) / 36, 0, 1);
  hemi.color.copy(tod.skyColor).multiplyScalar(THREE.MathUtils.lerp(0.28, 0.92, dayAmt));
  _groundCol.copy(_groundBase).lerp(tod.skyColor, 0.24).multiplyScalar(THREE.MathUtils.lerp(0.24, 0.62, dayAmt));
  hemi.groundColor.copy(_groundCol);
  hemi.intensity = THREE.MathUtils.lerp(0.22, 0.85, dayAmt) * Math.max(0.28, tod.bounceIntensityScale);
}
