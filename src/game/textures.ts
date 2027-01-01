import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

export interface TextureLibrary {
  concreteFloor: PbrTextureSet;
  bunkerWall: PbrTextureSet;
  pillarConcrete: PbrTextureSet;
  brickWall: PbrTextureSet;
  ceilingConcrete: PbrTextureSet;
  rustedMetal: PbrTextureSet;
  oliveSteel: PbrTextureSet;
  galvanizedSteel: PbrTextureSet;
  crateWood: PbrTextureSet;
  workbenchWood: PbrTextureSet;
  medTile: PbrTextureSet;
  rugMap: THREE.CanvasTexture;
  exitSignMap: THREE.CanvasTexture;
  hazardStripeMap: THREE.CanvasTexture;
  meterDialMap: THREE.CanvasTexture;
  posterMap: THREE.CanvasTexture;
  blueprintMap: THREE.CanvasTexture;
  pegboardMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  puddleAlphaMap: THREE.CanvasTexture;
  paperTargetMap: THREE.CanvasTexture;
  rangeSignMap: THREE.CanvasTexture;
  cardboardMap: THREE.CanvasTexture;
  daylightWindowMap: THREE.CanvasTexture;
  graffitiWhiteMap: THREE.CanvasTexture;
  graffitiRedMap: THREE.CanvasTexture;
  dustDotMap: THREE.CanvasTexture;
  setTexturePack: (pack: 'modernarch' | 'procedural') => void;
  onTextureUpdate: (cb: () => void) => () => void;
  dispose: () => void;
}

/**
 * Re-projects BoxGeometry UVs into true world meters so perimeter walls of any length
 * share identical 1:1 texel density (zero horizontal stretching) and doorway lintels /
 * taller wings keep their dado transition at the same physical height above the floor.
 */
export function applyWallBoxUVs(
  geo: THREE.BoxGeometry,
  width: number,
  height: number,
  depth: number,
  centerY: number,
  tileW = 3.8,
  dadoWallH = 3.8,
  uOffset = 0,
): THREE.BoxGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const nz = Math.abs(norm.getZ(i));

    const worldY = centerY + py;
    // Below dadoWallH map linearly [0..1]; above dadoWallH fold into upper limewash zone [0.72..0.98]
    let v: number;
    if (worldY <= dadoWallH) {
      v = Math.max(0.004, Math.min(0.996, worldY / dadoWallH));
    } else {
      const over = Math.min(1, (worldY - dadoWallH) / 1.4);
      v = 0.96 - over * 0.22;
    }

    if (nx > 0.5) {
      uv.setXY(i, (pz + depth * 0.5 + uOffset) / tileW, v);
    } else if (nz > 0.5) {
      uv.setXY(i, (px + width * 0.5 + uOffset) / tileW, v);
    } else {
      uv.setXY(i, (px + uOffset) / tileW, (pz + depth * 0.5) / tileW);
    }
  }
  uv.needsUpdate = true;
  return geo;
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

// Fast tileable 2D value-noise + fBm generator for crisp photo-real peeling paint & concrete
function createTileNoise(grid: number, seed: number): Float32Array {
  const rand = mulberry32(seed);
  const g = new Float32Array(grid * grid);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return g;
}

function sampleTileNoise(g: Float32Array, grid: number, u: number, v: number): number {
  const x = (((u % 1) + 1) % 1) * grid;
  const y = (((v % 1) + 1) % 1) * grid;
  const x0 = Math.floor(x) % grid;
  const y0 = Math.floor(y) % grid;
  const x1 = (x0 + 1) % grid;
  const y1 = (y0 + 1) % grid;
  const tx = x - Math.floor(x);
  const ty = y - Math.floor(y);
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const n00 = g[y0 * grid + x0];
  const n10 = g[y0 * grid + x1];
  const n01 = g[y1 * grid + x0];
  const n11 = g[y1 * grid + x1];
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function buildFbmField(size: number, seed: number): Float32Array {
  const n1 = createTileNoise(4, seed + 1);
  const n2 = createTileNoise(8, seed + 2);
  const n3 = createTileNoise(16, seed + 3);
  const n4 = createTileNoise(32, seed + 4);
  const n5 = createTileNoise(64, seed + 5);
  const out = new Float32Array(size * size);
  const inv = 1 / size;
  for (let y = 0; y < size; y++) {
    const v = y * inv;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      out[row + x] =
        sampleTileNoise(n1, 4, u, v) * 0.34 +
        sampleTileNoise(n2, 8, u, v) * 0.25 +
        sampleTileNoise(n3, 16, u, v) * 0.19 +
        sampleTileNoise(n4, 32, u, v) * 0.13 +
        sampleTileNoise(n5, 64, u, v) * 0.09;
    }
  }
  return out;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function createCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function drawNoiseBlobs(
  ctx: CanvasRenderingContext2D,
  size: number,
  rand: () => number,
  count: number,
  minR: number,
  maxR: number,
  colorFn: (r: number) => string,
) {
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = minR + rand() * (maxR - minR);
    const g = ctx.createRadialGradient(x, y, rad * 0.1, x, y, rad);
    const c = colorFn(rand());
    g.addColorStop(0, c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

function buildConcreteFloor(anisotropy: number): Omit<PbrTextureSet, 'normalMap'> {
  const size = 512;
  const rand = mulberry32(101);
  const [ac, actx] = createCanvas(size);
  const [bc, bctx] = createCanvas(size);
  const [rc, rctx] = createCanvas(size);

  const aImg = actx.createImageData(size, size);
  const bImg = bctx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);
  const fbmMacro = buildFbmField(size, 110);
  const fbmMicro = buildFbmField(size, 120);
  const fbmCrack = buildFbmField(size, 130);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const p = idx * 4;
      const m = fbmMacro[idx];
      const mi = fbmMicro[idx];
      const ck = fbmCrack[idx];
      const grain = (rand() - 0.5) * 26;

      // Raw rough aggregate base vs dusty faded concrete slap
      let r = 82 + m * 68 + (mi - 0.5) * 52 + grain;
      let g = 85 + m * 66 + (mi - 0.5) * 50 + grain;
      let b = 86 + m * 60 + (mi - 0.5) * 46 + grain;
      let bump = 115 + (mi - 0.5) * 110 + grain * 0.9;
      let rough = 205 + (0.5 - m) * 55;

      // Soft feathered flaking old concrete paint patches (no hard cartoon ink borders!)
      const paintMask = m * 0.65 + mi * 0.35;
      const paintEdge = Math.max(0, Math.min(1, (paintMask - 0.54) / 0.09)) * Math.max(0, Math.min(1, (ck - 0.25) / 0.16));
      if (paintEdge > 0.001) {
        const s = paintEdge * paintEdge * (3 - 2 * paintEdge);
        const pr = 114 + mi * 28 + grain * 0.5;
        const pg = 112 + mi * 26 + grain * 0.5;
        const pb = 106 + mi * 24 + grain * 0.5;
        r = r + (pr - r) * s * 0.72;
        g = g + (pg - g) * s * 0.72;
        b = b + (pb - b) * s * 0.72;
        bump = bump + (148 + (mi - 0.5) * 38 - bump) * s * 0.65;
        rough = rough + (182 - rough) * s * 0.6;
        // Very faint organic dust/chip darkening right along outer feather
        const lip = Math.sin(s * Math.PI) * 0.09;
        r *= 1 - lip;
        g *= 1 - lip;
        b *= 1 - lip;
      }

      // Gritty damp oil/dirt troughs with realistic glossy concrete sheen catching window light
      if (m < 0.38) {
        const d = (0.38 - m) * 2.1;
        r -= d * 34;
        g -= d * 32;
        b -= d * 28;
        rough -= d * 112;
      }

      // Mineral dirt warmth speckles
      if (ck > 0.68 && mi > 0.56) {
        r += 16;
        g += 8;
        b -= 6;
      }

      aImg.data[p] = clampByte(r);
      aImg.data[p + 1] = clampByte(g);
      aImg.data[p + 2] = clampByte(b);
      aImg.data[p + 3] = 255;

      const bv = clampByte(bump);
      bImg.data[p] = bv;
      bImg.data[p + 1] = bv;
      bImg.data[p + 2] = bv;
      bImg.data[p + 3] = 255;

      const rv = clampByte(rough);
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  // Subtle weathered concrete expansion seams (2x2 slabs per tile)
  const drawJoint = (ctx: CanvasRenderingContext2D, color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const p of [0, size / 2]) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  };
  drawJoint(actx, 'rgba(20,22,22,0.58)', 2.5);
  drawJoint(bctx, '#282828', 4);
  drawJoint(rctx, '#f0f0f0', 4);

  // Fine directional hairline cracks
  for (let c = 0; c < 10; c++) {
    let x = rand() * size;
    let y = rand() * size;
    let ang = rand() * Math.PI * 2;
    actx.strokeStyle = 'rgba(22,24,23,0.58)';
    bctx.strokeStyle = 'rgba(28,28,28,0.85)';
    actx.lineWidth = 0.8 + rand() * 0.6;
    bctx.lineWidth = 1.6;
    actx.beginPath();
    bctx.beginPath();
    actx.moveTo(x, y);
    bctx.moveTo(x, y);
    const steps = 16 + Math.floor(rand() * 18);
    for (let s = 0; s < steps; s++) {
      ang += (rand() - 0.5) * 0.55;
      const stepLen = 5 + rand() * 9;
      x += Math.cos(ang) * stepLen;
      y += Math.sin(ang) * stepLen;
      actx.lineTo(x, y);
      bctx.lineTo(x, y);
    }
    actx.stroke();
    bctx.stroke();
  }

  return {
    map: configureTexture(ac, true, anisotropy, 6, 4.5),
    bumpMap: configureTexture(bc, false, anisotropy, 6, 4.5),
    roughnessMap: configureTexture(rc, false, anisotropy, 6, 4.5),
  };
}

// Photo-real post-Soviet peeling paint plaster wall (inspired directly by Bodycam reference):
// pale dusty cool-grey upper plaster + muted blue-teal dado, torn crisp flaking edges exposing
// rough dark brownish-grey concrete substrate underneath, zero blurry polka dots!
function buildBunkerWall(anisotropy: number, repeatX = 3, repeatY = 1, seed = 202, hasDado = true): Omit<PbrTextureSet, 'normalMap'> {
  const size = 512;
  const rand = mulberry32(seed);
  const [ac, actx] = createCanvas(size);
  const [bc, bctx] = createCanvas(size);
  const [rc, rctx] = createCanvas(size);

  const aImg = actx.createImageData(size, size);
  const bImg = bctx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);

  const fbmPeel = buildFbmField(size, seed + 11);
  const fbmDetail = buildFbmField(size, seed + 22);
  const fbmStain = buildFbmField(size, seed + 33);
  const streakNoise = createTileNoise(32, seed + 44);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    // Slight dark rise near floor & damp ceiling lip
    const floorDamp = Math.max(0, (v - 0.8) / 0.2);
    const ceilDamp = Math.max(0, (0.16 - v) / 0.16);
    const isDado = hasDado && v >= 0.61;
    const isDadoLine = hasDado && Math.abs(v - 0.61) < 0.008;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = row + x;
      const p = idx * 4;
      const pf = fbmPeel[idx];
      const df = fbmDetail[idx];
      const sf = fbmStain[idx];
      const streak = sampleTileNoise(streakNoise, 32, u * 1.4, v * 0.18);
      const grain = (rand() - 0.5) * 14;

      // Raw exposed cool-grey cast concrete substrate (no muddy brown noise)
      const concR = 96 + df * 26 + sf * 16 + grain;
      const concG = 98 + df * 26 + sf * 16 + grain;
      const concB = 96 + df * 24 + sf * 14 + grain;

      // Paint layer color: cool chalky plaster above, muted Soviet blue-teal oil paint below
      let pr: number;
      let pg: number;
      let pb: number;
      let pRough: number;
      if (isDado) {
        pr = 62 + df * 20 + sf * 10 + grain * 0.5;
        pg = 92 + df * 22 + sf * 10 + grain * 0.5;
        pb = 92 + df * 20 + sf * 10 + grain * 0.5;
        pRough = 150 + df * 30;
      } else {
        pr = 140 + df * 24 - sf * 14 + grain * 0.55;
        pg = 142 + df * 24 - sf * 12 + grain * 0.55;
        pb = 138 + df * 22 - sf * 12 + grain * 0.55;
        pRough = 216 + df * 24;
      }
      if (isDadoLine) {
        pr *= 0.42;
        pg *= 0.42;
        pb *= 0.42;
      }

      // Vertical water seepage darkening from top & slight rust wash
      const dripFactor = Math.max(0, (streak - 0.48) * 1.6) * (ceilDamp * 0.75 + floorDamp * 0.5 + (isDado ? 0.14 : 0.18));
      pr -= dripFactor * 30;
      pg -= dripFactor * 32;
      pb -= dripFactor * 30;
      if (streak > 0.74 && sf > 0.58) {
        pr += 10 * dripFactor;
        pg -= 4 * dripFactor;
        pb -= 12 * dripFactor;
      }

      // Restrained weathered plaster/paint transition (localized near floor/ceiling damp)
      const zoneBias =
        floorDamp * floorDamp * 0.28 +
        ceilDamp * ceilDamp * 0.14;
      const peelVal = pf * 0.62 + df * 0.38 - zoneBias;
      const rawBlend = Math.max(0, Math.min(1, (peelVal - 0.29) / 0.055));
      const pBlend = rawBlend * rawBlend * (3 - 2 * rawBlend);
      const lipShade = 1 - Math.sin(pBlend * Math.PI) * 0.09;

      const expBump = 92 + df * 48 + grain;
      const paintBump = 160 + (df - 0.5) * 28 + grain * 0.4;

      let r = (concR + (pr - concR) * pBlend) * lipShade;
      let g = (concG + (pg - concG) * pBlend) * lipShade;
      let b = (concB + (pb - concB) * pBlend) * lipShade;
      let bump = expBump + (paintBump - expBump) * pBlend - Math.sin(pBlend * Math.PI) * 18;
      let rough = 242 + (pRough - 242) * pBlend;

      // Rising damp grime at bottom skirting edge
      if (floorDamp > 0) {
        const dm = floorDamp * floorDamp * (0.58 + df * 0.35);
        r *= 1 - dm * 0.62;
        g *= 1 - dm * 0.6;
        b *= 1 - dm * 0.58;
        rough = Math.max(120, rough - dm * 45);
      }

      // Faint dark soot near ceiling slab joint
      if (ceilDamp > 0) {
        const cm = ceilDamp * ceilDamp * (0.45 + sf * 0.3);
        r *= 1 - cm * 0.48;
        g *= 1 - cm * 0.48;
        b *= 1 - cm * 0.46;
      }

      aImg.data[p] = clampByte(r);
      aImg.data[p + 1] = clampByte(g);
      aImg.data[p + 2] = clampByte(b);
      aImg.data[p + 3] = 255;

      const bv = clampByte(bump);
      bImg.data[p] = bv;
      bImg.data[p + 1] = bv;
      bImg.data[p + 2] = bv;
      bImg.data[p + 3] = 255;

      const rv = clampByte(rough);
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  return {
    map: configureTexture(ac, true, anisotropy, repeatX, repeatY),
    bumpMap: configureTexture(bc, false, anisotropy, repeatX, repeatY),
    roughnessMap: configureTexture(rc, false, anisotropy, repeatX, repeatY),
  };
}

function buildBrickWall(anisotropy: number): Omit<PbrTextureSet, 'normalMap'> {
  const size = 512;
  const rand = mulberry32(303);
  const [ac, actx] = createCanvas(size);
  const [bc, bctx] = createCanvas(size);
  const [rc, rctx] = createCanvas(size);

  // Mortar bed
  actx.fillStyle = '#686258';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#303030';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#f0f0f0';
  rctx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;
  const mortar = 5;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset + mortar * 0.5;
      const by = r * rowH + mortar * 0.5;
      const bw = colW - mortar;
      const bh = rowH - mortar;

      const baseR = 112 + Math.floor((rand() - 0.5) * 32);
      const baseG = 62 + Math.floor((rand() - 0.5) * 18);
      const baseB = 46 + Math.floor((rand() - 0.5) * 14);
      actx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      actx.fillRect(bx, by, bw, bh);

      const bv = 155 + Math.floor(rand() * 55);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(bx, by, bw, bh);

      const rv = 185 + Math.floor(rand() * 45);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(bx, by, bw, bh);

      // Subtle brick efflorescence / soot
      if (rand() > 0.72) {
        actx.fillStyle = `rgba(182,175,160,${0.12 + rand() * 0.16})`;
        actx.fillRect(bx + rand() * 14, by + 2, bw * (0.3 + rand() * 0.4), bh * 0.6);
      }
      if (rand() > 0.76) {
        actx.fillStyle = `rgba(28,24,22,${0.18 + rand() * 0.2})`;
        actx.fillRect(bx, by, bw, bh);
      }
    }
  }

  return {
    map: configureTexture(ac, true, anisotropy, 2.5, 1.5),
    bumpMap: configureTexture(bc, false, anisotropy, 2.5, 1.5),
    roughnessMap: configureTexture(rc, false, anisotropy, 2.5, 1.5),
  };
}

function buildCeilingConcrete(anisotropy: number): Omit<PbrTextureSet, 'normalMap'> {
  const size = 512;
  const rand = mulberry32(404);
  const [ac, actx] = createCanvas(size);
  const [bc, bctx] = createCanvas(size);
  const [rc, rctx] = createCanvas(size);

  const aImg = actx.createImageData(size, size);
  const bImg = bctx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);
  const fbmPeel = buildFbmField(size, 411);
  const fbmGrit = buildFbmField(size, 422);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const idx = row + x;
      const p = idx * 4;
      const pf = fbmPeel[idx];
      const gf = fbmGrit[idx];
      const grain = (rand() - 0.5) * 18;

      // Mottled raw grey-brown weathered ceiling concrete (matches Bodycam ceiling!)
      let r = 82 + gf * 46 - pf * 18 + grain;
      let g = 80 + gf * 44 - pf * 20 + grain;
      let b = 74 + gf * 38 - pf * 22 + grain;
      let bump = 110 + (gf - 0.5) * 95;
      let rough = 235;

      // Flaking pale chalky limewash remnants
      if (pf > 0.58) {
        r = 128 + gf * 26 + grain * 0.5;
        g = 128 + gf * 26 + grain * 0.5;
        b = 124 + gf * 22 + grain * 0.5;
        bump = 165;
        rough = 212;
      } else if (pf > 0.555) {
        r *= 0.62;
        g *= 0.6;
        b *= 0.58;
        bump = 65;
      }

      // Dark brown damp mold stains
      if (pf < 0.36) {
        r *= 0.68;
        g *= 0.64;
        b *= 0.56;
        rough = 200;
      }

      aImg.data[p] = clampByte(r);
      aImg.data[p + 1] = clampByte(g);
      aImg.data[p + 2] = clampByte(b);
      aImg.data[p + 3] = 255;

      const bv = clampByte(bump);
      bImg.data[p] = bv;
      bImg.data[p + 1] = bv;
      bImg.data[p + 2] = bv;
      bImg.data[p + 3] = 255;

      const rv = clampByte(rough);
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  // Precast ceiling slab seams
  for (let y = 0; y < size; y += 128) {
    actx.fillStyle = 'rgba(20,20,18,0.68)';
    actx.fillRect(0, y, size, 4);
    bctx.fillStyle = '#252525';
    bctx.fillRect(0, y, size, 5);
  }

  return {
    map: configureTexture(ac, true, anisotropy, 5, 4),
    bumpMap: configureTexture(bc, false, anisotropy, 5, 4),
    roughnessMap: configureTexture(rc, false, anisotropy, 5, 4),
  };
}

function buildMetalSet(
  seed: number,
  baseHex: string,
  rustAmount: number,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  rivets = false,
): Omit<PbrTextureSet, 'normalMap'> {
  const size = 512;
  const rand = mulberry32(seed);
  const [ac, actx] = createCanvas(size);
  const [bc, bctx] = createCanvas(size);
  const [rc, rctx] = createCanvas(size);

  actx.fillStyle = baseHex;
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#929292';
  rctx.fillRect(0, 0, size, size);

  // Brushed / scratched surface grain
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 18 + rand() * 90;
    const a = (rand() - 0.5) * 0.28;
    actx.strokeStyle = rand() > 0.45 ? 'rgba(220,224,220,0.09)' : 'rgba(18,20,18,0.16)';
    actx.lineWidth = 1;
    actx.beginPath();
    actx.moveTo(x, y);
    actx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    actx.stroke();

    rctx.strokeStyle = rand() > 0.5 ? 'rgba(55,55,55,0.28)' : 'rgba(165,165,165,0.25)';
    rctx.beginPath();
    rctx.moveTo(x, y);
    rctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    rctx.stroke();
  }

  // Rust patches
  if (rustAmount > 0) {
    drawNoiseBlobs(actx, size, rand, Math.floor(75 * rustAmount), 14, 72, (t) =>
      t > 0.45
        ? `rgba(116,58,28,${0.35 + rand() * 0.35})`
        : `rgba(74,38,20,${0.35 + rand() * 0.35})`,
    );
    drawNoiseBlobs(rctx, size, rand, Math.floor(65 * rustAmount), 14, 70, () => 'rgba(232,232,232,0.55)');
    drawNoiseBlobs(bctx, size, rand, Math.floor(55 * rustAmount), 12, 54, () => 'rgba(185,185,185,0.35)');
  }

  if (rivets) {
    actx.strokeStyle = 'rgba(20,22,20,0.6)';
    actx.lineWidth = 4;
    actx.strokeRect(18, 18, size - 36, size - 36);
    for (let i = 36; i < size - 20; i += 48) {
      for (const [rx, ry] of [
        [i, 30],
        [i, size - 30],
        [30, i],
        [size - 30, i],
      ]) {
        actx.fillStyle = '#252725';
        actx.beginPath();
        actx.arc(rx + 1, ry + 1, 5, 0, Math.PI * 2);
        actx.fill();
        actx.fillStyle = '#6d706a';
        actx.beginPath();
        actx.arc(rx, ry, 4.5, 0, Math.PI * 2);
        actx.fill();
        bctx.fillStyle = '#e5e5e5';
        bctx.beginPath();
        bctx.arc(rx, ry, 5, 0, Math.PI * 2);
        bctx.fill();
      }
    }
  }

  return {
    map: configureTexture(ac, true, anisotropy, repeatX, repeatY),
    bumpMap: configureTexture(bc, false, anisotropy, repeatX, repeatY),
    roughnessMap: configureTexture(rc, false, anisotropy, repeatX, repeatY),
  };
}

function buildWoodSet(
  seed: number,
  baseHex: string,
  planks: number,
  stencil: boolean,
  anisotropy: number,
): Omit<PbrTextureSet, 'normalMap'> {
  const size = 512;
  const rand = mulberry32(seed);
  const [ac, actx] = createCanvas(size);
  const [bc, bctx] = createCanvas(size);
  const [rc, rctx] = createCanvas(size);

  actx.fillStyle = baseHex;
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, size, size);

  const ph = size / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const toneShift = (rand() - 0.5) * 28;
    actx.fillStyle = `rgba(${toneShift > 0 ? 220 : 25},${toneShift > 0 ? 190 : 18},${toneShift > 0 ? 130 : 10},${Math.abs(toneShift) / 170})`;
    actx.fillRect(0, y0, size, ph);

    // Wood grain lines
    for (let g = 0; g < 38; g++) {
      const gy = y0 + rand() * ph;
      actx.strokeStyle = rand() > 0.5 ? 'rgba(42,30,16,0.22)' : 'rgba(195,165,112,0.12)';
      actx.lineWidth = 1 + rand() * 1.5;
      actx.beginPath();
      actx.moveTo(0, gy);
      actx.bezierCurveTo(size * 0.33, gy + (rand() - 0.5) * 8, size * 0.66, gy + (rand() - 0.5) * 8, size, gy);
      actx.stroke();

      bctx.strokeStyle = 'rgba(105,105,105,0.25)';
      bctx.beginPath();
      bctx.moveTo(0, gy);
      bctx.lineTo(size, gy);
      bctx.stroke();
    }

    // Plank seam
    actx.fillStyle = 'rgba(20,14,8,0.8)';
    actx.fillRect(0, y0, size, 3);
    bctx.fillStyle = '#202020';
    bctx.fillRect(0, y0, size, 4);
  }

  if (stencil) {
    actx.save();
    actx.fillStyle = 'rgba(24,24,22,0.68)';
    actx.font = 'bold 46px monospace';
    actx.fillText('7N6 / 5.45', 86, 224);
    actx.font = 'bold 30px monospace';
    actx.fillText('ЗИП · 1991', 120, 290);
    actx.strokeStyle = 'rgba(24,24,22,0.6)';
    actx.lineWidth = 5;
    actx.strokeRect(58, 160, 396, 165);
    actx.restore();
  }

  return {
    map: configureTexture(ac, true, anisotropy, 1, 1),
    bumpMap: configureTexture(bc, false, anisotropy, 1, 1),
    roughnessMap: configureTexture(rc, false, anisotropy, 1, 1),
  };
}

function buildMedTile(anisotropy: number): Omit<PbrTextureSet, 'normalMap'> {
  const size = 512;
  const rand = mulberry32(505);
  const [ac, actx] = createCanvas(size);
  const [bc, bctx] = createCanvas(size);
  const [rc, rctx] = createCanvas(size);

  actx.fillStyle = '#626660';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#404040';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#e5e5e5';
  rctx.fillRect(0, 0, size, size);

  const n = 4;
  const ts = size / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const x = c * ts + 4;
      const y = r * ts + 4;
      const w = ts - 8;
      const alt = (r + c) % 2 === 0;
      actx.fillStyle = alt ? '#9ba096' : '#5f736e';
      actx.fillRect(x, y, w, w);
      actx.fillStyle = `rgba(38,34,28,${0.05 + rand() * 0.14})`;
      actx.fillRect(x, y, w, w);

      bctx.fillStyle = '#c8c8c8';
      bctx.fillRect(x, y, w, w);
      rctx.fillStyle = '#666666';
      rctx.fillRect(x, y, w, w);
    }
  }

  return {
    map: configureTexture(ac, true, anisotropy, 2, 2),
    bumpMap: configureTexture(bc, false, anisotropy, 2, 2),
    roughnessMap: configureTexture(rc, false, anisotropy, 2, 2),
  };
}

function buildRugMap(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512);
  ctx.fillStyle = '#5c2520';
  ctx.fillRect(0, 0, 512, 512);

  // Outer borders
  ctx.strokeStyle = '#b48d4d';
  ctx.lineWidth = 14;
  ctx.strokeRect(22, 22, 468, 468);
  ctx.strokeStyle = '#2b2c2a';
  ctx.lineWidth = 10;
  ctx.strokeRect(46, 46, 420, 420);
  ctx.strokeStyle = '#9c6e3b';
  ctx.lineWidth = 6;
  ctx.strokeRect(68, 68, 376, 376);

  // Central Eastern-European diamond medallion
  ctx.fillStyle = '#232726';
  ctx.beginPath();
  ctx.moveTo(256, 120);
  ctx.lineTo(392, 256);
  ctx.lineTo(256, 392);
  ctx.lineTo(120, 256);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#c7a05e';
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.fillStyle = '#733025';
  ctx.beginPath();
  ctx.moveTo(256, 178);
  ctx.lineTo(334, 256);
  ctx.lineTo(256, 334);
  ctx.lineTo(178, 256);
  ctx.closePath();
  ctx.fill();

  // Weave wear noise
  const rand = mulberry32(707);
  for (let i = 0; i < 6500; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(220,205,180,0.08)' : 'rgba(10,8,6,0.12)';
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

function buildExitSignMap(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#183f2a';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#d8e3d6';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = '#e8f5e6';
  ctx.font = 'bold 74px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KIJÁRAT', 256, 106);
  ctx.font = 'bold 34px monospace';
  ctx.fillStyle = '#b4d6b8';
  ctx.fillText('ВЫХОД · B-1994', 256, 152);
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

function buildHazardStripeMap(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256);
  // Heavily weathered & faded Soviet mustard-yellow / charcoal hazard paint
  ctx.fillStyle = '#7e6a35';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#282926';
  for (let i = -256; i < 512; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i - 232, 256);
    ctx.lineTo(i - 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  // Heavy concrete chipping & dust scraping away the paint
  const rand = mulberry32(808);
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = rand() > 0.35 ? 'rgba(68,66,62,0.52)' : 'rgba(130,126,118,0.34)';
    ctx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 10, 2 + rand() * 6);
  }
  drawNoiseBlobs(ctx, 256, rand, 18, 18, 52, () => 'rgba(72,68,62,0.48)');
  return configureTexture(c, true, anisotropy, 1, 1);
}

function buildMeterDialMap(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256);
  ctx.fillStyle = '#e5dfcf';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#242420';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();

  // Tick marks
  for (let i = 0; i <= 10; i++) {
    const ang = Math.PI * 0.78 + (i / 10) * Math.PI * 1.44;
    ctx.strokeStyle = i >= 8 ? '#a83328' : '#242420';
    ctx.lineWidth = i % 2 === 0 ? 5 : 3;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(ang) * 76, 128 + Math.sin(ang) * 76);
    ctx.lineTo(128 + Math.cos(ang) * 98, 128 + Math.sin(ang) * 98);
    ctx.stroke();
  }
  ctx.fillStyle = '#222';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('220V', 128, 185);
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

function buildPosterMap(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#cfc5ad';
  ctx.fillRect(0, 0, 384, 512);
  ctx.fillStyle = '#8b2f26';
  ctx.fillRect(20, 20, 344, 110);
  ctx.fillStyle = '#f2ead9';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VIGYÁZAT!', 192, 92);

  // Blueprint silhouette of a cellar / bunker map
  ctx.strokeStyle = '#2c2f2d';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 160, 312, 230);
  ctx.fillStyle = '#2c2f2d';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('PINCE-94', 192, 210);
  ctx.font = '18px monospace';
  ctx.fillText('SZELLŐZÉS · ÁRAM · RAKTÁR', 192, 434);
  ctx.fillText('BIZTONSÁGI ZÓNA: B-04', 192, 468);
  // Schematic boxes
  ctx.lineWidth = 2;
  ctx.strokeRect(58, 236, 86, 126);
  ctx.strokeRect(156, 236, 72, 70);
  ctx.strokeRect(240, 236, 86, 126);

  const rand = mulberry32(909);
  for (let i = 0; i < 800; i++) {
    ctx.fillStyle = 'rgba(72,62,48,0.12)';
    ctx.fillRect(rand() * 384, rand() * 512, 4, 4);
  }
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

function buildBlueprintMap(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#213a4a';
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = 'rgba(182,216,232,0.18)';
  ctx.lineWidth = 1;
  for (let x = 0; x < 512; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 320);
    ctx.stroke();
  }
  for (let y = 0; y < 320; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Stylized AK-74 side schematic
  ctx.strokeStyle = '#d4ebf5';
  ctx.lineWidth = 3;
  ctx.strokeRect(140, 128, 170, 42); // receiver
  ctx.beginPath();
  ctx.moveTo(310, 144);
  ctx.lineTo(445, 144); // barrel
  ctx.moveTo(310, 132);
  ctx.lineTo(395, 132); // gas tube
  ctx.moveTo(140, 136);
  ctx.lineTo(66, 152);
  ctx.lineTo(66, 198);
  ctx.lineTo(140, 166); // stock
  ctx.moveTo(222, 170);
  ctx.quadraticCurveTo(234, 232, 260, 262); // mag
  ctx.stroke();

  ctx.fillStyle = '#cde6f2';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('AK-74M · 5.45×39 mm · MŰSZAKI RAJZ', 32, 42);
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

function buildPegboardMap(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256);
  ctx.fillStyle = '#5a5042';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 16; y < 256; y += 24) {
    for (let x = 16; x < 256; x += 24) {
      ctx.fillStyle = '#24201a';
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return configureTexture(c, true, anisotropy, 3, 1.5);
}

function buildContactShadowMap(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = createCanvas(S);
  const img = ctx.createImageData(S, S);
  const data = img.data;
  const rand = mulberry32(4419);
  for (let y = 0; y < S; y++) {
    const ny = (y / (S - 1)) * 2 - 1;
    for (let x = 0; x < S; x++) {
      const nx = (x / (S - 1)) * 2 - 1;
      // Soft rounded-rect / Gaussian blend (natural under both cylinders and rectangular crates/pillars)
      const r2 = nx * nx + ny * ny;
      const r = Math.sqrt(r2);
      const t = Math.max(0, 1 - r);
      // Smooth quintic-like falloff + slight dither eliminates 8-bit concentric banding completely
      const val = Math.pow(t, 2.35) * Math.exp(-r2 * 0.65);
      const byte = Math.max(0, Math.min(255, Math.round(val * 255 + (rand() - 0.5) * 2.2)));
      const idx = (y * S + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildPuddleAlphaMap(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256);
  const rand = mulberry32(616);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) {
    const x = 90 + rand() * 76;
    const y = 90 + rand() * 76;
    const r = 42 + rand() * 52;
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function buildPaperTargetMap(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  // Weathered kraft cardboard background
  ctx.fillStyle = '#c8ba98';
  ctx.fillRect(0, 0, 384, 512);
  ctx.strokeStyle = '#5c523c';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 368, 496);

  // Dark olive Soviet/IPSC-style torso silhouette
  ctx.fillStyle = '#2d3228';
  ctx.beginPath();
  // Head
  ctx.roundRect(148, 56, 88, 96, 26);
  // Shoulders & torso
  ctx.moveTo(64, 210);
  ctx.lineTo(148, 162);
  ctx.lineTo(236, 162);
  ctx.lineTo(320, 210);
  ctx.lineTo(304, 466);
  ctx.lineTo(80, 466);
  ctx.closePath();
  ctx.fill();

  // Scoring rings on chest
  const cx = 192;
  const cy = 278;
  const rings: [number, string, string][] = [
    [98, '#968a6e', '7'],
    [70, '#bfb396', '8'],
    [44, '#e0d6be', '9'],
    [20, '#b53a2e', '10'],
  ];
  for (const [r, col, lbl] of rings) {
    ctx.strokeStyle = col;
    ctx.lineWidth = r === 20 ? 3 : 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    if (r === 20) {
      ctx.fillStyle = 'rgba(181,58,46,0.45)';
      ctx.fill();
    } else {
      ctx.fillStyle = col;
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, cx, cy - r + 18);
    }
  }
  // Head A-zone box
  ctx.strokeStyle = '#c8ba98';
  ctx.lineWidth = 2;
  ctx.strokeRect(164, 78, 56, 56);

  // Subtle paper aging speckles
  const rand = mulberry32(991);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(60,50,35,0.08)' : 'rgba(240,235,215,0.06)';
    ctx.fillRect(rand() * 384, rand() * 512, 3, 3);
  }
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

function buildRangeSignMap(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#202421';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#c89d54';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#efe9dc';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LŐTÉR →', 256, 92);
  ctx.fillStyle = '#c89d54';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('ТИР · 5-10-15 m', 256, 134);
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

function buildCardboardMap(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512);
  const rand = mulberry32(1212);
  ctx.fillStyle = '#ae9572';
  ctx.fillRect(0, 0, 512, 512);
  // Subtle corrugated flutes
  for (let y = 0; y < 512; y += 5) {
    ctx.fillStyle = y % 10 === 0 ? 'rgba(82,64,42,0.08)' : 'rgba(225,205,172,0.08)';
    ctx.fillRect(0, y, 512, 2.5);
  }
  // Box fold creases
  ctx.strokeStyle = 'rgba(66,48,30,0.42)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 140);
  ctx.lineTo(512, 140);
  ctx.moveTo(0, 380);
  ctx.lineTo(512, 380);
  ctx.stroke();
  // Dust & boot scuffs
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(62,50,36,0.14)' : 'rgba(228,214,186,0.12)';
    ctx.fillRect(rand() * 512, rand() * 512, 2 + rand() * 6, 2 + rand() * 4);
  }
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

function buildDaylightWindowMap(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512);
  // Overexposed blown-out bright cold daylight sky
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.55, '#eef6fc');
  grad.addColorStop(1, '#cfe0eb');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle bare winter branches silhouetted outside the cellar shaft
  ctx.strokeStyle = 'rgba(72,78,84,0.34)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(40, 512);
  ctx.quadraticCurveTo(180, 290, 320, 60);
  ctx.moveTo(150, 340);
  ctx.lineTo(390, 220);
  ctx.moveTo(220, 220);
  ctx.lineTo(80, 90);
  ctx.stroke();

  // Grime & condensation haze at window edges
  const vig = ctx.createRadialGradient(256, 256, 95, 256, 256, 330);
  vig.addColorStop(0, 'rgba(255,255,255,0)');
  vig.addColorStop(1, 'rgba(92,88,78,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 512, 512);
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

function buildGraffitiWhiteMap(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512);
  ctx.clearRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(232,235,238,0.82)';
  ctx.lineWidth = 22;
  ctx.lineCap = 'square';
  // Bold distressed geometric intersecting lines (raw urban chalk/spray vibe)
  const pts: [number, number][] = [
    [256, 48],
    [390, 456],
    [48, 200],
    [464, 200],
    [122, 456],
  ];
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  // Dripping paint runs near top-left
  ctx.fillStyle = 'rgba(232,235,238,0.72)';
  for (const [dx, dh] of [
    [182, 110],
    [206, 78],
    [310, 92],
  ]) {
    ctx.fillRect(dx, 198, 9, dh);
  }
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

function buildGraffitiRedMap(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const rand = mulberry32(1313);

  // Raw hand-sprayed red anarchy/directional "A" & arrow (matching gritty cellar aesthetic!)
  ctx.strokeStyle = 'rgba(138,26,22,0.82)';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.moveTo(148, 390);
  ctx.lineTo(252, 82);
  ctx.lineTo(356, 390);
  ctx.moveTo(116, 272);
  ctx.lineTo(388, 250);
  // Left-pointing arrow below
  ctx.moveTo(350, 442);
  ctx.lineTo(136, 448);
  ctx.lineTo(188, 412);
  ctx.moveTo(136, 448);
  ctx.lineTo(190, 478);
  ctx.stroke();

  // Soft spray overspray halo + drips
  ctx.strokeStyle = 'rgba(138,26,22,0.22)';
  ctx.lineWidth = 40;
  ctx.stroke();
  ctx.fillStyle = 'rgba(128,24,20,0.62)';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(150 + rand() * 210, 260 + rand() * 140, 4 + rand() * 4, 24 + rand() * 58);
  }
  return configureTexture(c, true, anisotropy, 1, 1, false);
}

// Soft circular alpha mote so floating dust NEVER looks like giant white squares!
function buildDustDotMap(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(64);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,250,240,1)');
  g.addColorStop(0.35, 'rgba(235,228,212,0.55)');
  g.addColorStop(1, 'rgba(235,228,212,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function bumpCanvasToNormalCanvas(bumpCanvas: HTMLCanvasElement, strength = 2.6): HTMLCanvasElement {
  const w = bumpCanvas.width;
  const h = bumpCanvas.height;
  const srcCtx = bumpCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const outCtx = out.getContext('2d')!;
  const img = outCtx.createImageData(w, h);
  const d = img.data;
  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = dy;
      const nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const p = (y * w + x) * 4;
      d[p] = clampByte((nx * inv * 0.5 + 0.5) * 255);
      d[p + 1] = clampByte((ny * inv * 0.5 + 0.5) * 255);
      d[p + 2] = clampByte((nz * inv * 0.5 + 0.5) * 255);
      d[p + 3] = 255;
    }
  }
  outCtx.putImageData(img, 0, 0);
  return out;
}

function attachNormalPlaceholder(
  set: Omit<PbrTextureSet, 'normalMap'>,
  anisotropy: number,
  strength = 4.6,
): PbrTextureSet {
  const nCanvas = bumpCanvasToNormalCanvas(set.bumpMap.image as HTMLCanvasElement, strength);
  return {
    ...set,
    normalMap: configureTexture(nCanvas, false, anisotropy, set.map.repeat.x, set.map.repeat.y, true),
  };
}

function snapshotCanvas(tex: THREE.CanvasTexture): HTMLCanvasElement {
  const src = tex.image as HTMLCanvasElement;
  const copy = document.createElement('canvas');
  copy.width = src.width;
  copy.height = src.height;
  copy.getContext('2d')!.drawImage(src, 0, 0);
  return copy;
}

function drawImageToCanvas(tex: THREE.CanvasTexture, img: CanvasImageSource, overlay?: (ctx: CanvasRenderingContext2D, size: number) => void): void {
  const canvas = tex.image as HTMLCanvasElement;
  const imgW = img instanceof HTMLImageElement ? img.naturalWidth : img instanceof HTMLCanvasElement ? img.width : canvas.width;
  const imgH = img instanceof HTMLImageElement ? img.naturalHeight : img instanceof HTMLCanvasElement ? img.height : canvas.height;
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  // Never resize an already-uploaded CanvasTexture (WebGL2 uses immutable texStorage2D).
  // Fast 1:1 blit when dimensions match; bilinear scaling only when switching 512<->1024.
  const sameSize = imgW === canvas.width && imgH === canvas.height;
  ctx.imageSmoothingEnabled = !sameSize;
  if (!sameSize) ctx.imageSmoothingQuality = 'medium';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if (overlay) overlay(ctx, canvas.width);
  ctx.restore();
  tex.needsUpdate = true;
}

const sharedImagePromises = new Map<string, Promise<HTMLImageElement | null>>();

export function loadModernArchImage(url: string): Promise<HTMLImageElement | null> {
  let promise = sharedImagePromises.get(url);
  if (!promise) {
    promise = new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => {
        sharedImagePromises.delete(url);
        resolve(null);
      };
      img.src = url;
    });
    sharedImagePromises.set(url, promise);
  }
  return promise;
}

function makeSolidCanvas(hex: string, size = 512): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function makePlaceholderPbrSet(
  anisotropy: number,
  colorHex: string,
  roughHex: string,
  size = 512,
  repeatX = 1,
  repeatY = 1,
): PbrTextureSet {
  return {
    map: configureTexture(makeSolidCanvas(colorHex, size), true, anisotropy, repeatX, repeatY, true),
    bumpMap: configureTexture(makeSolidCanvas('#808080', size), false, anisotropy, repeatX, repeatY, true),
    roughnessMap: configureTexture(makeSolidCanvas(roughHex, size), false, anisotropy, repeatX, repeatY, true),
    normalMap: configureTexture(makeSolidCanvas('#8080ff', size), false, anisotropy, repeatX, repeatY, true),
  };
}

function drawCrateStencilOverlay(ctx: CanvasRenderingContext2D, size: number): void {
  const s = size / 512;
  ctx.save();
  ctx.fillStyle = 'rgba(22,19,15,0.44)';
  ctx.font = `bold ${Math.round(42 * s)}px monospace`;
  ctx.fillText('7N6 / 5.45', 96 * s, 232 * s);
  ctx.font = `bold ${Math.round(26 * s)}px monospace`;
  ctx.fillText('ЗИП · 1991', 132 * s, 286 * s);
  ctx.strokeStyle = 'rgba(22,19,15,0.36)';
  ctx.lineWidth = Math.max(2, 4 * s);
  ctx.strokeRect(68 * s, 174 * s, 376 * s, 146 * s);
  ctx.restore();
}

export function createTextureLibrary(
  renderer: THREE.WebGLRenderer,
  initialPack: 'modernarch' | 'procedural' = 'modernarch',
): TextureLibrary {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const useLazyProc = initialPack === 'modernarch';

  const concreteFloor = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#5a5c5a', '#c8c8c8', 512, 6, 4.5)
    : attachNormalPlaceholder(buildConcreteFloor(anisotropy), anisotropy);
  const bunkerWall = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#6a726d', '#d0d0d0', 1024)
    : attachNormalPlaceholder(buildBunkerWall(anisotropy, 1, 1, 202, true), anisotropy);
  const pillarConcrete = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#686a67', '#d2d2d2', 512)
    : attachNormalPlaceholder(buildBunkerWall(anisotropy, 1, 1, 277, false), anisotropy);
  const brickWall = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#6b4739', '#e0e0e0', 1024, 2.5, 1.5)
    : attachNormalPlaceholder(buildBrickWall(anisotropy), anisotropy);
  const ceilingConcrete = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#555754', '#dcdcdc', 512, 5, 4)
    : attachNormalPlaceholder(buildCeilingConcrete(anisotropy), anisotropy);
  const rustedMetal = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#58524a', '#a8a8a8', 512)
    : attachNormalPlaceholder(buildMetalSet(111, '#58524a', 1.0, anisotropy, 1, 1, true), anisotropy);
  const oliveSteel = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#49533f', '#8e8e8e', 512)
    : attachNormalPlaceholder(buildMetalSet(222, '#49533f', 0.35, anisotropy, 1, 1, false), anisotropy);
  const galvanizedSteel = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#838788', '#787878', 512, 2, 1)
    : attachNormalPlaceholder(buildMetalSet(333, '#838788', 0.14, anisotropy, 2, 1, false), anisotropy);
  const crateWood = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#7d6542', '#c8c8c8', 512)
    : attachNormalPlaceholder(buildWoodSet(444, '#7d6542', 4, true, anisotropy), anisotropy);
  const workbenchWood = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#685137', '#b8b8b8', 512)
    : attachNormalPlaceholder(buildWoodSet(555, '#685137', 5, false, anisotropy), anisotropy);
  const medTile = useLazyProc
    ? makePlaceholderPbrSet(anisotropy, '#9aa8a0', '#606060', 512, 2, 2)
    : attachNormalPlaceholder(buildMedTile(anisotropy), anisotropy);

  const rugMap = buildRugMap(anisotropy);
  const exitSignMap = buildExitSignMap(anisotropy);
  const hazardStripeMap = buildHazardStripeMap(anisotropy);
  const meterDialMap = buildMeterDialMap(anisotropy);
  const posterMap = buildPosterMap(anisotropy);
  const blueprintMap = buildBlueprintMap(anisotropy);
  const pegboardMap = buildPegboardMap(anisotropy);
  const contactShadowMap = buildContactShadowMap();
  const puddleAlphaMap = buildPuddleAlphaMap();
  const paperTargetMap = buildPaperTargetMap(anisotropy);
  const rangeSignMap = buildRangeSignMap(anisotropy);
  const cardboardMap = buildCardboardMap(anisotropy);
  const daylightWindowMap = buildDaylightWindowMap(anisotropy);
  const graffitiWhiteMap = buildGraffitiWhiteMap(anisotropy);
  const graffitiRedMap = buildGraffitiRedMap(anisotropy);
  const dustDotMap = buildDustDotMap();

  const sets: PbrTextureSet[] = [
    concreteFloor,
    bunkerWall,
    pillarConcrete,
    brickWall,
    ceilingConcrete,
    rustedMetal,
    oliveSteel,
    galvanizedSteel,
    crateWood,
    workbenchWood,
    medTile,
  ];
  const singles = [
    rugMap,
    exitSignMap,
    hazardStripeMap,
    meterDialMap,
    posterMap,
    blueprintMap,
    pegboardMap,
    contactShadowMap,
    puddleAlphaMap,
    paperTargetMap,
    rangeSignMap,
    cardboardMap,
    daylightWindowMap,
    graffitiWhiteMap,
    graffitiRedMap,
    dustDotMap,
  ];

  interface PackSpec {
    key: string;
    set: PbrTextureSet;
    overlay?: (ctx: CanvasRenderingContext2D, size: number) => void;
    buildProc: () => Omit<PbrTextureSet, 'normalMap'>;
    procMap: HTMLCanvasElement | null;
    procRough: HTMLCanvasElement | null;
    procNorm: HTMLCanvasElement | null;
  }

  const packSpecs: PackSpec[] = [
    { key: 'concrete_floor', set: concreteFloor, buildProc: () => buildConcreteFloor(anisotropy) },
    { key: 'bunker_wall', set: bunkerWall, buildProc: () => buildBunkerWall(anisotropy, 1, 1, 202, true) },
    { key: 'pillar_concrete', set: pillarConcrete, buildProc: () => buildBunkerWall(anisotropy, 1, 1, 277, false) },
    { key: 'brick_wall', set: brickWall, buildProc: () => buildBrickWall(anisotropy) },
    { key: 'ceiling_concrete', set: ceilingConcrete, buildProc: () => buildCeilingConcrete(anisotropy) },
    { key: 'rusted_metal', set: rustedMetal, buildProc: () => buildMetalSet(111, '#58524a', 1.0, anisotropy, 1, 1, true) },
    { key: 'olive_steel', set: oliveSteel, buildProc: () => buildMetalSet(222, '#49533f', 0.35, anisotropy, 1, 1, false) },
    { key: 'galvanized_steel', set: galvanizedSteel, buildProc: () => buildMetalSet(333, '#838788', 0.14, anisotropy, 2, 1, false) },
    { key: 'crate_wood', set: crateWood, overlay: drawCrateStencilOverlay, buildProc: () => buildWoodSet(444, '#7d6542', 4, true, anisotropy) },
    { key: 'workbench_wood', set: workbenchWood, buildProc: () => buildWoodSet(555, '#685137', 5, false, anisotropy) },
    { key: 'med_tile', set: medTile, buildProc: () => buildMedTile(anisotropy) },
  ].map((entry) => ({
    ...entry,
    procMap: useLazyProc ? null : snapshotCanvas(entry.set.map),
    procRough: useLazyProc ? null : snapshotCanvas(entry.set.roughnessMap),
    procNorm: useLazyProc ? null : snapshotCanvas(entry.set.normalMap),
  }));

  const ensureSpecProcedural = (spec: PackSpec) => {
    if (spec.procMap && spec.procRough && spec.procNorm) return;
    const generated = attachNormalPlaceholder(spec.buildProc(), anisotropy);
    spec.procMap = snapshotCanvas(generated.map);
    spec.procRough = snapshotCanvas(generated.roughnessMap);
    spec.procNorm = snapshotCanvas(generated.normalMap);
    generated.map.dispose();
    generated.bumpMap.dispose();
    generated.roughnessMap.dispose();
    generated.normalMap.dispose();
  };

  const listeners = new Set<() => void>();
  const notifyListeners = () => {
    for (const cb of listeners) cb();
  };

  let activePack: 'modernarch' | 'procedural' = useLazyProc ? 'modernarch' : 'procedural';
  let packReqId = 0;
  let disposed = false;
  let modernArchLoaded = false;
  let cachedImages: Map<string, { map: HTMLImageElement | null; normal: HTMLImageElement | null; rough: HTMLImageElement | null }> | null = null;

  const applyModernArchImages = (
    cache: Map<string, { map: HTMLImageElement | null; normal: HTMLImageElement | null; rough: HTMLImageElement | null }>,
  ) => {
    for (const spec of packSpecs) {
      const entry = cache.get(spec.key);
      if (!entry || !entry.map || !entry.normal || !entry.rough) {
        ensureSpecProcedural(spec);
      }
      if (entry?.map) drawImageToCanvas(spec.set.map, entry.map, spec.overlay);
      else drawImageToCanvas(spec.set.map, spec.procMap!);
      if (entry?.normal) drawImageToCanvas(spec.set.normalMap, entry.normal);
      else drawImageToCanvas(spec.set.normalMap, spec.procNorm!);
      if (entry?.rough) drawImageToCanvas(spec.set.roughnessMap, entry.rough);
      else drawImageToCanvas(spec.set.roughnessMap, spec.procRough!);
    }
    notifyListeners();
  };

  const loadModernArch = (reqId: number) => {
    const base = '/textures/modernarch';
    Promise.all(
      packSpecs.map(async (spec) => {
        const [map, normal, rough] = await Promise.all([
          loadModernArchImage(`${base}/${spec.key}_map.webp`),
          loadModernArchImage(`${base}/${spec.key}_normal.webp`),
          loadModernArchImage(`${base}/${spec.key}_rough.webp`),
        ]);
        return { key: spec.key, map, normal, rough };
      }),
    ).then((results) => {
      if (disposed) return;
      const cache = new Map<string, { map: HTMLImageElement | null; normal: HTMLImageElement | null; rough: HTMLImageElement | null }>();
      for (const r of results) {
        cache.set(r.key, { map: r.map, normal: r.normal, rough: r.rough });
      }
      cachedImages = cache;
      modernArchLoaded = true;
      if (reqId === packReqId && activePack === 'modernarch') {
        applyModernArchImages(cache);
      }
    });
  };

  const setTexturePack = (pack: 'modernarch' | 'procedural') => {
    if (pack === activePack && (pack === 'procedural' || modernArchLoaded || packReqId > 0)) return;
    activePack = pack;
    const reqId = ++packReqId;

    if (pack === 'procedural') {
      for (const spec of packSpecs) {
        ensureSpecProcedural(spec);
        drawImageToCanvas(spec.set.map, spec.procMap!);
        drawImageToCanvas(spec.set.roughnessMap, spec.procRough!);
        drawImageToCanvas(spec.set.normalMap, spec.procNorm!);
      }
      notifyListeners();
      return;
    }

    if (cachedImages) {
      applyModernArchImages(cachedImages);
      return;
    }

    loadModernArch(reqId);
  };

  if (useLazyProc) {
    packReqId = 1;
    loadModernArch(packReqId);
  }

  const onTextureUpdate = (cb: () => void) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  };

  return {
    concreteFloor,
    bunkerWall,
    pillarConcrete,
    brickWall,
    ceilingConcrete,
    rustedMetal,
    oliveSteel,
    galvanizedSteel,
    crateWood,
    workbenchWood,
    medTile,
    rugMap,
    exitSignMap,
    hazardStripeMap,
    meterDialMap,
    posterMap,
    blueprintMap,
    pegboardMap,
    contactShadowMap,
    puddleAlphaMap,
    paperTargetMap,
    rangeSignMap,
    cardboardMap,
    daylightWindowMap,
    graffitiWhiteMap,
    graffitiRedMap,
    dustDotMap,
    setTexturePack,
    onTextureUpdate,
    dispose() {
      disposed = true;
      listeners.clear();
      for (const s of sets) {
        s.map.dispose();
        s.bumpMap.dispose();
        s.roughnessMap.dispose();
        s.normalMap.dispose();
      }
      for (const t of singles) t.dispose();
    },
  };
}
