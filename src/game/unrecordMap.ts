import * as THREE from 'three';
import { createGroundingKit, GroundingKit } from './grounding';
import { BunkerPhysics } from './physics';

export interface BuiltUnrecordMap {
  root: THREE.Group;
  sunLight: THREE.DirectionalLight;
  sunTarget: THREE.Object3D;
  shootableWalls: THREE.Object3D[];
  interactables: THREE.Object3D[];
  spawn: { pos: [number, number, number]; yaw: number; pitch: number };
  zoneNameAt: (pos: THREE.Vector3) => string;
  dispose: () => void;
}

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawBrickWallBase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  baseHex = '#8d8c85',
): void {
  const rng = makeSeededRng(seed);
  ctx.fillStyle = '#5e5d57';
  ctx.fillRect(0, 0, w, h);

  const brickH = 14;
  const brickW = 34;
  for (let row = 0; row < Math.ceil(h / brickH); row++) {
    const y = row * brickH;
    const offset = row % 2 === 0 ? 0 : brickW * 0.5;
    for (let col = -1; col < Math.ceil(w / brickW) + 1; col++) {
      const x = col * brickW + offset;
      const v = (rng() - 0.5) * 26;
      const warm = (rng() - 0.45) * 10;
      const r = Math.max(55, Math.min(200, Math.round(140 + v + warm)));
      const g = Math.max(55, Math.min(196, Math.round(138 + v + warm * 0.4)));
      const b = Math.max(52, Math.min(190, Math.round(130 + v - warm * 0.5)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x + 1.5, y + 1.5, brickW - 3, brickH - 3);
      if (rng() < 0.08) {
        ctx.fillStyle = 'rgba(42,40,36,0.34)';
        ctx.fillRect(x + 1.5, y + 1.5, brickW - 3, brickH - 3);
      }
    }
  }

  // Soft weathered dampness & mortar wash
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(65,64,58,0.28)');
  grad.addColorStop(0.28, 'rgba(130,128,120,0.04)');
  grad.addColorStop(0.76, 'rgba(72,70,64,0.16)');
  grad.addColorStop(1, 'rgba(38,37,33,0.48)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical rain stains
  for (let i = 0; i < 48; i++) {
    const sx = rng() * w;
    const sw = 6 + rng() * 24;
    const sh = 60 + rng() * (h * 0.7);
    const sg = ctx.createLinearGradient(0, 0, 0, sh);
    sg.addColorStop(0, `rgba(45,44,40,${0.08 + rng() * 0.14})`);
    sg.addColorStop(1, 'rgba(45,44,40,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(sx, 0, sw, sh);
  }
  void baseHex;
}

function drawBubbleText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  fill: string,
  outline: string,
  lineWidth: number,
  angle = 0,
  alpha = 0.88,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = outline;
  ctx.lineWidth = lineWidth;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawSprayTag(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  color: string,
  angle = 0,
  alpha = 0.72,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeText(text, 0, 0);
  ctx.restore();
}

function drawGraffitiMural(
  kind: 'left' | 'center_l' | 'center_top' | 'center_r' | 'right' | 'annex',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = kind === 'center_top' ? 512 : 1024;
  c.height = kind === 'center_top' ? 256 : 512;
  const ctx = c.getContext('2d')!;
  const w = c.width;
  const h = c.height;

  drawBrickWallBase(ctx, w, h, 9400 + kind.length * 131 + kind.charCodeAt(0) * 17);

  // Paint slightly translucent graffiti so brick mortar reads clearly underneath (like Unrecord)
  ctx.globalCompositeOperation = 'source-over';
  const rng = makeSeededRng(1000 + kind.charCodeAt(0) * 73);

  const addDrips = (count: number, color: string, x0: number, x1: number, y0: number) => {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      ctx.globalAlpha = 0.45 + rng() * 0.3;
      const dx = x0 + rng() * (x1 - x0);
      ctx.fillRect(dx, y0, 2 + rng() * 3, 18 + rng() * 58);
    }
    ctx.globalAlpha = 1;
  };

  if (kind === 'left') {
    // Far-left pink/cyan/orange piece ("SHOK") + famous "DIRT" / "320" / "CLOB" / "AFK"
    ctx.save();
    ctx.globalAlpha = 0.62;
    const lg = ctx.createLinearGradient(0, 120, 420, 440);
    lg.addColorStop(0, '#c07a8e');
    lg.addColorStop(0.5, '#6893a2');
    lg.addColorStop(1, '#c88062');
    ctx.fillStyle = lg;
    ctx.fillRect(10, 60, 280, 430);
    ctx.restore();
    drawBubbleText(ctx, 'SHOK', 16, 260, '900 130px Impact, sans-serif', '#d07d8e', '#406072', 16, -0.05, 0.72);
    drawBubbleText(ctx, 'CLUB', 565, 118, '900 118px Impact, sans-serif', '#7a6f9e', '#342f46', 14, 0.04, 0.68);
    drawBubbleText(ctx, 'DIRT', 310, 300, '900 148px Impact, sans-serif', '#d8d7d2', '#1d1e1d', 18, -0.08, 0.88);
    drawBubbleText(ctx, '320', 515, 290, '900 185px Impact, sans-serif', '#4e8a8a', '#1b2829', 20, -0.03, 0.82);
    drawBubbleText(ctx, 'AFK', 725, 328, '900 142px Impact, sans-serif', '#3e6288', '#1d2229', 16, 0.06, 0.8);
    drawSprayTag(ctx, 'X18', 220, 120, 'italic 900 54px sans-serif', '#d87d3e', -0.14, 0.72);
    addDrips(14, '#2d2c28', 300, 960, 360);
  } else if (kind === 'center_l') {
    // Left of doorway: "YARD" grey/white bubble, orange "B72", white lower tag
    drawBubbleText(ctx, 'YARD', 110, 170, '900 210px Impact, sans-serif', '#c9c6be', '#4a4642', 20, -0.04, 0.78);
    drawBubbleText(ctx, 'B72', 390, 320, '900 140px Impact, sans-serif', '#bf6a42', '#3a2218', 16, 0.05, 0.78);
    drawBubbleText(ctx, 'DILL', 220, 420, '900 120px Impact, sans-serif', '#e0ddd4', '#222220', 18, -0.02, 0.85);
    addDrips(10, '#bf6a42', 360, 760, 340);
  } else if (kind === 'center_top') {
    drawBubbleText(ctx, 'CLUB', 85, 130, '900 128px Impact, sans-serif', '#6a658e', '#262432', 14, -0.03, 0.76);
    drawSprayTag(ctx, '04', 360, 115, 'italic 900 72px sans-serif', '#d26a3c', 0.12, 0.65);
  } else if (kind === 'center_r') {
    // Right of doorway: bright sky-blue "ACES" bubble + orange wildstyle lines
    drawBubbleText(ctx, 'ACES', 80, 355, '900 210px Impact, sans-serif', '#5e96c6', '#1e2833', 22, -0.04, 0.9);
    drawBubbleText(ctx, 'SKM', 145, 195, 'italic 900 165px Impact, sans-serif', '#c97642', '#3e2618', 14, 0.06, 0.76);
    drawSprayTag(ctx, '44', 520, 150, 'italic 900 90px sans-serif', '#1d1e20', -0.1, 0.72);
    addDrips(12, '#5e96c6', 80, 620, 420);
  } else if (kind === 'right') {
    drawBubbleText(ctx, 'CANE', 40, 265, '900 185px Impact, sans-serif', '#60a6b8', '#1d2d34', 18, -0.03, 0.78);
    drawBubbleText(ctx, 'RONE', 360, 295, '900 140px Impact, sans-serif', '#c89298', '#33242a', 14, 0.05, 0.64);
    drawBubbleText(ctx, 'DOME', 540, 255, '900 175px Impact, sans-serif', '#668ab2', '#1c242e', 18, -0.02, 0.78);
    drawSprayTag(ctx, 'ZONE', 700, 130, 'italic 900 68px sans-serif', '#2a332a', 0.08, 0.6);
    drawSprayTag(ctx, '94', 210, 405, 'italic 900 84px sans-serif', '#c47b4a', -0.08, 0.68);
  } else {
    // Upper-left raised annex brick wall
    drawBubbleText(ctx, 'COM', 40, 290, '900 220px Impact, sans-serif', '#4e8a92', '#1a2020', 22, -0.02, 0.85);
    drawBubbleText(ctx, 'CANE', 430, 250, '900 195px Impact, sans-serif', '#7ba4b0', '#2b2434', 18, 0.02, 0.72);
    drawBubbleText(ctx, 'NK', 620, 320, '900 170px Impact, sans-serif', '#c47f96', '#332028', 14, -0.06, 0.65);
  }

  // Re-stamp faint brick mortar grid across graffiti so paint looks bonded to real bricks!
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#383630';
  ctx.lineWidth = 2;
  for (let y = 0; y < h; y += 14) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeAsphaltTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  const rng = makeSeededRng(7711);

  ctx.fillStyle = '#6f6f6a';
  ctx.fillRect(0, 0, 1024, 1024);

  for (let i = 0; i < 6500; i++) {
    const x = rng() * 1024;
    const y = rng() * 1024;
    const s = 1 + rng() * 4;
    const v = Math.round(92 + rng() * 52);
    ctx.fillStyle = `rgb(${v},${v},${v - 4})`;
    ctx.fillRect(x, y, s, s);
  }

  // Broad weathered patches
  for (let i = 0; i < 26; i++) {
    const x = rng() * 1024;
    const y = rng() * 1024;
    const r = 45 + rng() * 120;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    const dark = rng() < 0.55;
    g.addColorStop(0, dark ? 'rgba(62,60,55,0.28)' : 'rgba(138,136,126,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cracks
  ctx.strokeStyle = 'rgba(34,33,30,0.68)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 18; i++) {
    let x = rng() * 1024;
    let y = rng() * 1024;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      x += (rng() - 0.45) * 48;
      y += (rng() - 0.45) * 48;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  tex.anisotropy = 4;
  return tex;
}

function makeDirtPadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = makeSeededRng(3105);

  ctx.fillStyle = '#9e9784';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4200; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 1 + rng() * 3.5;
    const v = Math.round(122 + rng() * 58);
    ctx.fillStyle = `rgb(${v},${v - 5},${v - 18})`;
    ctx.fillRect(x, y, r, r);
  }
  for (let i = 0; i < 48; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 18 + rng() * 48;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, rng() < 0.5 ? 'rgba(118,120,92,0.3)' : 'rgba(176,166,144,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 1.5);
  return tex;
}

function makeWeatheredConcreteTexture(tint = 152, seed = 4421): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = makeSeededRng(seed);
  ctx.fillStyle = `rgb(${tint},${tint - 2},${tint - 6})`;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2400; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const d = (rng() - 0.5) * 34;
    const v = Math.max(40, Math.min(220, Math.round(tint + d)));
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 5},0.35)`;
    ctx.fillRect(x, y, 2 + rng() * 8, 2 + rng() * 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeCorrugatedRedTexture(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 256;
  const bctx = b.getContext('2d')!;
  const rng = makeSeededRng(8821);

  for (let x = 0; x < 512; x++) {
    const wave = Math.sin((x / 512) * Math.PI * 2 * 30);
    const shade = wave * 24;
    const r = Math.max(55, Math.min(180, Math.round(122 + shade)));
    const g = Math.max(28, Math.min(100, Math.round(52 + shade * 0.45)));
    const bl = Math.max(26, Math.min(95, Math.round(48 + shade * 0.4)));
    ctx.fillStyle = `rgb(${r},${g},${bl})`;
    ctx.fillRect(x, 0, 1, 256);

    const bv = Math.round(128 + wave * 110);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, 0, 1, 256);
  }

  // Rust streaks from top edge & bottom edge
  for (let i = 0; i < 64; i++) {
    const sx = rng() * 512;
    const sh = 30 + rng() * 140;
    const g = ctx.createLinearGradient(0, 0, 0, sh);
    g.addColorStop(0, `rgba(62,30,22,${0.25 + rng() * 0.35})`);
    g.addColorStop(1, 'rgba(62,30,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx, 0, 3 + rng() * 7, sh);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.ClampToEdgeWrapping;
  return { map, bump };
}

function makeChainLinkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = '#7e8280';
  ctx.lineWidth = 4.2;
  const step = 32;
  for (let i = -128; i <= 256; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 128);
    ctx.lineTo(i + 128, 0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 2.5);
  return tex;
}

function makeGreenTarpTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rng = makeSeededRng(5014);

  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#4f7a44');
  g.addColorStop(0.5, '#3e6d36');
  g.addColorStop(1, '#4c7542');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle folded cloth highlights
  for (let i = 0; i < 16; i++) {
    const x = rng() * 512;
    const w = 18 + rng() * 44;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(200,220,185,0.08)' : 'rgba(24,42,20,0.16)';
    ctx.fillRect(x, 0, w, 256);
  }

  // White & faded orange spray tags like screenshot 1 & 2
  drawSprayTag(ctx, 'RASK', 32, 92, 'italic 900 72px sans-serif', '#d8dfd4', -0.08, 0.7);
  drawSprayTag(ctx, 'OKER', 65, 185, 'italic 900 68px sans-serif', '#c97b52', 0.04, 0.65);
  drawSprayTag(ctx, '74', 325, 108, 'italic 900 84px sans-serif', '#e0e6da', 0.14, 0.74);
  drawSprayTag(ctx, 'KST', 345, 198, 'italic 900 58px sans-serif', '#c46c44', -0.1, 0.62);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHvacLouverTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e8e8e4';
  ctx.fillRect(0, 0, 256, 384);
  ctx.strokeStyle = '#b4b5af';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 376);

  // Clean grid of dark rectangular louver vents (matches the 2 white roof units in screenshot 1!)
  ctx.fillStyle = '#4f5251';
  const cols = 4;
  const rows = 10;
  const padX = 22;
  const padY = 22;
  const cellW = (256 - padX * 2) / cols;
  const cellH = (384 - padY * 2) / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillRect(padX + col * cellW + 5, padY + r * cellH + 5, cellW - 10, cellH - 11);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeOvercastSkyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#eef0f2');
  g.addColorStop(0.45, '#f4f5f6');
  g.addColorStop(0.62, '#dcdfe2');
  g.addColorStop(1, '#aeb2b5');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildUnrecordMap(
  physics: BunkerPhysics,
  sharedGrounding?: GroundingKit,
): BuiltUnrecordMap {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };
  const grounding = sharedGrounding ?? createGroundingKit(disposables);

  const root = new THREE.Group();
  root.name = 'UnrecordEntranceCourtyard';

  const shootableWalls: THREE.Object3D[] = [];
  const interactables: THREE.Object3D[] = [];

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    opts?: { collide?: boolean; id?: string; cast?: boolean; recv?: boolean; shoot?: boolean; rotY?: number },
  ): THREE.Mesh => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    if (opts?.rotY) m.rotation.y = opts.rotY;
    m.castShadow = opts?.cast ?? true;
    m.receiveShadow = opts?.recv ?? true;
    root.add(m);
    if (opts?.shoot !== false) shootableWalls.push(m);
    if (opts?.collide) {
      physics.addStaticBox(opts.id ?? `unr_${x.toFixed(1)}_${z.toFixed(1)}`, x, z, w, d, h, y, opts.rotY ?? 0);
    }
    return m;
  };

  // --- Materials ---
  const asphaltTex = track(makeAsphaltTexture());
  const dirtTex = track(makeDirtPadTexture());
  const concreteTex = track(makeWeatheredConcreteTexture(152, 4421));
  const darkConcreteTex = track(makeWeatheredConcreteTexture(110, 4480));
  const curbTex = track(makeWeatheredConcreteTexture(168, 4512));
  const { map: redMetalMap, bump: redMetalBump } = makeCorrugatedRedTexture();
  track(redMetalMap);
  track(redMetalBump);
  const chainTex = track(makeChainLinkTexture());
  const tarpTex = track(makeGreenTarpTexture());
  const hvacTex = track(makeHvacLouverTexture());
  const skyTex = track(makeOvercastSkyTexture());

  const asphaltMat = track(new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.94, metalness: 0.02 }));
  const dirtMat = track(new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.99, metalness: 0.0 }));
  const concreteMat = track(new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.92, metalness: 0.02 }));
  const darkConcreteMat = track(new THREE.MeshStandardMaterial({ map: darkConcreteTex, roughness: 0.95, metalness: 0.02 }));
  const curbMat = track(
    new THREE.MeshStandardMaterial({ map: curbTex, color: 0xc2b27c, roughness: 0.94, metalness: 0.02 }),
  );
  const paintLineMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe6e6e0, roughness: 0.9, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -1 }),
  );
  const redCanopyMat = track(
    new THREE.MeshStandardMaterial({
      map: redMetalMap,
      bumpMap: redMetalBump,
      bumpScale: 0.06,
      roughness: 0.68,
      metalness: 0.35,
      side: THREE.DoubleSide,
    }),
  );
  const rustFenceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6f4030,
      bumpMap: redMetalBump,
      bumpScale: 0.04,
      roughness: 0.85,
      metalness: 0.3,
    }),
  );
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x8e918e, roughness: 0.72, metalness: 0.45 }));
  const chainMat = track(
    new THREE.MeshStandardMaterial({
      map: chainTex,
      alphaTest: 0.45,
      transparent: true,
      roughness: 0.6,
      metalness: 0.65,
      side: THREE.DoubleSide,
    }),
  );
  const tarpMat = track(
    new THREE.MeshStandardMaterial({
      map: tarpTex,
      roughness: 0.88,
      metalness: 0.0,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  const hvacSideMat = track(new THREE.MeshStandardMaterial({ color: 0xdcdcd6, roughness: 0.65, metalness: 0.2 }));
  const hvacFrontMat = track(new THREE.MeshStandardMaterial({ map: hvacTex, roughness: 0.62, metalness: 0.2 }));
  const binGreenMat = track(new THREE.MeshStandardMaterial({ color: 0x2e643a, roughness: 0.68, metalness: 0.05 }));
  const barkMat = track(new THREE.MeshStandardMaterial({ color: 0x45413b, roughness: 0.97, metalness: 0.0 }));
  const shrubMat = track(new THREE.MeshStandardMaterial({ color: 0x676a52, roughness: 0.98, metalness: 0.0 }));
  const voidBlackMat = track(new THREE.MeshBasicMaterial({ color: 0x050506 }));

  const muralLeft = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('left')), roughness: 0.93 }));
  const muralCL = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('center_l')), roughness: 0.93 }));
  const muralCTop = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('center_top')), roughness: 0.93 }));
  const muralCR = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('center_r')), roughness: 0.93 }));
  const muralRight = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('right')), roughness: 0.93 }));
  const muralAnnex = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('annex')), roughness: 0.93 }));

  // --- Overcast Daylight Sky Dome ---
  const skyDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(95, 24, 16)),
    track(new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })),
  );
  skyDome.position.set(0, 6, 6);
  root.add(skyDome);

  // --- Single Unified Outdoor Sun + Soft Overcast Sky Fill ---
  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(0, 1.5, 2.0);
  root.add(sunTarget);

  const sunLight = new THREE.DirectionalLight(0xf6f6f2, 2.25);
  sunLight.position.set(14, 24, 20);
  sunLight.target = sunTarget;
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 72;
  sunLight.shadow.camera.left = -22;
  sunLight.shadow.camera.right = 22;
  sunLight.shadow.camera.top = 18;
  sunLight.shadow.camera.bottom = -14;
  sunLight.shadow.bias = -0.0003;
  sunLight.shadow.normalBias = 0.025;
  sunLight.shadow.radius = 2.2;
  root.add(sunLight);

  const hemiFill = new THREE.HemisphereLight(0xf0f2f4, 0x6f6e66, 1.28);
  root.add(hemiFill);

  // --- Ground: Cracked Asphalt Parking Lot ---
  const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(68, 48)), asphaltMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, 14);
  ground.receiveShadow = true;
  root.add(ground);
  shootableWalls.push(ground);

  // 2 faded white diagonal parking lines converging gently toward porch
  const lineGeo = track(new THREE.PlaneGeometry(0.18, 8.2));
  const lineL = new THREE.Mesh(lineGeo, paintLineMat);
  lineL.rotation.x = -Math.PI / 2;
  lineL.rotation.z = -0.22;
  lineL.position.set(-4.35, 0.008, 12.15);
  lineL.receiveShadow = true;
  root.add(lineL);

  const lineR = new THREE.Mesh(lineGeo, paintLineMat);
  lineR.rotation.x = -Math.PI / 2;
  lineR.rotation.z = 0.28;
  lineR.position.set(5.45, 0.008, 11.75);
  lineR.receiveShadow = true;
  root.add(lineR);

  // Raised yellow-ochre concrete curb + sandy dirt pad in front of stairs
  const pad = addBox(11.6, 0.09, 4.8, 0.0, 0.045, 6.2, dirtMat, { collide: false, cast: false });
  pad.receiveShadow = true;
  // Front & side yellow-ochre concrete curbs
  addBox(11.8, 0.14, 0.28, 0.0, 0.07, 8.62, curbMat, { collide: false });
  addBox(0.28, 0.14, 4.9, -5.85, 0.07, 6.25, curbMat, { collide: false });
  addBox(0.28, 0.14, 4.9, 5.85, 0.07, 6.25, curbMat, { collide: false });

  // Dark circular manhole / oil patch right at the bottom right of stairs
  const patch = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.95, 24)),
    track(new THREE.MeshStandardMaterial({ color: 0x3b3a36, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -1 })),
  );
  patch.rotation.x = -Math.PI / 2;
  patch.position.set(1.05, 0.096, 5.25);
  patch.receiveShadow = true;
  root.add(patch);

  // --- Central Porch & 6 Concrete Steps ---
  const porchW = 3.92;
  const landingY = 1.2;
  // Porch top slab (y = 0..1.2, z = 0..2.30)
  addBox(porchW, landingY, 2.3, 0, landingY * 0.5, 1.15, darkConcreteMat, {
    collide: true,
    id: 'unr_porch_landing',
  });

  // 6 crisp steps descending z = 2.30 → 4.22 (0.20m rise, 0.32m tread)
  const stepCount = 6;
  for (let i = 0; i < stepCount; i++) {
    const topY = landingY - (i + 1) * (landingY / stepCount) + 0.0;
    const stepTop = landingY - i * 0.2;
    const zFront = 2.3 + (i + 1) * 0.32;
    const zCenter = zFront - 0.16;
    const mat = i % 2 === 0 ? concreteMat : darkConcreteMat;
    addBox(porchW, stepTop, 0.33, 0, stepTop * 0.5, zCenter, mat, {
      collide: true,
      id: `unr_step_${i}`,
    });
    // Slightly overhanging chipped stair nosing strip
    addBox(porchW + 0.02, 0.035, 0.06, 0, stepTop - 0.015, zFront - 0.01, darkConcreteMat, {
      collide: false,
      cast: true,
    });
    void topY;
  }

  // Heavy flanking concrete cheek walls
  for (const side of [-1, 1]) {
    addBox(0.36, 1.48, 4.35, side * 2.12, 0.74, 2.12, concreteMat, {
      collide: true,
      id: `unr_cheek_${side}`,
    });
    // Thin cylindrical porch support column rising from cheek wall front to canopy ceiling
    const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.095, 2.55, 14)), concreteMat);
    col.position.set(side * 2.12, 2.72, 3.92);
    col.castShadow = true;
    col.receiveShadow = true;
    root.add(col);
    shootableWalls.push(col);
    physics.addStaticCylinder(`unr_col_${side}`, side * 2.12, 2.72, 3.92, 0.11, 2.55);
  }

  // --- Bold Cantilevered Rusty-Red Corrugated Porch Canopy ---
  // Flat dark underside slab
  addBox(4.9, 0.22, 4.82, 0, 4.04, 2.4, darkConcreteMat, { collide: false, cast: true });
  // Deep rusty-red corrugated fascia wrapping front, left, and right
  addBox(4.98, 0.98, 0.08, 0, 4.04, 4.82, redCanopyMat, { collide: false, cast: true });
  addBox(0.08, 0.98, 4.84, -2.47, 4.04, 2.42, redCanopyMat, { collide: false, cast: true });
  addBox(0.08, 0.98, 4.84, 2.47, 4.04, 2.42, redCanopyMat, { collide: false, cast: true });

  // Scalloped bottom teeth along the overhang edge (distinctive in screenshot 2!)
  const toothGeo = track(new THREE.BoxGeometry(0.11, 0.1, 0.06));
  for (let x = -2.4; x <= 2.41; x += 0.18) {
    const t = new THREE.Mesh(toothGeo, redCanopyMat);
    t.position.set(x, 3.53, 4.82);
    t.castShadow = true;
    root.add(t);
  }
  for (let z = 0.15; z <= 4.75; z += 0.18) {
    for (const s of [-1, 1]) {
      const t = new THREE.Mesh(toothGeo, redCanopyMat);
      t.rotation.y = Math.PI / 2;
      t.position.set(s * 2.47, 3.53, z);
      t.castShadow = true;
      root.add(t);
    }
  }

  // --- Main Brick Facade Wall with Layered Graffiti Murals & Open Doorway ---
  // Lower concrete plinth band across left & right facade
  addBox(12.0, 1.35, 0.44, -8.3, 0.675, -0.18, concreteMat, { collide: true, id: 'unr_facade_low_l' });
  addBox(12.0, 1.35, 0.44, 8.3, 0.675, -0.18, concreteMat, { collide: true, id: 'unr_facade_low_r' });

  // Main upper graffiti brick facade segments (leaving doorway x ∈ [-0.66, +0.66], y ∈ [1.20, 3.45] open!)
  addBox(7.2, 3.1, 0.4, -5.9, 2.85, -0.18, muralLeft, { collide: true, id: 'unr_facade_gl' });
  addBox(1.66, 3.1, 0.4, -1.49, 2.85, -0.18, muralCL, { collide: true, id: 'unr_facade_cl' });
  addBox(1.32, 0.95, 0.4, 0, 3.92, -0.18, muralCTop, { collide: true, id: 'unr_facade_ctop' });
  addBox(1.66, 3.1, 0.4, 1.49, 2.85, -0.18, muralCR, { collide: true, id: 'unr_facade_cr' });
  addBox(9.2, 3.1, 0.4, 6.9, 2.85, -0.18, muralRight, { collide: true, id: 'unr_facade_gr' });

  // Concrete pilasters framing porch & facade bays
  for (const px of [-9.5, -2.32, 2.32, 11.4]) {
    addBox(0.32, 4.55, 0.5, px, 2.275, -0.12, concreteMat, { collide: false });
  }
  // Upper parapet lintel beam running full width
  addBox(23.2, 0.68, 0.56, 1.0, 4.46, -0.12, concreteMat, { collide: false });

  // Subtle grey concrete doorframe surround
  addBox(0.11, 2.32, 0.46, -0.71, 2.34, -0.18, curbMat, { collide: false });
  addBox(0.11, 2.32, 0.46, 0.71, 2.34, -0.18, curbMat, { collide: false });
  addBox(1.52, 0.12, 0.46, 0, 3.49, -0.18, curbMat, { collide: false });

  // --- Dark Recessed Interior Vestibule (Room 2 anchor) ---
  addBox(5.4, 0.2, 4.8, 0, 1.1, -2.5, darkConcreteMat, { collide: true, id: 'unr_vest_floor' });
  addBox(5.4, 0.2, 4.8, 0, 3.9, -2.5, voidBlackMat, { collide: false, cast: false });
  addBox(0.3, 3.0, 4.8, -2.65, 2.5, -2.5, voidBlackMat, { collide: true, id: 'unr_vest_l' });
  addBox(0.3, 3.0, 4.8, 2.65, 2.5, -2.5, voidBlackMat, { collide: true, id: 'unr_vest_r' });
  const backWall = addBox(5.4, 3.0, 0.3, 0, 2.5, -4.85, voidBlackMat, { collide: true, id: 'unr_vest_back' });

  // Interactable Room 2 entry marker inside dark doorway
  const doorTrigger = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.5, 2.3, 0.5)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  doorTrigger.position.set(0, 2.3, -2.8);
  doorTrigger.userData = {
    interactKind: 'extract',
    extractId: 'unrecord_room2',
    extractLabel: '2. szoba: Lépcsőház (hamarosan) · Vissza a pincébe',
    extractSublabel: 'E: visszatérés a Pince-94 búvóhelyre',
  };
  root.add(doorTrigger);
  interactables.push(doorTrigger);
  void backWall;

  // --- Upper-Left Raised Brick Annex & 2 White Louvered HVAC Condenser Units ---
  addBox(8.2, 2.95, 3.8, -8.8, 5.95, -2.0, muralAnnex, { collide: false });
  addBox(8.4, 0.36, 4.0, -8.8, 7.55, -2.0, concreteMat, { collide: false });

  const hvacMats = [hvacSideMat, hvacSideMat, hvacSideMat, hvacSideMat, hvacFrontMat, hvacSideMat];
  for (const hx of [-4.15, -3.05]) {
    const unit = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 1.48, 0.55)), hvacMats);
    unit.position.set(hx, 5.45, -0.05);
    unit.rotation.y = 0.08;
    unit.castShadow = true;
    unit.receiveShadow = true;
    root.add(unit);
    shootableWalls.push(unit);
  }

  // Right rooftop metal vent box
  addBox(1.1, 0.65, 0.85, 9.6, 5.05, -0.25, hvacFrontMat, { collide: false });

  // --- Left Courtyard Details: Corrugated Rust Fence, Concrete Blocks, Green Wheelie Bin ---
  addBox(6.8, 2.25, 0.12, -9.2, 1.2, 4.4, rustFenceMat, { collide: true, id: 'unr_rust_fence', rotY: 0.42 });
  addBox(2.4, 1.15, 0.28, -5.7, 0.58, 3.8, concreteMat, { collide: true, id: 'unr_barrier_l1', rotY: 0.15 });
  addBox(2.1, 1.12, 0.34, -8.1, 0.56, 8.9, concreteMat, { collide: true, id: 'unr_barrier_l2', rotY: 0.3 });

  // Green plastic wheelie bin next to left stairs
  const binGroup = new THREE.Group();
  binGroup.position.set(-2.78, 0.0, 0.55);
  binGroup.rotation.y = 0.24;
  const binBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.96, 0.56)), binGreenMat);
  binBody.position.y = 0.52;
  binBody.castShadow = true;
  binBody.receiveShadow = true;
  const binLid = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.12, 0.62)), binGreenMat);
  binLid.position.y = 1.03;
  binLid.castShadow = true;
  binGroup.add(binBody, binLid);
  root.add(binGroup);
  physics.addStaticBox('unr_wheelie_bin', -2.78, 0.55, 0.65, 0.65, 1.1, 0.55);

  // --- Galvanized Tubular Steel Guardrails on Left & Right Edges of Dirt Pad ---
  const railGeo = track(new THREE.CylinderGeometry(0.032, 0.032, 1.0, 8));
  const addGuardrail = (x0: number, z0: number, x1: number, z1: number) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const midX = (x0 + x1) * 0.5;
    const midZ = (z0 + z1) * 0.5;
    for (const h of [0.58, 1.02]) {
      const bar = new THREE.Mesh(railGeo, poleMat);
      bar.scale.set(1, len, 1);
      bar.rotation.set(Math.PI / 2, 0, -yaw);
      bar.position.set(midX, h, midZ);
      bar.castShadow = true;
      root.add(bar);
    }
    const posts = Math.max(2, Math.round(len / 1.8));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const p = new THREE.Mesh(railGeo, poleMat);
      p.scale.set(1, 1.06, 1);
      p.position.set(x0 + dx * t, 0.54, z0 + dz * t);
      p.castShadow = true;
      root.add(p);
    }
  };
  addGuardrail(-5.6, 8.4, -2.35, 8.4);
  addGuardrail(-5.6, 4.2, -5.6, 8.4);
  addGuardrail(2.35, 8.4, 5.6, 8.4);
  addGuardrail(5.6, 4.2, 5.6, 8.4);

  // --- Right Side: Concrete Cellar Bulkhead Hood, Chain-Link Fence & Green Privacy Tarp ---
  // Sloped concrete ramp bulkhead visible behind right wall from top of porch (screenshot 2!)
  const bulkhead = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 1.5, 3.2)), darkConcreteMat);
  bulkhead.position.set(4.35, 0.85, 1.35);
  bulkhead.rotation.x = 0.24;
  bulkhead.castShadow = true;
  bulkhead.receiveShadow = true;
  root.add(bulkhead);
  shootableWalls.push(bulkhead);
  physics.addStaticBox('unr_bulkhead', 4.35, 1.35, 2.7, 3.2, 1.6, 0.8);

  // Long diagonal chain-link fence running right of the porch out along parking lot edge
  const addFenceSeg = (x0: number, z0: number, x1: number, z1: number, withTarp: boolean) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const rotY = Math.atan2(dx, dz) + Math.PI / 2;
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;

    const mesh = new THREE.Mesh(track(new THREE.PlaneGeometry(len, 2.35)), chainMat);
    mesh.position.set(cx, 1.24, cz);
    mesh.rotation.y = rotY;
    mesh.castShadow = false;
    root.add(mesh);

    // Concrete curb footer under fence
    addBox(len, 0.22, 0.24, cx, 0.11, cz, concreteMat, { collide: true, rotY, id: `unr_fcurb_${cx.toFixed(1)}` });
    // Fence posts
    const nPosts = Math.max(2, Math.ceil(len / 2.6));
    for (let i = 0; i <= nPosts; i++) {
      const t = i / nPosts;
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 8)), poleMat);
      post.position.set(x0 + dx * t, 1.25, z0 + dz * t);
      post.castShadow = true;
      root.add(post);
    }

    if (withTarp) {
      const tarp = new THREE.Mesh(track(new THREE.PlaneGeometry(len * 0.86, 1.92)), tarpMat);
      tarp.position.set(cx - Math.sin(rotY) * 0.05, 1.28, cz - Math.cos(rotY) * 0.05);
      tarp.rotation.y = rotY;
      tarp.castShadow = true;
      root.add(tarp);
    }
  };
  addFenceSeg(3.2, 2.2, 6.2, 7.6, true);
  addFenceSeg(6.2, 7.6, 10.6, 14.5, true);
  addFenceSeg(3.2, 2.2, 3.2, -0.1, false);

  // Far-right background corrugated shipping container visible through trees (screenshot 2)
  addBox(4.8, 2.55, 2.4, 13.8, 1.28, 3.8, curbMat, { collide: false, rotY: 0.15 });

  // --- Tall Concrete Utility Cross-Pole Silhouetted Against Sky ---
  const uPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.16, 11.4, 8)), concreteMat);
  uPole.position.set(7.6, 5.7, -2.6);
  root.add(uPole);
  const crossArm = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 0.14, 0.14)), concreteMat);
  crossArm.position.set(7.6, 10.8, -2.6);
  root.add(crossArm);

  // --- Bare Dead Branching Trees, Shrubs, Weeds & Concrete Rubble ---
  const rng = makeSeededRng(2027);
  const addBareTree = (tx: number, tz: number, height: number) => {
    const trunk = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.05, 0.14, height, 6)),
      barkMat,
    );
    trunk.position.set(tx, height * 0.5, tz);
    trunk.rotation.z = (rng() - 0.5) * 0.12;
    root.add(trunk);
    for (let b = 0; b < 6; b++) {
      const by = height * (0.42 + rng() * 0.48);
      const blen = 1.4 + rng() * 2.2;
      const br = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.04, blen, 5)), barkMat);
      br.position.set(tx + (rng() - 0.5) * 0.6, by + blen * 0.35, tz + (rng() - 0.5) * 0.6);
      br.rotation.z = (rng() < 0.5 ? 1 : -1) * (0.32 + rng() * 0.45);
      br.rotation.x = (rng() - 0.5) * 0.45;
      root.add(br);
    }
  };
  for (const [tx, tz, h] of [
    [9.4, 0.8, 9.2],
    [11.2, 3.2, 10.6],
    [10.8, 6.4, 8.8],
    [13.4, 8.5, 9.8],
    [12.2, 11.4, 10.4],
    [7.8, 0.6, 7.6],
    [-11.8, 1.5, 8.4],
  ] as [number, number, number][]) {
    addBareTree(tx, tz, h);
  }

  // Dense olive-grey winter brush behind chain-link fence
  const shrubGeo = track(new THREE.DodecahedronGeometry(0.95, 0));
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const s = new THREE.Mesh(shrubGeo, shrubMat);
    s.position.set(6.5 + t * 5.8 + (rng() - 0.5) * 1.6, 0.9 + rng() * 1.35, 1.2 + t * 13.5 + (rng() - 0.5) * 2.0);
    s.scale.set(0.85 + rng() * 0.9, 0.75 + rng() * 0.9, 0.85 + rng() * 0.9);
    root.add(s);
  }

  // Sparse weeds growing through sandy pad & asphalt cracks
  const weedGeo = track(new THREE.ConeGeometry(0.14, 0.34, 5));
  for (let i = 0; i < 34; i++) {
    const w = new THREE.Mesh(weedGeo, shrubMat);
    const inPad = i < 22;
    w.position.set(
      inPad ? (rng() - 0.5) * 10.6 : -6 + rng() * 12,
      inPad ? 0.19 : 0.12,
      inPad ? 4.45 + rng() * 3.85 : 8.8 + rng() * 6.0,
    );
    w.scale.set(0.6 + rng() * 0.9, 0.5 + rng() * 0.9, 0.6 + rng() * 0.9);
    w.rotation.y = rng() * Math.PI * 2;
    root.add(w);
  }

  // Scattered concrete rubble chunks on left yard, near steps & curbs
  const rubGeo = track(new THREE.DodecahedronGeometry(0.11, 0));
  for (let i = 0; i < 48; i++) {
    const r = new THREE.Mesh(rubGeo, i % 3 === 0 ? curbMat : concreteMat);
    r.position.set(
      i < 20 ? -8.5 + rng() * 5.5 : -6.5 + rng() * 14.0,
      0.06 + rng() * 0.06,
      i < 20 ? 1.5 + rng() * 6.5 : 8.2 + rng() * 8.0,
    );
    r.scale.set(0.5 + rng() * 1.3, 0.35 + rng() * 0.8, 0.5 + rng() * 1.2);
    r.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    r.castShadow = true;
    r.receiveShadow = true;
    root.add(r);
  }

  // Contact AO grounding decals
  grounding.addSquareShadow(root, 0, 2.2, 6.2, 5.2, 0.45, 0.01);
  grounding.addSquareShadow(root, -2.78, 0.55, 1.2, 1.2, 0.58, 0.01);
  grounding.addCornerGrimeRun(root, 0, 0.03, 22, 0, {
    floorY: 0,
    ceilH: 4.5,
    floorH: 0.48,
    floorSpread: 0.42,
    includeCeiling: false,
    baseboardOffset: 0.0,
  });

  return {
    root,
    sunLight,
    sunTarget,
    shootableWalls,
    interactables,
    spawn: { pos: [0, 1.68, 11.4], yaw: 0, pitch: 0.04 },
    zoneNameAt: (pos: THREE.Vector3) => {
      if (pos.z < 0.0) return 'Unrecord · Sötét előtér (2. szoba)';
      if (pos.z < 4.3) return 'Unrecord · Főbejárat és lépcső';
      return 'Unrecord · Bejárati udvar';
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
