import * as THREE from 'three';

export interface CornerGrimeOptions {
  floorY?: number;
  ceilH?: number;
  floorH?: number;
  floorSpread?: number;
  includeCeiling?: boolean;
  ceilingH?: number;
  /** Offset of the floor AO strip outward from the wall seam (matches baseboard protrusion). */
  baseboardOffset?: number;
  /** Offset of vertical wall grime strip inward from the given center plane. */
  wallZOffset?: number;
}

export interface MonolithicPillarOptions {
  collarHeight?: number;
  stepHeight?: number;
  baseExpand?: number;
  stepExpand?: number;
  capitalHeight?: number;
  skirtHeight?: number;
  shadowScale?: number;
  shadowOpacity?: number;
  castShadow?: boolean;
}

export interface RealWindowOptions {
  x: number;
  y: number;
  z: number;
  rotY: number;
  w: number;
  h: number;
  wallThickness?: number;
  revealMat: THREE.Material;
  sillMat: THREE.Material;
  frameMat: THREE.Material;
  barMat: THREE.Material;
  glassMat: THREE.Material;
  barCount?: number;
  castShadow?: boolean;
}

export interface GroundingKit {
  cornerGrimeTex: THREE.CanvasTexture;
  cornerGrimeMat: THREE.MeshBasicMaterial;
  roundShadowTex: THREE.CanvasTexture;
  roundShadowMat: THREE.MeshBasicMaterial;
  squareShadowTex: THREE.CanvasTexture;
  squareShadowMat: THREE.MeshBasicMaterial;
  plinthMat: THREE.MeshStandardMaterial;
  addBaseboard: (
    parent: THREE.Object3D,
    cx: number,
    cz: number,
    sx: number,
    sz: number,
    floorY?: number,
    height?: number,
    castShadow?: boolean,
  ) => THREE.Mesh;
  addCornerGrimeRun: (
    parent: THREE.Object3D,
    cx: number,
    cz: number,
    len: number,
    rotY: number,
    opts?: CornerGrimeOptions,
  ) => THREE.Group;
  addSquareShadow: (
    parent: THREE.Object3D,
    x: number,
    z: number,
    sx: number,
    sz: number,
    opacity?: number,
    floorY?: number,
  ) => THREE.Mesh;
  addRoundShadow: (
    parent: THREE.Object3D,
    x: number,
    z: number,
    sx: number,
    sz: number,
    opacity?: number,
    floorY?: number,
  ) => THREE.Mesh;
  addMonolithicPillarCollars: (
    parent: THREE.Object3D,
    cx: number,
    cz: number,
    colW: number,
    colD: number,
    floorY: number,
    height: number,
    pillarMat: THREE.Material,
    opts?: MonolithicPillarOptions,
  ) => THREE.Group;
  addRealWindowOpening: (parent: THREE.Object3D, opts: RealWindowOptions) => THREE.Group;
}

/**
 * Pure linear alphaMap ramp for floor/wall/ceiling corner grime.
 * Top (v=1, y=0) = 0 (transparent), bottom (v=0, y=H-1) = darkest.
 * Dithered to eliminate 8-bit concentric banding under HDR tone-mapping.
 */
export function buildCornerGrimeTexture(): THREE.CanvasTexture {
  const W = 16;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const data = img.data;
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const base = Math.pow(t, 2.2) * 0.58;
    for (let x = 0; x < W; x++) {
      const dither = (((x * 37 + y * 17) & 15) / 15 - 0.5) * 0.012;
      const b = Math.max(0, Math.min(255, Math.round((base + dither) * 255)));
      const idx = (y * W + x) * 4;
      data[idx] = b;
      data[idx + 1] = b;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Rounded-box SDF contact shadow alphaMap for square/rectangular columns, plinths, crates, and machines.
 * Pure linear data (NoColorSpace) + dither — zero circular target-ring artifact.
 */
export function buildSquareContactShadowMap(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const data = img.data;
  for (let y = 0; y < S; y++) {
    const ny = (y / (S - 1)) * 2 - 1;
    for (let x = 0; x < S; x++) {
      const nx = (x / (S - 1)) * 2 - 1;
      const qx = Math.max(0, Math.abs(nx) - 0.34);
      const qy = Math.max(0, Math.abs(ny) - 0.34);
      const dist = Math.hypot(qx, qy) / 0.66;
      const t = Math.max(0, 1 - dist);
      const dither = (((x * 53 + y * 29) & 15) / 15 - 0.5) * 0.012;
      const val = Math.pow(t, 2.2) * 0.85 + dither;
      const b = Math.max(0, Math.min(255, Math.round(val * 255)));
      const idx = (y * S + x) * 4;
      data[idx] = b;
      data[idx + 1] = b;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Smooth Gaussian radial contact shadow alphaMap for cylindrical props, legs, posts, and silos.
 */
export function buildRoundContactShadowMap(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const data = img.data;
  for (let y = 0; y < S; y++) {
    const ny = (y / (S - 1)) * 2 - 1;
    for (let x = 0; x < S; x++) {
      const nx = (x / (S - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const t = Math.max(0, 1 - r);
      const dither = (((x * 41 + y * 23) & 15) / 15 - 0.5) * 0.012;
      const val = Math.pow(t, 2.35) * 0.82 + dither;
      const b = Math.max(0, Math.min(255, Math.round(val * 255)));
      const idx = (y * S + x) * 4;
      data[idx] = b;
      data[idx + 1] = b;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Shared grounding kit ensuring every room (Hideout basement, Shooting Range, Parkour Wing, Factory)
 * uses the exact same pure-black linear dithered alphaMap AO decals (never glows grey-blue in shadow).
 */
export function createGroundingKit(
  disposables: { dispose: () => void }[],
  sharedRoundTex?: THREE.CanvasTexture,
): GroundingKit {
  const cornerGrimeTex = buildCornerGrimeTexture();
  const squareShadowTex = buildSquareContactShadowMap();
  const roundShadowTex = sharedRoundTex ?? buildRoundContactShadowMap();
  disposables.push(cornerGrimeTex, squareShadowTex);
  if (!sharedRoundTex) disposables.push(roundShadowTex);

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const unitPlaneGeo = track(new THREE.PlaneGeometry(1, 1));

  const cornerGrimeMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      alphaMap: cornerGrimeTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
    }),
  );

  const squareShadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      alphaMap: squareShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const roundShadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      alphaMap: roundShadowTex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const plinthMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x222421,
      roughness: 0.98,
      metalness: 0.0,
      envMapIntensity: 0.18,
    }),
  );

  const shadowMatCache = new Map<string, THREE.MeshBasicMaterial>();
  const getShadowMat = (kind: 'square' | 'round', opacity: number): THREE.MeshBasicMaterial => {
    const baseOpacity = kind === 'square' ? 0.72 : 0.58;
    if (Math.abs(opacity - baseOpacity) < 0.01) {
      return kind === 'square' ? squareShadowMat : roundShadowMat;
    }
    const key = `${kind}_${opacity.toFixed(2)}`;
    let m = shadowMatCache.get(key);
    if (!m) {
      m = track(
        new THREE.MeshBasicMaterial({
          color: 0x000000,
          alphaMap: kind === 'square' ? squareShadowTex : roundShadowTex,
          transparent: true,
          opacity,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      );
      shadowMatCache.set(key, m);
    }
    return m;
  };

  const addBaseboard = (
    parent: THREE.Object3D,
    cx: number,
    cz: number,
    sx: number,
    sz: number,
    floorY = 0,
    height = 0.17,
    castShadow = false,
  ): THREE.Mesh => {
    const embed = 0.02;
    const totalH = height + embed;
    const b = new THREE.Mesh(track(new THREE.BoxGeometry(sx, totalH, sz)), plinthMat);
    b.position.set(cx, floorY + height - totalH * 0.5, cz);
    b.castShadow = castShadow;
    b.receiveShadow = true;
    parent.add(b);
    return b;
  };

  const addCornerGrimeRun = (
    parent: THREE.Object3D,
    cx: number,
    cz: number,
    len: number,
    rotY: number,
    opts: CornerGrimeOptions = {},
  ): THREE.Group => {
    const floorY = opts.floorY ?? 0;
    const ceilH = opts.ceilH ?? 3.8;
    const floorH = opts.floorH ?? 0.42;
    const floorSpread = opts.floorSpread ?? 0.48;
    const includeCeiling = opts.includeCeiling ?? true;
    const ceilingH = opts.ceilingH ?? 0.36;
    const baseboardOffset = opts.baseboardOffset ?? 0.1;
    const wallZOffset = opts.wallZOffset ?? 0.009;

    const g = new THREE.Group();
    g.position.set(cx, floorY, cz);
    g.rotation.y = rotY;

    const wallLow = new THREE.Mesh(track(new THREE.PlaneGeometry(len, floorH)), cornerGrimeMat);
    wallLow.position.set(0, floorH * 0.5, wallZOffset);
    g.add(wallLow);

    const floorBand = new THREE.Mesh(track(new THREE.PlaneGeometry(len, floorSpread)), cornerGrimeMat);
    floorBand.rotation.order = 'YXZ';
    floorBand.rotation.set(-Math.PI / 2, Math.PI, 0);
    floorBand.position.set(0, 0.009, baseboardOffset + floorSpread * 0.5);
    g.add(floorBand);

    if (includeCeiling) {
      const wallHigh = new THREE.Mesh(track(new THREE.PlaneGeometry(len, ceilingH)), cornerGrimeMat);
      wallHigh.rotation.z = Math.PI;
      wallHigh.position.set(0, ceilH - ceilingH * 0.5, wallZOffset);
      g.add(wallHigh);
    }

    parent.add(g);
    return g;
  };

  const addSquareShadow = (
    parent: THREE.Object3D,
    x: number,
    z: number,
    sx: number,
    sz: number,
    opacity = 0.72,
    floorY = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(unitPlaneGeo, getShadowMat('square', opacity));
    m.rotation.x = -Math.PI / 2;
    m.scale.set(sx, sz, 1);
    m.position.set(x, floorY + 0.008, z);
    parent.add(m);
    return m;
  };

  const addRoundShadow = (
    parent: THREE.Object3D,
    x: number,
    z: number,
    sx: number,
    sz: number,
    opacity = 0.58,
    floorY = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(unitPlaneGeo, getShadowMat('round', opacity));
    m.rotation.x = -Math.PI / 2;
    m.scale.set(sx, sz, 1);
    m.position.set(x, floorY + 0.008, z);
    parent.add(m);
    return m;
  };

  const addMonolithicPillarCollars = (
    parent: THREE.Object3D,
    cx: number,
    cz: number,
    colW: number,
    colD: number,
    floorY: number,
    height: number,
    pillarMat: THREE.Material,
    opts: MonolithicPillarOptions = {},
  ): THREE.Group => {
    const collarHeight = opts.collarHeight ?? 0.12;
    const stepHeight = opts.stepHeight ?? 0.055;
    const baseExpand = opts.baseExpand ?? 0.1;
    const stepExpand = opts.stepExpand ?? 0.04;
    const capitalHeight = opts.capitalHeight ?? 0.12;
    const skirtHeight = opts.skirtHeight ?? 0.34;
    const shadowScale = opts.shadowScale ?? 2.6;
    const shadowOpacity = opts.shadowOpacity ?? 0.72;
    const castShadow = opts.castShadow ?? true;

    const g = new THREE.Group();
    g.position.set(cx, floorY, cz);

    // Matching concrete stepped base plinth so the column reads as one monolithic poured structure
    const baseLower = new THREE.Mesh(
      track(new THREE.BoxGeometry(colW + baseExpand, collarHeight, colD + baseExpand)),
      pillarMat,
    );
    baseLower.position.y = collarHeight * 0.5;
    baseLower.castShadow = castShadow;
    baseLower.receiveShadow = true;
    g.add(baseLower);

    const baseStep = new THREE.Mesh(
      track(new THREE.BoxGeometry(colW + stepExpand, stepHeight, colD + stepExpand)),
      pillarMat,
    );
    baseStep.position.y = collarHeight + stepHeight * 0.5;
    baseStep.castShadow = castShadow;
    baseStep.receiveShadow = true;
    g.add(baseStep);

    // Matching concrete ceiling capital collar
    const capital = new THREE.Mesh(
      track(new THREE.BoxGeometry(colW + baseExpand, capitalHeight, colD + baseExpand)),
      pillarMat,
    );
    capital.position.y = height - capitalHeight * 0.5;
    capital.castShadow = castShadow;
    capital.receiveShadow = true;
    g.add(capital);

    // 4-face pure-black linear alphaMap grime skirts hugging the lower column faces above the step
    const skirtY = collarHeight + stepHeight + skirtHeight * 0.5;
    const skirtZGeo = track(new THREE.PlaneGeometry(colW + 0.006, skirtHeight));
    const skirtXGeo = track(new THREE.PlaneGeometry(colD + 0.006, skirtHeight));
    for (const sz of [-1, 1]) {
      const s = new THREE.Mesh(skirtZGeo, cornerGrimeMat);
      s.position.set(0, skirtY, sz * (colD * 0.5 + 0.004));
      if (sz < 0) s.rotation.y = Math.PI;
      g.add(s);
    }
    for (const sx of [-1, 1]) {
      const s = new THREE.Mesh(skirtXGeo, cornerGrimeMat);
      s.position.set(sx * (colW * 0.5 + 0.004), skirtY, 0);
      s.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(s);
    }

    // Rounded-square SDF contact shadow matching the rectangular footprint
    addSquareShadow(g, 0, 0, colW * shadowScale, colD * shadowScale, shadowOpacity, 0);

    parent.add(g);
    return g;
  };

  const addRealWindowOpening = (
    parent: THREE.Object3D,
    opts: RealWindowOptions,
  ): THREE.Group => {
    const {
      x,
      y,
      z,
      rotY,
      w,
      h,
      wallThickness = 0.35,
      revealMat,
      sillMat,
      frameMat,
      barMat,
      glassMat,
      barCount = 7,
      castShadow = true,
    } = opts;

    const wg = new THREE.Group();
    const revealDepth = wallThickness + 0.07;
    const revealZ = -wallThickness * 0.5 - 0.015;

    // Deep recessed concrete wall reveal (jambs, lintel, projecting sill)
    const jambGeo = track(new THREE.BoxGeometry(0.055, h + 0.08, revealDepth));
    const jambL = new THREE.Mesh(jambGeo, revealMat);
    jambL.position.set(-w * 0.5 - 0.015, 0, revealZ);
    jambL.castShadow = castShadow;
    jambL.receiveShadow = true;
    const jambR = new THREE.Mesh(jambGeo, revealMat);
    jambR.position.set(w * 0.5 + 0.015, 0, revealZ);
    jambR.castShadow = castShadow;
    jambR.receiveShadow = true;

    const lintel = new THREE.Mesh(
      track(new THREE.BoxGeometry(w + 0.14, 0.055, revealDepth)),
      revealMat,
    );
    lintel.position.set(0, h * 0.5 + 0.015, revealZ);
    lintel.castShadow = castShadow;
    lintel.receiveShadow = true;

    const sill = new THREE.Mesh(
      track(new THREE.BoxGeometry(w + 0.24, 0.068, revealDepth + 0.18)),
      sillMat,
    );
    sill.position.set(0, -h * 0.5 - 0.015, revealZ + 0.02);
    sill.castShadow = castShadow;
    sill.receiveShadow = true;
    wg.add(jambL, jambR, lintel, sill);

    // Recessed steel angle-iron casement frame + center mullion + horizontal sash bar
    const frameZ = revealZ + 0.03;
    const fHGeo = track(new THREE.BoxGeometry(w + 0.02, 0.075, 0.09));
    const frameTop = new THREE.Mesh(fHGeo, frameMat);
    frameTop.position.set(0, h * 0.5 - 0.01, frameZ);
    frameTop.castShadow = castShadow;
    const frameBot = new THREE.Mesh(fHGeo, frameMat);
    frameBot.position.set(0, -h * 0.5 + 0.01, frameZ);
    frameBot.castShadow = castShadow;

    const fVGeo = track(new THREE.BoxGeometry(0.075, h + 0.02, 0.09));
    const frameL = new THREE.Mesh(fVGeo, frameMat);
    frameL.position.set(-w * 0.5 + 0.01, 0, frameZ);
    frameL.castShadow = castShadow;
    const frameR = new THREE.Mesh(fVGeo, frameMat);
    frameR.position.set(w * 0.5 - 0.01, 0, frameZ);
    frameR.castShadow = castShadow;

    const mullion = new THREE.Mesh(track(new THREE.BoxGeometry(0.058, h, 0.085)), frameMat);
    mullion.position.set(0, 0, frameZ);
    mullion.castShadow = castShadow;

    const upperSash = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.036, 0.065)), frameMat);
    upperSash.position.set(0, h * 0.18, frameZ);
    upperSash.castShadow = castShadow;
    wg.add(frameTop, frameBot, frameL, frameR, mullion, upperSash);

    // Lightly dusty translucent glass pane showing the live 3D courtyard & infinite skybox
    const pane = new THREE.Mesh(track(new THREE.PlaneGeometry(w - 0.04, h - 0.04)), glassMat);
    pane.position.set(0, 0, frameZ - 0.01);
    pane.renderOrder = 2;
    wg.add(pane);

    // Rusted vertical security bars + horizontal crossbar on exterior face (carves crisp bar shadows!)
    const barZ = revealZ - 0.1;
    const barGeo = track(new THREE.CylinderGeometry(0.015, 0.015, h + 0.04, 8));
    for (let i = 1; i < barCount; i++) {
      const bx = -w * 0.5 + (i / barCount) * w;
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.set(bx, 0, barZ);
      bar.castShadow = castShadow;
      wg.add(bar);
    }
    const crossBar = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.026, 0.022)), barMat);
    crossBar.position.set(0, 0.06, barZ + 0.005);
    crossBar.castShadow = castShadow;
    wg.add(crossBar);

    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    parent.add(wg);
    return wg;
  };

  return {
    cornerGrimeTex,
    cornerGrimeMat,
    roundShadowTex,
    roundShadowMat,
    squareShadowTex,
    squareShadowMat,
    plinthMat,
    addBaseboard,
    addCornerGrimeRun,
    addSquareShadow,
    addRoundShadow,
    addMonolithicPillarCollars,
    addRealWindowOpening,
  };
}
