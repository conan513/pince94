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
  hipPos: [number, number, number];
  adsPos: [number, number, number];
  shellColor: number;
}

export const WEAPON_ORDER: WeaponId[] = ['makarov', 'ak74m', 'toz34'];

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
    spreadHip: 0.012,
    spreadAds: 0.0028,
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
    spreadHip: 0.016,
    spreadAds: 0.0022,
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
    spreadHip: 0.048,
    spreadAds: 0.032,
    recoilPitch: 0.088,
    recoilYaw: 0.024,
    recoilKickBack: 0.13,
    reloadSec: 1.65,
    impulse: 3.1, // per pellet -> massive total punch on props!
    hipPos: [0.22, -0.21, -0.4],
    adsPos: [0, -0.106, -0.31],
    shellColor: 0xa12f27,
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

  // Lightweight procedural PBR textures for close-up weapon wood, blued metal & tactical glove fabric
  const makeWoodTex = (base: string, dark: string) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = dark;
    for (let i = 0; i < 42; i++) {
      const y = (i / 42) * 128;
      ctx.globalAlpha = 0.14 + ((i * 37) % 10) * 0.025;
      ctx.lineWidth = 1.5 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y + Math.sin(i * 1.3) * 8, 170, y - Math.cos(i * 0.9) * 8, 256, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    disposables.push(t);
    return t;
  };
  const makeMetalTex = (base: string) => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 220; i++) {
      const y = (i * 29) % 128;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.16)';
      ctx.fillRect((i * 53) % 128, y, 26, 1.2);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    disposables.push(t);
    return t;
  };
  const makeFabricTex = (base: string) => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, y, 128, 2);
    }
    for (let x = 0; x < 128; x += 6) {
      ctx.fillStyle = 'rgba(0,0,0,0.07)';
      ctx.fillRect(x, 0, 2, 128);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    disposables.push(t);
    return t;
  };

  const bluedTex = makeMetalTex('#212528');
  const parkerTex = makeMetalTex('#2e3234');
  const walnutTex = makeWoodTex('#5d361d', '#2b1609');
  const darkWalnutTex = makeWoodTex('#452715', '#1d0e06');
  const sleeveTex = makeFabricTex('#252928');
  const gloveTex = makeFabricTex('#1e2123');

  const bluedSteel = mat(new THREE.MeshStandardMaterial({ map: bluedTex, bumpMap: bluedTex, bumpScale: 0.003, roughness: 0.32, metalness: 0.88 }));
  const parkerSteel = mat(new THREE.MeshStandardMaterial({ map: parkerTex, bumpMap: parkerTex, bumpScale: 0.004, roughness: 0.46, metalness: 0.8 }));
  const wood = mat(new THREE.MeshStandardMaterial({ map: walnutTex, bumpMap: walnutTex, bumpScale: 0.008, roughness: 0.62, metalness: 0.04 }));
  const darkWood = mat(new THREE.MeshStandardMaterial({ map: darkWalnutTex, bumpMap: darkWalnutTex, bumpScale: 0.008, roughness: 0.58, metalness: 0.04 }));
  const bakelite = mat(new THREE.MeshStandardMaterial({ color: 0x7a2f18, roughness: 0.36, metalness: 0.08 }));
  const brass = mat(new THREE.MeshStandardMaterial({ color: 0xc29c48, roughness: 0.28, metalness: 0.88 }));
  const shellRed = mat(new THREE.MeshStandardMaterial({ color: 0x94261f, roughness: 0.48, metalness: 0.08 }));
  const sightWhite = mat(
    new THREE.MeshStandardMaterial({ color: 0xe6e0d2, emissive: 0x8fa87f, emissiveIntensity: 0.25 }),
  );
  const sleeve = mat(new THREE.MeshStandardMaterial({ map: sleeveTex, bumpMap: sleeveTex, bumpScale: 0.007, roughness: 0.92, metalness: 0.04 }));
  const sleevePad = mat(new THREE.MeshStandardMaterial({ color: 0x181b1a, roughness: 0.88, metalness: 0.06 }));
  const cuff = mat(new THREE.MeshStandardMaterial({ color: 0x141616, roughness: 0.9, metalness: 0.06 }));
  const glove = mat(new THREE.MeshStandardMaterial({ map: gloveTex, bumpMap: gloveTex, bumpScale: 0.006, roughness: 0.86, metalness: 0.08 }));
  const gloveTrim = mat(new THREE.MeshStandardMaterial({ color: 0x111314, roughness: 0.74, metalness: 0.14 }));
  const gloveRib = mat(new THREE.MeshStandardMaterial({ color: 0x2c3033, roughness: 0.78, metalness: 0.14 }));

  const muzzlePoint = new THREE.Object3D();
  const ejectPoint = new THREE.Object3D();
  let slideOrBolt: THREE.Object3D | null = null;
  let magazine: THREE.Group | null = null;
  const magRestPos = new THREE.Vector3();
  const magRestRot = new THREE.Euler();
  let barrelHinge: THREE.Group | null = null;
  let breechShells: THREE.Group | null = null;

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
  } else {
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
    leftHand,
    leftHandRestPos,
    leftHandRestRot,
    rightHand,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
