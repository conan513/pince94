import * as THREE from 'three';
import { createGroundingKit, GroundingKit } from './grounding';
import { BunkerPhysics } from './physics';
import { applyWallBoxUVs, TextureLibrary } from './textures';

export interface ParkourCheckpoint {
  index: number;
  label: string;
  pos: THREE.Vector3;
  radius: number;
  hint: string;
}

export interface ParkourCourseMaterials {
  floorMat: THREE.MeshStandardMaterial;
  wallMat: THREE.MeshStandardMaterial;
  ceilMat: THREE.MeshStandardMaterial;
  rustSteelMat: THREE.MeshStandardMaterial;
  oliveMat: THREE.MeshStandardMaterial;
  galvMat: THREE.MeshStandardMaterial;
  crateMat: THREE.MeshStandardMaterial;
  benchWoodMat: THREE.MeshStandardMaterial;
  darkIronMat: THREE.MeshStandardMaterial;
  hazardMat: THREE.MeshStandardMaterial;
  rubberDarkMat: THREE.MeshStandardMaterial;
  redValveMat: THREE.MeshStandardMaterial;
}

export interface ParkourCourseHandle {
  root: THREE.Group;
  shootables: THREE.Object3D[];
  checkpoints: ParkourCheckpoint[];
  startSpawn: { x: number; z: number; yaw: number; pitch: number };
  finishPadBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  isInsideCourse: (pos: THREE.Vector3) => boolean;
  setActiveCheckpoint: (nextCheckpointIndex: number, running: boolean) => void;
  setDaylight: (
    skyColor: THREE.Color,
    emissiveIntensity: number,
    sunDir?: THREE.Vector3,
    spotScale?: number,
  ) => void;
  update: (dt: number, t: number, genLevel: number) => void;
  dispose: () => void;
}

function makeStencilSign(
  title: string,
  sub: string,
  bgHex: string,
  fgHex: string,
  accentHex: string,
  width = 512,
  height = 160,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, width, height);

  // Subtle weathered diagonal hazard borders
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, width, 16);
  ctx.fillRect(0, height - 16, width, 16);
  ctx.fillStyle = '#141516';
  for (let x = -height; x < width + height; x += 38) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 18, 0);
    ctx.lineTo(x + 6, 16);
    ctx.lineTo(x - 12, 16);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, height - 16);
    ctx.lineTo(x + 18, height - 16);
    ctx.lineTo(x + 6, height);
    ctx.lineTo(x - 12, height);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = fgHex;
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, width / 2, height * 0.44);

  if (sub) {
    ctx.fillStyle = accentHex;
    ctx.font = 'bold 24px monospace';
    ctx.fillText(sub, width / 2, height * 0.76);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let i = 0; i < 42; i++) {
    const gx = (i * 173) % width;
    const gy = (i * 97) % height;
    ctx.fillRect(gx, gy, 3 + (i % 6), 2 + (i % 4));
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeHeightGaugeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#1b1d1e';
  ctx.fillRect(0, 0, 192, 512);
  ctx.strokeStyle = '#5c5951';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 184, 504);

  // Scale maps 0.0m (bottom y=496) -> 2.3m (top y=16)
  const yFor = (m: number) => 496 - (m / 2.3) * 480;
  for (let i = 0; i <= 23; i++) {
    const m = i / 10;
    const y = yFor(m);
    const isMajor = i % 5 === 0;
    ctx.strokeStyle = m >= 2.0 ? '#e6a84c' : '#a8a397';
    ctx.lineWidth = isMajor ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(isMajor ? 72 : 44, y);
    ctx.stroke();
  }

  // Highlighted 2.0m roll threshold line
  const y2 = yFor(2.0);
  ctx.fillStyle = 'rgba(230, 168, 76, 0.25)';
  ctx.fillRect(8, yFor(2.3), 176, y2 - yFor(2.3));
  ctx.fillStyle = '#e6a84c';
  ctx.fillRect(8, y2 - 3, 176, 6);

  ctx.font = 'bold 26px monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e6a84c';
  ctx.fillText('2,0 M', 178, y2 - 18);
  ctx.font = 'bold 17px monospace';
  ctx.fillText('GURULÁS', 178, y2 + 18);

  ctx.fillStyle = '#cbc6ba';
  ctx.font = 'bold 22px monospace';
  ctx.fillText('1,5 M', 178, yFor(1.5));
  ctx.fillText('1,0 M', 178, yFor(1.0));
  ctx.fillText('0,5 M', 178, yFor(0.5));

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeFloorPadTexture(label: string, colorHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#191b1c';
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = '#232627';
  for (let y = 24; y < 488; y += 32) {
    ctx.fillRect(24, y, 464, 12);
  }

  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 24;
  ctx.strokeRect(20, 20, 472, 472);

  ctx.fillStyle = colorHex;
  ctx.font = 'bold 92px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeNumberPlateTexture(num: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181a1b';
  ctx.fillRect(0, 0, 160, 160);
  ctx.strokeStyle = '#c89d54';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 144, 144);
  ctx.fillStyle = '#f0e8d8';
  ctx.font = 'bold 74px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(num, 80, 84);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Dedicated South Concrete Parkour Training Wing connected to the main bunker through
 * a steel-framed doorway on the South wall (x ∈ [2.5, 5.7], y ∈ [0, 2.9], z = 9.0).
 * Wing interior bounds: x ∈ [-1.6, 10.6], z ∈ [9.0, 26.8], ceiling H = 4.6m.
 */
export function buildParkourCourse(
  tex: TextureLibrary,
  physics: BunkerPhysics,
  mats: ParkourCourseMaterials,
  sharedGrounding?: GroundingKit,
): ParkourCourseHandle {
  const root = new THREE.Group();
  root.name = 'parkour_wing';
  const shootables: THREE.Object3D[] = [];
  const disposables: { dispose: () => void }[] = [];
  const grounding = sharedGrounding ?? createGroundingKit(disposables, tex.contactShadowMap);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };

  // Wing dimensions
  const wMinX = -1.6;
  const wMaxX = 10.6;
  const wMinZ = 9.0;
  const wMaxZ = 26.8;
  const wW = wMaxX - wMinX; // 12.2m
  const wD = wMaxZ - wMinZ; // 17.8m
  const wCX = (wMinX + wMaxX) * 0.5; // 4.5
  const wCZ = (wMinZ + wMaxZ) * 0.5; // 17.9
  const wH = 5.1;

  // Materials
  const yellowPaintMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc99a3e, roughness: 0.62, metalness: 0.25 }),
  );
  const plywoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x6f593f, roughness: 0.88, metalness: 0.04 }),
  );
  const steelGrateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x45494b, roughness: 0.56, metalness: 0.72 }),
  );
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1b1d1e, roughness: 0.94, metalness: 0.04 }),
  );
  const windowGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdce8f4,
      emissive: 0xdbe8f5,
      emissiveIntensity: 0.08,
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const windowRevealMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c605c, roughness: 0.9, metalness: 0.04 }),
  );
  const windowSillMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x73766e, roughness: 0.78, metalness: 0.06 }),
  );
  const markerIdleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c5340,
      emissive: 0xc89d54,
      emissiveIntensity: 0.15,
      roughness: 0.45,
      metalness: 0.5,
    }),
  );
  const markerActiveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8fc77f,
      emissive: 0x8fc77f,
      emissiveIntensity: 2.1,
      roughness: 0.3,
      metalness: 0.2,
    }),
  );
  const markerNextMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6b655,
      emissive: 0xe6b655,
      emissiveIntensity: 2.3,
      roughness: 0.28,
      metalness: 0.2,
    }),
  );

  // ================= 0. SEPARATE CONCRETE WING SHELL & BUNKER DOORWAY =================
  // Floor
  const wingFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(wW, wD)), mats.floorMat);
  wingFloor.rotation.x = -Math.PI / 2;
  wingFloor.position.set(wCX, 0.002, wCZ);
  wingFloor.receiveShadow = true;
  root.add(wingFloor);
  shootables.push(wingFloor);

  // Ceiling slab + structural concrete beams
  const wingCeil = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(wW, wD)), mats.ceilMat);
  wingCeil.rotation.x = Math.PI / 2;
  wingCeil.position.set(wCX, wH, wCZ);
  root.add(wingCeil);
  const wingRoofMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x050506, colorWrite: false, depthWrite: false }));
  const wingRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wW + 0.8, 0.28, wD + 0.8)), wingRoofMat);
  wingRoof.position.set(wCX, wH + 0.10, wCZ);
  wingRoof.castShadow = true;
  wingRoof.receiveShadow = false;
  root.add(wingRoof);

  for (const bz of [12.0, 16.0, 20.0, 24.0]) {
    const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wW, 0.32, 0.34)), mats.ceilMat);
    beam.position.set(wCX, wH - 0.16, bz);
    beam.castShadow = true;
    beam.receiveShadow = true;
    root.add(beam);
  }

  // Perimeter walls (West wall segmented with 3 REAL open clerestory windows at wz = [13.5, 18.8, 24.0])
  const pkWinZ = [13.5, 18.8, 24.0];
  const pkWinW = 2.04;
  const pkWinH = 0.84;
  const pkWinY = 3.95;
  const addWingWestSeg = (z0: number, z1: number, y0: number, y1: number) => {
    const dS = z1 - z0;
    const hS = y1 - y0;
    const m = new THREE.Mesh(
      trackGeo(
        applyWallBoxUVs(
          new THREE.BoxGeometry(0.35, hS, dS),
          0.35,
          hS,
          dS,
          (y0 + y1) * 0.5,
          3.8,
          3.8,
          0.4 + (z0 - wMinZ),
        ),
      ),
      mats.wallMat,
    );
    m.position.set(wMinX - 0.175, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    shootables.push(m);
  };
  let curZ = wMinZ;
  for (const wz of pkWinZ) {
    const zStart = wz - pkWinW * 0.5;
    const zEnd = wz + pkWinW * 0.5;
    addWingWestSeg(curZ, zStart, 0, wH);
    addWingWestSeg(zStart, zEnd, 0, pkWinY - pkWinH * 0.5);
    addWingWestSeg(zStart, zEnd, pkWinY + pkWinH * 0.5, wH);
    curZ = zEnd;
  }
  addWingWestSeg(curZ, wMaxZ, 0, wH);

  const wingEastWall = new THREE.Mesh(trackGeo(applyWallBoxUVs(new THREE.BoxGeometry(0.35, wH, wD), 0.35, wH, wD, wH * 0.5, 3.8, 3.8, 2.7)), mats.wallMat);
  wingEastWall.position.set(wMaxX + 0.175, wH * 0.5, wCZ);
  wingEastWall.castShadow = true;
  wingEastWall.receiveShadow = true;
  root.add(wingEastWall);
  shootables.push(wingEastWall);

  const wingSouthWall = new THREE.Mesh(trackGeo(applyWallBoxUVs(new THREE.BoxGeometry(wW + 0.7, wH, 0.35), wW + 0.7, wH, 0.35, wH * 0.5, 3.8, 3.8, 1.3)), mats.wallMat);
  wingSouthWall.position.set(wCX, wH * 0.5, wMaxZ + 0.175);
  wingSouthWall.castShadow = true;
  wingSouthWall.receiveShadow = true;
  root.add(wingSouthWall);
  shootables.push(wingSouthWall);

  // Subtle North upper strip closing gap above the main bunker height (3.8..5.1m)
  const northCap = new THREE.Mesh(trackGeo(applyWallBoxUVs(new THREE.BoxGeometry(wW, wH - 3.8, 0.36), wW, wH - 3.8, 0.36, 3.8 + (wH - 3.8) * 0.5, 3.8, 3.8, 0.9)), mats.wallMat);
  northCap.position.set(wCX, 3.8 + (wH - 3.8) * 0.5, wMinZ);
  northCap.castShadow = true;
  root.add(northCap);

  // Concrete baseboards + pure-black linear alphaMap corner grime seams (matches Hideout basement)
  grounding.addBaseboard(root, wMinX + 0.04, wCZ, 0.12, wD, 0, 0.17, false);
  grounding.addCornerGrimeRun(root, wMinX + 0.008, wCZ, wD - 0.1, Math.PI / 2, {
    floorY: 0,
    ceilH: wH,
    floorH: 0.46,
    floorSpread: 0.54,
    baseboardOffset: 0.1,
    includeCeiling: true,
  });
  grounding.addBaseboard(root, wMaxX - 0.04, wCZ, 0.12, wD, 0, 0.17, false);
  grounding.addCornerGrimeRun(root, wMaxX - 0.008, wCZ, wD - 0.1, -Math.PI / 2, {
    floorY: 0,
    ceilH: wH,
    floorH: 0.46,
    floorSpread: 0.54,
    baseboardOffset: 0.1,
    includeCeiling: true,
  });
  grounding.addBaseboard(root, wCX, wMaxZ - 0.04, wW, 0.12, 0, 0.17, false);
  grounding.addCornerGrimeRun(root, wCX, wMaxZ - 0.008, wW - 0.1, Math.PI, {
    floorY: 0,
    ceilH: wH,
    floorH: 0.46,
    floorSpread: 0.54,
    baseboardOffset: 0.1,
    includeCeiling: true,
  });
  // North wing wall flanking doorway opening x ∈ [2.5, 5.7]
  grounding.addBaseboard(root, 0.45, wMinZ + 0.04, 4.1, 0.12, 0, 0.17, false);
  grounding.addCornerGrimeRun(root, 0.45, wMinZ + 0.008, 4.1, 0, {
    floorY: 0,
    ceilH: wH,
    floorH: 0.44,
    floorSpread: 0.5,
    baseboardOffset: 0.1,
    includeCeiling: true,
  });
  grounding.addBaseboard(root, 8.15, wMinZ + 0.04, 4.9, 0.12, 0, 0.17, false);
  grounding.addCornerGrimeRun(root, 8.15, wMinZ + 0.008, 4.9, 0, {
    floorY: 0,
    ceilH: wH,
    floorH: 0.44,
    floorSpread: 0.5,
    baseboardOffset: 0.1,
    includeCeiling: true,
  });

  // Hazard dado band around wing interior walls
  const dadoH = 0.22;
  const dadoSouth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wW, dadoH, 0.04)), mats.hazardMat);
  dadoSouth.position.set(wCX, 1.08, wMaxZ - 0.02);
  root.add(dadoSouth);
  const dadoWest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, dadoH, wD)), mats.hazardMat);
  dadoWest.position.set(wMinX + 0.02, 1.08, wCZ);
  root.add(dadoWest);
  const dadoEast = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, dadoH, wD)), mats.hazardMat);
  dadoEast.position.set(wMaxX - 0.02, 1.08, wCZ);
  root.add(dadoEast);

  // Heavy steel doorframe + threshold at z = 9.0, x ∈ [2.5, 5.7], y ∈ [0, 2.9]
  for (const fx of [2.5, 5.7]) {
    const jamb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 2.95, 0.44)), mats.darkIronMat);
    jamb.position.set(fx, 1.475, wMinZ);
    jamb.castShadow = true;
    root.add(jamb);
  }
  const lintelFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.38, 0.2, 0.44)), mats.darkIronMat);
  lintelFrame.position.set(4.1, 2.9, wMinZ);
  root.add(lintelFrame);

  const threshold = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.03, 0.48)), mats.hazardMat);
  threshold.position.set(4.1, 0.015, wMinZ);
  root.add(threshold);

  // Main-bunker-facing sign above doorway so players spot the wing immediately!
  const doorSignTex = trackTex(
    makeStencilSign('PARKOUR SZÁRNY', 'KIKÉPZŐ CSARNOK · 01–06', '#161819', '#f2ebdc', '#c89d54'),
  );
  const doorSignMat = trackMat(new THREE.MeshStandardMaterial({ map: doorSignTex, roughness: 0.65 }));
  const doorSignOut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.65, 0.62, 0.06)), doorSignMat);
  doorSignOut.position.set(4.1, 3.32, wMinZ - 0.21);
  doorSignOut.rotation.y = Math.PI;
  root.add(doorSignOut);

  // Wing-facing exit sign pointing back to the main hideout
  const exitSignTex = trackTex(
    makeStencilSign('BÚVÓHELY', '← VISSZA A PINCÉBE', '#161819', '#f2ebdc', '#8fc77f'),
  );
  const exitSignMat = trackMat(new THREE.MeshStandardMaterial({ map: exitSignTex, roughness: 0.65 }));
  const doorSignIn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.52, 0.06)), exitSignMat);
  doorSignIn.position.set(4.1, 3.25, wMinZ + 0.22);
  root.add(doorSignIn);

  // Open barred clerestory daylight windows high along West wall (lit strictly by the ONE global Hideout sun DirectionalLight!)
  const pkWinBounces: THREE.PointLight[] = [];
  for (const wz of pkWinZ) {
    const wg = grounding.addRealWindowOpening(root, {
      x: wMinX + 0.02,
      y: pkWinY,
      z: wz,
      rotY: Math.PI / 2,
      w: pkWinW,
      h: pkWinH,
      wallThickness: 0.35,
      revealMat: windowRevealMat,
      sillMat: windowSillMat,
      frameMat: mats.darkIronMat,
      barMat: mats.rustSteelMat,
      glassMat: windowGlassMat,
      barCount: 7,
      castShadow: true,
    });
    const winBounce = new THREE.PointLight(0xdce8f2, 0.42, 6.0, 2.0);
    winBounce.position.set(0, -0.22, 0.85);
    wg.add(winBounce);
    pkWinBounces.push(winBounce);
  }

  // Painted steel lane divider separating outbound lane (x=3.2) from return lane (x=7.8)
  const postFootGeo = trackGeo(new THREE.BoxGeometry(0.15, 0.025, 0.15));
  for (const dz of [12.5, 15.2, 17.9, 20.6]) {
    const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 2.2, 8)), mats.rustSteelMat);
    post.position.set(5.55, 1.1, dz);
    post.castShadow = true;
    root.add(post);
    const foot = new THREE.Mesh(postFootGeo, mats.darkIronMat);
    foot.position.set(5.55, 0.0125, dz);
    root.add(foot);
    grounding.addRoundShadow(root, 5.55, dz, 0.36, 0.36, 0.56, 0);
  }
  for (const ry of [0.55, 1.15, 1.75]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 8.2, 8)), mats.darkIronMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(5.55, ry, 16.55);
    root.add(rail);
  }
  physics.addStaticBox('pk_lane_divider', 5.55, 16.55, 0.14, 8.2, 2.2, 1.1);

  // Subtle decorative warmup props along far West alcove so the hall feels lived-in
  for (const cz of [14.0, 20.0]) {
    const rackBench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 0.48, 2.1)), mats.benchWoodMat);
    rackBench.position.set(-1.1, 0.24, cz);
    rackBench.castShadow = true;
    rackBench.receiveShadow = true;
    root.add(rackBench);
    grounding.addSquareShadow(root, -1.1, cz, 0.92, 2.38, 0.64, 0);
    physics.addStaticBox(`pk_bench_${cz}`, -1.1, cz, 0.65, 2.1, 0.48, 0.24);
  }

  // ================= 1. OBSTACLE HELPERS =================
  const registerBox = (
    id: string,
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    centerY?: number,
    visual?: THREE.Object3D,
  ) => {
    physics.addStaticBox(id, cx, cz, w, d, h, centerY);
    if (visual) shootables.push(visual);
  };

  const addPlatform = (
    id: string,
    cx: number,
    cz: number,
    w: number,
    d: number,
    topY: number,
    deckThickness = 0.14,
  ) => {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, deckThickness, d)), steelGrateMat);
    deck.position.set(cx, topY - deckThickness * 0.5, cz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);
    shootables.push(deck);

    const trimGeoX = trackGeo(new THREE.BoxGeometry(w + 0.02, 0.055, 0.04));
    for (const sz of [-1, 1]) {
      const trim = new THREE.Mesh(trimGeoX, yellowPaintMat);
      trim.position.set(cx, topY - 0.028, cz + sz * (d * 0.5 - 0.01));
      g.add(trim);
    }
    const trimGeoZ = trackGeo(new THREE.BoxGeometry(0.04, 0.055, d + 0.02));
    for (const sx of [-1, 1]) {
      const trim = new THREE.Mesh(trimGeoZ, yellowPaintMat);
      trim.position.set(cx + sx * (w * 0.5 - 0.01), topY - 0.028, cz);
      g.add(trim);
    }

    const legH = topY - deckThickness;
    const legGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.048, legH, 10));
    const footGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.03, 0.18));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const lx = cx + sx * (w * 0.5 - 0.11);
        const lz = cz + sz * (d * 0.5 - 0.11);
        const leg = new THREE.Mesh(legGeo, mats.rustSteelMat);
        leg.position.set(lx, legH * 0.5, lz);
        leg.castShadow = true;
        leg.receiveShadow = true;
        g.add(leg);
        const foot = new THREE.Mesh(footGeo, mats.darkIronMat);
        foot.position.set(lx, 0.015, lz);
        g.add(foot);
        grounding.addSquareShadow(g, lx, lz, 0.42, 0.42, 0.64, 0);
      }
    }
    // Soft broad AO shadow cast by the raised platform deck onto the concrete floor
    grounding.addSquareShadow(g, cx, cz, w * 1.12, d * 1.12, 0.34, 0);

    const barZGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, d - 0.22, 8));
    for (const sx of [-1, 1]) {
      const bar = new THREE.Mesh(barZGeo, mats.rustSteelMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(cx + sx * (w * 0.5 - 0.11), legH * 0.42, cz);
      g.add(bar);
    }

    root.add(g);
    registerBox(id, cx, cz, w, d, topY, topY * 0.5);
  };

  const markerMeshes: THREE.Mesh[] = [];
  const addBeacon = (x: number, y: number, z: number, numLabel: string, rotY = 0) => {
    const post = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.65, 8)),
      mats.darkIronMat,
    );
    post.position.set(x, y + 0.325, z);
    root.add(post);

    const lamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.1, 0.14)), markerIdleMat);
    lamp.position.set(x, y + 0.68, z);
    root.add(lamp);
    markerMeshes.push(lamp);

    const plateTex = trackTex(makeNumberPlateTexture(numLabel));
    const plateMat = trackMat(
      new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.72, metalness: 0.18 }),
    );
    const plate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.26, 0.03)), plateMat);
    plate.position.set(x, y + 0.38, z);
    plate.rotation.y = rotY;
    root.add(plate);
  };

  // ================= 2. U-TURN PARKOUR CIRCUIT INSIDE WING =================
  // --- START GATE (3.2, 11.4, facing South +Z) ---
  const laneAX = 3.2;
  const startArch = new THREE.Group();
  const pillarGeo = trackGeo(new THREE.BoxGeometry(0.16, 2.75, 0.16));
  for (const sx of [-1.25, 1.25]) {
    const p = new THREE.Mesh(pillarGeo, mats.rustSteelMat);
    p.position.set(laneAX + sx, 1.375, 11.4);
    p.castShadow = true;
    p.receiveShadow = true;
    startArch.add(p);
    const foot = new THREE.Mesh(postFootGeo, mats.darkIronMat);
    foot.position.set(laneAX + sx, 0.0125, 11.4);
    startArch.add(foot);
    grounding.addSquareShadow(startArch, laneAX + sx, 11.4, 0.48, 0.48, 0.62, 0);
    registerBox(`pk_start_p_${sx}`, laneAX + sx, 11.4, 0.16, 0.16, 2.75, 1.375);
  }
  const startBannerTex = trackTex(
    makeStencilSign('START', 'KIKÉPZŐ PÁLYA · 01–06', '#181a1b', '#f2ebdc', '#c89d54'),
  );
  const startBannerMat = trackMat(new THREE.MeshStandardMaterial({ map: startBannerTex, roughness: 0.68 }));
  const startHeader = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.7, 0.52, 0.12)), startBannerMat);
  startHeader.position.set(laneAX, 2.6, 11.4);
  startHeader.rotation.y = Math.PI; // faces North toward player entering doorway
  startHeader.castShadow = true;
  startArch.add(startHeader);

  const startPadTex = trackTex(makeFloorPadTexture('START', '#c89d54'));
  const startPadMat = trackMat(new THREE.MeshStandardMaterial({ map: startPadTex, roughness: 0.9 }));
  const startPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 0.025, 1.3)), startPadMat);
  startPad.position.set(laneAX, 0.0125, 10.6);
  startPad.receiveShadow = true;
  startArch.add(startPad);
  root.add(startArch);

  // --- 01 LOW VAULT BARRIER (3.2, 13.8) ---
  const vH = 0.94;
  const vW = 2.4;
  const vBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(vW, 0.42, 0.18)), plywoodMat);
  vBoard.position.set(laneAX, 0.52, 13.8);
  vBoard.castShadow = true;
  vBoard.receiveShadow = true;
  root.add(vBoard);
  shootables.push(vBoard);
  const vRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(vW + 0.08, 0.14, 0.24)), mats.hazardMat);
  vRail.position.set(laneAX, vH - 0.07, 13.8);
  vRail.castShadow = true;
  root.add(vRail);
  for (const sx of [-1.05, 1.05]) {
    const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, vH, 0.36)), mats.darkIronMat);
    leg.position.set(laneAX + sx, vH * 0.5, 13.8);
    leg.castShadow = true;
    root.add(leg);
    const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.04, 0.62)), rubberMat);
    pad.position.set(laneAX + sx, 0.02, 13.8);
    root.add(pad);
    grounding.addSquareShadow(root, laneAX + sx, 13.8, 0.46, 0.88, 0.62, 0);
  }
  grounding.addSquareShadow(root, laneAX, 13.8, vW * 1.06, 0.72, 0.36, 0);
  registerBox('pk_vault_1', laneAX, 13.8, vW, 0.34, vH, vH * 0.5);
  addBeacon(1.75, 0, 13.8, '01', Math.PI);

  // --- 02 SLIDE-UNDER HAZARD DUCT (3.2, 16.9) ---
  const sSpan = 2.6;
  const sDepth = 1.25;
  const sMinY = 1.28;
  const sMaxY = 2.62;
  for (const sx of [-sSpan * 0.5, sSpan * 0.5]) {
    const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.7, 0.14)), mats.rustSteelMat);
    post.position.set(laneAX + sx, 1.35, 16.9);
    post.castShadow = true;
    root.add(post);
    const foot = new THREE.Mesh(postFootGeo, mats.darkIronMat);
    foot.position.set(laneAX + sx, 0.0125, 16.9);
    root.add(foot);
    grounding.addSquareShadow(root, laneAX + sx, 16.9, 0.46, 0.46, 0.64, 0);
    registerBox(`pk_slide_post_${sx}`, laneAX + sx, 16.9, 0.14, 0.14, 2.7, 1.35);
  }
  const ductBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(sSpan + 0.12, sMaxY - sMinY, sDepth)),
    mats.galvMat,
  );
  ductBody.position.set(laneAX, (sMinY + sMaxY) * 0.5, 16.9);
  ductBody.castShadow = true;
  ductBody.receiveShadow = true;
  root.add(ductBody);
  shootables.push(ductBody);
  const sLipGeo = trackGeo(new THREE.BoxGeometry(sSpan + 0.16, 0.16, 0.06));
  for (const sz of [-1, 1]) {
    const lip = new THREE.Mesh(sLipGeo, mats.hazardMat);
    lip.position.set(laneAX, sMinY + 0.08, 16.9 + sz * (sDepth * 0.5 + 0.01));
    root.add(lip);
  }
  const slideMatStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 0.018, 2.8)), rubberMat);
  slideMatStrip.position.set(laneAX, 0.009, 16.9);
  slideMatStrip.receiveShadow = true;
  root.add(slideMatStrip);

  const slideSignTex = trackTex(
    makeStencilSign('CSÚSZÁS', 'SHIFT + C / CTRL', '#17191a', '#f2ebdc', '#e09348', 512, 128),
  );
  const slideSignMat = trackMat(new THREE.MeshStandardMaterial({ map: slideSignTex, roughness: 0.7 }));
  const slideSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.85, 0.44, 0.04)), slideSignMat);
  slideSign.position.set(laneAX, 1.96, 16.9 - sDepth * 0.5 - 0.03);
  slideSign.rotation.y = Math.PI;
  root.add(slideSign);
  registerBox('pk_slide_beam', laneAX, 16.9, sSpan, sDepth, sMaxY - sMinY, (sMinY + sMaxY) * 0.5);
  addBeacon(1.62, 0, 16.9, '02', Math.PI);

  // --- 03 STEP CRATE & LAUNCH PLATFORM A (3.2, 20.0 -> 2.8, 24.6) ---
  const stepBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.62, 1.15)), mats.crateMat);
  stepBox.position.set(laneAX, 0.31, 20.4);
  stepBox.castShadow = true;
  stepBox.receiveShadow = true;
  root.add(stepBox);
  shootables.push(stepBox);
  const stepBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.14, 0.07, 1.18)), yellowPaintMat);
  stepBand.position.set(laneAX, 0.59, 20.4);
  root.add(stepBand);
  grounding.addSquareShadow(root, laneAX, 20.4, 2.55, 1.58, 0.68, 0);
  registerBox('pk_step_a', laneAX, 20.4, 2.1, 1.15, 0.62, 0.31);

  addPlatform('pk_plat_a', 2.8, 24.6, 2.8, 2.3, 1.42);
  addBeacon(1.62, 1.42, 23.6, '03', Math.PI);

  // --- 04 GAP STEPPING PLATFORM -> PLATFORM B (7.9, 24.6) ---
  addPlatform('pk_gap_pad_1', 5.35, 24.6, 1.05, 1.55, 1.42);
  const gapSignTex = trackTex(
    makeStencilSign('04 · ÁTUGRÁS', 'SPACE → PLATFORM B', '#17191a', '#f2ebdc', '#c89d54', 512, 128),
  );
  const gapSignMat = trackMat(new THREE.MeshStandardMaterial({ map: gapSignTex, roughness: 0.7 }));
  const gapSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.65, 0.62, 0.05)), gapSignMat);
  gapSign.position.set(5.35, 2.85, 26.55);
  gapSign.rotation.y = Math.PI;
  root.add(gapSign);

  // Forgiving low recovery step centered north of the crossing
  const recoverStep = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.64, 1.1)), mats.crateMat);
  recoverStep.position.set(5.35, 0.32, 22.8);
  recoverStep.castShadow = true;
  recoverStep.receiveShadow = true;
  root.add(recoverStep);
  grounding.addSquareShadow(root, 5.35, 22.8, 1.82, 1.52, 0.68, 0);
  registerBox('pk_gap_step', 5.35, 22.8, 1.4, 1.1, 0.64, 0.32);

  addPlatform('pk_plat_b', 7.9, 24.6, 2.8, 2.3, 1.42);
  addBeacon(5.35, 1.42, 25.15, '04', Math.PI);

  // --- 05 BALANCE I-BEAM & 2.26m LANDING-ROLL DEMONSTRATION TOWER ---
  const laneBX = 7.9;
  const beamLen = 3.6;
  const beamZ = 21.65;
  const beamTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.055, beamLen)), yellowPaintMat);
  beamTop.position.set(laneBX, 1.392, beamZ);
  beamTop.castShadow = true;
  beamTop.receiveShadow = true;
  root.add(beamTop);
  const beamWeb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.24, beamLen)), mats.rustSteelMat);
  beamWeb.position.set(laneBX, 1.245, beamZ);
  beamWeb.castShadow = true;
  root.add(beamWeb);
  const beamBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.045, beamLen)), mats.darkIronMat);
  beamBot.position.set(laneBX, 1.11, beamZ);
  root.add(beamBot);
  registerBox('pk_balance_beam', laneBX, beamZ, 0.48, beamLen, 0.32, 1.26);

  // Smooth walk-up stair decks leading from balance beam (1.42m) up to the >2m Drop Tower (2.26m)
  addPlatform('pk_drop_step_1', laneBX, 19.45, 2.1, 0.8, 1.42);
  addPlatform('pk_drop_step_2', laneBX, 18.7, 2.1, 0.7, 1.84);
  addPlatform('pk_plat_drop', laneBX, 17.25, 2.4, 2.2, 2.26);

  // Side guardrails on top of the Drop Tower (North drop edge & South stair entrance stay wide open)
  for (const sx of [-1.14, 1.14]) {
    for (const pz of [16.3, 17.25, 18.2]) {
      const rp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 1.0, 8)), mats.rustSteelMat);
      rp.position.set(laneBX + sx, 2.76, pz);
      root.add(rp);
    }
    const rTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 2.0, 8)), yellowPaintMat);
    rTop.rotation.x = Math.PI / 2;
    rTop.position.set(laneBX + sx, 3.24, 17.25);
    root.add(rTop);
    const rMid = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 2.0, 8)), mats.darkIronMat);
    rMid.rotation.x = Math.PI / 2;
    rMid.position.set(laneBX + sx, 2.76, 17.25);
    root.add(rMid);
    registerBox(`pk_drop_rail_${sx}`, laneBX + sx, 17.25, 0.08, 2.0, 1.0, 2.76);
  }

  // Prominent vertical 2.0m height gauge on West front column of the Drop Tower
  const gaugeTex = trackTex(makeHeightGaugeTexture());
  const gaugeMat = trackMat(new THREE.MeshStandardMaterial({ map: gaugeTex, roughness: 0.7 }));
  const gaugeBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 2.3, 0.04)), gaugeMat);
  gaugeBoard.position.set(laneBX - 1.08, 1.15, 16.12);
  root.add(gaugeBoard);
  // Facing West side too so players coming down Lane A see the 2.0m threshold!
  const gaugeSide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 2.3, 0.42)), gaugeMat);
  gaugeSide.position.set(laneBX - 1.24, 1.15, 16.28);
  root.add(gaugeSide);

  // Drop-edge sign overhead + front hazard face
  const dropSignTex = trackTex(
    makeStencilSign('2,1 M UGRÁS', 'GURULÁS > 2,0 M', '#17191a', '#f2ebdc', '#e6a84c', 512, 128),
  );
  const dropSignMat = trackMat(new THREE.MeshStandardMaterial({ map: dropSignTex, roughness: 0.68 }));
  const dropSignFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.05, 0.48, 0.05)), dropSignMat);
  dropSignFront.position.set(laneBX, 1.72, 16.13);
  root.add(dropSignFront);
  const dropSignBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.95, 0.46, 0.05)), dropSignMat);
  dropSignBack.position.set(laneBX, 3.35, 16.22);
  dropSignBack.rotation.y = Math.PI;
  root.add(dropSignBack);

  addBeacon(9.18, 2.26, 17.25, '05', 0);

  // --- 06 HIGH-DROP LANDING ROLL PAD (CÉL / FINISH: 7.9, 13.7, topY = 0.14m -> 2.12m drop!) ---
  const finishPadTex = trackTex(makeFloorPadTexture('CÉL', '#8fc77f'));
  const finishPadMat = trackMat(new THREE.MeshStandardMaterial({ map: finishPadTex, roughness: 0.92 }));
  const finishMatMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.14, 2.6)), finishPadMat);
  finishMatMesh.position.set(laneBX, 0.07, 13.7);
  finishMatMesh.receiveShadow = true;
  root.add(finishMatMesh);
  grounding.addSquareShadow(root, laneBX, 13.7, 3.05, 3.05, 0.58, 0);
  registerBox('pk_finish_mat', laneBX, 13.7, 2.6, 2.6, 0.14, 0.07);

  const finishBannerTex = trackTex(
    makeStencilSign('CÉL', 'GURULÓS ÉRKEZÉS · 2,1 M', '#151916', '#f2ebdc', '#8fc77f'),
  );
  const finishBannerMat = trackMat(new THREE.MeshStandardMaterial({ map: finishBannerTex, roughness: 0.68 }));
  for (const sx of [-1.4, 1.4]) {
    const fp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.75, 0.14)), mats.rustSteelMat);
    fp.position.set(laneBX + sx, 1.375, 12.4);
    fp.castShadow = true;
    root.add(fp);
    const foot = new THREE.Mesh(postFootGeo, mats.darkIronMat);
    foot.position.set(laneBX + sx, 0.0125, 12.4);
    root.add(foot);
    grounding.addSquareShadow(root, laneBX + sx, 12.4, 0.44, 0.44, 0.62, 0);
    registerBox(`pk_finish_p_${sx}`, laneBX + sx, 12.4, 0.14, 0.14, 2.75, 1.375);
  }
  const finishHeader = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.95, 0.52, 0.12)), finishBannerMat);
  finishHeader.position.set(laneBX, 2.58, 12.4);
  root.add(finishHeader);
  addBeacon(6.42, 0, 13.7, '06', 0);

  // ================= 3. INDUSTRIAL WING LIGHTING =================
  const accentLights: THREE.PointLight[] = [];
  const addWingLight = (x: number, y: number, z: number, color: number, intensity: number, dist: number) => {
    const pl = new THREE.PointLight(color, intensity, dist, 1.6);
    pl.position.set(x, y, z);
    root.add(pl);
    accentLights.push(pl);

    const cage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.09, 0.18)), mats.darkIronMat);
    cage.position.set(x, y + 0.14, z);
    root.add(cage);
    const bulb = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.22, 0.055, 0.11)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 2.0,
          roughness: 0.2,
        }),
      ),
    );
    bulb.position.set(x, y + 0.08, z);
    root.add(bulb);
  };

  // Bunker doorway beckoning light (just inside bunker side so the wing entrance reads warmly)
  addWingLight(4.1, 2.78, 8.35, 0xffd28c, 5.4, 8.0);
  // Wing high-bay cage lamps
  addWingLight(3.2, 4.65, 12.2, 0xffd38f, 11.5, 15.0);
  addWingLight(3.2, 4.65, 17.6, 0xe8eff5, 11.0, 15.0);
  addWingLight(5.3, 4.65, 24.4, 0xdcebf7, 13.0, 16.5);
  addWingLight(7.9, 4.65, 19.6, 0xffd084, 12.0, 15.0);
  addWingLight(7.9, 4.65, 13.7, 0xa8e09a, 10.5, 14.0);

  const checkpoints: ParkourCheckpoint[] = [
    { index: 0, label: '01 Akadály', pos: new THREE.Vector3(laneAX, 0.8, 14.7), radius: 1.75, hint: 'Space: átszökkenés (vault)' },
    { index: 1, label: '02 Alagút', pos: new THREE.Vector3(laneAX, 0.8, 18.0), radius: 1.75, hint: 'Shift + C: csúszás alatta' },
    { index: 2, label: '03 Platform', pos: new THREE.Vector3(2.8, 1.9, 24.6), radius: 1.9, hint: 'Space: felkapaszkodás (mantle)' },
    { index: 3, label: '04 Átugrás', pos: new THREE.Vector3(7.9, 1.9, 24.6), radius: 1.9, hint: 'Ugorj át a középső platformra!' },
    { index: 4, label: '05 Torony', pos: new THREE.Vector3(laneBX, 2.7, 17.25), radius: 1.8, hint: 'Lépj le a 2,1 m-es toronyról → gurulás!' },
    { index: 5, label: '06 Cél', pos: new THREE.Vector3(laneBX, 0.9, 13.7), radius: 1.85, hint: 'Gurulással érkezz (> 2 m esés)!' },
  ];

  const isInsideCourse = (pos: THREE.Vector3): boolean => {
    return pos.z > 8.95 && pos.x >= wMinX && pos.x <= wMaxX && pos.z <= wMaxZ;
  };

  let activeCpIdx = 0;
  let isRunning = false;

  const setActiveCheckpoint = (nextIdx: number, running: boolean) => {
    activeCpIdx = nextIdx;
    isRunning = running;
    for (let i = 0; i < markerMeshes.length; i++) {
      if (i < nextIdx) {
        markerMeshes[i].material = markerActiveMat;
      } else if (running && i === nextIdx) {
        markerMeshes[i].material = markerNextMat;
      } else {
        markerMeshes[i].material = markerIdleMat;
      }
    }
  };

  const baseIntensities = accentLights.map((l) => l.intensity);

  return {
    root,
    shootables,
    checkpoints,
    startSpawn: { x: laneAX, z: 10.15, yaw: Math.PI, pitch: -0.04 }, // facing South (+Z) straight into Start arch
    finishPadBounds: { minX: laneBX - 1.3, maxX: laneBX + 1.3, minZ: 12.4, maxZ: 15.0 },
    isInsideCourse,
    setActiveCheckpoint,
    setDaylight(skyColor, emissiveIntensity, sunDir, spotScale = 1.0) {
      windowGlassMat.color.copy(skyColor);
      windowGlassMat.emissive.copy(skyColor);
      windowGlassMat.emissiveIntensity = Math.min(0.22, emissiveIntensity * 0.12);
      const westFacing = sunDir ? THREE.MathUtils.clamp(-sunDir.x, 0, 1) : 0.0;
      for (const wb of pkWinBounces) {
        wb.color.copy(skyColor);
        wb.intensity = 0.34 * Math.max(0.12, spotScale) * (0.5 + 0.55 * westFacing);
      }
    },
    update(_dt, t, genLevel) {
      const power = genLevel === 1 ? 0.92 : genLevel === 2 ? 1.08 : 1.25;
      for (let i = 0; i < accentLights.length; i++) {
        accentLights[i].intensity = baseIntensities[i] * power;
      }
      if (isRunning && activeCpIdx < markerMeshes.length) {
        markerNextMat.emissiveIntensity = 1.6 + Math.sin(t * 7.5) * 0.85;
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
