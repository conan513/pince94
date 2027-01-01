import * as THREE from 'three';
import { createGroundingKit, GroundingKit } from './grounding';
import { BunkerPhysics } from './physics';
import { applyWallBoxUVs, TextureLibrary } from './textures';
import { RangeHudStats } from './types';

export interface RangeTargetMeta {
  kind: 'paper' | 'popper' | 'gong';
  id: string;
  label: string;
  mesh: THREE.Object3D;
  paperPlane?: THREE.Mesh;
  // Popper animation
  down?: boolean;
  pivot?: THREE.Group;
  angle?: number;
  targetAngle?: number;
  respawnAt?: number;
  // Gong swing animation
  swingAngle?: number;
  swingVel?: number;
}

export interface ShootingRangeHandle {
  root: THREE.Group;
  interactables: THREE.Object3D[];
  shootables: THREE.Object3D[];
  targetMetaByMesh: Map<THREE.Object3D, RangeTargetMeta>;
  paperTrolley: THREE.Group;
  paperBulletLayer: THREE.Group;
  rangeLights: { light: THREE.PointLight; emissiveMat: THREE.MeshStandardMaterial; base: number }[];
  levelGroups: [THREE.Group, THREE.Group, THREE.Group];
  focusPoint: THREE.Vector3;
  scoreboardUpdate: (stats: RangeHudStats) => void;
  setDistance: (dist: 5 | 10 | 15) => void;
  getDistance: () => 5 | 10 | 15;
  registerHit: (
    meta: RangeTargetMeta,
    worldPoint: THREE.Vector3,
    isPaperHitScore?: number,
    nowSec?: number,
  ) => { label: string; points: number; isMetal: boolean; isGong: boolean };
  resetTargets: () => void;
  setDaylight: (
    skyColor: THREE.Color,
    emissiveIntensity: number,
    sunDir?: THREE.Vector3,
    spotScale?: number,
  ) => void;
  update: (dt: number, nowSec: number, genLevel: number, rangeLevel: number) => void;
  isInsideRange: (pos: THREE.Vector3) => boolean;
  dispose: () => void;
}

function makeDistanceCanvas(label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#333430';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#c89d54';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = '#e8dec8';
  ctx.font = 'bold 64px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRangeAkDisplay(
  gunmetalMat: THREE.Material,
  woodMat: THREE.Material,
  bakeliteMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.068, 0.04), gunmetalMat);
  receiver.position.set(0, 0.03, 0);
  g.add(receiver);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.44, 10), gunmetalMat);
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(0.34, 0.04, 0);
  g.add(barrel);
  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.052, 0.042), woodMat);
  handguard.position.set(0.21, 0.048, 0);
  g.add(handguard);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.088, 0.036), woodMat);
  stock.position.set(-0.26, 0.018, 0);
  stock.rotation.z = 0.09;
  g.add(stock);
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.19, 0.028), bakeliteMat);
  mag.position.set(0.08, -0.078, 0);
  mag.rotation.z = 0.22;
  g.add(mag);
  return g;
}

export function buildShootingRange(
  tex: TextureLibrary,
  physics: BunkerPhysics,
  sharedMats: {
    floorMat: THREE.Material;
    wallMat: THREE.Material;
    ceilMat: THREE.Material;
    rustSteelMat: THREE.Material;
    oliveMat: THREE.Material;
    galvMat: THREE.Material;
    crateMat: THREE.Material;
    benchWoodMat: THREE.Material;
    gunmetalMat: THREE.Material;
    chromeMat: THREE.Material;
    darkIronMat: THREE.Material;
    redValveMat: THREE.Material;
    bakeliteMat: THREE.Material;
    hazardMat: THREE.Material;
    rubberDarkMat: THREE.Material;
  },
  sharedGrounding?: GroundingKit,
): ShootingRangeHandle {
  const root = new THREE.Group();
  const levelGroups: [THREE.Group, THREE.Group, THREE.Group] = [
    new THREE.Group(),
    new THREE.Group(),
    new THREE.Group(),
  ];
  root.add(levelGroups[0], levelGroups[1], levelGroups[2]);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const grounding = sharedGrounding ?? createGroundingKit(disposables, tex.contactShadowMap);

  const interactables: THREE.Object3D[] = [];
  const shootables: THREE.Object3D[] = [];
  const targetMetaByMesh = new Map<THREE.Object3D, RangeTargetMeta>();
  const allTargets: RangeTargetMeta[] = [];
  const rangeLights: ShootingRangeHandle['rangeLights'] = [];

  // Gallery bounds (East extension connected through doorway at x = 12.0, z ∈ [-7.4, -3.8])
  const xStart = 12.0;
  const xEnd = 31.0;
  const lenX = xEnd - xStart; // 19.0 m
  const midX = (xStart + xEnd) * 0.5; // 21.5
  const zMin = -8.65;
  const zMax = -3.05;
  const widthZ = zMax - zMin; // 5.6 m
  const midZ = (zMin + zMax) * 0.5; // -5.85
  const H = 3.8;

  // Firing line X coordinate
  const firingLineX = 14.5;
  const distToX = (d: 5 | 10 | 15): number => firingLineX + d; // 19.5, 24.5, 29.5

  // ================= 1. GALLERY SHELL (FLOOR, CEILING, WALLS) =================
  const rangeFloor = new THREE.Mesh(new THREE.PlaneGeometry(lenX + 0.5, widthZ + 0.5), sharedMats.floorMat);
  rangeFloor.rotation.x = -Math.PI / 2;
  rangeFloor.position.set(midX, 0.004, midZ);
  rangeFloor.receiveShadow = true;
  root.add(rangeFloor);
  shootables.push(rangeFloor);

  const rangeCeil = new THREE.Mesh(new THREE.PlaneGeometry(lenX + 0.5, widthZ + 0.5), sharedMats.ceilMat);
  rangeCeil.rotation.x = Math.PI / 2;
  rangeCeil.position.set(midX, H, midZ);
  root.add(rangeCeil);
  const rangeRoofMat = new THREE.MeshBasicMaterial({ color: 0x050506, colorWrite: false, depthWrite: false });
  disposables.push(rangeRoofMat);
  const rangeRoof = new THREE.Mesh(new THREE.BoxGeometry(lenX + 0.8, 0.28, widthZ + 0.8), rangeRoofMat);
  rangeRoof.position.set(midX, H + 0.10, midZ);
  rangeRoof.castShadow = true;
  rangeRoof.receiveShadow = false;
  root.add(rangeRoof);

  // North wall segmented with 3 REAL open barred clerestory windows between ceiling baffles
  const rngWinX = [18.9, 22.3, 25.7];
  const rngWinW = 2.04;
  const rngWinH = 0.78;
  const rngWinY = 3.1;
  const nXMin = xStart - 0.2;
  const nXMax = xEnd + 0.2;
  const addRangeNorthSeg = (x0: number, x1: number, y0: number, y1: number) => {
    const wS = x1 - x0;
    const hS = y1 - y0;
    const m = new THREE.Mesh(
      track(
        applyWallBoxUVs(
          new THREE.BoxGeometry(wS, hS, 0.3),
          wS,
          hS,
          0.3,
          (y0 + y1) * 0.5,
          3.8,
          H,
          0.8 + (x0 - nXMin),
        ),
      ),
      sharedMats.wallMat,
    );
    m.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, zMin - 0.15);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    shootables.push(m);
  };
  let curX = nXMin;
  for (const wx of rngWinX) {
    const x0 = wx - rngWinW * 0.5;
    const x1 = wx + rngWinW * 0.5;
    addRangeNorthSeg(curX, x0, 0, H);
    addRangeNorthSeg(x0, x1, 0, rngWinY - rngWinH * 0.5);
    addRangeNorthSeg(x0, x1, rngWinY + rngWinH * 0.5, H);
    curX = x1;
  }
  addRangeNorthSeg(curX, nXMax, 0, H);
  physics.addStaticBox('range_wall_n', midX, zMin - 0.15, lenX + 0.4, 0.3, H, H * 0.5);

  const rangeWindowGlassMat = track(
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
  const rangeRevealMat = track(
    new THREE.MeshStandardMaterial({ color: 0x5c605c, roughness: 0.9, metalness: 0.04 }),
  );
  const rangeSillMat = track(
    new THREE.MeshStandardMaterial({ color: 0x73766e, roughness: 0.78, metalness: 0.06 }),
  );
  const rangeWinBounces: THREE.PointLight[] = [];
  for (const wx of rngWinX) {
    const wg = grounding.addRealWindowOpening(root, {
      x: wx,
      y: rngWinY,
      z: zMin + 0.02,
      rotY: 0,
      w: rngWinW,
      h: rngWinH,
      wallThickness: 0.3,
      revealMat: rangeRevealMat,
      sillMat: rangeSillMat,
      frameMat: sharedMats.darkIronMat,
      barMat: sharedMats.rustSteelMat,
      glassMat: rangeWindowGlassMat,
      barCount: 7,
      castShadow: true,
    });
    const wb = new THREE.PointLight(0xdce8f2, 0.45, 5.5, 2.0);
    wb.position.set(0, -0.22, 0.85);
    wg.add(wb);
    rangeWinBounces.push(wb);
  }

  // Sunlight enters strictly through these North window cutouts from the ONE global Hideout sun DirectionalLight.

  const sWall = new THREE.Mesh(applyWallBoxUVs(new THREE.BoxGeometry(lenX + 0.4, H, 0.3), lenX + 0.4, H, 0.3, H * 0.5, 3.8, H, 2.4), sharedMats.wallMat);
  sWall.position.set(midX, H * 0.5, zMax + 0.15);
  sWall.castShadow = true;
  sWall.receiveShadow = true;
  root.add(sWall);
  shootables.push(sWall);
  physics.addStaticBox('range_wall_s', midX, zMax + 0.15, lenX + 0.4, 0.3, H, H * 0.5);

  const backWall = new THREE.Mesh(applyWallBoxUVs(new THREE.BoxGeometry(0.35, H, widthZ + 0.4), 0.35, H, widthZ + 0.4, H * 0.5, 3.8, H, 1.5), sharedMats.wallMat);
  backWall.position.set(xEnd + 0.15, H * 0.5, midZ);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  root.add(backWall);
  shootables.push(backWall);
  physics.addStaticBox('range_wall_e', xEnd + 0.15, midZ, 0.35, widthZ + 0.4, H, H * 0.5);

  // Concrete baseboards + pure-black alphaMap wall/floor/ceiling grime seams (matches Hideout basement)
  grounding.addBaseboard(root, midX, zMin + 0.04, lenX, 0.12, 0, 0.17, false);
  grounding.addCornerGrimeRun(root, midX, zMin + 0.008, lenX - 0.1, 0, {
    floorY: 0,
    ceilH: H,
    floorH: 0.44,
    floorSpread: 0.48,
    baseboardOffset: 0.1,
    includeCeiling: true,
    ceilingH: 0.28,
  });
  grounding.addBaseboard(root, midX, zMax - 0.04, lenX, 0.12, 0, 0.17, false);
  grounding.addCornerGrimeRun(root, midX, zMax - 0.008, lenX - 0.1, Math.PI, {
    floorY: 0,
    ceilH: H,
    floorH: 0.44,
    floorSpread: 0.48,
    baseboardOffset: 0.1,
    includeCeiling: true,
  });
  grounding.addCornerGrimeRun(root, xEnd - 0.025, midZ, widthZ - 0.1, -Math.PI / 2, {
    floorY: 0,
    ceilH: H,
    floorH: 0.44,
    floorSpread: 0.56,
    baseboardOffset: 0,
    includeCeiling: true,
  });
  // West wall gallery side flanking doorway z ∈ [-7.4, -3.8]
  grounding.addBaseboard(root, xStart + 0.04, -8.025, 0.12, 1.25, 0, 0.17, false);
  grounding.addCornerGrimeRun(root, xStart + 0.008, -8.025, 1.25, Math.PI / 2, {
    floorY: 0,
    ceilH: H,
    floorH: 0.42,
    floorSpread: 0.42,
    baseboardOffset: 0.1,
    includeCeiling: true,
  });
  grounding.addBaseboard(root, xStart + 0.04, -3.425, 0.12, 0.75, 0, 0.17, false);
  grounding.addCornerGrimeRun(root, xStart + 0.008, -3.425, 0.75, Math.PI / 2, {
    floorY: 0,
    ceilH: H,
    floorH: 0.42,
    floorSpread: 0.42,
    baseboardOffset: 0.1,
    includeCeiling: true,
  });

  // Painted red/amber firing line across floor
  const lineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xa8382e,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const fLine = new THREE.Mesh(new THREE.PlaneGeometry(0.18, widthZ - 0.2), lineMat);
  fLine.rotation.x = -Math.PI / 2;
  fLine.position.set(firingLineX, 0.015, midZ);
  root.add(fLine);

  // Doorway overhead sign inside main hall pointing east ("LŐTÉR →")
  const signMat = track(
    new THREE.MeshStandardMaterial({
      map: tex.rangeSignMap,
      emissiveMap: tex.rangeSignMap,
      emissive: 0xd9a857,
      emissiveIntensity: 0.55,
      roughness: 0.4,
    }),
  );
  const signMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 1.55), signMat);
  signMesh.position.set(11.79, 3.12, -5.6);
  root.add(signMesh);

  // Steel doorway frame
  const jambMat = sharedMats.darkIronMat;
  for (const jz of [-7.42, -3.78]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.44, 2.86, 0.16), jambMat);
    jamb.position.set(12.0, 1.43, jz);
    root.add(jamb);
  }
  const lintelTrim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 3.8), jambMat);
  lintelTrim.position.set(12.0, 2.82, -5.6);
  root.add(lintelTrim);

  // Distance wall plaques (5m, 10m, 15m) on the North wall
  for (const d of [5, 10, 15] as const) {
    const dTex = track(makeDistanceCanvas(`${d} m`));
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.46),
      track(new THREE.MeshStandardMaterial({ map: dTex, roughness: 0.6 })),
    );
    plaque.position.set(distToX(d), 2.15, zMin + 0.04);
    root.add(plaque);

    const floorStripe = new THREE.Mesh(new THREE.PlaneGeometry(0.1, widthZ - 0.5), sharedMats.hazardMat);
    floorStripe.rotation.x = -Math.PI / 2;
    floorStripe.position.set(distToX(d), 0.014, midZ);
    root.add(floorStripe);
  }

  // Ceiling anti-ricochet concrete/steel baffles
  for (const bx of [17.2, 20.6, 24.0, 27.4]) {
    const baffle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.68, widthZ - 0.1), sharedMats.darkIronMat);
    baffle.position.set(bx, H - 0.34, midZ);
    baffle.rotation.z = 0.14;
    root.add(baffle);
  }

  // Matte painted Soviet machinery steel (eliminates harsh glare on the upper target rail, housings & trim)
  const paintedRailMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x353937,
      roughness: 0.88,
      metalness: 0.22,
      envMapIntensity: 0.32,
    }),
  );

  // ================= 2. LIGHTING =================
  const bayLightX = [14.2, 19.5, 24.5, 29.4];
  bayLightX.forEach((lx, i) => {
    const emMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf4eee0,
        emissive: i === 0 ? 0xffd29a : 0xddeef5,
        emissiveIntensity: i === 0 ? 1.15 : 0.95,
        roughness: 0.35,
      }),
    );
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 2.2), paintedRailMat);
    housing.position.set(lx, H - 0.14, midZ);
    root.add(housing);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 2.05), emMat);
    tube.position.set(lx, H - 0.2, midZ);
    root.add(tube);

    const base = i === 3 ? 7.5 : 5.2;
    const pt = new THREE.PointLight(i === 0 ? 0xffd8a8 : 0xe4eff5, base, 14, 1.8);
    pt.position.set(lx, H - 0.38, midZ);
    root.add(pt);
    rangeLights.push({ light: pt, emissiveMat: emMat, base });
  });

  // ================= 3. FIRING BOOTH, COUNTERS & WEAPON RACK =================
  // Shooting bench shelf at firing line (2 lanes separated cleanly)
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.07, 4.9), sharedMats.benchWoodMat);
  benchTop.position.set(firingLineX - 0.35, 0.96, midZ);
  benchTop.castShadow = true;
  benchTop.receiveShadow = true;
  root.add(benchTop);
  physics.addStaticBox('range_bench_top', firingLineX - 0.35, midZ, 0.72, 4.9, 1.0, 0.5);

  const footPlateGeo = track(new THREE.BoxGeometry(0.14, 0.024, 0.14));
  for (const dz of [-8.0, -6.5, -5.0, -3.55]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.94, 0.06), sharedMats.darkIronMat);
    leg.position.set(firingLineX - 0.35, 0.47, dz);
    leg.castShadow = true;
    root.add(leg);
    const foot = new THREE.Mesh(footPlateGeo, sharedMats.darkIronMat);
    foot.position.set(firingLineX - 0.35, 0.012, dz);
    root.add(foot);
    grounding.addSquareShadow(root, firingLineX - 0.35, dz, 0.34, 0.34, 0.62, 0);
  }
  // Soft elongated shadow pooling under the shooting bench
  grounding.addSquareShadow(root, firingLineX - 0.35, midZ, 1.05, 5.15, 0.44, 0);

  // Acoustic firing lane dividers above bench
  for (const dz of [-6.75, -4.95]) {
    const divPanel = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.38, 0.07), sharedMats.oliveMat);
    divPanel.position.set(firingLineX - 0.25, 1.66, dz);
    divPanel.castShadow = true;
    root.add(divPanel);
    shootables.push(divPanel);
  }

  // Display weapons resting on the firing bench (visual touch + interactable proxy)
  const dispAk = buildRangeAkDisplay(sharedMats.gunmetalMat, sharedMats.benchWoodMat, sharedMats.bakeliteMat);
  dispAk.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  dispAk.position.set(firingLineX - 0.36, 1.02, -4.15);
  root.add(dispAk);

  const ammoCrateProp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.24), sharedMats.oliveMat);
  ammoCrateProp.position.set(firingLineX - 0.38, 1.09, -7.75);
  root.add(ammoCrateProp);

  // Range control box mounted on North wall beside firing line (cycle 5/10/15m & reset targets)
  const ctrlBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.46, 0.14), paintedRailMat);
  ctrlBox.position.set(firingLineX - 0.2, 1.48, zMin + 0.1);
  root.add(ctrlBox);
  const btnDistMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc89d54, emissive: 0xc89d54, emissiveIntensity: 0.9 }),
  );
  const btnDist = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 14), btnDistMat);
  btnDist.rotation.x = Math.PI / 2;
  btnDist.position.set(firingLineX - 0.27, 1.56, zMin + 0.18);
  root.add(btnDist);
  const btnResetMat = track(
    new THREE.MeshStandardMaterial({ color: 0x8fc77f, emissive: 0x62a854, emissiveIntensity: 0.8 }),
  );
  const btnReset = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 14), btnResetMat);
  btnReset.rotation.x = Math.PI / 2;
  btnReset.position.set(firingLineX - 0.13, 1.56, zMin + 0.18);
  root.add(btnReset);

  const distProxy = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.65, 0.55),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  distProxy.position.set(firingLineX - 0.2, 1.5, zMin + 0.22);
  distProxy.userData = { interactKind: 'range_control', action: 'cycle_dist' };
  interactables.push(distProxy);
  root.add(distProxy);

  const resetProxy = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.5, 0.95),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  resetProxy.position.set(firingLineX - 0.36, 1.15, -7.75);
  resetProxy.userData = { interactKind: 'range_control', action: 'reset_targets' };
  interactables.push(resetProxy);
  root.add(resetProxy);

  // ================= 4. DYNAMIC LED SCOREBOARD =================
  const scoreCanvas = document.createElement('canvas');
  scoreCanvas.width = 512;
  scoreCanvas.height = 160;
  const scoreCtx = scoreCanvas.getContext('2d')!;
  const scoreTex = track(new THREE.CanvasTexture(scoreCanvas));
  scoreTex.colorSpace = THREE.SRGBColorSpace;
  const scoreBoardMat = track(
    new THREE.MeshStandardMaterial({
      map: scoreTex,
      emissiveMap: scoreTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.85,
      roughness: 0.35,
    }),
  );
  const scoreboard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 2.35), scoreBoardMat);
  scoreboard.position.set(firingLineX + 1.8, 3.05, midZ);
  root.add(scoreboard);

  const scoreboardUpdate = (stats: RangeHudStats) => {
    scoreCtx.fillStyle = '#0d100e';
    scoreCtx.fillRect(0, 0, 512, 160);
    scoreCtx.strokeStyle = '#3f453b';
    scoreCtx.lineWidth = 8;
    scoreCtx.strokeRect(4, 4, 504, 152);
    scoreCtx.fillStyle = '#c89d54';
    scoreCtx.font = 'bold 26px monospace';
    scoreCtx.textAlign = 'left';
    scoreCtx.fillText(`TÁV: ${stats.targetDistance} m`, 26, 46);
    scoreCtx.textAlign = 'right';
    const acc = stats.shots > 0 ? Math.round((stats.hits / stats.shots) * 100) : 0;
    scoreCtx.fillText(`PONTOS: ${acc}%`, 486, 46);

    scoreCtx.fillStyle = '#e8dec8';
    scoreCtx.font = 'bold 54px monospace';
    scoreCtx.textAlign = 'left';
    scoreCtx.fillText(`TAL: ${stats.hits}`, 26, 122);
    scoreCtx.fillStyle = '#92d180';
    scoreCtx.textAlign = 'right';
    scoreCtx.fillText(`${stats.score} PT`, 486, 122);
    scoreTex.needsUpdate = true;
  };
  scoreboardUpdate({
    inRange: false,
    hits: 0,
    shots: 0,
    score: 0,
    targetDistance: 10,
    lastHitLabel: null,
  });

  // ================= 5. BACKSTOP BULLET TRAP (TIRES + SANDBAGS + ARMOR PLATE) =================
  // Sloped steel bullet trap
  const trapPlate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, widthZ - 0.1), sharedMats.rustSteelMat);
  trapPlate.position.set(xEnd - 0.48, 1.85, midZ);
  trapPlate.rotation.z = -0.22;
  trapPlate.castShadow = true;
  trapPlate.receiveShadow = true;
  root.add(trapPlate);
  shootables.push(trapPlate);

  // Stacked old Lada tires across the backstop berm
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.12, 8, 18), sharedMats.rubberDarkMat);
      tire.rotation.y = Math.PI / 2;
      tire.position.set(xEnd - 0.85, 0.44 + row * 0.68, zMin + 0.72 + col * 1.04);
      root.add(tire);
      shootables.push(tire);
    }
  }
  physics.addStaticBox('range_berm_stop', xEnd - 0.7, midZ, 1.1, widthZ, 3.4, 1.7);

  // Sandbag barrier row along bottom of backstop
  const sandbagMat = track(new THREE.MeshStandardMaterial({ color: 0x7b7157, roughness: 0.96 }));
  for (let i = 0; i < 8; i++) {
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.62), sandbagMat);
    bag.position.set(xEnd - 1.25, 0.12, zMin + 0.45 + i * 0.68);
    root.add(bag);
    shootables.push(bag);
  }
  // Continuous seam contact shadow in front of sandbag berm
  grounding.addSquareShadow(root, xEnd - 1.25, midZ, 1.1, widthZ - 0.1, 0.62, 0);

  // ================= 6. TARGETS =================
  // --- A) Motorized Overhead Rail Paper Silhouette Target (Lane 1: North, movable 5/10/15m) ---
  const lane1Z = -7.55;
  const railBeam = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.06, 0.08), paintedRailMat);
  railBeam.position.set(22.4, 3.05, lane1Z);
  railBeam.castShadow = true;
  railBeam.receiveShadow = true;
  root.add(railBeam);

  let currentDistance: 5 | 10 | 15 = 10;
  let railTargetX = distToX(currentDistance);
  const paperTrolley = new THREE.Group();
  paperTrolley.position.set(railTargetX, 0, lane1Z);
  root.add(paperTrolley);

  const trolleyBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.22), sharedMats.darkIronMat);
  trolleyBox.position.y = 2.98;
  paperTrolley.add(trolleyBox);
  const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.05, 8), paintedRailMat);
  hanger.position.y = 2.42;
  paperTrolley.add(hanger);

  const targetBacking = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.18, 0.86), sharedMats.crateMat);
  targetBacking.position.y = 1.48;
  paperTrolley.add(targetBacking);

  const paperMat = track(
    new THREE.MeshStandardMaterial({
      map: tex.paperTargetMap,
      roughness: 0.92,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  const paperPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 1.14), paperMat);
  paperPlane.rotation.y = -Math.PI / 2;
  paperPlane.position.set(-0.022, 1.48, 0);
  paperTrolley.add(paperPlane);

  // Bullet holes stamped directly on paper target move WITH the trolley!
  const paperBulletLayer = new THREE.Group();
  paperTrolley.add(paperBulletLayer);

  const paperMeta: RangeTargetMeta = {
    kind: 'paper',
    id: 'paper_lane1',
    label: 'Papír sziluett',
    mesh: paperPlane,
    paperPlane,
  };
  targetMetaByMesh.set(paperPlane, paperMeta);
  shootables.push(paperPlane);
  allTargets.push(paperMeta);

  // --- B) Steel Reactive Popper Plates (Lane 2: Center, 10m rack) ---
  const popperRackX = distToX(10) - 0.6;
  const popperBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 2.35), sharedMats.darkIronMat);
  popperBar.position.set(popperRackX, 0.36, -5.85);
  popperBar.castShadow = true;
  root.add(popperBar);
  grounding.addSquareShadow(root, popperRackX, -5.85, 0.56, 2.75, 0.66, 0);
  physics.addStaticBox('range_popper_rack', popperRackX, -5.85, 0.25, 2.4, 0.76, 0.38);

  const popperZ = [-6.65, -6.12, -5.58, -5.05];
  const popperMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe3dfd2, roughness: 0.42, metalness: 0.68 }),
  );
  popperZ.forEach((pz, idx) => {
    const pivot = new THREE.Group();
    pivot.position.set(popperRackX, 0.72, pz);
    root.add(pivot);

    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.14), popperMat);
    neck.position.set(0, 0.12, 0);
    pivot.add(neck);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.035, 16), popperMat);
    plate.rotation.z = Math.PI / 2;
    plate.position.set(0, 0.36, 0);
    pivot.add(plate);
    const centerDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.06, 12),
      sharedMats.redValveMat,
    );
    centerDot.rotation.y = -Math.PI / 2;
    centerDot.position.set(-0.02, 0.36, 0);
    pivot.add(centerDot);

    const meta: RangeTargetMeta = {
      kind: 'popper',
      id: `popper_${idx}`,
      label: `Acél bukócél #${idx + 1}`,
      mesh: plate,
      pivot,
      down: false,
      angle: 0,
      targetAngle: 0,
      respawnAt: 0,
    };
    targetMetaByMesh.set(plate, meta);
    targetMetaByMesh.set(neck, meta);
    shootables.push(plate, neck);
    allTargets.push(meta);
  });

  // --- C) Heavy Hanging Steel Gong (Lane 3: South, 15m) ---
  const gongX = distToX(15) - 0.8;
  const gongZ = -4.15;
  const gongFrameTop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 1.35), sharedMats.darkIronMat);
  gongFrameTop.position.set(gongX, 2.25, gongZ);
  root.add(gongFrameTop);
  for (const dz of [-0.62, 0.62]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.25, 0.1), sharedMats.darkIronMat);
    leg.position.set(gongX, 1.125, gongZ + dz);
    leg.castShadow = true;
    root.add(leg);
    const foot = new THREE.Mesh(footPlateGeo, sharedMats.darkIronMat);
    foot.position.set(gongX, 0.012, gongZ + dz);
    root.add(foot);
    grounding.addSquareShadow(root, gongX, gongZ + dz, 0.42, 0.42, 0.64, 0);
  }
  const gongPivot = new THREE.Group();
  gongPivot.position.set(gongX, 2.2, gongZ);
  root.add(gongPivot);
  for (const dz of [-0.2, 0.2]) {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.72, 6), sharedMats.chromeMat);
    chain.position.set(0, -0.36, dz);
    gongPivot.add(chain);
  }
  const gongDiscMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc89d54, roughness: 0.34, metalness: 0.84 }),
  );
  const gongDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 22), gongDiscMat);
  gongDisc.rotation.z = Math.PI / 2;
  gongDisc.position.set(0, -0.92, 0);
  gongPivot.add(gongDisc);

  const gongMeta: RangeTargetMeta = {
    kind: 'gong',
    id: 'gong_15m',
    label: 'Acél gong (15m)',
    mesh: gongDisc,
    pivot: gongPivot,
    swingAngle: 0,
    swingVel: 0,
  };
  targetMetaByMesh.set(gongDisc, gongMeta);
  shootables.push(gongDisc);
  allTargets.push(gongMeta);

  // ================= 7. UPGRADEABLE LEVEL VISUALS =================
  // Lv 2: Acoustic foam wall panels along firing bay sides
  const foamMat = track(new THREE.MeshStandardMaterial({ color: 0x2a2d2b, roughness: 0.96, metalness: 0.02 }));
  for (let i = 0; i < 6; i++) {
    for (const wz of [zMin + 0.06, zMax - 0.06]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.45, 0.08), foamMat);
      panel.position.set(16.0 + i * 2.5, 1.35, wz);
      levelGroups[1].add(panel);
    }
  }
  // Lv 3: Overhead steel armor side-plates & tactical amber range warning beacon
  for (const wz of [zMin + 0.14, zMax - 0.14]) {
    const steelTrim = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.28, 0.06), paintedRailMat);
    steelTrim.position.set(22.0, 2.5, wz);
    levelGroups[2].add(steelTrim);
  }
  const hazardTrim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, widthZ), sharedMats.hazardMat);
  hazardTrim.position.set(12.2, 2.75, midZ);
  levelGroups[2].add(hazardTrim);

  // ================= 8. HIT & ANIMATION LOGIC =================
  const paperHoleMat = track(new THREE.MeshBasicMaterial({ color: 0x111110, side: THREE.DoubleSide }));
  const paperHoleGeo = track(new THREE.CircleGeometry(0.017, 8));

  const setDistance = (dist: 5 | 10 | 15) => {
    currentDistance = dist;
    railTargetX = distToX(dist);
  };

  const resetTargets = () => {
    while (paperBulletLayer.children.length > 0) {
      paperBulletLayer.remove(paperBulletLayer.children[0]);
    }
    for (const t of allTargets) {
      if (t.kind === 'popper') {
        t.down = false;
        t.targetAngle = 0;
        t.respawnAt = 0;
      } else if (t.kind === 'gong') {
        t.swingVel = 0;
      }
    }
  };

  const registerHit = (
    meta: RangeTargetMeta,
    worldPoint: THREE.Vector3,
    _unused?: number,
    nowSec = performance.now() / 1000,
  ): { label: string; points: number; isMetal: boolean; isGong: boolean } => {
    if (meta.kind === 'paper') {
      // Stamp hole directly into local trolley space so it rides smoothly when rail moves
      const localPt = paperTrolley.worldToLocal(worldPoint.clone());
      const hole = new THREE.Mesh(paperHoleGeo, paperHoleMat);
      hole.rotation.y = -Math.PI / 2;
      hole.position.set(-0.026, localPt.y, localPt.z);
      paperBulletLayer.add(hole);
      if (paperBulletLayer.children.length > 50) {
        paperBulletLayer.remove(paperBulletLayer.children[0]);
      }

      // Compute exact score based on distance from bullseye center (local y = 1.48, z = 0)
      const dy = localPt.y - 1.48;
      const dz = localPt.z;
      const headDy = localPt.y - 1.82;
      const rChest = Math.hypot(dy, dz);
      const rHead = Math.hypot(headDy, dz);
      let pts = 5;
      let lbl = 'Találat (sziluett)';
      if (rHead < 0.13) {
        pts = 10;
        lbl = 'Fejlövés (+10)';
      } else if (rChest < 0.08) {
        pts = 10;
        lbl = 'Közép 10-es (+10)';
      } else if (rChest < 0.16) {
        pts = 9;
        lbl = '9-es gyűrű (+9)';
      } else if (rChest < 0.24) {
        pts = 8;
        lbl = '8-as gyűrű (+8)';
      } else if (rChest < 0.34) {
        pts = 7;
        lbl = '7-es gyűrű (+7)';
      }
      return { label: lbl, points: pts, isMetal: false, isGong: false };
    }

    if (meta.kind === 'popper') {
      if (!meta.down) {
        meta.down = true;
        meta.targetAngle = -Math.PI * 0.48; // falls backward along +X
        meta.respawnAt = nowSec + 3.2;
        return { label: `${meta.label} ledöntve (+15)`, points: 15, isMetal: true, isGong: false };
      }
      return { label: `${meta.label} (találat)`, points: 5, isMetal: true, isGong: false };
    }

    // Heavy 15m steel gong
    meta.swingVel = (meta.swingVel ?? 0) + 4.8;
    return { label: 'Acél gong találat (+25)', points: 25, isMetal: true, isGong: true };
  };

  const update = (dt: number, nowSec: number, genLevel: number, rangeLevel: number) => {
    // Smooth motorized trolley slide along overhead rail
    if (Math.abs(paperTrolley.position.x - railTargetX) > 0.005) {
      paperTrolley.position.x = THREE.MathUtils.damp(paperTrolley.position.x, railTargetX, 3.8, dt);
    }

    // Poppers spring back up after 3.2s
    for (const t of allTargets) {
      if (t.kind === 'popper' && t.pivot) {
        if (t.down && t.respawnAt && nowSec >= t.respawnAt) {
          t.down = false;
          t.targetAngle = 0;
        }
        t.angle = THREE.MathUtils.damp(t.angle ?? 0, t.targetAngle ?? 0, 10, dt);
        t.pivot.rotation.z = t.angle;
      } else if (t.kind === 'gong' && t.pivot) {
        // Pendulum spring-damper physics
        const ang = t.swingAngle ?? 0;
        let vel = t.swingVel ?? 0;
        vel += (-18.0 * ang - 1.9 * vel) * dt;
        const nextAng = ang + vel * dt;
        t.swingAngle = Math.max(-0.95, Math.min(0.95, nextAng));
        t.swingVel = vel;
        t.pivot.rotation.z = t.swingAngle;
      }
    }

    // Scale bay light brightness with generator & range upgrades
    const mult = (genLevel === 1 ? 0.8 : genLevel === 2 ? 1.08 : 1.32) * (rangeLevel >= 2 ? 1.18 : 0.96);
    for (const rl of rangeLights) {
      rl.light.intensity = rl.base * mult;
      rl.emissiveMat.emissiveIntensity = 1.0 * mult;
    }
  };

  const isInsideRange = (pos: THREE.Vector3): boolean => pos.x > 11.4 && pos.z >= zMin - 0.1 && pos.z <= zMax + 0.1;

  return {
    root,
    interactables,
    shootables,
    targetMetaByMesh,
    paperTrolley,
    paperBulletLayer,
    rangeLights,
    levelGroups,
    focusPoint: new THREE.Vector3(firingLineX - 0.8, 1.4, midZ),
    scoreboardUpdate,
    setDistance,
    getDistance: () => currentDistance,
    registerHit,
    resetTargets,
    setDaylight(skyColor, emissiveIntensity, sunDir, spotScale = 1.0) {
      rangeWindowGlassMat.color.copy(skyColor);
      rangeWindowGlassMat.emissive.copy(skyColor);
      rangeWindowGlassMat.emissiveIntensity = Math.min(0.22, emissiveIntensity * 0.12);
      const northFacing = sunDir ? THREE.MathUtils.clamp(-sunDir.z, 0, 1) : 0.0;
      for (const wb of rangeWinBounces) {
        wb.color.copy(skyColor);
        wb.intensity = 0.28 * Math.max(0.12, spotScale) * (0.5 + 0.55 * northFacing);
      }
    },
    update,
    isInsideRange,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
