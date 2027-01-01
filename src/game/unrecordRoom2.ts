import * as THREE from 'three';
import { createModernArchMaterial } from './modernArchMat';
import { BunkerPhysics } from './physics';
import { TimeOfDayState } from './timeOfDay';
import { TrackFn } from './unrecordProps';

export interface UnrecordRoom2Handle {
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
  ctx.font = 'bold 58px sans-serif';
  ctx.fillText(top, 256, 62);
  ctx.font = 'bold 28px monospace';
  ctx.fillText(sub, 256, 118);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHazardBandTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c9a13b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#202120';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 22, 64);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 26, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

/**
 * Room 2 of the Unrecord co-op map:
 * Double-height derelict concrete stairwell & upper gallery overlooking the atrium,
 * directly walkable straight north from the entrance vestibule (z = -4.92 -> -17.6).
 * All lights & window daylight bounces are driven by the unified Hideout TimeOfDayState.
 */
export function buildUnrecordRoom2(
  parent: THREE.Group,
  physics: BunkerPhysics,
  shootableWalls: THREE.Object3D[],
  interactables: THREE.Object3D[],
  track: TrackFn,
  concreteMat: THREE.Material,
  darkConcreteMat: THREE.Material,
): UnrecordRoom2Handle {
  const group = new THREE.Group();
  group.name = 'UnrecordRoom2Stairwell';
  parent.add(group);

  const G = 1.2; // Ground floor matches entrance vestibule exactly
  const MID_Y = 2.7;
  const TOP_Y = 4.2; // 2nd-floor gallery
  const CEIL_Y = 7.4;

  // Room bounds: x ∈ [-6.5, 6.5], z ∈ [-17.6, -4.92] — real PBR materials from /textures/modernarch/
  const wallMatMain = createModernArchMaterial('factory_dado', track, { repeatX: 3, repeatY: 1.4, normalScale: 1.0 });
  const wallMatWest = createModernArchMaterial('bunker_wall', track, { repeatX: 2.5, repeatY: 1.2, normalScale: 1.05 });
  const wallMatEast = createModernArchMaterial('factory_dado', track, { color: 0xe2e5df, repeatX: 3, repeatY: 1.4, normalScale: 1.0 });
  const floorMat = createModernArchMaterial('concrete_floor', track, { repeatX: 3, repeatY: 3, normalScale: 0.95 });
  const pillarMat = createModernArchMaterial('pillar_concrete', track, { repeatX: 1.5, repeatY: 1.5, normalScale: 0.95 });
  const ceilMat = createModernArchMaterial('ceiling_concrete', track, { repeatX: 3, repeatY: 3, normalScale: 0.9 });
  const steelMat = createModernArchMaterial('galvanized_steel', track, { repeatX: 2, repeatY: 2, metalness: 0.72, normalScale: 0.75 });
  const rustSteelMat = createModernArchMaterial('rusted_metal', track, { repeatX: 2, repeatY: 2, metalness: 0.48, normalScale: 1.0 });
  const woodCrateMat = createModernArchMaterial('crate_wood', track, { repeatX: 1, repeatY: 1, normalScale: 0.95 });
  const redCabMat = createModernArchMaterial('factory_corr_red', track, { color: 0xbd4c40, repeatX: 1, repeatY: 1, metalness: 0.25, normalScale: 0.7 });
  const hazardMat = track(new THREE.MeshStandardMaterial({ map: track(makeHazardBandTexture()), roughness: 0.85 }));
  const pipeMat = createModernArchMaterial('galvanized_steel', track, { color: 0xaab0b2, repeatX: 3, repeatY: 1, metalness: 0.68, normalScale: 0.7 });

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

  const room3SignMat = track(
    new THREE.MeshStandardMaterial({
      map: track(makeSignTexture('3. SZOBA →', 'IRODAFOLYOSÓ · ÜGYELET', '#1d4a31', '#e0f2e4')),
      emissive: 0x266c3e,
      emissiveIntensity: 0.75,
      roughness: 0.42,
    }),
  );

  const levelSignMat = track(
    new THREE.MeshStandardMaterial({
      map: track(makeSignTexture('2. EMELET', 'GALÉRIA / B-SZÁRNY', '#2d3948', '#dad7cc')),
      roughness: 0.65,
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

  // Helper for tubular industrial safety guardrails
  const addRailSegment = (x0: number, yBase: number, z0: number, x1: number, z1: number, h = 1.02) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    for (const rh of [h * 0.5, h]) {
      const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.024, len, 8)), steelMat);
      bar.rotation.order = 'YXZ';
      bar.rotation.set(Math.PI / 2, yaw, 0);
      bar.position.set(mx, yBase + rh, mz);
      bar.castShadow = true;
      group.add(bar);
    }
    // Kick plate along floor edge
    const kick = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.14, len)), rustSteelMat);
    kick.rotation.y = yaw;
    kick.position.set(mx, yBase + 0.07, mz);
    group.add(kick);
    const posts = Math.max(2, Math.ceil(len / 1.8));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, h, 8)), steelMat);
      p.position.set(x0 + dx * t, yBase + h * 0.5, z0 + dz * t);
      group.add(p);
    }
  };

  // --- 1. Main Shell: Floor, Double-Height Ceiling & Exposed Roof Beams (zero coplanar overlaps!) ---
  addBox('r2_floor', 13.0, 0.24, 12.55, 0, G - 0.12, -11.425, floorMat, true, true); // z ∈ [-17.7, -5.15] flush to vestibule floor
  // Subtle ceiling slab spanning whole stairwell hall (ends flush at z = -17.6 with Room 3 ceiling)
  addBox('r2_ceil', 13.6, 0.32, 12.9, 0, CEIL_Y + 0.16, -11.15, ceilMat, false, false);
  // Concrete ceiling trusses
  for (const bz of [-6.8, -9.8, -12.8, -15.8]) {
    addBox(`r2_beam_${bz}`, 12.6, 0.38, 0.34, 0, CEIL_Y - 0.19, bz, concreteMat, false, false);
  }

  // South wall (z = -4.92) around vestibule back wall (x ∈ [-2.61, +2.61], y ≤ 3.96)
  addBox('r2_ws_l', 4.06, CEIL_Y - G, 0.32, -4.64, (G + CEIL_Y) * 0.5, -4.92, wallMatMain); // x ∈ [-6.67, -2.61]
  addBox('r2_ws_r', 4.06, CEIL_Y - G, 0.32, 4.64, (G + CEIL_Y) * 0.5, -4.92, wallMatMain); // x ∈ [2.61, 6.67]
  addBox('r2_ws_top', 5.2, CEIL_Y - 3.96, 0.32, 0, (3.96 + CEIL_Y) * 0.5, -4.92, wallMatMain); // y ∈ [3.96, 7.4]

  // West wall (trimmed cleanly between South and North walls: z ∈ [-17.42, -5.08])
  addBox('r2_ww_full', 0.36, CEIL_Y - G, 12.34, -6.5, (G + CEIL_Y) * 0.5, -11.25, wallMatWest);
  // North wall (z = -17.6) carved open at x ∈ [3.95, 5.55], y ∈ [4.20, 6.55] for walk-through into Room 3!
  addBox('r2_wn_base', 13.4, 3.0, 0.36, 0, G + 1.5, -17.6, wallMatMain); // y ∈ [1.2, 4.2]
  addBox('r2_wn_low_l', 10.65, 1.1, 0.36, -1.375, 4.75, -17.6, wallMatMain); // x ∈ [-6.7, 3.95], y ∈ [4.2, 5.3]
  addBox('r2_wn_low_r', 1.15, 1.1, 0.36, 6.125, 4.75, -17.6, wallMatMain); // x ∈ [5.55, 6.7], y ∈ [4.2, 5.3]
  addBox('r2_wn_top', 13.4, 0.9, 0.36, 0, CEIL_Y - 0.45, -17.6, wallMatMain); // y ∈ [6.5, 7.4]
  addBox('r2_wn_l', 4.4, 1.2, 0.36, -4.5, 5.9, -17.6, wallMatMain); // x ∈ [-6.7, -2.3], y ∈ [5.3, 6.5]
  addBox('r2_wn_r1', 1.65, 1.2, 0.36, 3.125, 5.9, -17.6, wallMatMain); // x ∈ [2.3, 3.95], y ∈ [5.3, 6.5]
  addBox('r2_wn_r2', 1.15, 1.2, 0.36, 6.125, 5.9, -17.6, wallMatMain); // x ∈ [5.55, 6.7], y ∈ [5.3, 6.5]
  // Helper matching Pince-94 cellar windows: recessed concrete reveal, casement frame, translucent glass & rusted security bars
  const addRealWindow = (
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    rotY: number,
    withBars = true,
  ) => {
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
    const sill = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.2, 0.075, revealD + 0.14)), concreteMat);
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
    sash.position.set(0, h * 0.14, 0);
    sash.castShadow = true;
    wg.add(frameTop, frameBot, frameL, frameR, mullion, sash);

    const pane = new THREE.Mesh(track(new THREE.PlaneGeometry(w - 0.04, h - 0.04)), windowGlassMat);
    pane.renderOrder = 2;
    wg.add(pane);

    if (withBars) {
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
    }

    group.add(wg);
  };

  // Clerestory interior observation window between Room 2 & Room 3
  addRealWindow(4.6, 1.2, 0, 5.9, -17.6, 0, false);

  // East wall (x = +6.5, trimmed z ∈ [-17.42, -5.08]) — strictly non-overlapping bands & pillars!
  addBox('r2_we_low', 0.36, 1.3, 12.34, 6.5, G + 0.65, -11.25, wallMatEast); // y ∈ [1.2, 2.5]
  addBox('r2_we_mid', 0.36, 1.15, 12.34, 6.5, 4.65, -11.25, wallMatEast); // y ∈ [4.075, 5.225]
  addBox('r2_we_top', 0.36, 0.75, 12.34, 6.5, CEIL_Y - 0.375, -11.25, wallMatEast); // y ∈ [6.65, 7.4]
  // Pillars occupy ONLY the exact lower [2.5, 4.075] and upper [5.225, 6.65] window bands!
  for (const [tag, pd, pz] of [
    ['p1', 2.8, -6.48], // [-7.88, -5.08]
    ['p2', 2.15, -11.4], // [-12.475, -10.325]
    ['p3', 2.5, -16.17], // [-17.42, -14.92]
  ] as [string, number, number][]) {
    addBox(`r2_we_${tag}_l`, 0.36, 1.575, pd, 6.5, 3.2875, pz, wallMatEast);
    addBox(`r2_we_${tag}_u`, 0.36, 1.425, pd, 6.5, 5.9375, pz, wallMatEast);
  }

  // Two large East window openings (lower ground & upper gallery) with real bars & transparent glass
  for (const wz of [-9.1, -13.7]) {
    addRealWindow(2.45, 1.58, 6.5, G + 2.09, wz, -Math.PI / 2, true);
    addRealWindow(2.45, 1.44, 6.5, 5.94, wz, -Math.PI / 2, true);
    // Boarded diagonal plank on one lower pane
    if (wz < -12) {
      const board = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.18, 2.55)), woodCrateMat);
      board.position.set(6.32, G + 2.2, wz);
      board.rotation.x = 0.24;
      group.add(board);
    }
  }

  // Heavy structural atrium columns with hazard plinths
  for (const [cx, cz] of [
    [3.1, -9.8],
    [3.1, -14.2],
    [-1.4, -14.2],
  ] as [number, number][]) {
    addBox(`r2_col_${cx}_${cz}`, 0.46, CEIL_Y - G, 0.46, cx, (G + CEIL_Y) * 0.5, cz, pillarMat);
    addBox(`r2_colh_${cx}_${cz}`, 0.48, 0.22, 0.48, cx, G + 0.55, cz, hazardMat, false, false);
  }

  // --- 2. Walkable Concrete Switchback Staircase (y = 1.20 → 2.70 → 4.20) ---
  // Lower flight: climbs North (-Z) along West wall, x ∈ [-6.15, -4.15], z = -7.6 → -10.8
  const stepRise = 0.1875;
  const stepTread = 0.4;
  for (let i = 0; i < 8; i++) {
    const topY = G + (i + 1) * stepRise;
    const cz = -7.6 - (i + 0.5) * stepTread;
    const h = topY - G;
    addBox(`r2_st_low_${i}`, 2.0, h, stepTread + 0.02, -5.15, G + h * 0.5, cz, i % 2 === 0 ? pillarMat : darkConcreteMat);
  }
  // Handrail along lower flight inner edge (x = -4.2)
  const railLow = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.026, 3.6, 8)), steelMat);
  railLow.position.set(-4.2, G + 1.72, -9.2);
  railLow.rotation.x = Math.PI / 2 + 0.44;
  group.add(railLow);

  // Mid-landing: x ∈ [-6.3, -1.7], z ∈ [-13.2, -10.8], y = 2.70
  addBox('r2_mid_land', 4.6, 0.26, 2.4, -4.0, MID_Y - 0.13, -12.0, pillarMat);
  // Concrete support piers under mid-landing
  addBox('r2_mpier_l', 0.32, MID_Y - G - 0.2, 0.32, -6.0, (G + MID_Y - 0.2) * 0.5, -13.0, darkConcreteMat);
  addBox('r2_mpier_r', 0.32, MID_Y - G - 0.2, 0.32, -1.85, (G + MID_Y - 0.2) * 0.5, -13.0, darkConcreteMat);
  addRailSegment(-1.75, MID_Y, -13.15, -6.2, -13.15);

  // Upper flight: climbs South (+Z), x ∈ [-3.7, -1.7], z = -10.8 → -7.6, y = 2.70 → 4.20
  for (let i = 0; i < 8; i++) {
    const topY = MID_Y + (i + 1) * stepRise;
    const cz = -10.8 + (i + 0.5) * stepTread;
    const h = 0.34;
    addBox(`r2_st_up_${i}`, 2.0, h, stepTread + 0.04, -2.7, topY - h * 0.5, cz, i % 2 === 0 ? pillarMat : darkConcreteMat);
  }
  const railUp = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.026, 3.6, 8)), steelMat);
  railUp.position.set(-1.75, MID_Y + 1.72, -9.2);
  railUp.rotation.x = Math.PI / 2 - 0.44;
  group.add(railUp);

  // Subtle floor arrow sign on mid-landing pointing up toward 2nd floor
  const sign2F = new THREE.Mesh(track(new THREE.PlaneGeometry(1.15, 0.36)), levelSignMat);
  sign2F.position.set(-6.28, MID_Y + 1.65, -12.0);
  sign2F.rotation.y = Math.PI / 2;
  group.add(sign2F);

  // --- 3. 2nd-Floor Balcony Gallery (y = 4.20) overlooking the Atrium ---
  // South gallery walkway above the vestibule: x ∈ [-3.9, +6.3], z ∈ [-7.6, -5.0]
  addBox('r2_gal_s', 10.2, 0.26, 2.6, 1.2, TOP_Y - 0.13, -6.3, pillarMat);
  // East upper corridor leading north to Room 3 door: x ∈ [+3.1, +6.3], z ∈ [-17.4, -7.6]
  addBox('r2_gal_e', 3.2, 0.26, 9.8, 4.7, TOP_Y - 0.13, -12.5, pillarMat);

  // Guardrails overlooking the atrium (open where upper flight arrives x ∈ [-3.7, -1.7], z = -7.6!)
  addRailSegment(-1.7, TOP_Y, -7.55, 3.12, -7.55);
  addRailSegment(3.12, TOP_Y, -7.55, 3.12, -17.3);
  addRailSegment(-3.85, TOP_Y, -7.55, -3.85, -5.05);

  // Invisible safety colliders along outer gallery edge so players don't accidentally clip through rails
  addBox('r2_gal_col_s', 4.8, 1.05, 0.14, 0.72, TOP_Y + 0.52, -7.55, concreteMat, true, false).visible = false;
  addBox('r2_gal_col_e', 0.14, 1.05, 9.8, 3.12, TOP_Y + 0.52, -12.5, concreteMat, true, false).visible = false;

  // --- 4. Open Room 3 Doorway Framing on Upper East Gallery (leads straight into Room 3!) ---
  addBox('r2_r3_frame_l', 0.14, 2.38, 0.24, 3.92, TOP_Y + 1.19, -17.36, steelMat, false);
  addBox('r2_r3_frame_r', 0.14, 2.38, 0.24, 5.58, TOP_Y + 1.19, -17.36, steelMat, false);
  addBox('r2_r3_frame_t', 1.8, 0.16, 0.24, 4.75, TOP_Y + 2.4, -17.36, steelMat, false);

  const r3Sign = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.36, 0.08)), room3SignMat);
  r3Sign.position.set(4.75, TOP_Y + 2.78, -17.28);
  group.add(r3Sign);

  // --- 5. Overhead Pipes, Conduits & Rusted Electrical Panels ---
  for (const [py, pz] of [
    [CEIL_Y - 0.62, -16.8],
    [CEIL_Y - 0.88, -16.8],
  ] as [number, number][]) {
    const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.065, 0.065, 12.6, 8)), pipeMat);
    p.rotation.z = Math.PI / 2;
    p.position.set(0, py, pz);
    group.add(p);
  }
  // Vertical cast-iron riser pipe in NW corner
  const riser = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.08, CEIL_Y - G, 10)), rustSteelMat);
  riser.position.set(-6.18, (G + CEIL_Y) * 0.5, -17.18);
  group.add(riser);

  // Electrical breaker panel on South gallery wall
  addBox('r2_breaker', 0.86, 1.12, 0.24, 0.4, TOP_Y + 1.48, -5.18, steelMat, false);
  // Red fire hose wall cabinet on Ground Floor East
  addBox('r2_firecab', 0.22, 0.85, 0.72, 6.22, G + 1.45, -7.2, redCabMat, false);

  // --- 6. Tactical Unrecord Cover Props (Grounded Flush on y = 1.20 / y = 4.20) ---
  // Wooden shipping crate clusters (Ground Floor)
  addBox('r2_crate_1', 1.15, 0.92, 0.95, 2.35, G + 0.46, -8.5, woodCrateMat, true, true, 0.14);
  addBox('r2_crate_2', 0.82, 0.68, 0.82, 2.15, G + 1.26, -8.4, woodCrateMat, true, true, -0.2);
  addBox('r2_crate_3', 1.25, 0.98, 1.05, 4.15, G + 0.49, -13.6, woodCrateMat, true, true, -0.18);
  // Overturned metal desk tactical cover near atrium center
  const desk = new THREE.Group();
  desk.position.set(0.9, G, -12.1);
  desk.rotation.y = 0.36;
  const dTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.65, 0.08, 0.86)), rustSteelMat);
  dTop.position.set(0, 0.45, 0.22);
  dTop.rotation.x = 1.38;
  dTop.castShadow = true;
  desk.add(dTop);
  const dSide = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.72, 0.78)), steelMat);
  dSide.position.set(-0.55, 0.36, -0.18);
  dSide.castShadow = true;
  desk.add(dSide);
  group.add(desk);
  physics.addStaticBox('r2_desk', 0.9, -12.1, 1.72, 0.9, 0.86, G + 0.43, 0.36);

  // Under-stair metal shelving rack & blue barrel
  addBox('r2_rack', 1.85, 2.1, 0.56, -4.9, G + 1.05, -16.8, steelMat);
  const barrelMat = track(new THREE.MeshStandardMaterial({ color: 0x2f5378, roughness: 0.6, metalness: 0.12 }));
  const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.28, 0.88, 14)), barrelMat);
  barrel.position.set(-3.1, G + 0.44, -16.6);
  barrel.castShadow = true;
  group.add(barrel);
  physics.addStaticCylinder('r2_barrel', -3.1, G + 0.44, -16.6, 0.3, 0.88);

  // Maintenance rolling cart near NW floor
  addBox('r2_cart', 1.15, 0.84, 0.66, -0.8, G + 0.42, -15.8, rustSteelMat, true, true, -0.22);
  // Upper gallery wooden cover crate near SE landing
  addBox('r2_ucrate', 0.96, 0.82, 0.82, 5.25, TOP_Y + 0.41, -6.35, woodCrateMat, true, true, -0.16);
  // Abandoned radiator under East window
  addBox('r2_rad', 0.18, 0.72, 1.85, 6.24, G + 0.42, -13.7, pipeMat, false);

  // Scattered plaster/concrete rubble on Ground Floor & Mid-Landing (InstancedMesh)
  const rng = makeRng(8088);
  const rubGeo = track(new THREE.DodecahedronGeometry(0.11, 0));
  const rubCount = 64;
  const rubInst = new THREE.InstancedMesh(rubGeo, concreteMat, rubCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < rubCount; i++) {
    const onGal = i > 52;
    dummy.position.set(
      onGal ? 3.5 + rng() * 2.5 : -5.6 + rng() * 11.4,
      (onGal ? TOP_Y : G) + 0.055,
      onGal ? -16.5 + rng() * 10.0 : -17.0 + rng() * 11.2,
    );
    dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    dummy.scale.set(0.5 + rng() * 1.4, 0.3 + rng() * 0.75, 0.5 + rng() * 1.2);
    dummy.updateMatrix();
    rubInst.setMatrixAt(i, dummy.matrix);
    tint.setScalar(0.72 + rng() * 0.38);
    rubInst.setColorAt(i, tint);
  }
  rubInst.instanceMatrix.needsUpdate = true;
  if (rubInst.instanceColor) rubInst.instanceColor.needsUpdate = true;
  rubInst.computeBoundingSphere();
  rubInst.castShadow = true;
  rubInst.receiveShadow = true;
  group.add(rubInst);

  // --- 7. Unified Ceiling Fluorescent Fixtures + Window Daylight Bounce Lights ---
  const fixtureLights: { light: THREE.PointLight; base: number; seed: number }[] = [];
  const addCeilingLamp = (x: number, y: number, z: number, intensity: number, dist: number, seed: number) => {
    const housing = new THREE.Mesh(track(new THREE.BoxGeometry(1.16, 0.08, 0.22)), steelMat);
    housing.position.set(x, y, z);
    group.add(housing);
    const tube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.026, 1.04, 8)), tubeMat);
    tube.rotation.z = Math.PI / 2;
    tube.position.set(x, y - 0.06, z);
    group.add(tube);
    const light = new THREE.PointLight(0xd8e6dc, intensity, dist, 1.65);
    light.position.set(x, y - 0.32, z);
    group.add(light);
    fixtureLights.push({ light, base: intensity, seed });
  };

  addCeilingLamp(0.6, CEIL_Y - 0.16, -11.6, 5.4, 15.0, 1.3);
  addCeilingLamp(4.75, CEIL_Y - 0.16, -12.6, 4.2, 11.5, 3.7);
  addCeilingLamp(-4.0, MID_Y + 2.95, -12.0, 3.2, 9.0, 6.1);
  // Thin steel suspension rods tying mid-landing fixture to the ceiling slab
  for (const dx of [-0.45, 0.45]) {
    const rodH = CEIL_Y - (MID_Y + 2.95);
    const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, rodH, 6)), steelMat);
    rod.position.set(-4.0 + dx, MID_Y + 2.95 + rodH * 0.5, -12.0);
    group.add(rod);
  }
  addCeilingLamp(0.8, TOP_Y - 0.30, -6.3, 2.8, 8.5, 8.4);

  const windowBounces: { light: THREE.PointLight; base: number }[] = [];
  for (const [wx, wy, wz, base] of [
    [5.6, G + 2.1, -9.1, 3.2],
    [5.6, G + 2.1, -13.7, 3.2],
    [5.6, 5.7, -11.4, 3.4],
    [0.0, 5.6, -16.6, 3.0],
  ] as [number, number, number, number][]) {
    const bl = new THREE.PointLight(0xdce8f2, base, 14.0, 1.6);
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
      const wave = Math.sin(timeSec * 6.5 + fl.seed) * Math.sin(timeSec * 17.0 + fl.seed * 1.7);
      const flick = i === 1 && wave > 0.88 ? 0.55 : 0.96 + Math.sin(timeSec * 3.8 + fl.seed) * 0.03;
      fl.light.intensity = fl.base * lampPower * flick;
      avgFlicker += flick;
    }
    avgFlicker /= Math.max(1, fixtureLights.length);
    tubeMat.emissiveIntensity = 1.45 * lampPower * avgFlicker;
    room3SignMat.emissiveIntensity = 0.72 * Math.max(0.55, lampPower * 0.8);
  };

  return { updateDaylight };
}
