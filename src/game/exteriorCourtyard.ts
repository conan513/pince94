import * as THREE from 'three';
import { TimeOfDayState } from './timeOfDay';

export interface ExteriorWindowWellSpec {
  x: number;
  z: number;
  rotY: number;
  width: number;
  sillY: number;
}

export interface ExteriorCourtyardHandle {
  root: THREE.Group;
  skyMesh: THREE.Mesh;
  update: (tod: TimeOfDayState, time: number) => void;
  dispose: () => void;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
  srgb = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildPO2FenceTexture(): THREE.CanvasTexture {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    const rnd = mulberry32(4109);
    // Weathered grey-olive precast concrete base
    ctx.fillStyle = '#8b8d84';
    ctx.fillRect(0, 0, w, h);

    // Subtle concrete mottling
    for (let i = 0; i < 420; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 4 + rnd() * 20;
      const v = Math.floor(110 + rnd() * 48);
      ctx.fillStyle = `rgba(${v},${v + 1},${v - 6},0.09)`;
      ctx.fillRect(x, y, r, r * 0.7);
    }

    // Outer recessed concrete frame border
    ctx.strokeStyle = '#60635b';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.strokeStyle = '#a3a59b';
    ctx.lineWidth = 3;
    ctx.strokeRect(16, 16, w - 32, h - 32);

    // Classic Soviet PO-2 raised diamond relief grid
    const cols = 4;
    const rows = 3;
    const cellW = (w - 36) / cols;
    const cellH = (h - 36) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = 18 + (c + 0.5) * cellW;
        const cy = 18 + (r + 0.5) * cellH;
        const hw = cellW * 0.44;
        const hh = cellH * 0.42;

        // Top sunlit bevel facets
        ctx.fillStyle = '#9c9e95';
        ctx.beginPath();
        ctx.moveTo(cx, cy - hh);
        ctx.lineTo(cx + hw, cy);
        ctx.lineTo(cx, cy);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#93958c';
        ctx.beginPath();
        ctx.moveTo(cx, cy - hh);
        ctx.lineTo(cx - hw, cy);
        ctx.lineTo(cx, cy);
        ctx.closePath();
        ctx.fill();

        // Bottom shadow bevel facets
        ctx.fillStyle = '#6d7068';
        ctx.beginPath();
        ctx.moveTo(cx, cy + hh);
        ctx.lineTo(cx + hw, cy);
        ctx.lineTo(cx, cy);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#62655d';
        ctx.beginPath();
        ctx.moveTo(cx, cy + hh);
        ctx.lineTo(cx - hw, cy);
        ctx.lineTo(cx, cy);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(55,58,52,0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy - hh);
        ctx.lineTo(cx + hw, cy);
        ctx.lineTo(cx, cy + hh);
        ctx.lineTo(cx - hw, cy);
        ctx.closePath();
        ctx.stroke();
      }
    }

    // Damp mossy grime rising from bottom edge
    const moss = ctx.createLinearGradient(0, h, 0, h * 0.65);
    moss.addColorStop(0, 'rgba(52, 62, 42, 0.72)');
    moss.addColorStop(0.5, 'rgba(62, 68, 49, 0.25)');
    moss.addColorStop(1, 'rgba(62, 68, 49, 0)');
    ctx.fillStyle = moss;
    ctx.fillRect(0, h * 0.6, w, h * 0.4);

    // Rain streaks from top ledge
    for (let i = 0; i < 36; i++) {
      const x = rnd() * w;
      const len = 30 + rnd() * 140;
      const g = ctx.createLinearGradient(x, 0, x, len);
      g.addColorStop(0, 'rgba(42,44,39,0.38)');
      g.addColorStop(1, 'rgba(42,44,39,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 2 + rnd() * 5, len);
    }
  });
}

function buildPanelkaTextures(
  seed: number,
  baseHex: string,
  trimHex: string,
  cols: number,
  rows: number,
  litRatio = 0.28,
): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const rnd = mulberry32(seed);
  const w = 512;
  const h = 512;

  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = w;
  mapCanvas.height = h;
  const ctx = mapCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ectx = emCanvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Subtle concrete panel color variation
  const pw = w / cols;
  const ph = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = Math.floor((rnd() - 0.5) * 20);
      ctx.fillStyle = shade >= 0 ? `rgba(255,252,240,${shade / 240})` : `rgba(28,32,34,${-shade / 210})`;
      ctx.fillRect(c * pw, r * ph, pw, ph);

      // Panel expansion joints
      ctx.strokeStyle = 'rgba(42, 44, 42, 0.52)';
      ctx.lineWidth = 2;
      ctx.strokeRect(c * pw + 1, r * ph + 1, pw - 2, ph - 2);

      // Faint vertical rain grime along joints
      if (rnd() > 0.35) {
        const g = ctx.createLinearGradient(0, r * ph, 0, r * ph + ph * 0.72);
        g.addColorStop(0, 'rgba(45,46,42,0.22)');
        g.addColorStop(1, 'rgba(45,46,42,0)');
        ctx.fillStyle = g;
        ctx.fillRect(c * pw + 2, r * ph, pw * (0.2 + rnd() * 0.4), ph * 0.72);
      }

      // Skip some bays for solid gable stair/wall panel variation
      const isWindow = true;
      if (isWindow) {
        const wx = c * pw + pw * 0.22;
        const wy = r * ph + ph * 0.22;
        const ww = pw * 0.56;
        const wh = ph * 0.54;

        // Concrete recess shadow & window sill
        ctx.fillStyle = '#3b3f42';
        ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

        const isLit = rnd() < litRatio;
        const isWarm = rnd() < 0.78;
        if (isLit) {
          ctx.fillStyle = isWarm ? '#8c7e62' : '#6f8290';
          ctx.fillRect(wx, wy, ww, wh);
          // Warm cozy evening window or cool CRT/TV glow
          const grad = ectx.createLinearGradient(wx, wy, wx, wy + wh);
          if (isWarm) {
            grad.addColorStop(0, '#ffcb7a');
            grad.addColorStop(0.7, '#e59a47');
            grad.addColorStop(1, '#8c5524');
          } else {
            grad.addColorStop(0, '#a4c8e8');
            grad.addColorStop(1, '#587898');
          }
          ectx.fillStyle = grad;
          ectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        } else {
          // Dark reflective Soviet apartment glass with subtle curtain fold
          const darkTone = 28 + Math.floor(rnd() * 24);
          ctx.fillStyle = `rgb(${darkTone},${darkTone + 7},${darkTone + 14})`;
          ctx.fillRect(wx, wy, ww, wh);
          // Subtle sky reflection gradient in top panes
          const refl = ctx.createLinearGradient(wx, wy, wx, wy + wh);
          refl.addColorStop(0, 'rgba(130, 152, 168, 0.28)');
          refl.addColorStop(0.55, 'rgba(70, 82, 92, 0.08)');
          refl.addColorStop(1, 'rgba(20, 24, 28, 0.2)');
          ctx.fillStyle = refl;
          ctx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
          // Faint pale curtain edge
          if (rnd() > 0.3) {
            ctx.fillStyle = `rgba(182,176,162,${0.12 + rnd() * 0.16})`;
            const cw = ww * (0.2 + rnd() * 0.22);
            ctx.fillRect(wx + (rnd() > 0.5 ? 1 : ww - cw - 1), wy + 1, cw, wh - 2);
          }
        }

        // White/peeling wooden window frames & cross mullions
        ctx.strokeStyle = trimHex;
        ctx.lineWidth = Math.max(1.8, pw * 0.032);
        ctx.strokeRect(wx, wy, ww, wh);
        // Vertical mullion + upper transom bar
        ctx.beginPath();
        ctx.moveTo(wx + ww * 0.52, wy);
        ctx.lineTo(wx + ww * 0.52, wy + wh);
        ctx.moveTo(wx, wy + wh * 0.34);
        ctx.lineTo(wx + ww, wy + wh * 0.34);
        ctx.stroke();

        // Keep mullions dark in emissive mask so lit windows look crisp!
        if (isLit) {
          ectx.strokeStyle = '#000000';
          ectx.lineWidth = Math.max(2, pw * 0.042);
          ectx.beginPath();
          ectx.moveTo(wx + ww * 0.52, wy);
          ectx.lineTo(wx + ww * 0.52, wy + wh);
          ectx.moveTo(wx, wy + wh * 0.34);
          ectx.lineTo(wx + ww, wy + wh * 0.34);
          ectx.stroke();
        }

        // Window sill ledge
        ctx.fillStyle = '#5c5e5a';
        ctx.fillRect(wx - 4, wy + wh, ww + 8, Math.max(3, ph * 0.06));
      }
    }
  }

  const map = new THREE.CanvasTexture(mapCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const emissive = new THREE.CanvasTexture(emCanvas);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = THREE.RepeatWrapping;
  emissive.wrapT = THREE.RepeatWrapping;
  emissive.anisotropy = 4;
  emissive.needsUpdate = true;

  return { map, emissive };
}

function buildCourtyardGroundTexture(): THREE.CanvasTexture {
  return createCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rnd = mulberry32(9917);
      // Damp grey-brown Eastern European asphalt & soil
      ctx.fillStyle = '#515149';
      ctx.fillRect(0, 0, w, h);

      // Broad earthy & mossy patches
      for (let i = 0; i < 650; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const r = 6 + rnd() * 34;
        const t = rnd();
        if (t < 0.35) {
          ctx.fillStyle = 'rgba(72, 78, 52, 0.16)'; // muted grass/moss
        } else if (t < 0.68) {
          ctx.fillStyle = 'rgba(84, 74, 58, 0.14)'; // dry dirt
        } else {
          ctx.fillStyle = 'rgba(104, 104, 98, 0.12)'; // worn concrete/asphalt
        }
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fine gravel / grit speckles
      for (let i = 0; i < 2200; i++) {
        const v = Math.floor(55 + rnd() * 95);
        ctx.fillStyle = `rgba(${v},${v - 2},${v - 7},0.22)`;
        ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
      }

      // Sparse fallen autumn leaves
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = rnd() > 0.4 ? 'rgba(136, 98, 46, 0.55)' : 'rgba(110, 74, 34, 0.5)';
        ctx.beginPath();
        ctx.ellipse(rnd() * w, rnd() * h, 3 + rnd() * 3, 1.5 + rnd() * 2, rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    10,
    10,
  );
}

function buildBirchBarkTexture(): THREE.CanvasTexture {
  return createCanvasTex(128, 256, (ctx, w, h) => {
    const rnd = mulberry32(2273);
    ctx.fillStyle = '#d8d4ca';
    ctx.fillRect(0, 0, w, h);

    // Subtle papery shading
    for (let i = 0; i < 80; i++) {
      const y = rnd() * h;
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(182,178,166,0.32)' : 'rgba(232,229,220,0.28)';
      ctx.fillRect(0, y, w, 2 + rnd() * 6);
    }
    // Signature dark horizontal birch lenticels & diamond knots
    for (let i = 0; i < 90; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const lw = 8 + rnd() * 38;
      const lh = 2 + rnd() * 4;
      ctx.fillStyle = `rgba(38,36,32,${0.55 + rnd() * 0.4})`;
      ctx.fillRect(x, y, lw, lh);
    }
    // Rough dark bark near base
    const base = ctx.createLinearGradient(0, h, 0, h * 0.68);
    base.addColorStop(0, 'rgba(34,32,28,0.92)');
    base.addColorStop(1, 'rgba(42,38,34,0)');
    ctx.fillStyle = base;
    ctx.fillRect(0, h * 0.62, w, h * 0.38);
  });
}

function buildDarkBarkTexture(): THREE.CanvasTexture {
  return createCanvasTex(128, 256, (ctx, w, h) => {
    const rnd = mulberry32(6619);
    ctx.fillStyle = '#474039';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const x = rnd() * w;
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(32,28,24,0.45)' : 'rgba(84,78,68,0.25)';
      ctx.fillRect(x, rnd() * h, 2 + rnd() * 6, 18 + rnd() * 55);
    }
  });
}

function buildLeafClusterTexture(palette: string[], seed: number): THREE.CanvasTexture {
  return createCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      const rnd = mulberry32(seed);
      ctx.clearRect(0, 0, w, h);

      // Fine radiating twigs inside the card
      ctx.strokeStyle = '#3d332a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.96);
      ctx.quadraticCurveTo(w * 0.48, h * 0.55, w * 0.52, h * 0.14);
      ctx.stroke();

      for (let i = 0; i < 7; i++) {
        const t = 0.2 + i * 0.1;
        const side = i % 2 === 0 ? -1 : 1;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(w * 0.5, h * t);
        ctx.lineTo(w * (0.5 + side * (0.22 + rnd() * 0.18)), h * (t - 0.11));
        ctx.stroke();
      }

      // Layered individual leaf silhouettes (crisp alpha cutout against sky!)
      const leafCount = 92;
      for (let i = 0; i < leafCount; i++) {
        const angle = rnd() * Math.PI * 2;
        const dist = Math.pow(rnd(), 0.62) * (w * 0.42);
        const lx = w * 0.5 + Math.cos(angle) * dist;
        const ly = h * 0.48 + Math.sin(angle) * dist * 0.95;
        const rx = 10 + rnd() * 13;
        const ry = 5 + rnd() * 7;
        ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
        ctx.beginPath();
        ctx.ellipse(lx, ly, rx, ry, rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    1,
    1,
  );
}

function buildGrassTuftTexture(): THREE.CanvasTexture {
  return createCanvasTex(
    128,
    128,
    (ctx, w, h) => {
      const rnd = mulberry32(8831);
      ctx.clearRect(0, 0, w, h);
      const colors = ['#59613a', '#6d6b3c', '#4a5232', '#7c6e41', '#515736'];
      for (let i = 0; i < 24; i++) {
        const bx = w * (0.12 + rnd() * 0.76);
        const bh = h * (0.42 + rnd() * 0.52);
        const lean = (rnd() - 0.5) * 44;
        ctx.strokeStyle = colors[Math.floor(rnd() * colors.length)];
        ctx.lineWidth = 3 + rnd() * 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, h);
        ctx.quadraticCurveTo(bx + lean * 0.35, h - bh * 0.55, bx + lean, h - bh);
        ctx.stroke();
      }
    },
    1,
    1,
  );
}

// Pre-allocated scratch values to keep per-frame updates allocation-free
const _horizon = new THREE.Color();
const _zenith = new THREE.Color();
const _sunCol = new THREE.Color();
const _ambSky = new THREE.Color();
const _ambGround = new THREE.Color();
const _sunDir = new THREE.Vector3();
const _cloudCol = new THREE.Color();
const _nightSky = new THREE.Color(0x0c1424);
const _dayZenith = new THREE.Color(0x2462b0);
const _sunsetHorizon = new THREE.Color(0xff7f36);
const _overcastTint = new THREE.Color(0xe8edf5);
const _tmpCol = new THREE.Color();

const EXTERIOR_SHARED_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWindAmp;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec3 p = position;
    if (uWindAmp > 0.0) {
      float hFactor = clamp(uv.y, 0.0, 1.0);
      vec4 wp0 = modelMatrix * vec4(p, 1.0);
      float sway = sin(uTime * 1.45 + wp0.x * 0.37 + wp0.z * 0.29) * 0.65
                 + sin(uTime * 2.8 + wp0.x * 0.9 - wp0.z * 0.6) * 0.35;
      p.x += sway * uWindAmp * hFactor;
      p.z += cos(uTime * 1.18 + wp0.z * 0.41 + wp0.x * 0.22) * uWindAmp * 0.65 * hFactor;
    }
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const EXTERIOR_SHARED_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uRepeat;
  uniform vec3 uTint;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyAmbient;
  uniform vec3 uGroundAmbient;
  uniform vec3 uHorizonColor;
  uniform float uFogDensity;
  uniform vec3 uLampPos;
  uniform vec3 uLampColor;
  uniform float uLampPower;
  uniform float uHasEmissive;
  uniform sampler2D uEmissiveMap;
  uniform float uEmissiveScale;
  uniform float uAlphaTest;
  uniform float uBacklit;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec2 uv = vUv * uRepeat;
    vec4 tex = texture2D(uMap, uv);
    if (uAlphaTest > 0.0 && tex.a < uAlphaTest) discard;

    vec3 albedo = tex.rgb * uTint;
    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;

    float ndl = max(dot(N, uSunDir), 0.0);
    float hemi = N.y * 0.5 + 0.5;
    vec3 lit = albedo * (mix(uGroundAmbient, uSkyAmbient, hemi) + uSunColor * ndl);

    // Subtle sunlit leaf translucency
    if (uBacklit > 0.0) {
      float back = max(dot(-N, uSunDir), 0.0) * 0.55;
      lit += albedo * uSunColor * back * uBacklit;
    }

    // Courtyard sodium-vapor lamppost at dusk/night
    if (uLampPower > 0.01) {
      vec3 toL = uLampPos - vWorldPos;
      float d = length(toL);
      float att = 1.0 / (1.0 + 0.025 * d + 0.016 * d * d);
      float lambert = max(dot(N, toL / max(0.001, d)), 0.15);
      lit += albedo * uLampColor * uLampPower * att * lambert * 2.2;
    }

    // Glowing apartment windows at dusk & night
    if (uHasEmissive > 0.5 && uEmissiveScale > 0.005) {
      vec3 em = texture2D(uEmissiveMap, uv).rgb;
      lit += em * uEmissiveScale;
    }

    // True aerial perspective blending into the live sky horizon (NOT indoor dark basement fog!)
    float dist = length(vWorldPos - cameraPosition);
    float fogFactor = 1.0 - exp(-pow(max(0.0, dist - 7.0) * uFogDensity, 1.35));
    lit = mix(lit, uHorizonColor, clamp(fogFactor, 0.0, 0.88));

    gl_FragColor = vec4(lit, tex.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function buildExteriorCourtyard(wells: ExteriorWindowWellSpec[]): ExteriorCourtyardHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const root = new THREE.Group();
  root.name = 'exterior_courtyard';

  const GROUND_Y = 2.22; // Classic half-sunken post-Soviet basement ("félszuterén") street level

  // Shared lighting uniforms updated once per frame in O(1)
  const sharedUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.4, 0.55, -0.7).normalize() },
    uSunColor: { value: new THREE.Color(0xfff0d6) },
    uSkyAmbient: { value: new THREE.Color(0x6e7e92) },
    uGroundAmbient: { value: new THREE.Color(0x3a3b34) },
    uHorizonColor: { value: new THREE.Color(0xd2dde6) },
    uFogDensity: { value: 0.011 },
    uLampPos: { value: new THREE.Vector3(-14.6, GROUND_Y + 5.2, -14.2) },
    uLampColor: { value: new THREE.Color(0xffb55c) },
    uLampPower: { value: 0.0 },
    uEmissiveScale: { value: 0.0 },
  };

  // Dummy 1x1 black emissive fallback so every shader has a valid sampler
  const blackTex = track(new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1));
  blackTex.needsUpdate = true;

  const whiteTex = track(new THREE.DataTexture(new Uint8Array([220, 222, 214, 255]), 1, 1));
  whiteTex.colorSpace = THREE.SRGBColorSpace;
  whiteTex.needsUpdate = true;

  const createExtMat = (
    map: THREE.Texture,
    opts?: {
      tint?: number;
      repeatX?: number;
      repeatY?: number;
      windAmp?: number;
      alphaTest?: number;
      backlit?: number;
      doubleSide?: boolean;
      emissiveMap?: THREE.Texture;
      fogScale?: number;
    },
  ): THREE.ShaderMaterial => {
    return track(
      new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: map },
          uRepeat: { value: new THREE.Vector2(opts?.repeatX ?? 1, opts?.repeatY ?? 1) },
          uTint: { value: new THREE.Color(opts?.tint ?? 0xffffff) },
          uTime: sharedUniforms.uTime,
          uWindAmp: { value: opts?.windAmp ?? 0.0 },
          uSunDir: sharedUniforms.uSunDir,
          uSunColor: sharedUniforms.uSunColor,
          uSkyAmbient: sharedUniforms.uSkyAmbient,
          uGroundAmbient: sharedUniforms.uGroundAmbient,
          uHorizonColor: sharedUniforms.uHorizonColor,
          uFogDensity: { value: 0.011 * (opts?.fogScale ?? 1.0) },
          uLampPos: sharedUniforms.uLampPos,
          uLampColor: sharedUniforms.uLampColor,
          uLampPower: sharedUniforms.uLampPower,
          uHasEmissive: { value: opts?.emissiveMap ? 1.0 : 0.0 },
          uEmissiveMap: { value: opts?.emissiveMap ?? blackTex },
          uEmissiveScale: sharedUniforms.uEmissiveScale,
          uAlphaTest: { value: opts?.alphaTest ?? 0.0 },
          uBacklit: { value: opts?.backlit ?? 0.0 },
        },
        vertexShader: EXTERIOR_SHARED_VERT,
        fragmentShader: EXTERIOR_SHARED_FRAG,
        side: opts?.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        fog: false,
      }),
    );
  };

  // ================= 1. ATMOSPHERIC SHADER SKY DOME (CLOUDS, SUN, STARS) =================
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
          // Strip view translation so the skybox is mathematically at infinity (zero parallax, zero 1-frame lag!)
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

          // Rayleigh horizon glow skewed toward the sun azimuth (stronger during low golden/dawn sun)
          float sunDot = max(dot(dir, sunDir), 0.0);
          float lowSun = 1.0 - smoothstep(0.08, 0.58, sunDir.y);
          float horizonBand = exp(-abs(dir.y) * 5.2);
          col += uSunColor * pow(sunDot, 4.0) * (0.10 + 0.26 * lowSun) * (0.35 + 0.65 * horizonBand) * clamp(uDayAmount * 1.25, 0.04, 1.0);

          // Physically scaled solar disc (~0.9° HDR core for realistic distant Sun) + layered Mie aureole & corona
          float mieWide = pow(sunDot, 28.0) * 0.36;
          float mieCore = pow(sunDot, 320.0) * 1.65;
          float sunDisc = smoothstep(0.99980, 0.99993, sunDot) * 5.2;
          float sunPower = clamp(uDayAmount * 1.25, 0.0, 1.0);

          // Gently drifting Eastern European clouds with sun silver-lining occlusion
          float cloudDensity = 0.0;
          vec3 cloudCol = uCloudColor;
          if (dir.y > 0.015) {
            vec2 cloudUv = dir.xz / (dir.y + 0.19) * 1.25 + vec2(uTime * 0.0085, uTime * 0.004);
            float c1 = fbm(cloudUv);
            float c2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.012, 0.0));
            float density = smoothstep(0.42, 0.78, c1 * 0.72 + c2 * 0.28);
            float horizonFade = smoothstep(0.015, 0.18, dir.y);
            cloudDensity = density * horizonFade * 0.80;
            // Bright translucent silver-lining when clouds drift across the solar aureole
            float silver = pow(sunDot, 8.0) * (1.0 - density * 0.55) * 0.65 + c2 * 0.32;
            cloudCol = mix(uCloudColor * 0.76, uCloudColor * 1.14 + uSunColor * 0.30, silver);
          }

          // Sun disc is naturally dimmed behind thick clouds while keeping halo visible
          float sunOcclusion = 1.0 - cloudDensity * 0.82;
          col += uSunColor * (mieWide + mieCore + sunDisc * sunOcclusion) * sunPower;
          col = mix(col, cloudCol, cloudDensity);

          // Crisp distant moon disc & cool atmospheric glow at night along the same sky dome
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

          // Darken smoothly below horizon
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
  // True infinite-distance celestial skybox (view-translation stripped in vertex shader -> zero parallax!)
  const skyMesh = new THREE.Mesh(track(new THREE.SphereGeometry(200, 48, 32)), skyMat);
  skyMesh.name = 'exterior_sky_dome';
  skyMesh.renderOrder = -10;
  skyMesh.frustumCulled = false;
  root.add(skyMesh);

  // ================= 2. TEXTURES & MATERIALS =================
  const groundTex = track(buildCourtyardGroundTexture());
  const po2Tex = track(buildPO2FenceTexture());
  const birchBarkTex = track(buildBirchBarkTexture());
  const darkBarkTex = track(buildDarkBarkTexture());
  const birchLeafTex = track(buildLeafClusterTexture(['#5a6e38', '#758240', '#8f843a', '#4f6232', '#9c8c42'], 3101));
  const autumnLeafTex = track(buildLeafClusterTexture(['#8f6532', '#a87b39', '#6f5c30', '#7e4f2b', '#b58d45'], 5502));
  const bushLeafTex = track(buildLeafClusterTexture(['#3f512d', '#4d5d33', '#5c6638', '#384628'], 7703));
  const grassTex = track(buildGrassTuftTexture());

  const panelkaA = buildPanelkaTextures(1011, '#9c9b92', '#c8c4b8', 6, 8, 0.3);
  const panelkaB = buildPanelkaTextures(2022, '#8b908d', '#bebbb0', 5, 6, 0.25);
  const panelkaC = buildPanelkaTextures(3033, '#a29283', '#cac2b4', 6, 9, 0.34);
  const panelkaD = buildPanelkaTextures(4044, '#8e8a80', '#bdb8aa', 4, 6, 0.26);
  track(panelkaA.map);
  track(panelkaA.emissive);
  track(panelkaB.map);
  track(panelkaB.emissive);
  track(panelkaC.map);
  track(panelkaC.emissive);
  track(panelkaD.map);
  track(panelkaD.emissive);

  const groundMat = createExtMat(groundTex, { repeatX: 1, repeatY: 1, tint: 0xd4d2ca });
  const concreteMat = createExtMat(whiteTex, { tint: 0x8a8b82 });
  const darkConcreteMat = createExtMat(whiteTex, { tint: 0x5c5e58 });
  const asphaltMat = createExtMat(whiteTex, { tint: 0x3b3d3a });
  const curbMat = createExtMat(whiteTex, { tint: 0x999990 });
  const po2Mat = createExtMat(po2Tex, { tint: 0xf2f2ec, doubleSide: true });
  const rustMetalMat = createExtMat(whiteTex, { tint: 0x5e4130 });
  const dumpsterMat = createExtMat(whiteTex, { tint: 0x3d4f3d });
  const woodMat = createExtMat(whiteTex, { tint: 0x6f553c });
  const shedBrickMat = createExtMat(whiteTex, { tint: 0x7c5042 });
  const birchBarkMat = createExtMat(birchBarkTex, { tint: 0xefede6 });
  const darkBarkMat = createExtMat(darkBarkTex, { tint: 0xdcd7ce });
  const birchLeafMat = createExtMat(birchLeafTex, {
    alphaTest: 0.42,
    doubleSide: true,
    windAmp: 0.08,
    backlit: 0.65,
  });
  const autumnLeafMat = createExtMat(autumnLeafTex, {
    alphaTest: 0.42,
    doubleSide: true,
    windAmp: 0.075,
    backlit: 0.6,
  });
  const bushLeafMat = createExtMat(bushLeafTex, {
    alphaTest: 0.42,
    doubleSide: true,
    windAmp: 0.04,
    backlit: 0.45,
  });
  const grassMat = createExtMat(grassTex, {
    alphaTest: 0.38,
    doubleSide: true,
    windAmp: 0.06,
    backlit: 0.5,
  });

  // Wire/cable material
  const wireMat = track(new THREE.MeshBasicMaterial({ color: 0x1e2022, fog: false }));
  const lampHeadMat = track(new THREE.MeshBasicMaterial({ color: 0x8a877d, fog: false }));
  const lampGlowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffc670,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  const beaconMat = track(new THREE.MeshBasicMaterial({ color: 0xff3b2f, fog: false }));

  // ================= 3. GROUND, SIDEWALK & RECESSED WINDOW LIGHT-WELLS =================
  // Main courtyard ground wrapping strictly outside North (z < -10.26) and West (x < -13.26)
  // with concrete/grass apron strips between the 4 recessed window light-wells so wells stay open!
  const northGround = new THREE.Mesh(track(new THREE.PlaneGeometry(160, 76)), groundMat);
  northGround.rotation.x = -Math.PI / 2;
  northGround.position.set(-16, GROUND_Y, -10.26 - 38);
  root.add(northGround);

  const westGround = new THREE.Mesh(track(new THREE.PlaneGeometry(76, 86)), groundMat);
  westGround.rotation.x = -Math.PI / 2;
  westGround.position.set(-13.26 - 38, GROUND_Y, 32.74);
  root.add(westGround);

  const addApronN = (xMin: number, xMax: number) => {
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(xMax - xMin, 1.09)), groundMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((xMin + xMax) * 0.5, GROUND_Y, -9.72);
    root.add(m);
  };
  addApronN(-13.26, -7.49);
  addApronN(-4.91, 4.71);
  addApronN(7.29, 32.5);
  // Narrow North ground strip closing up against the Shooting Range exterior wall (z = -9.18..-8.85)
  const rangeApronN = new THREE.Mesh(track(new THREE.PlaneGeometry(20.5, 0.5)), groundMat);
  rangeApronN.rotation.x = -Math.PI / 2;
  rangeApronN.position.set(22.25, GROUND_Y, -9.02);
  root.add(rangeApronN);

  const addApronW = (zMin: number, zMax: number) => {
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(1.09, zMax - zMin)), groundMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(-12.72, GROUND_Y, (zMin + zMax) * 0.5);
    root.add(m);
  };
  addApronW(-9.18, -3.74);
  addApronW(-1.26, 0.46);
  addApronW(2.74, 24.0);
  // Continuous West courtyard apron filling the gap between westGround (x = -13.26) and Parkour Wing West wall (x = -1.95)
  const parkourApronW = new THREE.Mesh(track(new THREE.PlaneGeometry(11.4, 25.0)), groundMat);
  parkourApronW.rotation.x = -Math.PI / 2;
  parkourApronW.position.set(-7.6, GROUND_Y, 21.5);
  root.add(parkourApronW);

  // Subtle asphalt courtyard road strip beyond the basement wall
  const roadN = new THREE.Mesh(track(new THREE.BoxGeometry(52, 0.04, 4.6)), asphaltMat);
  roadN.position.set(-6, GROUND_Y + 0.015, -14.8);
  root.add(roadN);
  const curbN = new THREE.Mesh(track(new THREE.BoxGeometry(52, 0.14, 0.22)), curbMat);
  curbN.position.set(-6, GROUND_Y + 0.06, -12.45);
  root.add(curbN);

  const roadW = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 0.04, 42)), asphaltMat);
  roadW.position.set(-17.8, GROUND_Y + 0.015, 2.0);
  root.add(roadW);
  const curbW = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.14, 42)), curbMat);
  curbW.position.set(-15.55, GROUND_Y + 0.06, 2.0);
  root.add(curbW);

  // Concrete bunker upper exterior wall band above the basement windows (keeps building looking solid from outside)
  const extPlinthN = new THREE.Mesh(track(new THREE.BoxGeometry(24.8, 0.65, 0.42)), darkConcreteMat);
  extPlinthN.position.set(0, 3.65, -9.36);
  root.add(extPlinthN);
  const extPlinthW = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.65, 18.8)), darkConcreteMat);
  extPlinthW.position.set(-12.36, 3.65, 0);
  root.add(extPlinthW);

  // Concrete retaining light-wells outside each basement window (visible when stepping near the sill!)
  for (const w of wells) {
    const wellG = new THREE.Group();
    const wellDepth = 1.08;
    const innerW = w.width + 0.34;
    const floorY = w.sillY - 0.18;
    const cheekH = GROUND_Y + 0.12 - floorY;

    const wFloor = new THREE.Mesh(track(new THREE.BoxGeometry(innerW + 0.28, 0.08, wellDepth)), darkConcreteMat);
    wFloor.position.set(0, floorY, -wellDepth * 0.5);
    wellG.add(wFloor);

    const frontWall = new THREE.Mesh(track(new THREE.BoxGeometry(innerW + 0.34, cheekH, 0.16)), concreteMat);
    frontWall.position.set(0, floorY + cheekH * 0.5, -wellDepth);
    wellG.add(frontWall);

    const curbLip = new THREE.Mesh(track(new THREE.BoxGeometry(innerW + 0.46, 0.08, 0.24)), curbMat);
    curbLip.position.set(0, GROUND_Y + 0.13, -wellDepth);
    wellG.add(curbLip);

    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, cheekH, wellDepth + 0.1)), concreteMat);
      cheek.position.set(side * (innerW * 0.5 + 0.08), floorY + cheekH * 0.5, -wellDepth * 0.5);
      wellG.add(cheek);
    }

    // Grass tufts hugging the top rim of each window light-well!
    for (let i = 0; i < 6; i++) {
      const gx = (i / 5 - 0.5) * (innerW + 0.6) + (i % 2 === 0 ? 0.12 : -0.1);
      const gz = -wellDepth - 0.25 - (i % 3) * 0.26;
      const tuft = new THREE.Mesh(track(new THREE.PlaneGeometry(0.62, 0.44)), grassMat);
      tuft.position.set(gx, GROUND_Y + 0.19, gz);
      tuft.rotation.y = i * 0.68;
      wellG.add(tuft);
    }

    wellG.position.set(w.x, 0, w.z);
    wellG.rotation.y = w.rotY;
    root.add(wellG);
  }

  // ================= 4. POST-SOVIET PO-2 PRECAST CONCRETE DIAMOND FENCE =================
  const panelGeo = track(new THREE.BoxGeometry(2.6, 2.35, 0.14));
  const postGeo = track(new THREE.BoxGeometry(0.24, 2.55, 0.24));
  const bracketGeo = track(new THREE.BoxGeometry(0.05, 0.46, 0.05));

  const addFenceRun = (x0: number, z0: number, dx: number, dz: number, count: number, rotY: number) => {
    for (let i = 0; i < count; i++) {
      const px = x0 + dx * i;
      const pz = z0 + dz * i;
      const post = new THREE.Mesh(postGeo, concreteMat);
      post.position.set(px, GROUND_Y + 1.25, pz);
      post.rotation.y = rotY;
      root.add(post);

      // Angled barbed-wire top arm
      const arm = new THREE.Mesh(bracketGeo, rustMetalMat);
      arm.position.set(px, GROUND_Y + 2.66, pz);
      arm.rotation.y = rotY;
      arm.rotation.z = 0.42;
      root.add(arm);

      if (i < count - 1) {
        const panel = new THREE.Mesh(panelGeo, po2Mat);
        panel.position.set(px + dx * 0.5, GROUND_Y + 1.18, pz + dz * 0.5);
        panel.rotation.y = rotY;
        root.add(panel);
      }
    }
  };
  // North courtyard perimeter fence (visible straight out North #1 and #2)
  addFenceRun(-24.5, -20.5, 2.72, 0, 17, 0);
  // West courtyard perimeter fence (visible straight out West #1 and #2)
  addFenceRun(-24.5, -20.5, 0, 2.72, 16, Math.PI / 2);

  // ================= 5. KHRUSHCHYOVKA / PANELKA APARTMENT BLOCKS =================
  const addPanelka = (
    x: number,
    z: number,
    rotY: number,
    wB: number,
    hB: number,
    dB: number,
    texSet: { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture },
    repX: number,
    repY: number,
    addBalconies = true,
  ) => {
    const g = new THREE.Group();
    const frontMat = createExtMat(texSet.map, {
      repeatX: repX,
      repeatY: repY,
      emissiveMap: texSet.emissive,
      fogScale: 0.72,
    });
    const sideMat = createExtMat(whiteTex, { tint: 0x7e7d75, fogScale: 0.72 });

    const body = new THREE.Mesh(track(new THREE.BoxGeometry(wB, hB, dB)), [
      sideMat,
      sideMat,
      darkConcreteMat,
      darkConcreteMat,
      frontMat,
      frontMat,
    ]);
    body.position.y = hB * 0.5;
    g.add(body);

    // Concrete roof parapet rim
    const parapet = new THREE.Mesh(track(new THREE.BoxGeometry(wB + 0.5, 0.7, dB + 0.5)), darkConcreteMat);
    parapet.position.y = hB + 0.25;
    g.add(parapet);

    // Elevator machine-room penthouse + rooftop antenna mast
    const pent = new THREE.Mesh(track(new THREE.BoxGeometry(wB * 0.18, 2.3, dB * 0.42)), concreteMat);
    pent.position.set(-wB * 0.18, hB + 1.35, 0);
    g.add(pent);

    const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.11, 5.2, 6)), rustMetalMat);
    mast.position.set(wB * 0.22, hB + 2.8, 0.4);
    g.add(mast);

    // Classic Soviet protruding concrete balconies on the facing facade
    if (addBalconies) {
      const balSlabGeo = track(new THREE.BoxGeometry(2.6, 0.18, 1.05));
      const balRailGeo = track(new THREE.BoxGeometry(2.6, 0.92, 0.12));
      const floors = Math.min(8, Math.floor(hB / 3.1));
      const cols = Math.max(2, Math.floor(wB / 6.8));
      for (let f = 1; f < floors; f++) {
        for (let c = 0; c < cols; c++) {
          const bx = -wB * 0.36 + (cols === 1 ? 0 : (c / (cols - 1)) * wB * 0.72);
          const by = f * 3.1 + 0.4;
          const slab = new THREE.Mesh(balSlabGeo, curbMat);
          slab.position.set(bx, by, dB * 0.5 + 0.52);
          const rail = new THREE.Mesh(balRailGeo, (f + c) % 2 === 0 ? concreteMat : rustMetalMat);
          rail.position.set(bx, by + 0.52, dB * 0.5 + 1.0);
          g.add(slab, rail);
        }
      }
    }

    g.position.set(x, GROUND_Y - 0.15, z);
    g.rotation.y = rotY;
    root.add(g);
  };

  // Placed so they tower authentically behind the PO-2 fence across EVERY basement window!
  addPanelka(-13.5, -39.5, 0.08, 29, 25, 11, panelkaA, 1.8, 1.0, true); // NW tall 9-story panel block (visible North #1)
  addPanelka(17.5, -37.0, -0.14, 26, 20, 10.5, panelkaC, 1.6, 1.0, true); // N/NE warm ochre block (visible North #2)
  addPanelka(-42.0, -8.5, Math.PI * 0.48, 28, 18.5, 10, panelkaB, 1.8, 0.9, true); // W grey 6-story block (visible West #1/#2)
  addPanelka(-38.0, 22.0, Math.PI * 0.38, 20, 16, 10, panelkaD, 1.2, 0.85, false); // SW block completing horizon

  // Distant industrial heating-plant chimney stack visible in gap between North #1 & #2
  const chimneyG = new THREE.Group();
  const stack = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 1.85, 34, 12)), concreteMat);
  stack.position.y = 17;
  const stripe1 = new THREE.Mesh(track(new THREE.CylinderGeometry(1.06, 1.15, 3.0, 12)), shedBrickMat);
  stripe1.position.y = 29.5;
  const stripe2 = new THREE.Mesh(track(new THREE.CylinderGeometry(1.18, 1.27, 2.5, 12)), shedBrickMat);
  stripe2.position.y = 24.5;
  const beacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 8, 8)), beaconMat);
  beacon.position.y = 34.4;
  chimneyG.add(stack, stripe1, stripe2, beacon);
  chimneyG.position.set(1.5, GROUND_Y - 0.1, -66);
  root.add(chimneyG);

  // ================= 6. MULTI-BRANCH SWAYING TREES & SHRUBS =================
  const rndTree = mulberry32(5123);
  const addTree = (x: number, z: number, height: number, isBirch: boolean, seedOff: number) => {
    const tg = new THREE.Group();
    const bark = isBirch ? birchBarkMat : darkBarkMat;
    const leaf = isBirch ? birchLeafMat : autumnLeafMat;
    const trunkR = isBirch ? 0.14 : 0.21;

    const trunk = new THREE.Mesh(
      track(new THREE.CylinderGeometry(trunkR * 0.42, trunkR, height * 0.72, 7)),
      bark,
    );
    trunk.position.y = height * 0.36;
    trunk.rotation.z = (rndTree() - 0.5) * 0.08;
    tg.add(trunk);

    // Secondary angled branches creating unmistakable silhouetted tree structure against the sky
    const branchCount = 4 + (seedOff % 2);
    for (let i = 0; i < branchCount; i++) {
      const ang = (i / branchCount) * Math.PI * 2 + seedOff * 0.7;
      const by = height * (0.36 + (i / branchCount) * 0.34);
      const bLen = height * (0.28 + rndTree() * 0.16);
      const branch = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.03, trunkR * 0.42, bLen, 5)),
        bark,
      );
      branch.position.set(Math.cos(ang) * bLen * 0.34, by + bLen * 0.25, Math.sin(ang) * bLen * 0.34);
      branch.rotation.z = -Math.cos(ang) * 0.72;
      branch.rotation.x = Math.sin(ang) * 0.72;
      tg.add(branch);

      // Crossed swaying foliage cards anchored at each branch tip
      const crownSize = (isBirch ? 2.1 : 2.5) * (0.85 + rndTree() * 0.35);
      for (let k = 0; k < 2; k++) {
        const card = new THREE.Mesh(track(new THREE.PlaneGeometry(crownSize, crownSize)), leaf);
        card.position.set(
          Math.cos(ang) * bLen * 0.62,
          by + bLen * 0.52,
          Math.sin(ang) * bLen * 0.62,
        );
        card.rotation.y = ang + k * (Math.PI * 0.52) + rndTree() * 0.3;
        card.rotation.x = (rndTree() - 0.5) * 0.35;
        tg.add(card);
      }
    }

    // Crown apex leaf cluster
    const topSize = isBirch ? 2.6 : 3.0;
    for (let k = 0; k < 2; k++) {
      const card = new THREE.Mesh(track(new THREE.PlaneGeometry(topSize, topSize * 1.1)), leaf);
      card.position.set(0, height * 0.84, 0);
      card.rotation.y = k * (Math.PI * 0.5) + seedOff * 0.4;
      tg.add(card);
    }

    tg.position.set(x, GROUND_Y - 0.06, z);
    root.add(tg);
  };

  // Framed deliberately outside EVERY basement window sightline!
  addTree(-9.2, -16.8, 9.2, true, 1); // Left framing North #1
  addTree(-3.4, -18.2, 7.6, false, 2); // Right framing North #1
  addTree(2.8, -17.4, 8.8, true, 3); // Between North #1 & #2
  addTree(9.6, -16.5, 9.5, false, 4); // Framing North #2
  addTree(-16.2, -15.6, 8.4, true, 5); // NW corner
  addTree(-19.5, -5.8, 8.9, true, 6); // Framing West #1
  addTree(-18.6, 3.8, 8.2, false, 7); // Framing West #2
  addTree(-21.2, -0.5, 7.4, true, 8); // Between West #1 & #2
  // Distant grove fillers behind the fence
  addTree(-2.0, -25.5, 10.2, false, 9);
  addTree(-16.0, -25.0, 9.8, true, 10);
  addTree(14.5, -24.0, 9.0, true, 11);
  addTree(-28.5, -13.0, 10.5, false, 12);
  addTree(-28.0, 9.5, 9.4, true, 13);

  // Low overgrown bushes hugging the courtyard fence & curbs
  const addBush = (x: number, z: number, scale: number) => {
    const bg = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const card = new THREE.Mesh(track(new THREE.PlaneGeometry(1.7 * scale, 1.25 * scale)), bushLeafMat);
      card.position.y = 0.56 * scale;
      card.rotation.y = (k / 3) * Math.PI + x * 0.25;
      bg.add(card);
    }
    bg.position.set(x, GROUND_Y, z);
    root.add(bg);
  };
  addBush(-7.8, -12.1, 0.95);
  addBush(4.2, -12.0, 1.1);
  addBush(8.1, -19.2, 1.35);
  addBush(-14.6, -1.8, 0.92);
  addBush(-14.8, 2.5, 1.05);
  addBush(-22.8, -4.5, 1.4);

  // ================= 7. UTILITY POLES, OVERHEAD POWER LINES & LAMPPOST =================
  const addUtilityPole = (x: number, z: number) => {
    const pg = new THREE.Group();
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.16, 7.6, 8)), concreteMat);
    pole.position.y = 3.8;
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(1.85, 0.12, 0.12)), rustMetalMat);
    arm.position.y = 7.05;
    pg.add(pole, arm);
    for (const ix of [-0.78, 0, 0.78]) {
      const ins = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.055, 0.18, 6)), curbMat);
      ins.position.set(ix, 7.2, 0);
      pg.add(ins);
    }
    pg.position.set(x, GROUND_Y, z);
    root.add(pg);
  };
  addUtilityPole(-11.2, -18.8);
  addUtilityPole(11.4, -18.8);
  addUtilityPole(-22.8, 6.2);

  // Sagging overhead catenary cables crossing across the basement window sky views!
  const addCable = (a: THREE.Vector3, b: THREE.Vector3, sag: number) => {
    const mid = new THREE.Vector3().lerpVectors(a, b, 0.5);
    mid.y -= sag;
    const curve = new THREE.CatmullRomCurve3([a, mid, b]);
    const tube = new THREE.Mesh(track(new THREE.TubeGeometry(curve, 18, 0.022, 4, false)), wireMat);
    root.add(tube);
  };
  for (const dz of [-0.65, 0.0, 0.65]) {
    addCable(
      new THREE.Vector3(-11.2, GROUND_Y + 7.22, -18.8 + dz * 0.4),
      new THREE.Vector3(11.4, GROUND_Y + 7.22, -18.8 + dz * 0.4),
      0.85 + dz * 0.12,
    );
    addCable(
      new THREE.Vector3(-22.8 + dz * 0.35, GROUND_Y + 7.22, 6.2),
      new THREE.Vector3(-11.2 + dz * 0.35, GROUND_Y + 7.22, -18.8),
      1.1,
    );
  }

  // Classic Soviet curved courtyard sodium-vapor lamppost (visible out North #1 & West #1)
  const lampGroup = new THREE.Group();
  const lMast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.13, 5.4, 8)), concreteMat);
  lMast.position.y = 2.7;
  const lArm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.055, 1.35, 6)), rustMetalMat);
  lArm.position.set(0.55, 5.42, 0.2);
  lArm.rotation.z = -1.18;
  const lHood = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.14, 0.28)), darkConcreteMat);
  lHood.position.set(1.12, 5.66, 0.2);
  const lBulb = new THREE.Mesh(track(new THREE.PlaneGeometry(0.46, 0.18)), lampHeadMat);
  lBulb.rotation.x = Math.PI / 2;
  lBulb.position.set(1.12, 5.58, 0.2);
  const lGlow = new THREE.Mesh(track(new THREE.PlaneGeometry(2.6, 2.6)), lampGlowMat);
  lGlow.position.set(1.12, 5.45, 0.2);
  lGlow.rotation.y = Math.PI * 0.25;
  const lGlowB = new THREE.Mesh(track(new THREE.PlaneGeometry(2.6, 2.6)), lampGlowMat);
  lGlowB.position.set(1.12, 5.45, 0.2);
  lGlowB.rotation.y = -Math.PI * 0.25;
  lampGroup.add(lMast, lArm, lHood, lBulb, lGlow, lGlowB);
  lampGroup.position.set(-15.7, GROUND_Y, -14.4);
  root.add(lampGroup);

  // ================= 8. COURTYARD PROPS (DUMPSTER, SHED, PALLETS) =================
  // Rusted green steel courtyard dumpster visible outside North #2
  const dumpG = new THREE.Group();
  const dBody = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 1.15, 1.25)), dumpsterMat);
  dBody.position.y = 0.62;
  const dLid = new THREE.Mesh(track(new THREE.BoxGeometry(2.28, 0.1, 1.32)), rustMetalMat);
  dLid.position.set(0, 1.22, -0.02);
  dLid.rotation.x = -0.08;
  dumpG.add(dBody, dLid);
  dumpG.position.set(7.4, GROUND_Y, -17.6);
  dumpG.rotation.y = 0.12;
  root.add(dumpG);

  // Small weathered brick utility/transformer shed behind the North fence
  const shedG = new THREE.Group();
  const sWalls = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 2.9, 3.8)), shedBrickMat);
  sWalls.position.y = 1.45;
  const sRoof = new THREE.Mesh(track(new THREE.BoxGeometry(6.0, 0.22, 4.2)), darkConcreteMat);
  sRoof.position.y = 2.96;
  const sDoor = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 2.0, 0.12)), rustMetalMat);
  sDoor.position.set(-1.1, 1.0, 1.92);
  shedG.add(sWalls, sRoof, sDoor);
  shedG.position.set(0.8, GROUND_Y, -23.5);
  shedG.rotation.y = 0.04;
  root.add(shedG);

  // Stacked wooden pallets near West #2 fence
  for (let i = 0; i < 3; i++) {
    const pal = new THREE.Mesh(track(new THREE.BoxGeometry(1.2, 0.14, 0.85)), woodMat);
    pal.position.set(-22.2, GROUND_Y + 0.07 + i * 0.15, 2.1);
    pal.rotation.y = 0.18 + i * 0.08;
    root.add(pal);
  }

  // ================= 9. TIME-OF-DAY SYNC =================
  const update = (tod: TimeOfDayState, time: number) => {
    sharedUniforms.uTime.value = time;
    skyUniforms.uTime.value = time;

    // Use the exact same global sun direction vector as the interior DirectionalLight & volumetric shafts
    _sunDir.copy(tod.sunDir);

    const dayAmt = THREE.MathUtils.clamp((tod.sunElevationDeg + 6) / 36, 0, 1);
    const goldenAmt =
      Math.max(0, 1 - Math.abs(tod.sunElevationDeg - 6) / 14) * THREE.MathUtils.clamp((tod.sunElevationDeg + 10) / 12, 0, 1);
    const nightAmt = 1 - THREE.MathUtils.clamp((tod.sunElevationDeg + 10) / 16, 0, 1);

    // Sky horizon & zenith colors driven directly by timeOfDay
    _horizon.copy(tod.skyColor);
    if (goldenAmt > 0.01) {
      _horizon.lerp(_sunsetHorizon, goldenAmt * 0.56);
    }
    _zenith.copy(_nightSky).lerp(_dayZenith, dayAmt).lerp(tod.skyColor, 0.14);

    _sunCol.copy(tod.spotColor).multiplyScalar(THREE.MathUtils.lerp(0.22, 1.05, dayAmt));
    _cloudCol.copy(_overcastTint).lerp(tod.spotColor, dayAmt * 0.16).lerp(tod.skyColor, 0.22).lerp(_nightSky, nightAmt * 0.78);

    // Exterior ambient fill so buildings/trees are crisp by day and moody silhouettes at night
    _ambSky.copy(_horizon).multiplyScalar(THREE.MathUtils.lerp(0.24, 0.62, dayAmt));
    _ambGround.copy(_tmpCol.setHex(0x282924)).lerp(_horizon, 0.28).multiplyScalar(THREE.MathUtils.lerp(0.22, 0.52, dayAmt));

    skyUniforms.uZenithColor.value.copy(_zenith);
    skyUniforms.uHorizonColor.value.copy(_horizon);
    skyUniforms.uSunColor.value.copy(_sunCol);
    skyUniforms.uSunDir.value.copy(_sunDir);
    skyUniforms.uCloudColor.value.copy(_cloudCol);
    skyUniforms.uStarAmount.value = nightAmt;
    skyUniforms.uDayAmount.value = dayAmt;

    sharedUniforms.uSunDir.value.copy(_sunDir);
    sharedUniforms.uSunColor.value.copy(_sunCol);
    sharedUniforms.uSkyAmbient.value.copy(_ambSky);
    sharedUniforms.uGroundAmbient.value.copy(_ambGround);
    sharedUniforms.uHorizonColor.value.copy(_horizon);

    // Sodium-vapor courtyard lamp & warm apartment windows turn on smoothly at dusk/night!
    const eveningAmt = THREE.MathUtils.clamp(1 - (tod.sunElevationDeg + 2) / 18, 0, 1);
    sharedUniforms.uLampPower.value = eveningAmt * 1.15;
    sharedUniforms.uEmissiveScale.value = eveningAmt * 1.25;

    lampHeadMat.color.setHex(eveningAmt > 0.15 ? 0xffd288 : 0x8a877d);
    lampGlowMat.opacity = eveningAmt * 0.52;

    // Subtle aviation warning beacon pulse on distant chimney
    const blink = Math.sin(time * 2.1) > 0.4 ? 1.0 : 0.15;
    beaconMat.color.setRGB(blink * (0.45 + eveningAmt * 0.55), 0.12 * blink, 0.08 * blink);
  };

  return {
    root,
    skyMesh,
    update,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
