import * as THREE from 'three';
import { createModernArchMaterial } from './modernArchMat';
import { BunkerPhysics } from './physics';
import { TimeOfDayState } from './timeOfDay';
import { TrackFn } from './unrecordProps';

export interface UnrecordRoom3Handle {
  updateDaylight: (tod: TimeOfDayState, timeSec: number, lampPower: number) => void;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSignTexture(top: string, sub: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 56px sans-serif';
  ctx.fillText(top, 256, 62);
  ctx.font = 'bold 26px monospace';
  ctx.fillText(sub, 256, 118);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBulletinBoardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(4411);
  ctx.fillStyle = '#73573c';
  ctx.fillRect(0, 0, 512, 320);
  ctx.strokeStyle = '#33291e';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 306);
  // Pinned faded notices / blueprints
  for (let i = 0; i < 9; i++) {
    ctx.save();
    const px = 42 + rng() * 360;
    const py = 36 + rng() * 190;
    ctx.translate(px, py);
    ctx.rotate((rng() - 0.5) * 0.18);
    const pw = 64 + rng() * 64;
    const ph = 54 + rng() * 58;
    ctx.fillStyle = i % 3 === 0 ? '#a8b8bc' : '#dfd8c3';
    ctx.fillRect(0, 0, pw, ph);
    ctx.fillStyle = '#3e3d38';
    for (let l = 12; l < ph - 10; l += 9) {
      ctx.fillRect(8, l, pw - 16 - rng() * 14, 3);
    }
    ctx.fillStyle = i % 2 === 0 ? '#b23b32' : '#d2a137';
    ctx.beginPath();
    ctx.arc(pw * 0.5, 6, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeServerFrontTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(5505);
  ctx.fillStyle = '#222628';
  ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = '#3d4245';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 504);

  for (let y = 20; y < 486; y += 44) {
    ctx.fillStyle = rng() < 0.2 ? '#2c3133' : '#181b1c';
    ctx.fillRect(16, y, 224, 34);
    ctx.strokeStyle = '#404649';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, y, 224, 34);
    // Vent slots
    ctx.fillStyle = '#0d0f10';
    for (let vx = 26; vx < 156; vx += 14) {
      ctx.fillRect(vx, y + 8, 8, 18);
    }
    // Small LED indicators
    for (let lx = 178; lx < 228; lx += 14) {
      ctx.fillStyle = rng() < 0.45 ? '#4fd17b' : rng() < 0.5 ? '#d99e3a' : '#b83c33';
      ctx.fillRect(lx, y + 13, 6, 6);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Room 3 of the Unrecord co-op map:
 * Office Corridor, Abandoned Office Bay & Soviet Dispatch/Server Room,
 * seamlessly connected north from Room 2's upper East gallery doorway (x = 4.75, y = 4.2, z = -17.6).
 * All windows, bounce lights, lamps, CRTs, and server racks follow the unified Hideout TimeOfDayState.
 */
export function buildUnrecordRoom3(
  parent: THREE.Group,
  physics: BunkerPhysics,
  shootableWalls: THREE.Object3D[],
  interactables: THREE.Object3D[],
  track: TrackFn,
  concreteMat: THREE.Material,
  darkConcreteMat: THREE.Material,
): UnrecordRoom3Handle {
  const group = new THREE.Group();
  group.name = 'UnrecordRoom3Office';
  parent.add(group);

  const FLOOR_Y = 4.2; // Exact match to Room 2 upper gallery TOP_Y
  const CEIL_Y = 7.4; // Matches Room 2 ceiling height (3.2m ceiling)
  const WALL_H = CEIL_Y - FLOOR_Y;
  const WALL_CY = (FLOOR_Y + CEIL_Y) * 0.5;
  const MIN_Z = -31.0;
  const MAX_Z = -17.6;
  const DEPTH = MAX_Z - MIN_Z; // 13.4
  const MID_Z = (MIN_Z + MAX_Z) * 0.5; // -24.3

  // Materials — real PBR maps from /public/textures/modernarch/
  const wallCorrMat = createModernArchMaterial('factory_dado', track, { repeatX: 3.2, repeatY: 1, normalScale: 1.0 });
  const wallOfficeMat = createModernArchMaterial('factory_office_wood', track, { repeatX: 3.2, repeatY: 1, normalScale: 0.95 });
  const wallServerMat = createModernArchMaterial('bunker_wall', track, { repeatX: 3, repeatY: 1, normalScale: 1.05 });
  const floorMat = createModernArchMaterial('med_tile', track, { repeatX: 5, repeatY: 5, normalScale: 0.85 });
  const ceilMat = createModernArchMaterial('ceiling_concrete', track, { repeatX: 4, repeatY: 4, normalScale: 0.85 });
  const steelMat = createModernArchMaterial('galvanized_steel', track, { repeatX: 2, repeatY: 2, metalness: 0.68, normalScale: 0.75 });
  const cabMat = createModernArchMaterial('olive_steel', track, { repeatX: 1, repeatY: 1, metalness: 0.48, normalScale: 0.85 });
  const rustSteelMat = createModernArchMaterial('rusted_metal', track, { repeatX: 2, repeatY: 2, metalness: 0.46, normalScale: 1.0 });
  const deskTopMat = createModernArchMaterial('workbench_wood', track, { repeatX: 1, repeatY: 1, normalScale: 0.9 });
  const paperMat = track(new THREE.MeshStandardMaterial({ color: 0xc9c3b2, roughness: 0.95 }));
  const crateMat = createModernArchMaterial('crate_wood', track, { repeatX: 1, repeatY: 1, normalScale: 0.95 });
  const redCabMat = createModernArchMaterial('factory_corr_red', track, { color: 0xbd4c40, repeatX: 1, repeatY: 1, metalness: 0.25, normalScale: 0.7 });

  // Lightly dusty translucent glass matching the Pince-94 window rule (shows real 3D sky & exterior!)
  const windowGlassMat = track(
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

  const tubeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xedf4ee,
      emissive: 0xd3e4d8,
      emissiveIntensity: 1.5,
      roughness: 0.22,
    }),
  );

  const crtScreenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1b2e24,
      emissive: 0x3fb86e,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    }),
  );

  const serverTex = track(makeServerFrontTexture());
  const serverFrontMat = track(
    new THREE.MeshStandardMaterial({
      map: serverTex,
      emissiveMap: serverTex,
      emissive: 0x54a875,
      emissiveIntensity: 0.65,
      roughness: 0.46,
      metalness: 0.45,
    }),
  );

  const room4SignMat = track(
    new THREE.MeshStandardMaterial({
      map: track(makeSignTexture('4. SZOBA →', 'TETŐTERASZ · VISSZA A PINCÉBE', '#1d4a31', '#e0f2e4')),
      emissive: 0x266c3e,
      emissiveIntensity: 0.78,
      roughness: 0.4,
    }),
  );

  const officeSignMat = track(
    new THREE.MeshStandardMaterial({
      map: track(makeSignTexture('ÜGYELET', 'B-301 / SZERVER', '#2d3948', '#dad7cc')),
      roughness: 0.62,
    }),
  );

  const addBox = (
    id: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    collide = true,
    shoot = true,
    rotY = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    if (rotY) m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    if (shoot) shootableWalls.push(m);
    if (collide) physics.addStaticBox(id, x, z, w, d, h, y, rotY);
    return m;
  };

  // --- 1. Main Shell: Floor, Drop Ceiling & Concrete Edge Trims (zero coplanar overlaps!) ---
  addBox('r3_floor', 13.4, 0.24, DEPTH - 0.18, 0, FLOOR_Y - 0.12, -24.39, floorMat, true, true); // z ∈ [-31.0, -17.78] flush to r2_wn_base
  addBox('r3_threshold', 1.72, 0.016, 0.42, 4.75, FLOOR_Y + 0.008, -17.6, steelMat, false, false);
  addBox('r3_ceil', 13.6, 0.28, DEPTH + 0.2, 0, CEIL_Y + 0.14, -24.4, ceilMat, false, false); // z ∈ [-31.2, -17.6] flush to r2_ceil

  // Exposed structural beams running East-West (skip z = -24.8 where sub-partition wall already sits!)
  for (const bz of [-20.8, -28.4]) {
    addBox(`r3_beam_${bz}`, 12.6, 0.22, 0.26, 0, CEIL_Y - 0.11, bz, darkConcreteMat, false, false);
  }

  // West exterior wall (trimmed z ∈ [-30.82, -17.78] so zero corner z-fighting)
  addBox('r3_ww', 0.36, WALL_H, DEPTH - 0.36, -6.5, WALL_CY, MID_Z, wallOfficeMat);

  // North exterior wall (z = -31.0) with high clerestory window over Server Room (x ∈ [-2.9, -0.5])
  addBox('r3_wn_low', 13.4, 1.85, 0.36, 0, FLOOR_Y + 0.925, MIN_Z, wallServerMat);
  addBox('r3_wn_top', 13.4, 0.55, 0.36, 0, CEIL_Y - 0.275, MIN_Z, wallServerMat);
  addBox('r3_wn_p1', 3.8, 0.8, 0.36, -4.8, FLOOR_Y + 2.25, MIN_Z, wallServerMat); // [-6.7, -2.9]
  addBox('r3_wn_p2', 7.2, 0.8, 0.36, 3.1, FLOOR_Y + 2.25, MIN_Z, wallServerMat); // [-0.5, 6.7]
  // Helper matching Pince-94 cellar windows: recessed concrete reveal, casement frame, translucent glass & rusted security bars
  const addRealWindow = (w: number, h: number, x: number, y: number, z: number, rotY: number) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;

    const revealD = 0.42;
    const jambL = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, h + 0.06, revealD)), darkConcreteMat);
    jambL.position.set(-w * 0.5 - 0.015, 0, 0);
    jambL.castShadow = true;
    const jambR = jambL.clone();
    jambR.position.x = w * 0.5 + 0.015;
    const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.14, 0.06, revealD)), darkConcreteMat);
    lintel.position.set(0, h * 0.5 + 0.015, 0);
    lintel.castShadow = true;
    const sill = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.22, 0.075, revealD + 0.16)), concreteMat);
    sill.position.set(0, -h * 0.5 - 0.015, 0);
    sill.castShadow = true;
    sill.receiveShadow = true;
    wg.add(jambL, jambR, lintel, sill);

    const frameTop = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.02, 0.07, 0.09)), steelMat);
    frameTop.position.set(0, h * 0.5 - 0.02, 0);
    frameTop.castShadow = true;
    const frameBot = frameTop.clone();
    frameBot.position.y = -h * 0.5 + 0.02;
    const frameL = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, h + 0.02, 0.09)), steelMat);
    frameL.position.set(-w * 0.5 + 0.02, 0, 0);
    frameL.castShadow = true;
    const frameR = frameL.clone();
    frameR.position.x = w * 0.5 - 0.02;
    const mullion = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, h, 0.085)), steelMat);
    mullion.castShadow = true;
    const sash = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.036, 0.065)), steelMat);
    sash.position.set(0, h * 0.16, 0);
    sash.castShadow = true;
    wg.add(frameTop, frameBot, frameL, frameR, mullion, sash);

    const pane = new THREE.Mesh(track(new THREE.PlaneGeometry(w - 0.04, h - 0.04)), windowGlassMat);
    pane.renderOrder = 2;
    wg.add(pane);

    const barCount = Math.max(4, Math.round(w / 0.34));
    for (let i = 1; i < barCount; i++) {
      const bx = -w * 0.5 + (i / barCount) * w;
      const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.015, h + 0.04, 8)), rustSteelMat);
      bar.position.set(bx, 0, -0.14);
      bar.castShadow = true;
      wg.add(bar);
    }
    const crossBar = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.028, 0.024)), rustSteelMat);
    crossBar.position.set(0, 0.04, -0.135);
    crossBar.castShadow = true;
    wg.add(crossBar);

    group.add(wg);
  };

  addRealWindow(2.4, 0.82, -1.7, FLOOR_Y + 2.25, MIN_Z, 0);

  // East exterior wall (x = 6.5, trimmed z ∈ [-30.82, -17.78]) with 2 tall industrial windows
  addBox('r3_we_low', 0.36, 1.15, DEPTH - 0.36, 6.5, FLOOR_Y + 0.575, MID_Z, wallCorrMat);
  addBox('r3_we_top', 0.36, 0.65, DEPTH - 0.36, 6.5, CEIL_Y - 0.325, MID_Z, wallCorrMat);
  addBox('r3_we_p1', 0.36, 1.4, 2.72, 6.5, FLOOR_Y + 1.85, -19.14, wallCorrMat); // [-20.5, -17.78]
  addBox('r3_we_p2', 0.36, 1.4, 3.3, 6.5, FLOOR_Y + 1.85, -24.35, wallCorrMat); // [-26.0, -22.7]
  addBox('r3_we_p3', 0.36, 1.4, 2.62, 6.5, FLOOR_Y + 1.85, -29.51, wallCorrMat); // [-30.82, -28.2]
  for (const wz of [-21.6, -27.1]) {
    addRealWindow(2.22, 1.42, 6.5, FLOOR_Y + 1.85, wz, -Math.PI / 2);
  }

  // Note: South wall (z = -17.6) is shared with Room 2's North wall (carved open at x ∈ [3.95, 5.55], y ∈ [4.2, 6.55]).
  // Frame the doorway nicely on the Room 3 side + ajar steel door swung into the corridor!
  addBox('r3_entry_l', 0.12, 2.36, 0.4, 3.92, FLOOR_Y + 1.18, MAX_Z - 0.08, steelMat, false);
  addBox('r3_entry_r', 0.12, 2.36, 0.4, 5.58, FLOOR_Y + 1.18, MAX_Z - 0.08, steelMat, false);
  addBox('r3_entry_t', 1.78, 0.14, 0.4, 4.75, FLOOR_Y + 2.42, MAX_Z - 0.08, steelMat, false);
  // Ajar steel door leaf swung inward (North into Room 3) against the East side of the doorway
  const entryDoorPivot = new THREE.Group();
  entryDoorPivot.position.set(5.52, FLOOR_Y, MAX_Z - 0.2);
  entryDoorPivot.rotation.y = -1.28;
  const entryLeaf = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 2.3, 0.07)), rustSteelMat);
  entryLeaf.position.set(-0.74, 1.15, 0);
  entryLeaf.castShadow = true;
  entryDoorPivot.add(entryLeaf);
  group.add(entryDoorPivot);

  // --- 2. Interior Partition Wall (East Corridor x = 3.1 vs West Office/Server Rooms) ---
  // Doorway South: z ∈ [-21.9, -20.3] | Broken Observation Window: z ∈ [-24.8, -23.0] | Doorway North: z ∈ [-27.8, -26.2]
  addBox('r3_part_1', 0.24, WALL_H, 2.7, 3.1, WALL_CY, -18.95, wallCorrMat); // [-20.3, -17.6]
  addBox('r3_part_d1t', 0.24, 0.85, 1.6, 3.1, CEIL_Y - 0.425, -21.1, wallCorrMat); // lintel over South door
  addBox('r3_part_2', 0.24, WALL_H, 1.1, 3.1, WALL_CY, -22.45, wallCorrMat); // [-23.0, -21.9]
  // Broken observation window frame & knee wall (shoot-through / peek sightline!)
  addBox('r3_part_wl', 0.24, 1.05, 1.8, 3.1, FLOOR_Y + 0.525, -23.9, wallCorrMat);
  addBox('r3_part_wt', 0.24, 0.85, 1.8, 3.1, CEIL_Y - 0.425, -23.9, wallCorrMat);
  addBox('r3_part_ws', 0.32, 0.08, 1.86, 3.1, FLOOR_Y + 1.05, -23.9, steelMat, false);
  // Jagged broken glass shards in window frame corners
  const shardMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xaec4cc,
      transparent: true,
      opacity: 0.42,
      roughness: 0.15,
      side: THREE.DoubleSide,
    }),
  );
  const shard1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.42, 0.34)), shardMat);
  shard1.position.set(3.1, FLOOR_Y + 1.26, -24.62);
  shard1.rotation.x = 0.22;
  group.add(shard1);
  const shard2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.34, 0.28)), shardMat);
  shard2.position.set(3.1, FLOOR_Y + 2.15, -23.16);
  shard2.rotation.x = -0.35;
  group.add(shard2);

  addBox('r3_part_3', 0.24, WALL_H, 1.4, 3.1, WALL_CY, -25.5, wallCorrMat); // [-26.2, -24.8]
  addBox('r3_part_d2t', 0.24, 0.85, 1.6, 3.1, CEIL_Y - 0.425, -27.0, wallCorrMat); // lintel over North door
  addBox('r3_part_4', 0.24, WALL_H, 3.2, 3.1, WALL_CY, -29.4, wallCorrMat); // [-31.0, -27.8]

  // Doorway plaque sign beside South office entry
  const plaque = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.24, 0.72)), officeSignMat);
  plaque.position.set(3.25, FLOOR_Y + 1.68, -19.8);
  group.add(plaque);

  // --- 3. East-West Sub-Partition (Office vs Server/Dispatch Room at z = -24.8) ---
  // Walk-through doorway x ∈ [-1.6, 0.1]
  addBox('r3_sub_w', 4.9, WALL_H, 0.22, -4.05, WALL_CY, -24.8, wallOfficeMat); // [-6.5, -1.6]
  addBox('r3_sub_e', 3.0, WALL_H, 0.22, 1.6, WALL_CY, -24.8, wallOfficeMat); // [0.1, 3.1]
  addBox('r3_sub_t', 1.7, 0.85, 0.22, -0.75, CEIL_Y - 0.425, -24.8, wallOfficeMat);

  // --- 4. Corridor Props (East Hallway x ∈ [3.1, 6.5]) ---
  // Filing cabinet & wooden crate cover staggered along East corridor
  addBox('r3_ccab_1', 0.56, 1.48, 0.72, 6.08, FLOOR_Y + 0.74, -19.2, cabMat);
  addBox('r3_ccrate_1', 0.92, 0.84, 0.88, 5.8, FLOOR_Y + 0.42, -23.6, crateMat, true, true, -0.18);
  addBox('r3_ccab_2', 0.56, 1.48, 0.72, 3.55, FLOOR_Y + 0.74, -29.0, cabMat);
  // Red fire extinguisher cabinet on corridor pillar
  addBox('r3_firecab', 0.22, 0.82, 0.62, 6.24, FLOOR_Y + 1.42, -25.1, redCabMat, false);
  // Cork bulletin board facing into corridor
  const bBoard = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.06, 1.15, 1.78)),
    track(new THREE.MeshStandardMaterial({ map: track(makeBulletinBoardTexture()), roughness: 0.9 })),
  );
  bBoard.position.set(3.26, FLOOR_Y + 1.56, -22.45);
  group.add(bBoard);

  // --- 5. South Office Bay Props (x ∈ [-6.5, 3.1], z ∈ [-24.8, -17.6]) ---
  const addOfficeDesk = (id: string, x: number, z: number, rotY = 0, withMonitor = true) => {
    const dg = new THREE.Group();
    dg.position.set(x, FLOOR_Y, z);
    dg.rotation.y = rotY;
    const top = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.06, 0.78)), deskTopMat);
    top.position.set(0, 0.76, 0);
    top.castShadow = true;
    top.receiveShadow = true;
    dg.add(top);
    const pedL = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.74, 0.7)), steelMat);
    pedL.position.set(-0.54, 0.37, 0);
    pedL.castShadow = true;
    dg.add(pedL);
    const legR = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.74, 0.68)), steelMat);
    legR.position.set(0.7, 0.37, 0);
    dg.add(legR);
    // Scattered papers on desktop
    const p1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.01, 0.32)), paperMat);
    p1.position.set(0.24, 0.795, 0.1);
    p1.rotation.y = 0.25;
    dg.add(p1);
    if (withMonitor) {
      const mBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.38, 0.38)), cabMat);
      mBody.position.set(-0.22, 0.98, -0.14);
      mBody.castShadow = true;
      dg.add(mBody);
      const screen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.32, 0.24)), crtScreenMat);
      screen.position.set(-0.22, 0.99, 0.055);
      dg.add(screen);
    }
    group.add(dg);
    physics.addStaticBox(id, x, z, 1.56, 0.78, 0.79, FLOOR_Y + 0.395, rotY);
  };

  addOfficeDesk('r3_desk_1', -4.4, -20.2, 0.06, true);
  addOfficeDesk('r3_desk_2', -1.8, -20.2, -0.05, true);
  addOfficeDesk('r3_desk_3', -4.2, -23.1, 0.22, false);

  // Overturned desk acting as central tactical CQB cover facing corridor window
  const tippedDesk = new THREE.Group();
  tippedDesk.position.set(0.55, FLOOR_Y, -22.2);
  tippedDesk.rotation.y = -0.52;
  const tTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.07, 0.78)), deskTopMat);
  tTop.position.set(0, 0.42, 0.18);
  tTop.rotation.x = 1.38;
  tTop.castShadow = true;
  tippedDesk.add(tTop);
  const tPed = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.7, 0.7)), steelMat);
  tPed.position.set(-0.5, 0.35, -0.2);
  tPed.castShadow = true;
  tippedDesk.add(tPed);
  group.add(tippedDesk);
  physics.addStaticBox('r3_desk_tip', 0.55, -22.2, 1.62, 0.85, 0.82, FLOOR_Y + 0.41, -0.52);

  // Tall office filing cabinets & archive shelving along West/South wall
  addBox('r3_ofcab_1', 0.62, 1.85, 0.96, -5.95, FLOOR_Y + 0.925, -18.8, cabMat);
  addBox('r3_ofcab_2', 0.62, 1.85, 0.96, -5.95, FLOOR_Y + 0.925, -20.0, cabMat);
  addBox('r3_ofbox_1', 0.56, 0.44, 0.48, -5.7, FLOOR_Y + 0.22, -23.8, crateMat, true, true, 0.28);
  addBox('r3_ofbox_2', 0.42, 0.36, 0.42, -5.6, FLOOR_Y + 0.62, -23.75, crateMat, false, true, -0.3);

  // Two office swivel chairs (one knocked askew)
  for (const [cx, cz, ry, tilt] of [
    [-4.4, -19.2, 0.4, 0],
    [-1.7, -19.3, -0.8, 0.45],
  ] as [number, number, number, number][]) {
    const ch = new THREE.Group();
    ch.position.set(cx, FLOOR_Y, cz);
    ch.rotation.y = ry;
    ch.rotation.z = tilt;
    const base = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.32, 0.1, 8)), steelMat);
    base.position.set(0, 0.05, 0);
    ch.add(base);
    const stem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 8)), steelMat);
    stem.position.set(0, 0.28, 0);
    ch.add(stem);
    const seat = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.08, 0.46)), rustSteelMat);
    seat.position.set(0, 0.5, 0);
    seat.castShadow = true;
    ch.add(seat);
    const back = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.46, 0.08)), rustSteelMat);
    back.position.set(0, 0.74, -0.2);
    ch.add(back);
    group.add(ch);
  }

  // --- 6. North Dispatch / Server Room Props (x ∈ [-6.5, 3.1], z ∈ [-31.0, -24.8]) ---
  // 3 Tall blinking Soviet-era relay / server racks
  const rackMats = [steelMat, steelMat, steelMat, steelMat, serverFrontMat, steelMat];
  for (const rx of [-5.2, -3.7, -2.2]) {
    const rack = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 2.24, 0.86)), rackMats);
    rack.position.set(rx, FLOOR_Y + 1.12, -29.85);
    rack.castShadow = true;
    rack.receiveShadow = true;
    group.add(rack);
    shootableWalls.push(rack);
    physics.addStaticBox(`r3_rack_${rx}`, rx, -29.85, 0.95, 0.86, 2.24, FLOOR_Y + 1.12);
  }

  // Overhead steel cable tray feeding server racks
  addBox('r3_ctray', 4.6, 0.1, 0.55, -3.6, CEIL_Y - 0.52, -29.85, steelMat, false, false);
  // Central low dispatch console table with two CRT monitors
  addBox('r3_console', 2.4, 0.96, 0.88, -3.4, FLOOR_Y + 0.48, -27.2, steelMat);
  addBox('r3_con_m1', 0.48, 0.42, 0.4, -4.0, FLOOR_Y + 1.17, -27.25, cabMat, false);
  addBox('r3_con_m2', 0.48, 0.42, 0.4, -2.85, FLOOR_Y + 1.17, -27.25, cabMat, false);
  const cScr1 = new THREE.Mesh(track(new THREE.PlaneGeometry(0.36, 0.28)), crtScreenMat);
  cScr1.position.set(-4.0, FLOOR_Y + 1.18, -27.04);
  group.add(cScr1);
  const cScr2 = new THREE.Mesh(track(new THREE.PlaneGeometry(0.36, 0.28)), crtScreenMat);
  cScr2.position.set(-2.85, FLOOR_Y + 1.18, -27.04);
  group.add(cScr2);

  // Corner crate stack & tall electrical riser inside Server Room
  addBox('r3_scrate', 1.05, 0.9, 0.92, 1.85, FLOOR_Y + 0.45, -29.6, crateMat, true, true, 0.18);
  const pipe = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, WALL_H, 8)), rustSteelMat);
  pipe.position.set(2.75, WALL_CY, -30.55);
  group.add(pipe);

  // --- 7. Scattered Ceiling Tiles & Loose Office Paper (InstancedMesh) ---
  const rng = makeRng(3033);
  const tileGeo = track(new THREE.BoxGeometry(0.46, 0.03, 0.46));
  const tileCount = 32;
  const tileInst = new THREE.InstancedMesh(tileGeo, paperMat, tileCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < tileCount; i++) {
    const inCorr = i < 12;
    dummy.position.set(
      inCorr ? 3.6 + rng() * 2.5 : -5.8 + rng() * 8.2,
      FLOOR_Y + 0.018 + (i % 3) * 0.004,
      MIN_Z + 1.2 + rng() * (DEPTH - 2.4),
    );
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(0.5 + rng() * 0.7, 1, 0.5 + rng() * 0.8);
    dummy.updateMatrix();
    tileInst.setMatrixAt(i, dummy.matrix);
    tint.setScalar(0.76 + rng() * 0.28);
    tileInst.setColorAt(i, tint);
  }
  tileInst.instanceMatrix.needsUpdate = true;
  if (tileInst.instanceColor) tileInst.instanceColor.needsUpdate = true;
  tileInst.computeBoundingSphere();
  tileInst.receiveShadow = true;
  group.add(tileInst);

  // --- 8. Room 4 Exit Doorway & Return-to-Hideout Trigger (Far North End of East Corridor) ---
  addBox('r3_r4_fl', 0.14, 2.38, 0.24, 3.92, FLOOR_Y + 1.19, MIN_Z + 0.22, steelMat, false);
  addBox('r3_r4_fr', 0.14, 2.38, 0.24, 5.58, FLOOR_Y + 1.19, MIN_Z + 0.22, steelMat, false);
  addBox('r3_r4_ft', 1.8, 0.16, 0.24, 4.75, FLOOR_Y + 2.4, MIN_Z + 0.22, steelMat, false);
  const r4Door = new THREE.Mesh(track(new THREE.BoxGeometry(1.52, 2.3, 0.08)), rustSteelMat);
  r4Door.position.set(4.75, FLOOR_Y + 1.15, MIN_Z + 0.26);
  r4Door.castShadow = true;
  group.add(r4Door);
  shootableWalls.push(r4Door);

  const r4Sign = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.36, 0.08)), room4SignMat);
  r4Sign.position.set(4.75, FLOOR_Y + 2.78, MIN_Z + 0.3);
  group.add(r4Sign);

  const room4Trigger = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.8, 2.5, 1.3)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  room4Trigger.position.set(4.75, FLOOR_Y + 1.25, MIN_Z + 0.85);
  room4Trigger.userData = {
    interactKind: 'extract',
    extractId: 'unrecord_room2',
    extractLabel: '4. szoba: Tetőterasz (hamarosan) · Vissza a pincébe',
    extractSublabel: 'E: visszatérés a Pince-94 búvóhelyre',
  };
  group.add(room4Trigger);
  interactables.push(room4Trigger);

  // --- 9. Unified Overhead Fluorescent Fixtures & Window Daylight Bounce Lights ---
  const fixtureLights: { light: THREE.PointLight; base: number; seed: number }[] = [];
  const addCeilingLamp = (x: number, z: number, intensity: number, dist: number, seed: number) => {
    const housing = new THREE.Mesh(track(new THREE.BoxGeometry(1.16, 0.08, 0.24)), steelMat);
    housing.position.set(x, CEIL_Y - 0.04, z);
    group.add(housing);
    const tube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.026, 1.04, 8)), tubeMat);
    tube.rotation.z = Math.PI / 2;
    tube.position.set(x, CEIL_Y - 0.1, z);
    group.add(tube);
    const light = new THREE.PointLight(0xd9e6dc, intensity, dist, 1.65);
    light.position.set(x, CEIL_Y - 0.36, z);
    group.add(light);
    fixtureLights.push({ light, base: intensity, seed });
  };

  addCeilingLamp(4.75, -20.8, 3.8, 10.5, 1.9);
  addCeilingLamp(4.75, -27.2, 3.6, 10.5, 4.3);
  addCeilingLamp(-2.1, -21.2, 4.6, 12.5, 6.8);
  addCeilingLamp(-2.5, -27.8, 3.8, 11.5, 9.2);

  const windowBounces: { light: THREE.PointLight; base: number }[] = [];
  for (const [wx, wy, wz, base] of [
    [5.6, FLOOR_Y + 1.85, -21.6, 2.8],
    [5.6, FLOOR_Y + 1.85, -27.1, 2.8],
    [-1.7, FLOOR_Y + 2.15, MIN_Z + 0.9, 2.4],
  ] as [number, number, number, number][]) {
    const bl = new THREE.PointLight(0xdce8f2, base, 12.0, 1.6);
    bl.position.set(wx, wy, wz);
    group.add(bl);
    windowBounces.push({ light: bl, base });
  }

  const updateDaylight = (tod: TimeOfDayState, timeSec: number, lampPower: number) => {
    windowGlassMat.color.copy(tod.skyColor);
    windowGlassMat.emissive.copy(tod.skyColor);
    windowGlassMat.emissiveIntensity = Math.min(0.14, tod.windowEmissiveIntensity * 0.075);

    for (let i = 0; i < windowBounces.length; i++) {
      const wb = windowBounces[i];
      wb.light.color.copy(tod.bounceColor);
      wb.light.intensity = wb.base * tod.bounceIntensityScale;
    }

    let avgFlicker = 0;
    for (let i = 0; i < fixtureLights.length; i++) {
      const fl = fixtureLights[i];
      const wave = Math.sin(timeSec * 5.8 + fl.seed) * Math.sin(timeSec * 15.2 + fl.seed * 1.4);
      const flick = i === 2 && wave > 0.86 ? 0.48 : 0.96 + Math.sin(timeSec * 3.5 + fl.seed) * 0.03;
      fl.light.intensity = fl.base * lampPower * flick;
      avgFlicker += flick;
    }
    avgFlicker /= Math.max(1, fixtureLights.length);
    tubeMat.emissiveIntensity = 1.45 * lampPower * avgFlicker;
    crtScreenMat.emissiveIntensity = 0.52 * lampPower * (0.9 + Math.sin(timeSec * 9.0) * 0.08);
    serverFrontMat.emissiveIntensity = 0.65 * Math.max(0.25, lampPower);
    room4SignMat.emissiveIntensity = 0.72 * Math.max(0.55, lampPower * 0.8);
  };

  return { updateDaylight };
}
