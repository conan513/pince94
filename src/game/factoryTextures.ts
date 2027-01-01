import * as THREE from 'three';
import { loadModernArchImage } from './textures';

export interface FactoryTextureSet {
  dadoWallMap: THREE.CanvasTexture;
  dadoWallBump: THREE.CanvasTexture;
  dadoWallNormal: THREE.CanvasTexture;
  corrugatedBlue: THREE.CanvasTexture;
  corrugatedRed: THREE.CanvasTexture;
  corrugatedBump: THREE.CanvasTexture;
  corrugatedBlueNormal: THREE.CanvasTexture;
  corrugatedRedNormal: THREE.CanvasTexture;
  grateMap: THREE.CanvasTexture;
  grateBump: THREE.CanvasTexture;
  grateNormal: THREE.CanvasTexture;
  showerTileMap: THREE.CanvasTexture;
  showerTileBump: THREE.CanvasTexture;
  showerTileNormal: THREE.CanvasTexture;
  officeWoodMap: THREE.CanvasTexture;
  officeWoodNormal: THREE.CanvasTexture;
  concreteFloorMap: THREE.CanvasTexture;
  concreteFloorBump: THREE.CanvasTexture;
  concreteFloorNormal: THREE.CanvasTexture;
  brickWallMap: THREE.CanvasTexture;
  brickWallBump: THREE.CanvasTexture;
  brickWallNormal: THREE.CanvasTexture;
  makeStencil: (title: string, sub: string, bg: string, fg: string, border?: string) => THREE.CanvasTexture;
  setTexturePack: (pack: 'modernarch' | 'procedural') => void;
  onTextureUpdate: (cb: () => void) => () => void;
  dispose: () => void;
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function cfgTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  rx = 1,
  ry = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  return tex;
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

function buildNormalCanvasFromBump(bumpCanvas: HTMLCanvasElement | null, strength = 2.6): HTMLCanvasElement {
  const c = document.createElement('canvas');
  if (!bumpCanvas) {
    c.width = 4;
    c.height = 4;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, 4, 4);
    return c;
  }
  const w = bumpCanvas.width;
  const h = bumpCanvas.height;
  c.width = w;
  c.height = h;
  const srcData = bumpCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const ctx = c.getContext('2d')!;
  const out = ctx.createImageData(w, h);
  const d = out.data;
  const sample = (x: number, y: number) =>
    srcData[((((y % h) + h) % h) * w + (((x % w) + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = dy;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const p = (y * w + x) * 4;
      d[p] = Math.max(0, Math.min(255, ((nx * inv * 0.5 + 0.5) * 255) | 0));
      d[p + 1] = Math.max(0, Math.min(255, ((ny * inv * 0.5 + 0.5) * 255) | 0));
      d[p + 2] = Math.max(0, Math.min(255, ((inv * 0.5 + 0.5) * 255) | 0));
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

function buildProceduralFactoryCanvases() {
  // 1. Iconic Soviet Factory Dado Wall
  const dadoC = document.createElement('canvas');
  dadoC.width = 512;
  dadoC.height = 512;
  const dCtx = dadoC.getContext('2d')!;
  const dadoB = document.createElement('canvas');
  dadoB.width = 512;
  dadoB.height = 512;
  const dbCtx = dadoB.getContext('2d')!;
  const rDado = makeRng(1601);
  dCtx.fillStyle = '#8b877d';
  dCtx.fillRect(0, 0, 512, 290);
  dbCtx.fillStyle = '#888888';
  dbCtx.fillRect(0, 0, 512, 512);
  dCtx.fillStyle = '#3b574f';
  dCtx.fillRect(0, 290, 512, 222);
  dCtx.fillStyle = '#252c29';
  dCtx.fillRect(0, 286, 512, 9);
  dCtx.fillStyle = '#1f2320';
  dCtx.fillRect(0, 488, 512, 24);
  for (let i = 0; i < 420; i++) {
    const x = rDado() * 512;
    const y = rDado() * 512;
    const w = 6 + rDado() * 28;
    const h = 4 + rDado() * 34;
    if (y < 286) {
      const shade = 95 + Math.floor(rDado() * 52);
      dCtx.fillStyle = `rgba(${shade}, ${shade - 4}, ${shade - 12}, 0.22)`;
      dCtx.fillRect(x, y, w, h);
    } else if (rDado() < 0.28) {
      dCtx.fillStyle = 'rgba(130, 126, 114, 0.55)';
      dCtx.fillRect(x, y, w * 0.7, h * 0.45);
      dbCtx.fillStyle = 'rgba(40,40,40,0.6)';
      dbCtx.fillRect(x, y, w * 0.7, h * 0.45);
    } else {
      dCtx.fillStyle = `rgba(38, 62, 55, ${0.14 + rDado() * 0.2})`;
      dCtx.fillRect(x, y, w, h);
    }
  }
  for (let i = 0; i < 42; i++) {
    const x = rDado() * 512;
    const h = 90 + rDado() * 320;
    const grad = dCtx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(32,28,22,0.34)');
    grad.addColorStop(1, 'rgba(32,28,22,0)');
    dCtx.fillStyle = grad;
    dCtx.fillRect(x, 0, 3 + rDado() * 8, h);
  }

  // 2. Corrugated Shipping Container / Red Gate 3 Steel Panels
  const makeCorrugated = (base: string, dark: string, rust: string, seed: number) => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const rng = makeRng(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 32) {
      const grad = ctx.createLinearGradient(x, 0, x + 32, 0);
      grad.addColorStop(0, dark);
      grad.addColorStop(0.28, base);
      grad.addColorStop(0.65, base);
      grad.addColorStop(1, dark);
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 32, 512);
    }
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = rng() < 0.45 ? rust : 'rgba(18,18,18,0.16)';
      ctx.fillRect(rng() * 512, rng() * 512, 4 + rng() * 22, 8 + rng() * 48);
    }
    return c;
  };
  const corrBlueC = makeCorrugated('#2e5f82', '#17344a', 'rgba(98,52,32,0.28)', 210);
  const corrRedC = makeCorrugated('#8d3629', '#4a1912', 'rgba(54,28,18,0.38)', 220);
  const corrBC = document.createElement('canvas');
  corrBC.width = 512;
  corrBC.height = 512;
  const cbCtx = corrBC.getContext('2d')!;
  for (let x = 0; x < 512; x += 32) {
    const grad = cbCtx.createLinearGradient(x, 0, x + 32, 0);
    grad.addColorStop(0, '#222');
    grad.addColorStop(0.3, '#ddd');
    grad.addColorStop(0.7, '#ddd');
    grad.addColorStop(1, '#222');
    cbCtx.fillStyle = grad;
    cbCtx.fillRect(x, 0, 32, 512);
  }

  // 3. Industrial Grate
  const grC = document.createElement('canvas');
  grC.width = 256;
  grC.height = 256;
  const gCtx = grC.getContext('2d')!;
  const grB = document.createElement('canvas');
  grB.width = 256;
  grB.height = 256;
  const gbCtx = grB.getContext('2d')!;
  gCtx.fillStyle = '#25292b';
  gCtx.fillRect(0, 0, 256, 256);
  gbCtx.fillStyle = '#202020';
  gbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    for (let x = 0; x < 256; x += 16) {
      gCtx.fillStyle = '#474e52';
      gCtx.fillRect(x + 2, y + 2, 12, 12);
      gCtx.fillStyle = '#181a1b';
      gCtx.fillRect(x + 5, y + 5, 6, 6);
      gbCtx.fillStyle = '#dcdcdc';
      gbCtx.fillRect(x + 2, y + 2, 12, 12);
      gbCtx.fillStyle = '#101010';
      gbCtx.fillRect(x + 5, y + 5, 6, 6);
    }
  }

  // 4. Shower Tile
  const stC = document.createElement('canvas');
  stC.width = 512;
  stC.height = 512;
  const sCtx = stC.getContext('2d')!;
  const stB = document.createElement('canvas');
  stB.width = 512;
  stB.height = 512;
  const sbCtx = stB.getContext('2d')!;
  const rTile = makeRng(441);
  sCtx.fillStyle = '#383d38';
  sCtx.fillRect(0, 0, 512, 512);
  sbCtx.fillStyle = '#181818';
  sbCtx.fillRect(0, 0, 512, 512);
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      if (rTile() < 0.08) {
        sCtx.fillStyle = '#5c584e';
        sCtx.fillRect(gx * 64 + 3, gy * 64 + 3, 58, 58);
        sbCtx.fillStyle = '#404040';
        sbCtx.fillRect(gx * 64 + 3, gy * 64 + 3, 58, 58);
      } else {
        const gShift = Math.floor(rTile() * 18);
        sCtx.fillStyle = gy >= 5 ? `rgb(${102 + gShift}, ${126 + gShift}, ${118 + gShift})` : `rgb(${156 + gShift}, ${166 + gShift}, ${158 + gShift})`;
        sCtx.fillRect(gx * 64 + 3, gy * 64 + 3, 58, 58);
        if (rTile() < 0.4) {
          sCtx.fillStyle = 'rgba(72,62,42,0.22)';
          sCtx.fillRect(gx * 64 + 3, gy * 64 + 32, 58, 29);
        }
        sbCtx.fillStyle = '#e0e0e0';
        sbCtx.fillRect(gx * 64 + 3, gy * 64 + 3, 58, 58);
      }
    }
  }

  // 5. Office Wood
  const owC = document.createElement('canvas');
  owC.width = 512;
  owC.height = 512;
  const oCtx = owC.getContext('2d')!;
  const rWood = makeRng(771);
  for (let py = 0; py < 8; py++) {
    const shade = 86 + Math.floor(rWood() * 28);
    oCtx.fillStyle = `rgb(${shade + 22}, ${shade - 4}, ${shade - 32})`;
    oCtx.fillRect(0, py * 64, 512, 62);
    oCtx.fillStyle = '#2d2116';
    oCtx.fillRect(0, py * 64 + 62, 512, 2);
    for (let s = 0; s < 16; s++) {
      oCtx.fillStyle = 'rgba(42,26,14,0.12)';
      oCtx.fillRect(rWood() * 512, py * 64 + rWood() * 58, 40 + rWood() * 90, 2);
    }
  }

  // 6. Concrete Floor
  const cfC = document.createElement('canvas');
  cfC.width = 512;
  cfC.height = 512;
  const cfCtx = cfC.getContext('2d')!;
  const cfB = document.createElement('canvas');
  cfB.width = 512;
  cfB.height = 512;
  const cfbCtx = cfB.getContext('2d')!;
  const rConc = makeRng(912);
  cfCtx.fillStyle = '#706f68';
  cfCtx.fillRect(0, 0, 512, 512);
  cfbCtx.fillStyle = '#909090';
  cfbCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 650; i++) {
    const x = rConc() * 512;
    const y = rConc() * 512;
    const rad = 6 + rConc() * 28;
    const v = 78 + Math.floor(rConc() * 54);
    cfCtx.fillStyle = `rgba(${v}, ${v - 2}, ${v - 6}, 0.22)`;
    cfCtx.beginPath();
    cfCtx.arc(x, y, rad, 0, Math.PI * 2);
    cfCtx.fill();
    cfbCtx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.22)`;
    cfbCtx.fillRect(x, y, rad, rad * 0.7);
  }
  cfCtx.fillStyle = '#2d2d29';
  cfCtx.fillRect(0, 254, 512, 4);
  cfCtx.fillRect(254, 0, 4, 512);
  cfbCtx.fillStyle = '#181818';
  cfbCtx.fillRect(0, 254, 512, 4);
  cfbCtx.fillRect(254, 0, 4, 512);
  for (let i = 0; i < 14; i++) {
    const x = rConc() * 512;
    const y = rConc() * 512;
    const rad = 18 + rConc() * 34;
    const g = cfCtx.createRadialGradient(x, y, 4, x, y, rad);
    g.addColorStop(0, 'rgba(32,28,22,0.42)');
    g.addColorStop(1, 'rgba(32,28,22,0)');
    cfCtx.fillStyle = g;
    cfCtx.beginPath();
    cfCtx.arc(x, y, rad, 0, Math.PI * 2);
    cfCtx.fill();
  }

  // 7. Brick Wall
  const brC = document.createElement('canvas');
  brC.width = 512;
  brC.height = 512;
  const brCtx = brC.getContext('2d')!;
  const brB = document.createElement('canvas');
  brB.width = 512;
  brB.height = 512;
  const brbCtx = brB.getContext('2d')!;
  const rBr = makeRng(3303);
  brCtx.fillStyle = '#5a554c';
  brCtx.fillRect(0, 0, 512, 512);
  brbCtx.fillStyle = '#242424';
  brbCtx.fillRect(0, 0, 512, 512);
  const bw = 64;
  const bh = 26;
  for (let row = 0; row < 20; row++) {
    const off = (row % 2) * 32;
    for (let col = -1; col < 9; col++) {
      const x = col * bw + off + 2;
      const y = row * bh + 2;
      const red = 104 + Math.floor(rBr() * 44);
      const grn = 68 + Math.floor(rBr() * 26);
      const blu = 54 + Math.floor(rBr() * 22);
      brCtx.fillStyle = `rgb(${red},${grn},${blu})`;
      brCtx.fillRect(x, y, bw - 4, bh - 4);
      if (rBr() < 0.22) {
        brCtx.fillStyle = 'rgba(185,178,166,0.18)';
        brCtx.fillRect(x, y, bw - 4, bh - 4);
      }
      brbCtx.fillStyle = '#dcdcdc';
      brbCtx.fillRect(x, y, bw - 4, bh - 4);
    }
  }

  return {
    dadoC,
    dadoB,
    dadoN: buildNormalCanvasFromBump(dadoB, 4.8),
    corrBlueC,
    corrRedC,
    corrBC,
    corrN: buildNormalCanvasFromBump(corrBC, 5.2),
    grC,
    grB,
    grN: buildNormalCanvasFromBump(grB, 5.6),
    stC,
    stB,
    stN: buildNormalCanvasFromBump(stB, 4.6),
    owC,
    owN: buildNormalCanvasFromBump(null),
    cfC,
    cfB,
    cfN: buildNormalCanvasFromBump(cfB, 4.4),
    brC,
    brB,
    brN: buildNormalCanvasFromBump(brB, 5.4),
  };
}

export function createFactoryTextures(
  renderer: THREE.WebGLRenderer,
  initialPack: 'modernarch' | 'procedural' = 'modernarch',
): FactoryTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const disposables: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };

  const useLazyProc = initialPack === 'modernarch';
  let procCache: ReturnType<typeof buildProceduralFactoryCanvases> | null = useLazyProc
    ? null
    : buildProceduralFactoryCanvases();

  const pickCanvas = (c: HTMLCanvasElement | undefined, fallback: string, size = 512) =>
    c ?? makeSolidCanvas(fallback, size);

  const dadoWallMap = track(cfgTex(pickCanvas(procCache?.dadoC, '#5f6f68', 512), true, maxAniso, 1, 1));
  const dadoWallBump = track(cfgTex(pickCanvas(procCache?.dadoB, '#888888', 512), false, maxAniso, 1, 1));
  const dadoWallNormal = track(cfgTex(pickCanvas(procCache?.dadoN, '#8080ff', 512), false, maxAniso, 1, 1));

  const corrugatedBlue = track(cfgTex(pickCanvas(procCache?.corrBlueC, '#2e5f82', 512), true, maxAniso, 1, 1));
  const corrugatedRed = track(cfgTex(pickCanvas(procCache?.corrRedC, '#8d3629', 512), true, maxAniso, 1, 1));
  const corrugatedBump = track(cfgTex(pickCanvas(procCache?.corrBC, '#888888', 512), false, maxAniso, 1, 1));
  const corrugatedBlueNormal = track(cfgTex(pickCanvas(procCache?.corrN, '#8080ff', 512), false, maxAniso, 1, 1));
  const corrugatedRedNormal = track(cfgTex(pickCanvas(procCache?.corrN, '#8080ff', 512), false, maxAniso, 1, 1));

  const grateMap = track(cfgTex(pickCanvas(procCache?.grC, '#363b3e', 512), true, maxAniso, 1, 1));
  const grateBump = track(cfgTex(pickCanvas(procCache?.grB, '#888888', 512), false, maxAniso, 1, 1));
  const grateNormal = track(cfgTex(pickCanvas(procCache?.grN, '#8080ff', 512), false, maxAniso, 1, 1));

  const showerTileMap = track(cfgTex(pickCanvas(procCache?.stC, '#9aa8a0', 512), true, maxAniso, 1, 1));
  const showerTileBump = track(cfgTex(pickCanvas(procCache?.stB, '#888888', 512), false, maxAniso, 1, 1));
  const showerTileNormal = track(cfgTex(pickCanvas(procCache?.stN, '#8080ff', 512), false, maxAniso, 1, 1));

  const officeWoodMap = track(cfgTex(pickCanvas(procCache?.owC, '#6a5138', 512), true, maxAniso, 1, 1));
  const officeWoodNormal = track(cfgTex(pickCanvas(procCache?.owN, '#8080ff', 512), false, maxAniso, 1, 1));

  const concreteFloorMap = track(cfgTex(pickCanvas(procCache?.cfC, '#706f68', 512), true, maxAniso, 1, 1));
  const concreteFloorBump = track(cfgTex(pickCanvas(procCache?.cfB, '#888888', 512), false, maxAniso, 1, 1));
  const concreteFloorNormal = track(cfgTex(pickCanvas(procCache?.cfN, '#8080ff', 512), false, maxAniso, 1, 1));

  const brickWallMap = track(cfgTex(pickCanvas(procCache?.brC, '#6b4739', 1024), true, maxAniso, 1, 1));
  const brickWallBump = track(cfgTex(pickCanvas(procCache?.brB, '#888888', 1024), false, maxAniso, 1, 1));
  const brickWallNormal = track(cfgTex(pickCanvas(procCache?.brN, '#8080ff', 1024), false, maxAniso, 1, 1));

  const makeStencil = (
    title: string,
    sub: string,
    bg: string,
    fg: string,
    border?: string,
  ): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = border ?? fg;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 144);
    ctx.fillStyle = fg;
    ctx.font = 'bold 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, 60);
    ctx.fillStyle = '#d4cfc4';
    ctx.font = 'bold 25px monospace';
    ctx.fillText(sub, 256, 114);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return track(tex);
  };

  const drawTo = (tex: THREE.CanvasTexture, img: CanvasImageSource) => {
    const c = tex.image as HTMLCanvasElement;
    const imgW = img instanceof HTMLImageElement ? img.naturalWidth : img instanceof HTMLCanvasElement ? img.width : c.width;
    const imgH = img instanceof HTMLImageElement ? img.naturalHeight : img instanceof HTMLCanvasElement ? img.height : c.height;
    const ctx = c.getContext('2d')!;
    ctx.save();
    const sameSize = imgW === c.width && imgH === c.height;
    ctx.imageSmoothingEnabled = !sameSize;
    if (!sameSize) ctx.imageSmoothingQuality = 'medium';
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    ctx.restore();
    tex.needsUpdate = true;
  };

  const specs = [
    { key: 'factory_dado', map: dadoWallMap, norm: dadoWallNormal },
    { key: 'factory_corr_blue', map: corrugatedBlue, norm: corrugatedBlueNormal },
    { key: 'factory_corr_red', map: corrugatedRed, norm: corrugatedRedNormal },
    { key: 'factory_grate', map: grateMap, norm: grateNormal },
    { key: 'med_tile', map: showerTileMap, norm: showerTileNormal },
    { key: 'factory_office_wood', map: officeWoodMap, norm: officeWoodNormal },
    { key: 'concrete_floor', map: concreteFloorMap, norm: concreteFloorNormal },
    { key: 'brick_wall', map: brickWallMap, norm: brickWallNormal },
  ];

  const listeners = new Set<() => void>();
  const notify = () => {
    for (const cb of listeners) cb();
  };

  let activePack: 'modernarch' | 'procedural' = useLazyProc ? 'modernarch' : 'procedural';
  let reqId = 0;
  let disposed = false;
  let loaded = false;
  let cache: Map<string, { map: HTMLImageElement | null; norm: HTMLImageElement | null }> | null = null;

  const applyProcedural = () => {
    if (!procCache) procCache = buildProceduralFactoryCanvases();
    drawTo(dadoWallMap, procCache.dadoC);
    drawTo(dadoWallBump, procCache.dadoB);
    drawTo(dadoWallNormal, procCache.dadoN);
    drawTo(corrugatedBlue, procCache.corrBlueC);
    drawTo(corrugatedRed, procCache.corrRedC);
    drawTo(corrugatedBump, procCache.corrBC);
    drawTo(corrugatedBlueNormal, procCache.corrN);
    drawTo(corrugatedRedNormal, procCache.corrN);
    drawTo(grateMap, procCache.grC);
    drawTo(grateBump, procCache.grB);
    drawTo(grateNormal, procCache.grN);
    drawTo(showerTileMap, procCache.stC);
    drawTo(showerTileBump, procCache.stB);
    drawTo(showerTileNormal, procCache.stN);
    drawTo(officeWoodMap, procCache.owC);
    drawTo(officeWoodNormal, procCache.owN);
    drawTo(concreteFloorMap, procCache.cfC);
    drawTo(concreteFloorBump, procCache.cfB);
    drawTo(concreteFloorNormal, procCache.cfN);
    drawTo(brickWallMap, procCache.brC);
    drawTo(brickWallBump, procCache.brB);
    drawTo(brickWallNormal, procCache.brN);
    notify();
  };

  const loadModernArch = (myReq: number) => {
    Promise.all(
      specs.map(async (s) => {
        const [map, norm] = await Promise.all([
          loadModernArchImage(`/textures/modernarch/${s.key}_map.webp`),
          loadModernArchImage(`/textures/modernarch/${s.key}_normal.webp`),
        ]);
        return { key: s.key, map, norm };
      }),
    ).then((results) => {
      if (disposed) return;
      const m = new Map<string, { map: HTMLImageElement | null; norm: HTMLImageElement | null }>();
      for (const r of results) m.set(r.key, { map: r.map, norm: r.norm });
      cache = m;
      loaded = true;
      if (myReq === reqId && activePack === 'modernarch') {
        for (const s of specs) {
          const hit = m.get(s.key);
          if (hit?.map) drawTo(s.map, hit.map);
          if (hit?.norm) drawTo(s.norm, hit.norm);
        }
        notify();
      }
    });
  };

  const setTexturePack = (pack: 'modernarch' | 'procedural') => {
    if (pack === activePack && (pack === 'procedural' || loaded || reqId > 0)) return;
    activePack = pack;
    const myReq = ++reqId;
    if (pack === 'procedural') {
      applyProcedural();
      return;
    }
    if (cache) {
      for (const s of specs) {
        const hit = cache.get(s.key);
        if (hit?.map) drawTo(s.map, hit.map);
        if (hit?.norm) drawTo(s.norm, hit.norm);
      }
      notify();
      return;
    }
    loadModernArch(myReq);
  };

  if (useLazyProc) {
    reqId = 1;
    loadModernArch(reqId);
  }

  return {
    dadoWallMap,
    dadoWallBump,
    dadoWallNormal,
    corrugatedBlue,
    corrugatedRed,
    corrugatedBump,
    corrugatedBlueNormal,
    corrugatedRedNormal,
    grateMap,
    grateBump,
    grateNormal,
    showerTileMap,
    showerTileBump,
    showerTileNormal,
    officeWoodMap,
    officeWoodNormal,
    concreteFloorMap,
    concreteFloorBump,
    concreteFloorNormal,
    brickWallMap,
    brickWallBump,
    brickWallNormal,
    makeStencil,
    setTexturePack,
    onTextureUpdate: (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    dispose: () => {
      disposed = true;
      listeners.clear();
      for (const t of disposables) t.dispose();
    },
  };
}
