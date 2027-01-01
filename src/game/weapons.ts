import * as THREE from 'three';
import { FireMode, WeaponId } from './types';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  caliber: string;
  magSize: number;
  rpm: number;
  defaultFireMode: FireMode;
  canToggleAuto: boolean;
  pellets: number;
  spreadHip: number;
  spreadAds: number;
  recoilPitch: number;
  recoilYaw: number;
  recoilKickBack: number;
  reloadSec: number;
  impulse: number;
  requiresBrace?: boolean;
  hipPos: [number, number, number];
  adsPos: [number, number, number];
  shellColor: number;
}

export const WEAPON_ORDER: WeaponId[] = ['makarov', 'ak74m', 'toz34', 'ksvk'];

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  makarov: {
    id: 'makarov',
    name: 'PM Makarov',
    shortName: 'PM',
    caliber: '9×18 mm',
    magSize: 8,
    rpm: 380,
    defaultFireMode: 'semi',
    canToggleAuto: false,
    pellets: 1,
    spreadHip: 0.022,
    spreadAds: 0.0115,
    recoilPitch: 0.032,
    recoilYaw: 0.011,
    recoilKickBack: 0.055,
    reloadSec: 1.25,
    impulse: 4.2,
    hipPos: [0.19, -0.19, -0.34],
    adsPos: [0, -0.106, -0.25],
    shellColor: 0xc9a653,
  },
  ak74m: {
    id: 'ak74m',
    name: 'AK-74M',
    shortName: 'AK-74M',
    caliber: '5,45×39 mm',
    magSize: 30,
    rpm: 620,
    defaultFireMode: 'auto',
    canToggleAuto: true,
    pellets: 1,
    spreadHip: 0.026,
    spreadAds: 0.0095,
    recoilPitch: 0.025,
    recoilYaw: 0.013,
    recoilKickBack: 0.068,
    reloadSec: 1.85,
    impulse: 7.4,
    hipPos: [0.22, -0.22, -0.38],
    adsPos: [0, -0.128, -0.28],
    shellColor: 0xb68c44,
  },
  toz34: {
    id: 'toz34',
    name: 'TOZ-34',
    shortName: 'TOZ-34',
    caliber: '12/70',
    magSize: 2,
    rpm: 150,
    defaultFireMode: 'semi',
    canToggleAuto: false,
    pellets: 8,
    spreadHip: 0.058,
    spreadAds: 0.044,
    recoilPitch: 0.088,
    recoilYaw: 0.024,
    recoilKickBack: 0.13,
    reloadSec: 1.65,
    impulse: 3.1, // per pellet -> massive total punch on props!
    hipPos: [0.22, -0.21, -0.4],
    adsPos: [0, -0.106, -0.31],
    shellColor: 0xa12f27,
  },
  ksvk: {
    id: 'ksvk',
    name: 'KSVK-94',
    shortName: 'KSVK',
    caliber: '12,7×108 mm',
    magSize: 5,
    rpm: 38,
    defaultFireMode: 'semi',
    canToggleAuto: false,
    pellets: 1,
    spreadHip: 0.048,
    spreadAds: 0.0048,
    recoilPitch: 0.24,
    recoilYaw: 0.045,
    recoilKickBack: 0.16,
    reloadSec: 2.55,
    impulse: 34.0,
    requiresBrace: true,
    hipPos: [0.21, -0.23, -0.42],
    adsPos: [0, -0.162, -0.24],
    shellColor: 0xc29e4a,
  },
};

export interface BuiltWeaponView {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  ejectPoint: THREE.Object3D;
  slideOrBolt: THREE.Object3D | null;
  magazine: THREE.Group | null;
  magRestPos: THREE.Vector3;
  magRestRot: THREE.Euler;
  barrelHinge: THREE.Group | null;
  breechShells: THREE.Group | null;
  bipodGroup: THREE.Group | null;
  bipodLegs: [THREE.Object3D, THREE.Object3D] | null;
  leftHand: THREE.Group;
  leftHandRestPos: THREE.Vector3;
  leftHandRestRot: THREE.Euler;
  rightHand: THREE.Group;
  dispose: () => void;
}

export function buildWeaponViewModel(id: WeaponId): BuiltWeaponView {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const geo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const mat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // High-resolution 512x512 procedural PBR texture builder (albedo + Sobel normal + roughness)
  const makeWeaponPbr = (
    size: number,
    draw: (
      aCtx: CanvasRenderingContext2D,
      hCtx: CanvasRenderingContext2D,
      rCtx: CanvasRenderingContext2D,
      w: number,
      h: number,
    ) => void,
    normStrength = 3.2,
    repeatX = 1,
    repeatY = 1,
  ) => {
    const aC = document.createElement('canvas');
    const hC = document.createElement('canvas');
    const rC = document.createElement('canvas');
    aC.width = hC.width = rC.width = size;
    aC.height = hC.height = rC.height = size;
    const aCtx = aC.getContext('2d')!;
    const hCtx = hC.getContext('2d')!;
    const rCtx = rC.getContext('2d')!;
    draw(aCtx, hCtx, rCtx, size, size);

    // Convert height canvas -> tileable OpenGL tangent-space normal map
    const src = hCtx.getImageData(0, 0, size, size).data;
    const nC = document.createElement('canvas');
    nC.width = nC.height = size;
    const nCtx = nC.getContext('2d')!;
    const nImg = nCtx.createImageData(size, size);
    const nd = nImg.data;
    const sampleH = (x: number, y: number) => src[((((y % size) + size) % size) * size + (((x % size) + size) % size)) * 4] / 255;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (sampleH(x + 1, y) - sampleH(x - 1, y)) * normStrength;
        const dy = (sampleH(x, y + 1) - sampleH(x, y - 1)) * normStrength;
        const nx = -dx;
        const ny = dy;
        const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        const p = (y * size + x) * 4;
        nd[p] = Math.max(0, Math.min(255, ((nx * inv * 0.5 + 0.5) * 255) | 0));
        nd[p + 1] = Math.max(0, Math.min(255, ((ny * inv * 0.5 + 0.5) * 255) | 0));
        nd[p + 2] = Math.max(0, Math.min(255, ((inv * 0.5 + 0.5) * 255) | 0));
        nd[p + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);

    const cfg = (c: HTMLCanvasElement, srgb: boolean) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY);
      disposables.push(t);
      return t;
    };
    return {
      map: cfg(aC, true),
      normalMap: cfg(nC, false),
      roughnessMap: cfg(rC, false),
    };
  };

  const makeRng = (seed: number) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  const buildSteelPbr = (seed: number, base: string, baseRough: number, scratchAlpha: number, moteAmt: number) =>
    makeWeaponPbr(
      512,
      (a, h, r, w, hh) => {
        const rng = makeRng(seed);
        a.fillStyle = base;
        a.fillRect(0, 0, w, hh);
        h.fillStyle = '#808080';
        h.fillRect(0, 0, w, hh);
        const rv = Math.round(baseRough * 255);
        r.fillStyle = `rgb(${rv},${rv},${rv})`;
        r.fillRect(0, 0, w, hh);

        // Oil mottling / subtle gunmetal oxidation patches
        for (let i = 0; i < moteAmt; i++) {
          const x = rng() * w;
          const y = rng() * hh;
          const rad = 28 + rng() * 88;
          const dark = rng() > 0.45;
          const ag = a.createRadialGradient(x, y, 2, x, y, rad);
          ag.addColorStop(0, dark ? 'rgba(10,12,14,0.22)' : 'rgba(110,118,126,0.08)');
          ag.addColorStop(1, 'rgba(0,0,0,0)');
          a.fillStyle = ag;
          a.fillRect(x - rad, y - rad, rad * 2, rad * 2);

          const rg = r.createRadialGradient(x, y, 2, x, y, rad);
          rg.addColorStop(0, dark ? 'rgba(215,215,215,0.28)' : 'rgba(95,95,95,0.22)');
          rg.addColorStop(1, 'rgba(128,128,128,0)');
          r.fillStyle = rg;
          r.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }

        // Fine bead-blasted / parkerized pitting micro-grain
        for (let i = 0; i < 6500; i++) {
          const x = rng() * w;
          const y = rng() * hh;
          const bright = rng() > 0.5;
          a.fillStyle = bright ? 'rgba(200,208,216,0.035)' : 'rgba(0,0,0,0.09)';
          a.fillRect(x, y, 2, 2);
          h.fillStyle = bright ? 'rgba(165,165,165,0.26)' : 'rgba(92,92,92,0.26)';
          h.fillRect(x, y, 2, 2);
          r.fillStyle = bright ? 'rgba(185,185,185,0.18)' : 'rgba(110,110,110,0.16)';
          r.fillRect(x, y, 2, 2);
        }

        // Fine brushed machining lines & subtle handling scratches
        for (let i = 0; i < 680; i++) {
          const x = rng() * w;
          const y = rng() * hh;
          const len = 28 + rng() * 140;
          const light = rng() > 0.62;
          a.strokeStyle = light ? `rgba(195,204,212,${scratchAlpha})` : 'rgba(6,8,10,0.16)';
          a.lineWidth = light && rng() > 0.85 ? 1.2 : 0.8;
          a.beginPath();
          a.moveTo(x, y);
          a.lineTo(x + len, y + (rng() - 0.5) * 4);
          a.stroke();

          h.strokeStyle = light ? 'rgba(68,68,68,0.28)' : 'rgba(155,155,155,0.18)';
          h.beginPath();
          h.moveTo(x, y);
          h.lineTo(x + len, y + (rng() - 0.5) * 4);
          h.stroke();

          if (light) {
            r.strokeStyle = 'rgba(72,72,72,0.32)';
            r.beginPath();
            r.moveTo(x, y);
            r.lineTo(x + len, y + (rng() - 0.5) * 4);
            r.stroke();
          }
        }
      },
      2.6,
    );

  const buildWeaponWoodPbr = (seed: number, base: [number, number, number], dark: [number, number, number], shellacRough: number) =>
    makeWeaponPbr(
      512,
      (a, h, r, w, hh) => {
        const rng = makeRng(seed);
        const aImg = a.createImageData(w, hh);
        const hImg = h.createImageData(w, hh);
        const rImg = r.createImageData(w, hh);
        const ad = aImg.data;
        const hd = hImg.data;
        const rd = rImg.data;
        const p1 = rng() * Math.PI * 2;
        const p2 = rng() * Math.PI * 2;
        for (let y = 0; y < hh; y++) {
          const v = y / hh;
          // Subtle Russian laminated birch plywood veneer bands
          const ply = Math.sin(v * Math.PI * 16) * 0.14;
          for (let x = 0; x < w; x++) {
            const u = x / w;
            const wave = Math.sin(u * Math.PI * 2 + p1) * 0.045 + Math.sin(u * Math.PI * 6 + v * 4 + p2) * 0.015;
            const grain = Math.pow(0.5 + 0.5 * Math.sin((v + wave) * Math.PI * 26), 1.7);
            const fine = (rng() - 0.5) * 0.08;
            const streak = Math.sin((v + wave * 1.4) * Math.PI * 110) * 0.05;
            const t = Math.max(0, Math.min(1, grain * 0.72 + ply + streak + fine));
            const idx = (y * w + x) * 4;
            ad[idx] = Math.max(0, Math.min(255, (base[0] + (dark[0] - base[0]) * t) | 0));
            ad[idx + 1] = Math.max(0, Math.min(255, (base[1] + (dark[1] - base[1]) * t) | 0));
            ad[idx + 2] = Math.max(0, Math.min(255, (base[2] + (dark[2] - base[2]) * t) | 0));
            ad[idx + 3] = 255;
            const hv = Math.max(0, Math.min(255, (145 - t * 68 + fine * 35) | 0));
            hd[idx] = hd[idx + 1] = hd[idx + 2] = hv;
            hd[idx + 3] = 255;
            const rv = Math.max(0, Math.min(255, ((shellacRough + t * 0.22) * 255) | 0));
            rd[idx] = rd[idx + 1] = rd[idx + 2] = rv;
            rd[idx + 3] = 255;
          }
        }
        a.putImageData(aImg, 0, 0);
        h.putImageData(hImg, 0, 0);
        r.putImageData(rImg, 0, 0);
        // Subtle worn lacquer scratches
        for (let i = 0; i < 160; i++) {
          const x = rng() * w;
          const y = rng() * hh;
          const len = 16 + rng() * 68;
          a.strokeStyle = 'rgba(205,155,102,0.14)';
          a.lineWidth = 0.8;
          a.beginPath();
          a.moveTo(x, y);
          a.lineTo(x + len, y + (rng() - 0.5) * 10);
          a.stroke();
          h.strokeStyle = 'rgba(70,70,70,0.3)';
          h.beginPath();
          h.moveTo(x, y);
          h.lineTo(x + len, y + (rng() - 0.5) * 10);
          h.stroke();
        }
      },
      3.1,
    );

  const buildBakelitePbr = () =>
    makeWeaponPbr(
      256,
      (a, h, r, w, hh) => {
        const rng = makeRng(808);
        a.fillStyle = '#6f2914';
        a.fillRect(0, 0, w, hh);
        h.fillStyle = '#808080';
        h.fillRect(0, 0, w, hh);
        r.fillStyle = '#7c7c7c';
        r.fillRect(0, 0, w, hh);
        // Characteristic Russian AG-4S phenolic fiberglass swirl marbling
        for (let i = 0; i < 90; i++) {
          const x = rng() * w;
          const y = rng() * hh;
          const rad = 12 + rng() * 44;
          const ag = a.createRadialGradient(x, y, 2, x, y, rad);
          ag.addColorStop(0, rng() > 0.45 ? 'rgba(154,58,22,0.22)' : 'rgba(54,16,8,0.28)');
          ag.addColorStop(1, 'rgba(0,0,0,0)');
          a.fillStyle = ag;
          a.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
        // Fine molded glass fibers
        for (let i = 0; i < 380; i++) {
          const x = rng() * w;
          const y = rng() * hh;
          const ang = rng() * Math.PI;
          const len = 8 + rng() * 20;
          a.strokeStyle = rng() > 0.5 ? 'rgba(176,78,34,0.18)' : 'rgba(42,14,6,0.22)';
          a.lineWidth = 1;
          a.beginPath();
          a.moveTo(x, y);
          a.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
          a.stroke();
          h.strokeStyle = 'rgba(148,148,148,0.2)';
          h.beginPath();
          h.moveTo(x, y);
          h.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
          h.stroke();
        }
      },
      2.2,
    );

  const buildFabricPbr = (seed: number, baseRGB: [number, number, number], ripstop: boolean) =>
    makeWeaponPbr(
      256,
      (a, h, r, w, hh) => {
        const rng = makeRng(seed);
        const aImg = a.createImageData(w, hh);
        const hImg = h.createImageData(w, hh);
        const rImg = r.createImageData(w, hh);
        for (let y = 0; y < hh; y++) {
          for (let x = 0; x < w; x++) {
            const weave = ((Math.floor(x / 3) + Math.floor(y / 3)) % 2 === 0 ? 1 : -1) * 0.06;
            const rip = ripstop && (x % 24 < 2 || y % 24 < 2) ? 0.14 : 0;
            const grain = (rng() - 0.5) * 0.08;
            const shade = 1 + weave + rip + grain;
            const idx = (y * w + x) * 4;
            aImg.data[idx] = Math.max(0, Math.min(255, (baseRGB[0] * shade) | 0));
            aImg.data[idx + 1] = Math.max(0, Math.min(255, (baseRGB[1] * shade) | 0));
            aImg.data[idx + 2] = Math.max(0, Math.min(255, (baseRGB[2] * shade) | 0));
            aImg.data[idx + 3] = 255;
            const hv = Math.max(0, Math.min(255, (128 + (weave + rip) * 180 + grain * 45) | 0));
            hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
            hImg.data[idx + 3] = 255;
            const rv = Math.max(0, Math.min(255, (226 - rip * 26 + grain * 24) | 0));
            rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
            rImg.data[idx + 3] = 255;
          }
        }
        a.putImageData(aImg, 0, 0);
        h.putImageData(hImg, 0, 0);
        r.putImageData(rImg, 0, 0);
      },
      3.8,
      2,
      2,
    );

  const bluedPbr = buildSteelPbr(401, '#1c2023', 0.56, 0.075, 22);
  const parkerPbr = buildSteelPbr(402, '#282c2f', 0.68, 0.06, 26);
  const walnutPbr = buildWeaponWoodPbr(501, [112, 62, 30], [48, 22, 10], 0.52);
  const darkWalnutPbr = buildWeaponWoodPbr(502, [82, 46, 24], [32, 16, 8], 0.48);
  const bakelitePbr = buildBakelitePbr();
  const sleevePbr = buildFabricPbr(601, [38, 42, 40], true);
  const glovePbr = buildFabricPbr(602, [28, 30, 32], false);

  const bluedSteel = mat(
    new THREE.MeshStandardMaterial({
      ...bluedPbr,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 1.0,
      metalness: 0.72,
      envMapIntensity: 0.62,
    }),
  );
  const parkerSteel = mat(
    new THREE.MeshStandardMaterial({
      ...parkerPbr,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 1.0,
      metalness: 0.62,
      envMapIntensity: 0.55,
    }),
  );
  const wood = mat(
    new THREE.MeshStandardMaterial({
      ...walnutPbr,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 1.0,
      metalness: 0.03,
      envMapIntensity: 0.72,
    }),
  );
  const darkWood = mat(
    new THREE.MeshStandardMaterial({
      ...darkWalnutPbr,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 1.0,
      metalness: 0.03,
      envMapIntensity: 0.68,
    }),
  );
  const bakelite = mat(
    new THREE.MeshStandardMaterial({
      ...bakelitePbr,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 1.0,
      metalness: 0.05,
      envMapIntensity: 0.7,
    }),
  );
  const brass = mat(new THREE.MeshStandardMaterial({ color: 0xb48e42, roughness: 0.36, metalness: 0.84, envMapIntensity: 0.85 }));
  const shellRed = mat(new THREE.MeshStandardMaterial({ color: 0x8a241d, roughness: 0.54, metalness: 0.06 }));
  const sightWhite = mat(
    new THREE.MeshStandardMaterial({
      color: 0x9c9990,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.95,
      metalness: 0.0,
    }),
  );
  const sleeve = mat(
    new THREE.MeshStandardMaterial({
      ...sleevePbr,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.6,
    }),
  );
  const sleevePad = mat(new THREE.MeshStandardMaterial({ color: 0x171919, roughness: 0.9, metalness: 0.04 }));
  const cuff = mat(new THREE.MeshStandardMaterial({ color: 0x131515, roughness: 0.92, metalness: 0.04 }));
  const glove = mat(
    new THREE.MeshStandardMaterial({
      ...glovePbr,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 1.0,
      metalness: 0.05,
      envMapIntensity: 0.6,
    }),
  );
  const gloveTrim = mat(new THREE.MeshStandardMaterial({ color: 0x111314, roughness: 0.78, metalness: 0.1 }));
  const gloveRib = mat(new THREE.MeshStandardMaterial({ color: 0x262a2d, roughness: 0.82, metalness: 0.1 }));

  const muzzlePoint = new THREE.Object3D();
  const ejectPoint = new THREE.Object3D();
  let slideOrBolt: THREE.Object3D | null = null;
  let magazine: THREE.Group | null = null;
  const magRestPos = new THREE.Vector3();
  const magRestRot = new THREE.Euler();
  let barrelHinge: THREE.Group | null = null;
  let breechShells: THREE.Group | null = null;
  let bipodGroup: THREE.Group | null = null;
  let bipodLegs: [THREE.Object3D, THREE.Object3D] | null = null;

  const leftHand = new THREE.Group();
  const leftHandRestPos = new THREE.Vector3();
  const leftHandRestRot = new THREE.Euler();
  const rightHand = new THREE.Group();

  // Helper to build a detailed dark tactical gloved hand + armored forearm sleeve
  const buildArmAssembly = (target: THREE.Group, isLeft: boolean, forearmLen = 0.36) => {
    const side = isLeft ? 1 : -1;
    // Smoother contoured tactical glove palm
    const palm = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.026, 0.036, 5, 10)), glove);
    palm.rotation.x = Math.PI / 2;
    palm.scale.set(1.06, 1.0, 0.94);
    target.add(palm);

    // Armored knuckle shell + raised ribs
    const knuckle = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.009, 0.042, 4, 8)), gloveTrim);
    knuckle.rotation.z = Math.PI / 2;
    knuckle.position.set(0, 0.024, -0.012);
    target.add(knuckle);

    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(geo(new THREE.BoxGeometry(0.05, 0.007, 0.006)), gloveRib);
      rib.position.set(0, 0.027, 0.01 + r * 0.012);
      target.add(rib);
    }

    // Gloved fingers & contoured thumb gripping forward/inward
    const fingers = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.022, 0.026, 4, 8)), gloveTrim);
    fingers.rotation.z = Math.PI / 2;
    fingers.position.set(side * 0.008, 0.005, -0.036);
    target.add(fingers);

    const thumb = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.011, 0.034, 4, 8)), glove);
    thumb.position.set(side * 0.03, 0.018, -0.014);
    thumb.rotation.x = Math.PI / 2 + 0.14;
    thumb.rotation.z = side * -0.18;
    target.add(thumb);

    // Neoprene wrist + velcro strap
    const wrist = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.03, 0.033, 0.05, 16)), gloveTrim);
    wrist.rotation.x = Math.PI / 2 - 0.16;
    wrist.position.set(0, -0.012, 0.055);
    target.add(wrist);

    const velcro = new THREE.Mesh(geo(new THREE.BoxGeometry(0.068, 0.028, 0.024)), gloveRib);
    velcro.position.set(0, -0.006, 0.062);
    target.add(velcro);

    // Reinforced cuff
    const cuffMesh = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.038, 0.042, 0.056, 16)), cuff);
    cuffMesh.rotation.x = Math.PI / 2 - 0.16;
    cuffMesh.position.set(isLeft ? -0.008 : 0.008, -0.022, 0.095);
    target.add(cuffMesh);

    // Padded tactical jacket forearm sleeve
    const forearm = new THREE.Mesh(
      geo(new THREE.CylinderGeometry(0.041, 0.052, forearmLen, 16)),
      sleeve,
    );
    forearm.rotation.x = Math.PI / 2 - 0.2;
    forearm.rotation.z = isLeft ? 0.24 : -0.14;
    forearm.position.set(isLeft ? -0.042 : 0.026, -0.058, 0.094 + forearmLen * 0.44);
    target.add(forearm);

    // Outer seam / forearm guard fold
    const pad = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.016, forearmLen * 0.46, 4, 8)), sleevePad);
    pad.rotation.x = Math.PI / 2 - 0.2;
    pad.rotation.z = isLeft ? 0.24 : -0.14;
    pad.position.set(isLeft ? -0.056 : 0.04, -0.036, 0.1 + forearmLen * 0.34);
    target.add(pad);
  };

  if (id === 'makarov') {
    // Lower steel frame
    const frame = new THREE.Mesh(geo(new THREE.BoxGeometry(0.032, 0.03, 0.16)), parkerSteel);
    frame.position.set(0, 0.045, 0);
    group.add(frame);

    // Classic PM rounded bakelite grip
    const grip = new THREE.Mesh(geo(new THREE.BoxGeometry(0.034, 0.108, 0.048)), bakelite);
    grip.position.set(0, -0.015, 0.052);
    grip.rotation.x = 0.24;
    group.add(grip);

    // Detachable Makarov steel magazine seated inside grip
    magazine = new THREE.Group();
    const magBody = new THREE.Mesh(geo(new THREE.BoxGeometry(0.021, 0.115, 0.036)), parkerSteel);
    magazine.add(magBody);
    const magBase = new THREE.Mesh(geo(new THREE.BoxGeometry(0.025, 0.012, 0.042)), bluedSteel);
    magBase.position.set(0, -0.06, 0);
    magazine.add(magBase);
    const roundTop = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.024, 8)), brass);
    roundTop.rotation.x = Math.PI / 2;
    roundTop.position.set(0, 0.057, -0.002);
    magazine.add(roundTop);
    magRestPos.set(0, -0.016, 0.053);
    magRestRot.set(0.24, 0, 0);
    magazine.position.copy(magRestPos);
    magazine.rotation.copy(magRestRot);
    group.add(magazine);

    // Connected right hand + forearm reaching back to right shoulder
    buildArmAssembly(rightHand, false, 0.36);
    rightHand.position.set(0.008, -0.028, 0.068);
    rightHand.rotation.set(0.18, 0, 0);
    group.add(rightHand);

    // Support left hand cupping under right wrist/grip
    buildArmAssembly(leftHand, true, 0.34);
    leftHandRestPos.set(-0.026, -0.052, 0.072);
    leftHandRestRot.set(0.16, -0.35, -0.2);
    leftHand.position.copy(leftHandRestPos);
    leftHand.rotation.copy(leftHandRestRot);
    group.add(leftHand);

    // Trigger guard
    const guard = new THREE.Mesh(geo(new THREE.BoxGeometry(0.012, 0.036, 0.052)), bluedSteel);
    guard.position.set(0, 0.012, -0.008);
    group.add(guard);

    // Reciprocating Slide (animated on fire & reload rack!)
    const slide = new THREE.Group();
    const slideBody = new THREE.Mesh(geo(new THREE.BoxGeometry(0.034, 0.036, 0.185)), bluedSteel);
    slideBody.position.set(0, 0.076, -0.01);
    slide.add(slideBody);
    // Rear iron sight notch
    for (const sx of [-0.009, 0.009]) {
      const notch = new THREE.Mesh(geo(new THREE.BoxGeometry(0.007, 0.012, 0.01)), bluedSteel);
      notch.position.set(sx, 0.098, 0.07);
      slide.add(notch);
    }
    // Front sight post (centered at y = 0.099, height 0.013 -> tip 0.1055)
    const fPost = new THREE.Mesh(geo(new THREE.BoxGeometry(0.005, 0.013, 0.012)), sightWhite);
    fPost.position.set(0, 0.099, -0.092);
    slide.add(fPost);
    group.add(slide);
    slideOrBolt = slide;

    // Barrel muzzle peeking out
    const barrel = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 10)), parkerSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.074, -0.108);
    group.add(barrel);

    muzzlePoint.position.set(0, 0.076, -0.13);
    ejectPoint.position.set(0.025, 0.082, 0.0);
  } else if (id === 'ak74m') {
    // Stamped steel receiver oriented along -Z
    const receiver = new THREE.Mesh(geo(new THREE.BoxGeometry(0.044, 0.072, 0.28)), parkerSteel);
    receiver.position.set(0, 0.038, 0);
    group.add(receiver);

    // Ribbed dust cover
    const cover = new THREE.Mesh(geo(new THREE.BoxGeometry(0.042, 0.026, 0.24)), bluedSteel);
    cover.position.set(0, 0.082, 0.015);
    group.add(cover);

    // Rear tangent sight leaf
    for (const sx of [-0.011, 0.011]) {
      const rs = new THREE.Mesh(geo(new THREE.BoxGeometry(0.008, 0.02, 0.035)), bluedSteel);
      rs.position.set(sx, 0.102, -0.125);
      group.add(rs);
    }

    // Laminated wood / plum handguard
    const handguard = new THREE.Mesh(geo(new THREE.BoxGeometry(0.048, 0.056, 0.19)), wood);
    handguard.position.set(0, 0.048, -0.22);
    group.add(handguard);

    // Support hand + forearm gripping handguard
    buildArmAssembly(leftHand, true, 0.42);
    leftHandRestPos.set(-0.018, 0.006, -0.22);
    leftHandRestRot.set(0.08, -0.18, -0.08);
    leftHand.position.copy(leftHandRestPos);
    leftHand.rotation.copy(leftHandRestRot);
    group.add(leftHand);

    // Connected right hand + forearm on pistol grip
    buildArmAssembly(rightHand, false, 0.36);
    rightHand.position.set(0.008, -0.042, 0.095);
    rightHand.rotation.set(0.22, 0, 0);
    group.add(rightHand);

    // Barrel
    const barrel = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.011, 0.012, 0.44, 12)), bluedSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.05, -0.35);
    group.add(barrel);

    // Gas tube
    const gas = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 10)), parkerSteel);
    gas.rotation.x = Math.PI / 2;
    gas.position.set(0, 0.08, -0.24);
    group.add(gas);

    // AK-74 iconic zig-zag muzzle brake
    const brake = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.016, 0.014, 0.08, 12)), bluedSteel);
    brake.rotation.x = Math.PI / 2;
    brake.position.set(0, 0.05, -0.585);
    group.add(brake);

    // Front sight tower (tip at y = 0.126 for crisp ADS alignment)
    const fTower = new THREE.Mesh(geo(new THREE.BoxGeometry(0.018, 0.058, 0.022)), bluedSteel);
    fTower.position.set(0, 0.088, -0.505);
    group.add(fTower);
    const fTip = new THREE.Mesh(geo(new THREE.BoxGeometry(0.006, 0.016, 0.008)), sightWhite);
    fTip.position.set(0, 0.118, -0.505);
    group.add(fTip);

    // Detachable curved bakelite 5.45 magazine
    magazine = new THREE.Group();
    const magUpper = new THREE.Mesh(geo(new THREE.BoxGeometry(0.032, 0.105, 0.062)), bakelite);
    magUpper.position.set(0, 0.04, 0);
    magazine.add(magUpper);
    const magLower = new THREE.Mesh(geo(new THREE.BoxGeometry(0.032, 0.105, 0.062)), bakelite);
    magLower.position.set(0, -0.05, -0.018);
    magLower.rotation.x = -0.22;
    magazine.add(magLower);
    // Steel feed lip & brass cartridge visible at top when ejected
    const lip = new THREE.Mesh(geo(new THREE.BoxGeometry(0.033, 0.014, 0.062)), bluedSteel);
    lip.position.set(0, 0.095, 0);
    magazine.add(lip);
    const ammoTop = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.004, 0.004, 0.048, 8)), brass);
    ammoTop.rotation.x = Math.PI / 2;
    ammoTop.position.set(0, 0.1, -0.004);
    magazine.add(ammoTop);
    magRestPos.set(0, -0.072, -0.092);
    magRestRot.set(-0.22, 0, 0);
    magazine.position.copy(magRestPos);
    magazine.rotation.copy(magRestRot);
    group.add(magazine);

    // Pistol grip & wooden stock
    const grip = new THREE.Mesh(geo(new THREE.BoxGeometry(0.032, 0.11, 0.044)), bakelite);
    grip.position.set(0, -0.046, 0.088);
    grip.rotation.x = 0.28;
    group.add(grip);
    const stock = new THREE.Mesh(geo(new THREE.BoxGeometry(0.038, 0.092, 0.24)), wood);
    stock.position.set(0, 0.024, 0.25);
    stock.rotation.x = -0.08;
    group.add(stock);

    // Charging handle / bolt carrier (reciprocates on fire & reload rack!)
    const bolt = new THREE.Group();
    const handle = new THREE.Mesh(geo(new THREE.BoxGeometry(0.038, 0.016, 0.042)), bluedSteel);
    handle.position.set(0.03, 0.068, -0.025);
    bolt.add(handle);
    group.add(bolt);
    slideOrBolt = bolt;

    muzzlePoint.position.set(0, 0.05, -0.64);
    ejectPoint.position.set(0.032, 0.072, -0.02);
  } else if (id === 'toz34') {
    // TOZ-34 over/under double-barrel Soviet shotgun with working break-open hinge!
    const stock = new THREE.Mesh(geo(new THREE.BoxGeometry(0.042, 0.105, 0.34)), darkWood);
    stock.position.set(0, 0.005, 0.22);
    stock.rotation.x = -0.14;
    group.add(stock);

    const receiver = new THREE.Mesh(geo(new THREE.BoxGeometry(0.048, 0.074, 0.13)), parkerSteel);
    receiver.position.set(0, 0.054, -0.005);
    group.add(receiver);

    // Decorative silver engraving band
    const trim = new THREE.Mesh(
      geo(new THREE.BoxGeometry(0.05, 0.046, 0.08)),
      mat(new THREE.MeshStandardMaterial({ color: 0x9ea2a0, roughness: 0.26, metalness: 0.9 })),
    );
    trim.position.set(0, 0.054, -0.01);
    group.add(trim);

    // Break-open barrel hinge placed at receiver front pin (0, 0.04, -0.065)
    barrelHinge = new THREE.Group();
    barrelHinge.position.set(0, 0.04, -0.065);
    group.add(barrelHinge);

    // Wooden forend (offsets relative to hinge pin)
    const forend = new THREE.Mesh(geo(new THREE.BoxGeometry(0.048, 0.048, 0.24)), darkWood);
    forend.position.set(0, -0.008, -0.125);
    barrelHinge.add(forend);

    // Over-under twin blued barrels
    for (const by of [0.034, 0.004]) {
      const b = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.015, 0.016, 0.66, 12)), bluedSteel);
      b.rotation.x = Math.PI / 2;
      b.position.set(0, by, -0.325);
      barrelHinge.add(b);
    }

    // Vent rib + brass front bead (world Y at hinge=0: 0.04 + 0.06 = 0.100, radius 0.006)
    const rib = new THREE.Mesh(geo(new THREE.BoxGeometry(0.012, 0.01, 0.62)), bluedSteel);
    rib.position.set(0, 0.052, -0.325);
    barrelHinge.add(rib);
    const bead = new THREE.Mesh(
      geo(new THREE.SphereGeometry(0.006, 8, 8)),
      mat(new THREE.MeshStandardMaterial({ color: 0xe3b859, emissive: 0x9c7224, emissiveIntensity: 0.35 })),
    );
    bead.position.set(0, 0.06, -0.625);
    barrelHinge.add(bead);

    // Twin 12/70 shells inside the breech (visible when cracked open!)
    breechShells = new THREE.Group();
    for (const sy of [0.034, 0.004]) {
      const hull = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.0115, 0.0115, 0.065, 10)), shellRed);
      hull.rotation.x = Math.PI / 2;
      hull.position.set(0, sy, 0.005);
      breechShells.add(hull);
      const rim = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.0122, 0.0122, 0.016, 10)), brass);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, sy, 0.035);
      breechShells.add(rim);
    }
    breechShells.position.set(0, 0, -0.02);
    barrelHinge.add(breechShells);

    // Support hand + forearm gripping wooden forend
    buildArmAssembly(leftHand, true, 0.42);
    leftHandRestPos.set(-0.014, 0.0, -0.22);
    leftHandRestRot.set(0.06, -0.14, -0.06);
    leftHand.position.copy(leftHandRestPos);
    leftHand.rotation.copy(leftHandRestRot);
    group.add(leftHand);

    // Connected right hand + forearm on shotgun stock wrist
    buildArmAssembly(rightHand, false, 0.36);
    rightHand.position.set(0.01, -0.02, 0.115);
    rightHand.rotation.set(0.18, 0, 0);
    group.add(rightHand);

    muzzlePoint.position.set(0, 0.064, -0.74);
    ejectPoint.position.set(0.032, 0.08, 0.02);
  } else {
    // KSVK-94 12.7x108 mm heavy post-Soviet anti-materiel sniper rifle with foldable bipod & optic
    const matteOlive = mat(
      new THREE.MeshStandardMaterial({ color: 0x3b4032, roughness: 0.84, metalness: 0.08 }),
    );
    const rubberPad = mat(
      new THREE.MeshStandardMaterial({ color: 0x161717, roughness: 0.94, metalness: 0.02 }),
    );
    const scopeGlass = mat(
      new THREE.MeshPhysicalMaterial({
        color: 0x3a6e66,
        roughness: 0.08,
        metalness: 0.15,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.8,
      }),
    );

    // Heavy bullpup steel chassis / receiver
    const receiver = new THREE.Mesh(geo(new THREE.BoxGeometry(0.062, 0.095, 0.56)), parkerSteel);
    receiver.position.set(0, 0.045, 0.04);
    group.add(receiver);

    // Protective olive cheek rest & rear buttpad
    const cheek = new THREE.Mesh(geo(new THREE.BoxGeometry(0.066, 0.044, 0.19)), matteOlive);
    cheek.position.set(0, 0.098, 0.17);
    group.add(cheek);
    const buttpad = new THREE.Mesh(geo(new THREE.BoxGeometry(0.064, 0.125, 0.035)), rubberPad);
    buttpad.position.set(0, 0.035, 0.33);
    group.add(buttpad);

    // Thick wood/polymer forend sleeve
    const handguard = new THREE.Mesh(geo(new THREE.BoxGeometry(0.064, 0.072, 0.28)), matteOlive);
    handguard.position.set(0, 0.038, -0.26);
    group.add(handguard);

    // Pistol grip forward of trigger housing (bullpup balance)
    const grip = new THREE.Mesh(geo(new THREE.BoxGeometry(0.036, 0.12, 0.052)), rubberPad);
    grip.position.set(0, -0.048, -0.04);
    grip.rotation.x = 0.22;
    group.add(grip);

    // Detachable heavy 5-round 12.7x108 steel magazine (rear bullpup position)
    magazine = new THREE.Group();
    const magBody = new THREE.Mesh(geo(new THREE.BoxGeometry(0.042, 0.145, 0.145)), bluedSteel);
    magazine.add(magBody);
    const magRib = new THREE.Mesh(geo(new THREE.BoxGeometry(0.046, 0.022, 0.15)), parkerSteel);
    magRib.position.set(0, -0.065, 0);
    magazine.add(magRib);
    const bigRound = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.12, 10)), brass);
    bigRound.rotation.x = Math.PI / 2;
    bigRound.position.set(0, 0.072, -0.005);
    magazine.add(bigRound);
    magRestPos.set(0, -0.062, 0.175);
    magRestRot.set(-0.08, 0, 0);
    magazine.position.copy(magRestPos);
    magazine.rotation.copy(magRestRot);
    group.add(magazine);

    // Heavy thick 12.7mm fluted barrel extending far forward
    const barrel = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.018, 0.022, 0.78, 16)), bluedSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.056, -0.58);
    group.add(barrel);

    // Cooling ribs / barrel shroud collars
    for (let i = 0; i < 4; i++) {
      const collar = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.026, 0.026, 0.022, 14)), parkerSteel);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.056, -0.44 - i * 0.11);
      group.add(collar);
    }

    // Massive dual-baffle rectangular anti-materiel muzzle brake
    const brakeMain = new THREE.Mesh(geo(new THREE.BoxGeometry(0.076, 0.054, 0.14)), parkerSteel);
    brakeMain.position.set(0, 0.056, -1.01);
    group.add(brakeMain);
    for (const bx of [-0.028, 0.028]) {
      const baffle = new THREE.Mesh(geo(new THREE.BoxGeometry(0.024, 0.044, 0.042)), bluedSteel);
      baffle.position.set(bx, 0.056, -1.01);
      group.add(baffle);
    }
    const brakeCap = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.017, 0.017, 0.03, 12)), rubberPad);
    brakeCap.rotation.x = Math.PI / 2;
    brakeCap.position.set(0, 0.056, -1.072);
    group.add(brakeCap);

    // Oversized bolt carrier + knurled handle
    const bolt = new THREE.Group();
    const boltBody = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 10)), bluedSteel);
    boltBody.rotation.x = Math.PI / 2;
    boltBody.position.set(0.034, 0.068, 0.08);
    bolt.add(boltBody);
    const boltKnob = new THREE.Mesh(geo(new THREE.SphereGeometry(0.016, 10, 8)), rubberPad);
    boltKnob.position.set(0.078, 0.046, 0.11);
    bolt.add(boltKnob);
    const boltStem = new THREE.Mesh(geo(new THREE.BoxGeometry(0.046, 0.012, 0.014)), bluedSteel);
    boltStem.position.set(0.056, 0.056, 0.11);
    bolt.add(boltStem);
    group.add(bolt);
    slideOrBolt = bolt;

    // Top Picatinny / dovetail optic rail
    const rail = new THREE.Mesh(geo(new THREE.BoxGeometry(0.034, 0.018, 0.34)), bluedSteel);
    rail.position.set(0, 0.102, -0.02);
    group.add(rail);

    // High-power Soviet PSO / 1P59 style optical scope
    const scopeGroup = new THREE.Group();
    scopeGroup.position.set(0, 0.162, -0.01);
    for (const rz of [-0.085, 0.055]) {
      const mount = new THREE.Mesh(geo(new THREE.BoxGeometry(0.038, 0.062, 0.028)), parkerSteel);
      mount.position.set(0, -0.03, rz);
      scopeGroup.add(mount);
    }
    const tube = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.024, 0.024, 0.28, 16)), bluedSteel);
    tube.rotation.x = Math.PI / 2;
    scopeGroup.add(tube);
    const objBell = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.038, 0.026, 0.095, 16)), parkerSteel);
    objBell.rotation.x = Math.PI / 2;
    objBell.position.set(0, 0, -0.17);
    scopeGroup.add(objBell);
    const eyeCup = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.032, 0.026, 0.055, 16)), rubberPad);
    eyeCup.rotation.x = Math.PI / 2;
    eyeCup.position.set(0, 0, 0.155);
    scopeGroup.add(eyeCup);
    const lens = new THREE.Mesh(geo(new THREE.CircleGeometry(0.026, 16)), scopeGlass);
    lens.position.set(0, 0, 0.175);
    scopeGroup.add(lens);
    const turretTop = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.014, 0.014, 0.028, 12)), parkerSteel);
    turretTop.position.set(0, 0.032, -0.01);
    scopeGroup.add(turretTop);
    const turretSide = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.014, 0.014, 0.028, 12)), parkerSteel);
    turretSide.rotation.z = Math.PI / 2;
    turretSide.position.set(-0.032, 0, -0.01);
    scopeGroup.add(turretSide);
    group.add(scopeGroup);

    // Working articulated steel bipod mounted under forward barrel shroud
    bipodGroup = new THREE.Group();
    bipodGroup.position.set(0, 0.018, -0.58);
    const yoke = new THREE.Mesh(geo(new THREE.BoxGeometry(0.072, 0.032, 0.055)), bluedSteel);
    bipodGroup.add(yoke);

    const makeBipodLeg = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.032, -0.01, 0);
      const legTube = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.009, 0.011, 0.31, 10)), parkerSteel);
      legTube.position.set(0, -0.155, 0);
      pivot.add(legTube);
      const footPad = new THREE.Mesh(geo(new THREE.BoxGeometry(0.026, 0.014, 0.042)), rubberPad);
      footPad.position.set(0, -0.31, 0);
      pivot.add(footPad);
      // Starts folded forward tightly under the barrel
      pivot.rotation.set(-Math.PI * 0.49, 0, side * 0.04);
      bipodGroup!.add(pivot);
      return pivot;
    };
    const leftLeg = makeBipodLeg(-1);
    const rightLeg = makeBipodLeg(1);
    bipodLegs = [leftLeg, rightLeg];
    group.add(bipodGroup);

    // Connected tactical gloved arms
    buildArmAssembly(leftHand, true, 0.44);
    leftHandRestPos.set(-0.024, -0.005, -0.27);
    leftHandRestRot.set(0.08, -0.16, -0.08);
    leftHand.position.copy(leftHandRestPos);
    leftHand.rotation.copy(leftHandRestRot);
    group.add(leftHand);

    buildArmAssembly(rightHand, false, 0.36);
    rightHand.position.set(0.012, -0.042, -0.02);
    rightHand.rotation.set(0.2, 0, 0);
    group.add(rightHand);

    muzzlePoint.position.set(0, 0.056, -1.09);
    ejectPoint.position.set(0.042, 0.068, 0.14);
  }

  group.add(muzzlePoint, ejectPoint);
  group.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = false;
      c.receiveShadow = true;
    }
  });

  return {
    group,
    muzzlePoint,
    ejectPoint,
    slideOrBolt,
    magazine,
    magRestPos,
    magRestRot,
    barrelHinge,
    breechShells,
    bipodGroup,
    bipodLegs,
    leftHand,
    leftHandRestPos,
    leftHandRestRot,
    rightHand,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
