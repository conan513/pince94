import * as THREE from 'three';
import { createGroundingKit, GroundingKit } from './grounding';
import { createModernArchMaterial } from './modernArchMat';
import { BunkerPhysics } from './physics';
import {
  applyUnifiedHemisphereFill,
  applyUnifiedSunLight,
  createSharedSkyDome,
} from './skyLighting';
import { loadModernArchImage } from './textures';
import { TimeOfDayState } from './timeOfDay';
import {
  buildAbandonedSedan,
  buildBackgroundBuilding,
  buildBranchingTree,
  buildCableSpool,
  buildEntranceVestibule,
  buildIndustrialDumpster,
  buildJerseyBarrier,
  buildOilDrum,
  buildSaggingCable,
  buildShippingContainer,
  buildWheelieBin,
  buildWoodenPalletStack,
} from './unrecordProps';
import { buildUnrecordRoom2 } from './unrecordRoom2';
import { buildUnrecordRoom3 } from './unrecordRoom3';
import { populateUnrecordPhysicsDebris } from './unrecordDebris';

export interface BuiltUnrecordMap {
  root: THREE.Group;
  sunLight: THREE.DirectionalLight;
  sunTarget: THREE.Object3D;
  baseSunIntensity: number;
  shootableWalls: THREE.Object3D[];
  interactables: THREE.Object3D[];
  spawn: { pos: [number, number, number]; yaw: number; pitch: number };
  zoneNameAt: (pos: THREE.Vector3) => string;
  setDaylight: (tod: TimeOfDayState, timeSec: number, lampPower: number) => void;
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

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(65,64,58,0.28)');
  grad.addColorStop(0.28, 'rgba(130,128,120,0.04)');
  grad.addColorStop(0.76, 'rgba(72,70,64,0.16)');
  grad.addColorStop(1, 'rgba(38,37,33,0.48)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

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
  kind: 'left' | 'center_l' | 'center_top' | 'center_r' | 'right' | 'annex' | 'west_wing',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = kind === 'center_top' ? 512 : 1024;
  c.height = kind === 'center_top' ? 256 : 512;
  const ctx = c.getContext('2d')!;
  const w = c.width;
  const h = c.height;

  drawBrickWallBase(ctx, w, h, 9400 + kind.length * 131 + kind.charCodeAt(0) * 17);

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
    drawBubbleText(ctx, 'YARD', 110, 170, '900 210px Impact, sans-serif', '#c9c6be', '#4a4642', 20, -0.04, 0.78);
    drawBubbleText(ctx, 'B72', 390, 320, '900 140px Impact, sans-serif', '#bf6a42', '#3a2218', 16, 0.05, 0.78);
    drawBubbleText(ctx, 'DILL', 220, 420, '900 120px Impact, sans-serif', '#e0ddd4', '#222220', 18, -0.02, 0.85);
    addDrips(10, '#bf6a42', 360, 760, 340);
  } else if (kind === 'center_top') {
    drawBubbleText(ctx, 'CLUB', 85, 130, '900 128px Impact, sans-serif', '#6a658e', '#262432', 14, -0.03, 0.76);
    drawSprayTag(ctx, '04', 360, 115, 'italic 900 72px sans-serif', '#d26a3c', 0.12, 0.65);
  } else if (kind === 'center_r') {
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
  } else if (kind === 'west_wing') {
    drawBubbleText(ctx, 'SOUR', 120, 290, '900 168px Impact, sans-serif', '#c68a5c', '#2a1d14', 18, -0.05, 0.72);
    drawSprayTag(ctx, 'B-14', 580, 180, 'italic 900 82px sans-serif', '#323836', 0.04, 0.68);
    addDrips(16, '#2a2824', 100, 880, 320);
  } else {
    drawBubbleText(ctx, 'COM', 40, 290, '900 220px Impact, sans-serif', '#4e8a92', '#1a2020', 22, -0.02, 0.85);
    drawBubbleText(ctx, 'CANE', 430, 250, '900 195px Impact, sans-serif', '#7ba4b0', '#2b2434', 18, 0.02, 0.72);
    drawBubbleText(ctx, 'NK', 620, 320, '900 170px Impact, sans-serif', '#c47f96', '#332028', 14, -0.06, 0.65);
  }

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
  tex.anisotropy = 8;
  return tex;
}

function makeAsphaltTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  const bc = document.createElement('canvas');
  bc.width = 1024;
  bc.height = 1024;
  const bctx = bc.getContext('2d')!;
  const rng = makeSeededRng(7711);

  ctx.fillStyle = '#6d6d68';
  ctx.fillRect(0, 0, 1024, 1024);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 1024, 1024);

  for (let i = 0; i < 8200; i++) {
    const x = rng() * 1024;
    const y = rng() * 1024;
    const s = 1 + rng() * 3.8;
    const v = Math.round(90 + rng() * 54);
    ctx.fillStyle = `rgb(${v},${v},${v - 4})`;
    ctx.fillRect(x, y, s, s);
    const bv = Math.round(95 + rng() * 75);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, s, s);
  }

  for (let i = 0; i < 28; i++) {
    const x = rng() * 1024;
    const y = rng() * 1024;
    const r = 45 + rng() * 130;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    const dark = rng() < 0.58;
    g.addColorStop(0, dark ? 'rgba(56,54,50,0.32)' : 'rgba(140,138,128,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(30,29,26,0.75)';
  ctx.lineWidth = 2.2;
  bctx.strokeStyle = 'rgba(22,22,22,0.9)';
  bctx.lineWidth = 3;
  for (let i = 0; i < 22; i++) {
    let x = rng() * 1024;
    let y = rng() * 1024;
    ctx.beginPath();
    bctx.beginPath();
    ctx.moveTo(x, y);
    bctx.moveTo(x, y);
    for (let s = 0; s < 15; s++) {
      x += (rng() - 0.45) * 48;
      y += (rng() - 0.45) * 48;
      ctx.lineTo(x, y);
      bctx.lineTo(x, y);
    }
    ctx.stroke();
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(7, 7);
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(bc);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(7, 7);
  return { map, bump };
}

function makeDirtPadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = makeSeededRng(3105);

  ctx.fillStyle = '#9e9784';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4800; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 1 + rng() * 3.5;
    const v = Math.round(122 + rng() * 58);
    ctx.fillStyle = `rgb(${v},${v - 5},${v - 18})`;
    ctx.fillRect(x, y, r, r);
  }
  for (let i = 0; i < 52; i++) {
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
  tex.anisotropy = 4;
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
  for (let i = 0; i < 2800; i++) {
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
  tex.anisotropy = 4;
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
  map.anisotropy = 8;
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

  for (let i = 0; i < 16; i++) {
    const x = rng() * 512;
    const w = 18 + rng() * 44;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(200,220,185,0.08)' : 'rgba(24,42,20,0.16)';
    ctx.fillRect(x, 0, w, 256);
  }

  drawSprayTag(ctx, 'RASK', 32, 92, 'italic 900 72px sans-serif', '#d8dfd4', -0.08, 0.7);
  drawSprayTag(ctx, 'OKER', 65, 185, 'italic 900 68px sans-serif', '#c97b52', 0.04, 0.65);
  drawSprayTag(ctx, '74', 325, 108, 'italic 900 84px sans-serif', '#e0e6da', 0.14, 0.74);
  drawSprayTag(ctx, 'KST', 345, 198, 'italic 900 58px sans-serif', '#c46c44', -0.1, 0.62);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
  tex.anisotropy = 4;
  return tex;
}

function makeAddressPlateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2c4166';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#d7d8d2';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 236, 172);
  ctx.fillStyle = '#e6e4dc';
  ctx.font = 'bold 104px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('14', 128, 92);
  ctx.font = 'bold 26px monospace';
  ctx.fillText('B-SZÁRNY', 128, 152);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDrainGrateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2d2d2a';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#5a5852';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 242, 242);
  ctx.fillStyle = '#141514';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(28, 32 + i * 36, 200, 18);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHazardStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d4d0c2';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#a63326';
  for (let y = 24; y < 230; y += 52) {
    ctx.fillRect(0, y, 128, 24);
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
  g.addColorStop(0, '#e3e7ea');
  g.addColorStop(0.38, '#f0f2f4');
  g.addColorStop(0.58, '#d8dde0');
  g.addColorStop(1, '#aeb2b5');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  // Subtle diffuse overcast cloud bands
  const rng = makeSeededRng(3311);
  for (let i = 0; i < 32; i++) {
    const cx = rng() * 512;
    const cy = 20 + rng() * 105;
    const rx = 45 + rng() * 90;
    const ry = 10 + rng() * 24;
    const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
    cg.addColorStop(0, `rgba(182,188,194,${0.12 + rng() * 0.14})`);
    cg.addColorStop(1, 'rgba(182,188,194,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeParkingMarkTexture(letter: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.save();
  ctx.globalAlpha = 0.58;
  ctx.strokeStyle = '#e0dfd6';
  ctx.fillStyle = '#e0dfd6';
  ctx.lineWidth = 14;
  ctx.strokeRect(26, 26, 204, 204);
  ctx.font = 'bold 148px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 128, 134);
  ctx.restore();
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
  const { map: asphaltTex, bump: asphaltBump } = makeAsphaltTextures();
  track(asphaltTex);
  track(asphaltBump);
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
  const hazardTex = track(makeHazardStripeTexture());

  const asphaltMat = track(
    new THREE.MeshStandardMaterial({
      map: asphaltTex,
      bumpMap: asphaltBump,
      bumpScale: 0.035,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  const puddleMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x26292c,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.56,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const dirtMat = track(new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.99, metalness: 0.0 }));
  const concreteMat = createModernArchMaterial('pillar_concrete', track, { repeatX: 2, repeatY: 2, normalScale: 0.9 });
  const darkConcreteMat = createModernArchMaterial('bunker_wall', track, { color: 0xc2c4be, repeatX: 2, repeatY: 2, normalScale: 1.0 });
  const curbMat = track(new THREE.MeshStandardMaterial({ map: curbTex, color: 0xc2b27c, roughness: 0.94, metalness: 0.02 }));
  const paintLineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e2da,
      roughness: 0.9,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const redCanopyMat = createModernArchMaterial('factory_corr_red', track, {
    repeatX: 2,
    repeatY: 1,
    metalness: 0.35,
    normalScale: 1.0,
    side: THREE.DoubleSide,
  });
  const rustFenceMat = createModernArchMaterial('rusted_metal', track, {
    repeatX: 3,
    repeatY: 1,
    metalness: 0.38,
    normalScale: 1.05,
  });
  const steelDarkMat = createModernArchMaterial('olive_steel', track, {
    color: 0xaab0ae,
    repeatX: 2,
    repeatY: 2,
    metalness: 0.64,
    normalScale: 0.8,
  });
  const poleMat = createModernArchMaterial('galvanized_steel', track, {
    repeatX: 1,
    repeatY: 3,
    metalness: 0.58,
    normalScale: 0.75,
  });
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
  const hvacSideMat = createModernArchMaterial('galvanized_steel', track, { color: 0xe6e6e0, repeatX: 1, repeatY: 1, metalness: 0.35, normalScale: 0.65 });
  const hvacFrontMat = track(new THREE.MeshStandardMaterial({ map: hvacTex, roughness: 0.62, metalness: 0.2 }));
  const barkMat = createModernArchMaterial('workbench_wood', track, { color: 0x6c655c, repeatX: 1, repeatY: 2, normalScale: 1.05 });
  const shrubMat = track(new THREE.MeshStandardMaterial({ color: 0x64684f, roughness: 0.98, metalness: 0.0 }));
  const woodBoardMat = createModernArchMaterial('crate_wood', track, { repeatX: 1, repeatY: 1, normalScale: 0.95 });
  const hazardMat = track(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.65, metalness: 0.2 }));
  const cableMat = track(new THREE.MeshBasicMaterial({ color: 0x1d1f21 }));

  const muralLeft = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('left')), roughness: 0.93 }));
  const muralCL = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('center_l')), roughness: 0.93 }));
  const muralCTop = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('center_top')), roughness: 0.93 }));
  const muralCR = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('center_r')), roughness: 0.93 }));
  const muralRight = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('right')), roughness: 0.93 }));
  const muralAnnex = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('annex')), roughness: 0.93 }));
  const muralWest = track(new THREE.MeshStandardMaterial({ map: track(drawGraffitiMural('west_wing')), roughness: 0.93 }));

  // Apply real PBR brick_wall normal & roughness relief from modernarch onto every entrance facade mural
  const facadeMurals = [muralLeft, muralCL, muralCTop, muralCR, muralRight, muralAnnex, muralWest];
  void Promise.all([
    loadModernArchImage('/textures/modernarch/brick_wall_normal.webp'),
    loadModernArchImage('/textures/modernarch/brick_wall_rough.webp'),
  ]).then(([normImg, roughImg]) => {
    for (const m of facadeMurals) {
      if (normImg) {
        const nt = new THREE.Texture(normImg);
        nt.colorSpace = THREE.NoColorSpace;
        nt.wrapS = THREE.RepeatWrapping;
        nt.wrapT = THREE.RepeatWrapping;
        nt.repeat.set(2, 1.5);
        nt.anisotropy = 8;
        nt.needsUpdate = true;
        m.normalMap = track(nt);
        m.normalScale.set(1.05, 1.05);
      }
      if (roughImg) {
        const rt = new THREE.Texture(roughImg);
        rt.colorSpace = THREE.NoColorSpace;
        rt.wrapS = THREE.RepeatWrapping;
        rt.wrapT = THREE.RepeatWrapping;
        rt.repeat.set(2, 1.5);
        rt.anisotropy = 8;
        rt.needsUpdate = true;
        m.roughnessMap = track(rt);
        m.roughness = 1.0;
      }
      m.needsUpdate = true;
    }
  });

  // --- Shared Celestial Sky Dome (identical to Hideout basement exterior) ---
  const skyDome = createSharedSkyDome(track, 200);
  root.add(skyDome.mesh);

  // --- Unified Outdoor Sun + Hemisphere Fill (driven live by Hideout TimeOfDayState) ---
  const baseSunIntensity = 3.2;
  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(0, 2.5, -5.0);
  root.add(sunTarget);

  const sunLight = new THREE.DirectionalLight(0xfffbf4, baseSunIntensity);
  sunLight.position.copy(sunTarget.position).addScaledVector(new THREE.Vector3(-0.32, 0.42, -0.85).normalize(), 60);
  sunLight.target = sunTarget;
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 130;
  sunLight.shadow.camera.left = -34;
  sunLight.shadow.camera.right = 34;
  sunLight.shadow.camera.top = 34;
  sunLight.shadow.camera.bottom = -34;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.025;
  sunLight.shadow.radius = 2.0;
  root.add(sunLight);

  const hemiFill = new THREE.HemisphereLight(0xd2dde6, 0x3b3a34, 0.65);
  root.add(hemiFill);

  // --- Ground: Cracked Asphalt Parking Lot (extended so edges stay behind fences & fog) ---
  const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(130, 140)), asphaltMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, 0);
  ground.receiveShadow = true;
  root.add(ground);
  shootableWalls.push(ground);

  // Wet rain puddles reflecting the overcast sky
  const puddleGeo = track(new THREE.CircleGeometry(1, 20));
  for (const [px, pz, sx, sz, ry] of [
    [-2.4, 10.6, 2.2, 1.25, 0.25],
    [3.8, 12.8, 1.9, 1.05, -0.35],
    [-6.8, 15.2, 2.6, 1.4, 0.12],
    [2.1, 20.4, 3.1, 1.35, -0.18],
    [7.6, 16.4, 1.5, 0.95, 0.42],
  ] as [number, number, number, number, number][]) {
    const p = new THREE.Mesh(puddleGeo, puddleMat);
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = ry;
    p.scale.set(sx, sz, 1);
    p.position.set(px, 0.011, pz);
    p.receiveShadow = true;
    root.add(p);
  }

  // Cast-iron storm drain grate on asphalt near curb right
  const drain = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.88, 0.88)),
    track(new THREE.MeshStandardMaterial({ map: track(makeDrainGrateTexture()), roughness: 0.72, metalness: 0.55, polygonOffset: true, polygonOffsetFactor: -1 })),
  );
  drain.rotation.x = -Math.PI / 2;
  drain.position.set(6.35, 0.012, 10.2);
  root.add(drain);

  // Painted parking stall lines across the courtyard (front diagonal + back row)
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

  const stallGeo = track(new THREE.PlaneGeometry(0.16, 5.4));
  for (const sx of [-15.2, -11.6, -8.0, -4.4, 5.8, 9.4, 13.0]) {
    const sl = new THREE.Mesh(stallGeo, paintLineMat);
    sl.rotation.x = -Math.PI / 2;
    sl.position.set(sx, 0.008, 22.8);
    sl.receiveShadow = true;
    root.add(sl);
  }
  // Wheel-stop concrete bumpers in rear stalls
  for (const wx of [-13.4, -9.8, -6.2, 7.6, 11.2]) {
    addBox(1.85, 0.14, 0.22, wx, 0.07, 24.75, curbMat, { collide: false });
  }
  // Faded 'P' parking stencil near west stall
  const pMark = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.75, 1.75)),
    track(new THREE.MeshBasicMaterial({ map: track(makeParkingMarkTexture('P')), transparent: true, polygonOffset: true, polygonOffsetFactor: -1 })),
  );
  pMark.rotation.x = -Math.PI / 2;
  pMark.position.set(-6.2, 0.013, 21.8);
  root.add(pMark);

  // Raised yellow-ochre concrete curb + sandy dirt pad in front of stairs
  const pad = addBox(11.6, 0.09, 4.8, 0.0, 0.045, 6.2, dirtMat, { collide: false, cast: false });
  pad.receiveShadow = true;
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
  addBox(porchW, landingY, 2.3, 0, landingY * 0.5, 1.15, darkConcreteMat, {
    collide: true,
    id: 'unr_porch_landing',
  });

  const stepCount = 6;
  for (let i = 0; i < stepCount; i++) {
    const stepTop = landingY - i * 0.2;
    const zFront = 2.3 + (i + 1) * 0.32;
    const zCenter = zFront - 0.16;
    const mat = i % 2 === 0 ? concreteMat : darkConcreteMat;
    addBox(porchW, stepTop, 0.33, 0, stepTop * 0.5, zCenter, mat, {
      collide: true,
      id: `unr_step_${i}`,
    });
    addBox(porchW + 0.02, 0.035, 0.06, 0, stepTop - 0.015, zFront - 0.01, darkConcreteMat, {
      collide: false,
      cast: true,
    });
  }

  // Flanking concrete cheek walls + porch support columns + steel stair handrails
  for (const side of [-1, 1]) {
    addBox(0.36, 1.48, 4.35, side * 2.12, 0.74, 2.12, concreteMat, {
      collide: true,
      id: `unr_cheek_${side}`,
    });
    const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.095, 2.55, 14)), concreteMat);
    col.position.set(side * 2.12, 2.72, 3.92);
    col.castShadow = true;
    col.receiveShadow = true;
    root.add(col);
    shootableWalls.push(col);
    physics.addStaticCylinder(`unr_col_${side}`, side * 2.12, 2.72, 3.92, 0.11, 2.55);

    // Painted tubular steel handrail sloping down stairs inside cheek walls
    const railX = side * 1.78;
    const topRail = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 2.28, 8)), steelDarkMat);
    topRail.position.set(railX, 1.56, 3.22);
    topRail.rotation.x = Math.PI / 2 + 0.54;
    topRail.castShadow = true;
    root.add(topRail);
    for (const [pz, py, ph] of [
      [2.32, 1.66, 0.92],
      [3.24, 1.15, 0.9],
      [4.12, 0.62, 0.9],
    ] as [number, number, number][]) {
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, ph, 8)), steelDarkMat);
      post.position.set(railX, py, pz);
      root.add(post);
    }
  }

  // Porch corner discarded cardboard box + small debris
  const cardMat = track(new THREE.MeshStandardMaterial({ color: 0x7c674a, roughness: 0.96 }));
  addBox(0.52, 0.38, 0.42, -1.52, 1.39, 0.62, cardMat, { collide: false, rotY: 0.24 });

  // --- Bold Cantilevered Rusty-Red Corrugated Porch Canopy ---
  addBox(4.9, 0.22, 4.82, 0, 4.04, 2.4, darkConcreteMat, { collide: false, cast: true });
  // Canopy underside steel I-beam ribs
  for (const bz of [1.15, 2.45, 3.75]) {
    addBox(4.5, 0.12, 0.14, 0, 3.88, bz, steelDarkMat, { collide: false, cast: true });
  }
  addBox(4.98, 0.98, 0.08, 0, 4.04, 4.82, redCanopyMat, { collide: false, cast: true });
  addBox(0.08, 0.98, 4.84, -2.47, 4.04, 2.42, redCanopyMat, { collide: false, cast: true });
  addBox(0.08, 0.98, 4.84, 2.47, 4.04, 2.42, redCanopyMat, { collide: false, cast: true });

  // Instanced scalloped teeth along canopy bottom edge
  const toothGeo = track(new THREE.BoxGeometry(0.11, 0.1, 0.06));
  const toothMats: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let x = -2.4; x <= 2.41; x += 0.18) {
    dummy.position.set(x, 3.53, 4.82);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    toothMats.push(dummy.matrix.clone());
  }
  for (let z = 0.15; z <= 4.75; z += 0.18) {
    for (const s of [-1, 1]) {
      dummy.position.set(s * 2.47, 3.53, z);
      dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      toothMats.push(dummy.matrix.clone());
    }
  }
  const teethMesh = new THREE.InstancedMesh(toothGeo, redCanopyMat, toothMats.length);
  toothMats.forEach((m, idx) => teethMesh.setMatrixAt(idx, m));
  teethMesh.instanceMatrix.needsUpdate = true;
  teethMesh.computeBoundingSphere();
  teethMesh.castShadow = true;
  root.add(teethMesh);

  // --- Main Brick Facade Wall with Layered Graffiti Murals & Open Doorway ---
  addBox(12.0, 1.35, 0.44, -8.3, 0.675, -0.18, concreteMat, { collide: true, id: 'unr_facade_low_l' });
  addBox(12.0, 1.35, 0.44, 8.3, 0.675, -0.18, concreteMat, { collide: true, id: 'unr_facade_low_r' });

  addBox(7.2, 3.1, 0.4, -5.9, 2.85, -0.18, muralLeft, { collide: true, id: 'unr_facade_gl' });
  addBox(1.66, 3.1, 0.4, -1.49, 2.85, -0.18, muralCL, { collide: true, id: 'unr_facade_cl' });
  addBox(1.32, 0.95, 0.4, 0, 3.92, -0.18, muralCTop, { collide: true, id: 'unr_facade_ctop' });
  addBox(1.66, 3.1, 0.4, 1.49, 2.85, -0.18, muralCR, { collide: true, id: 'unr_facade_cr' });
  addBox(9.2, 3.1, 0.4, 6.9, 2.85, -0.18, muralRight, { collide: true, id: 'unr_facade_gr' });

  // Industrial building wings & roofs carved cleanly around vestibule (x ∈ [-2.65, 2.65], z ∈ [-4.92, 0]),
  // Room 2 stairwell & Room 3 wing (East wall at x = 6.5 stays completely open to real 3D exterior view!)
  addBox(11.6, 4.65, 4.57, -8.45, 2.325, -2.635, darkConcreteMat, { collide: false, cast: true });
  addBox(11.6, 4.65, 4.57, 8.45, 2.325, -2.635, darkConcreteMat, { collide: false, cast: true });
  addBox(7.45, 4.65, 26.28, -10.525, 2.325, -18.06, darkConcreteMat, { collide: false, cast: true });
  addBox(28.6, 0.28, 4.77, 0.0, 4.78, -2.535, concreteMat, { collide: false });
  addBox(7.65, 0.28, 26.3, -10.525, 4.78, -18.07, concreteMat, { collide: false });
  // West return wall facing left courtyard
  addBox(0.45, 4.5, 10.4, -14.25, 2.25, -5.4, muralWest, { collide: true, id: 'unr_west_wall' });
  // West side extension loading-bay wing enclosure
  addBox(7.5, 3.9, 5.4, -18.0, 1.95, -2.9, concreteMat, { collide: true, id: 'unr_west_wing' });
  addBox(1.8, 2.45, 0.14, -16.8, 1.225, -0.18, steelDarkMat, { collide: false }); // Loading door
  addBox(2.4, 0.16, 1.15, -16.8, 2.55, 0.4, redCanopyMat, { collide: false }); // Door awning

  // Concrete pilasters framing porch & facade bays + upper parapet lintel
  for (const px of [-9.5, -2.32, 2.32, 11.4]) {
    addBox(0.32, 4.55, 0.5, px, 2.275, -0.12, concreteMat, { collide: false });
  }
  addBox(25.2, 0.68, 0.58, -0.1, 4.46, -0.12, concreteMat, { collide: false });

  // Galvanized roof drain downspouts with wall brackets along pilasters
  for (const dx of [-9.28, 2.54, 11.18]) {
    const pipe = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 4.4, 8)), poleMat);
    pipe.position.set(dx, 2.32, 0.08);
    pipe.castShadow = true;
    root.add(pipe);
    for (const by of [0.9, 2.2, 3.5]) {
      addBox(0.16, 0.06, 0.14, dx, by, 0.04, steelDarkMat, { collide: false, shoot: false });
    }
    // Kick elbow at bottom
    const elbow = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 8)), poleMat);
    elbow.rotation.x = 0.85;
    elbow.position.set(dx, 0.16, 0.18);
    root.add(elbow);
  }

  // Boarded-up narrow industrial windows on left & right facade bays
  for (const wx of [-7.4, -4.6, 5.4, 8.6]) {
    addBox(1.55, 1.05, 0.12, wx, 2.85, 0.04, steelDarkMat, { collide: false });
    addBox(1.42, 0.92, 0.08, wx, 2.85, 0.09, track(new THREE.MeshBasicMaterial({ color: 0x191b1c })), { collide: false });
    addBox(1.5, 0.16, 0.05, wx, 3.05, 0.12, woodBoardMat, { collide: false, rotY: 0.02 });
    const plank = new THREE.Mesh(track(new THREE.BoxGeometry(1.52, 0.15, 0.04)), woodBoardMat);
    plank.position.set(wx, 2.66, 0.125);
    plank.rotation.z = -0.06;
    root.add(plank);
    addBox(1.68, 0.08, 0.2, wx, 2.29, 0.08, curbMat, { collide: false });
  }

  // Crooked enamel street address plate ("14 / B-SZÁRNY") next to doorway
  const plateMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.46, 0.34)),
    track(new THREE.MeshStandardMaterial({ map: track(makeAddressPlateTexture()), roughness: 0.45, metalness: 0.35 })),
  );
  plateMesh.position.set(-1.12, 2.95, 0.045);
  plateMesh.rotation.z = -0.04;
  root.add(plateMesh);

  // Exterior junction box & steel conduit beside right porch cheek
  addBox(0.32, 0.44, 0.16, 1.56, 2.22, 0.08, poleMat, { collide: false });
  const extConduit = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 2.1, 6)), steelDarkMat);
  extConduit.position.set(1.56, 3.45, 0.05);
  root.add(extConduit);

  // Concrete doorframe surround
  addBox(0.11, 2.32, 0.46, -0.71, 2.34, -0.18, curbMat, { collide: false });
  addBox(0.11, 2.32, 0.46, 0.71, 2.34, -0.18, curbMat, { collide: false });
  addBox(1.52, 0.12, 0.46, 0, 3.49, -0.18, curbMat, { collide: false });

  // --- Rich Atmospheric Interior Vestibule (Room 1 -> Room 2 threshold) ---
  const vestibuleLights = buildEntranceVestibule(
    root,
    physics,
    shootableWalls,
    interactables,
    track,
    concreteMat,
    darkConcreteMat,
  );

  // --- Room 2: Double-Height Concrete Stairwell & Upper Gallery ---
  const room2 = buildUnrecordRoom2(
    root,
    physics,
    shootableWalls,
    interactables,
    track,
    concreteMat,
    darkConcreteMat,
  );

  // --- Room 3: Office Corridor, Abandoned Office Bay & Dispatch/Server Room ---
  const room3 = buildUnrecordRoom3(
    root,
    physics,
    shootableWalls,
    interactables,
    track,
    concreteMat,
    darkConcreteMat,
  );

  // --- Upper-Left Raised Brick Annex, Roof Vents & 2 White Louvered HVAC Units ---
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

  // Right rooftop metal vent box + industrial cylindrical exhaust stacks
  addBox(1.1, 0.65, 0.85, 9.6, 5.05, -0.25, hvacFrontMat, { collide: false });
  for (const [vx, vz, vh] of [
    [3.8, -3.2, 1.6],
    [5.2, -3.2, 1.2],
    [-1.4, -4.6, 1.9],
  ] as [number, number, number][]) {
    const stack = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.24, vh, 12)), poleMat);
    stack.position.set(vx, 4.88 + vh * 0.5, vz);
    root.add(stack);
    const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.36, 0.22, 12)), steelDarkMat);
    cap.position.set(vx, 4.88 + vh + 0.14, vz);
    root.add(cap);
  }

  // --- Left Courtyard Details: Corrugated Rust Fence, Jersey Barriers, Dumpster, Pallets, Drums, Wheelie Bin ---
  addBox(6.8, 2.25, 0.12, -9.2, 1.2, 4.4, rustFenceMat, { collide: true, id: 'unr_rust_fence', rotY: 0.42 });
  buildJerseyBarrier(root, physics, shootableWalls, track, -5.7, 3.8, 0.15, 2.4, concreteMat, 'unr_barrier_l1');
  buildJerseyBarrier(root, physics, shootableWalls, track, -8.1, 8.9, 0.3, 2.1, concreteMat, 'unr_barrier_l2');
  buildJerseyBarrier(root, physics, shootableWalls, track, -15.8, 10.6, -0.22, 2.4, concreteMat, 'unr_barrier_l3');

  buildWheelieBin(root, physics, track, -2.78, 0.55, 0.24, 'unr_wheelie_bin', 0x2e643a);
  buildWheelieBin(root, physics, track, -3.52, 0.68, 0.12, 'unr_wheelie_bin_2', 0x2e3133);
  buildIndustrialDumpster(root, physics, shootableWalls, track, -13.4, 5.2, 0.44, 'unr_dumpster_w');
  buildWoodenPalletStack(root, physics, track, -18.4, 2.4, 5, 0.18, 'unr_pallets_1');
  buildWoodenPalletStack(root, physics, track, -19.8, 3.1, 3, -0.35, 'unr_pallets_2');
  buildOilDrum(root, physics, track, -17.2, 5.6, 0x3b5972, 'unr_drum_1');
  buildOilDrum(root, physics, track, -17.9, 6.1, 0x7b3e2e, 'unr_drum_2');
  buildOilDrum(root, physics, track, -16.8, 6.3, 0x4b5740, 'unr_drum_3');

  // Discarded rubber tires leaning near west wing
  const tireGeo = track(new THREE.TorusGeometry(0.32, 0.11, 10, 18));
  const tireMat = track(new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.94 }));
  for (const [tx, ty, tz, rx, ry] of [
    [-19.2, 0.11, 6.2, Math.PI / 2, 0],
    [-19.25, 0.31, 6.15, Math.PI / 2, 0.1],
    [-18.6, 0.34, 6.45, 0.35, 0.65],
  ] as [number, number, number, number, number][]) {
    const t = new THREE.Mesh(tireGeo, tireMat);
    t.position.set(tx, ty, tz);
    t.rotation.set(rx, ry, 0);
    t.castShadow = true;
    root.add(t);
  }

  // Abandoned boxy 90s sedan parked diagonally in west stall
  buildAbandonedSedan(root, physics, shootableWalls, track, -11.4, 17.6, 0.42, 'unr_sedan_w', 0x5c646a);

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

  // --- Right Side: Concrete Cellar Bulkhead Hood, Chain-Link Fence, Green Tarp, Shipping Container, Spool ---
  const bulkhead = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 1.5, 3.2)), darkConcreteMat);
  bulkhead.position.set(4.35, 0.85, 1.35);
  bulkhead.rotation.x = 0.24;
  bulkhead.castShadow = true;
  bulkhead.receiveShadow = true;
  root.add(bulkhead);
  shootableWalls.push(bulkhead);
  physics.addStaticBox('unr_bulkhead', 4.35, 1.35, 2.7, 3.2, 1.6, 0.8);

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
    root.add(mesh);

    addBox(len, 0.22, 0.24, cx, 0.11, cz, concreteMat, { collide: true, rotY, id: `unr_fcurb_${cx.toFixed(1)}_${cz.toFixed(1)}` });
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
  addFenceSeg(10.6, 14.5, 18.2, 18.2, true);
  addFenceSeg(3.2, 2.2, 3.2, -0.1, false);

  // Full composite corrugated shipping container on timber sleepers + cable spool
  buildShippingContainer(root, physics, shootableWalls, track, 15.2, 4.6, 0.14, 'unr_container_e', '#827556');
  buildCableSpool(root, physics, track, 10.8, 17.8, 'unr_cable_spool');

  // --- Full 360° Perimeter Walls & Rear Access Gate (behind spawn z = 26.8) ---
  // Rear concrete panel wall left of gate & right of gate
  addBox(22.0, 2.8, 0.34, -13.0, 1.4, 27.2, concreteMat, { collide: true, id: 'unr_perim_sl' });
  addBox(17.8, 2.8, 0.34, 15.1, 1.4, 27.2, concreteMat, { collide: true, id: 'unr_perim_sr' });
  addBox(22.2, 0.22, 0.44, -13.0, 2.86, 27.2, darkConcreteMat, { collide: false });
  addBox(18.0, 0.22, 0.44, 15.1, 2.86, 27.2, darkConcreteMat, { collide: false });
  // Concrete gate piers + red-white hazard bollards
  for (const gx of [-1.85, 6.05]) {
    addBox(0.56, 3.15, 0.56, gx, 1.575, 27.2, concreteMat, { collide: true, id: `unr_gpier_${gx}` });
    const bollard = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.12, 0.92, 10)), hazardMat);
    bollard.position.set(gx + (gx < 0 ? 0.65 : -0.65), 0.46, 26.15);
    bollard.castShadow = true;
    root.add(bollard);
    physics.addStaticCylinder(`unr_bollard_${gx}`, gx + (gx < 0 ? 0.65 : -0.65), 0.46, 26.15, 0.13, 0.92);
  }
  // Double rusted steel vehicle access gate (right leaf ajar slightly!)
  const gateLeafL = new THREE.Group();
  gateLeafL.position.set(-1.55, 0, 27.2);
  gateLeafL.rotation.y = 0.08;
  const gFrameL = new THREE.Mesh(track(new THREE.BoxGeometry(3.55, 2.45, 0.08)), steelDarkMat);
  gFrameL.position.set(1.78, 1.32, 0);
  gateLeafL.add(gFrameL);
  const gMeshL = new THREE.Mesh(track(new THREE.PlaneGeometry(3.4, 2.25)), chainMat);
  gMeshL.position.set(1.78, 1.32, 0.05);
  gateLeafL.add(gMeshL);
  root.add(gateLeafL);

  const gateLeafR = new THREE.Group();
  gateLeafR.position.set(5.75, 0, 27.2);
  gateLeafR.rotation.y = -0.38;
  const gFrameR = new THREE.Mesh(track(new THREE.BoxGeometry(3.55, 2.45, 0.08)), steelDarkMat);
  gFrameR.position.set(-1.78, 1.32, 0);
  gateLeafR.add(gFrameR);
  const gMeshR = new THREE.Mesh(track(new THREE.PlaneGeometry(3.4, 2.25)), chainMat);
  gMeshR.position.set(-1.78, 1.32, 0.05);
  gateLeafR.add(gMeshR);
  root.add(gateLeafR);
  addBox(8.2, 2.6, 0.2, 2.1, 1.3, 27.45, track(new THREE.MeshBasicMaterial({ visible: false })), { collide: true, shoot: false, cast: false, recv: false, id: 'unr_gate_col' });

  // West & East perimeter concrete panel walls closing the courtyard flanks
  addBox(0.36, 2.8, 30.0, -23.6, 1.4, 12.2, concreteMat, { collide: true, id: 'unr_perim_w' });
  addBox(0.36, 2.8, 30.0, 23.6, 1.4, 12.2, concreteMat, { collide: true, id: 'unr_perim_e' });

  // --- Tall Concrete Utility Cross-Poles & Sagging Overhead Power Cables ---
  const addUtilityPole = (px: number, pz: number, h: number) => {
    const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.16, h, 8)), concreteMat);
    p.position.set(px, h * 0.5, pz);
    p.castShadow = true;
    root.add(p);
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 0.14, 0.14)), concreteMat);
    arm.position.set(px, h - 0.6, pz);
    root.add(arm);
    for (const ox of [-0.95, 0, 0.95]) {
      const ins = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6)), steelDarkMat);
      ins.position.set(px + ox, h - 0.45, pz);
      root.add(ins);
    }
  };
  addUtilityPole(7.6, -2.6, 11.4);
  addUtilityPole(-19.5, 19.6, 10.6);
  addUtilityPole(16.8, 25.4, 11.0);

  // Sagging catenary power lines strung across the sky silhouette
  buildSaggingCable(root, track, new THREE.Vector3(7.6, 10.8, -2.6), new THREE.Vector3(16.8, 10.4, 25.4), 1.35, 0.022, cableMat);
  buildSaggingCable(root, track, new THREE.Vector3(6.65, 10.8, -2.6), new THREE.Vector3(15.85, 10.4, 25.4), 1.5, 0.018, cableMat);
  buildSaggingCable(root, track, new THREE.Vector3(-19.5, 10.0, 19.6), new THREE.Vector3(-8.8, 7.2, -0.4), 1.15, 0.018, cableMat);
  buildSaggingCable(root, track, new THREE.Vector3(-19.5, 10.0, 19.6), new THREE.Vector3(16.8, 10.4, 25.4), 1.85, 0.02, cableMat);

  // --- Distant Urban Skyline / Derelict Panel Blocks (fading into horizon fog!) ---
  buildBackgroundBuilding(root, track, -18, 41, 22, 16, 10, '#8d8f8a', 4, 6, 1011);
  buildBackgroundBuilding(root, track, 14, 44, 26, 20, 12, '#9a968e', 5, 7, 2022);
  buildBackgroundBuilding(root, track, -34, 18, 14, 13, 28, '#878882', 3, 6, 3033);
  buildBackgroundBuilding(root, track, 35, 16, 16, 15, 30, '#8e908b', 4, 6, 4044);
  buildBackgroundBuilding(root, track, -28, -22, 24, 18, 14, '#868783', 5, 6, 5055);
  buildBackgroundBuilding(root, track, 34, -22, 22, 16, 26, '#92918b', 4, 7, 6066);
  buildBackgroundBuilding(root, track, -4, -56, 36, 17, 14, '#8a8c87', 5, 8, 7077);

  // --- Multi-Level Bare Branching Trees, Shrubs, Weeds & Ground Clutter ---
  const rng = makeSeededRng(2027);
  for (const [tx, tz, h, sd] of [
    [9.4, 0.8, 9.2, 11],
    [11.2, 3.2, 10.6, 22],
    [10.8, 6.4, 8.8, 33],
    [13.4, 8.5, 9.8, 44],
    [12.2, 11.4, 10.4, 55],
    [7.8, 0.6, 7.6, 66],
    [13.5, -10.5, 10.2, 122],
    [16.2, -19.5, 11.4, 133],
    [12.8, -27.5, 9.6, 144],
    [-11.8, 1.5, 8.4, 77],
    [-21.4, 14.2, 9.8, 88],
    [20.2, 22.8, 9.2, 99],
    [-16.4, 29.8, 10.6, 111],
  ] as [number, number, number, number][]) {
    buildBranchingTree(root, track, tx, tz, h, sd, barkMat);
  }

  // Dense olive-grey winter brush behind chain-link fence & perimeter
  const shrubGeo = track(new THREE.DodecahedronGeometry(0.95, 0));
  const shrubCount = 34;
  const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCount);
  const tintColor = new THREE.Color();
  for (let i = 0; i < shrubCount; i++) {
    if (i < 24) {
      const t = i / 23;
      dummy.position.set(6.5 + t * 8.2 + (rng() - 0.5) * 1.8, 0.9 + rng() * 1.35, 1.2 + t * 15.5 + (rng() - 0.5) * 2.0);
    } else {
      dummy.position.set(-22.2 + rng() * 4.5, 0.8 + rng() * 0.9, 6.0 + rng() * 18.0);
    }
    dummy.rotation.set(rng() * 1.5, rng() * Math.PI * 2, rng() * 0.6);
    dummy.scale.set(0.85 + rng() * 0.9, 0.75 + rng() * 0.9, 0.85 + rng() * 0.9);
    dummy.updateMatrix();
    shrubInst.setMatrixAt(i, dummy.matrix);
    tintColor.setHSL(0.18 + (rng() - 0.5) * 0.05, 0.14, 0.34 + (rng() - 0.5) * 0.08);
    shrubInst.setColorAt(i, tintColor);
  }
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  shrubInst.computeBoundingSphere();
  root.add(shrubInst);

  // Overgrown weed tufts (crossed flat blades via InstancedMesh!)
  const weedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6f7354,
      roughness: 0.98,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const weedGeo = track(new THREE.PlaneGeometry(0.28, 0.36));
  const weedCount = 96;
  const weedInst = new THREE.InstancedMesh(weedGeo, weedMat, weedCount);
  for (let i = 0; i < weedCount; i++) {
    const inPad = i < 42;
    const x = inPad ? (rng() - 0.5) * 10.6 : -20 + rng() * 40;
    const z = inPad ? 4.45 + rng() * 3.85 : 8.9 + rng() * 17.5;
    const y = inPad ? 0.21 : 0.14;
    dummy.position.set(x, y, z);
    dummy.rotation.set((rng() - 0.5) * 0.2, rng() * Math.PI * 2, (rng() - 0.5) * 0.2);
    dummy.scale.set(0.65 + rng() * 0.9, 0.55 + rng() * 0.95, 1);
    dummy.updateMatrix();
    weedInst.setMatrixAt(i, dummy.matrix);
    tintColor.setHSL(0.16 + rng() * 0.06, 0.22, 0.36 + rng() * 0.14);
    weedInst.setColorAt(i, tintColor);
  }
  weedInst.instanceMatrix.needsUpdate = true;
  if (weedInst.instanceColor) weedInst.instanceColor.needsUpdate = true;
  weedInst.computeBoundingSphere();
  root.add(weedInst);

  // Dry autumn leaves scattered against curbs, stairs & fence edges (InstancedMesh)
  const leafGeo = track(new THREE.PlaneGeometry(0.13, 0.09));
  const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x8d6e47, roughness: 0.95, side: THREE.DoubleSide }));
  const leafCount = 120;
  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  for (let i = 0; i < leafCount; i++) {
    const x = i < 40 ? (rng() - 0.5) * 10.5 : -16 + rng() * 32;
    const z = i < 40 ? 4.3 + rng() * 4.4 : 8.8 + rng() * 17.0;
    const y = i < 40 ? 0.102 : 0.015;
    dummy.position.set(x, y, z);
    dummy.rotation.set(-Math.PI / 2 + (rng() - 0.5) * 0.2, rng() * Math.PI * 2, rng() * 0.2);
    dummy.scale.setScalar(0.65 + rng() * 0.85);
    dummy.updateMatrix();
    leafInst.setMatrixAt(i, dummy.matrix);
    tintColor.setHSL(0.08 + rng() * 0.05, 0.34, 0.36 + rng() * 0.16);
    leafInst.setColorAt(i, tintColor);
  }
  leafInst.instanceMatrix.needsUpdate = true;
  if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
  leafInst.computeBoundingSphere();
  root.add(leafInst);

  // Scattered concrete rubble chunks (InstancedMesh)
  const rubGeo = track(new THREE.DodecahedronGeometry(0.11, 0));
  const rubCount = 72;
  const rubInst = new THREE.InstancedMesh(rubGeo, concreteMat, rubCount);
  for (let i = 0; i < rubCount; i++) {
    const leftSide = i < 30;
    dummy.position.set(
      leftSide ? -19.0 + rng() * 14.5 : -12.0 + rng() * 26.0,
      0.06 + rng() * 0.05,
      leftSide ? 1.5 + rng() * 7.5 : 8.4 + rng() * 16.5,
    );
    dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    dummy.scale.set(0.5 + rng() * 1.4, 0.35 + rng() * 0.8, 0.5 + rng() * 1.2);
    dummy.updateMatrix();
    rubInst.setMatrixAt(i, dummy.matrix);
    tintColor.setScalar(0.75 + rng() * 0.4);
    rubInst.setColorAt(i, tintColor);
  }
  rubInst.instanceMatrix.needsUpdate = true;
  if (rubInst.instanceColor) rubInst.instanceColor.needsUpdate = true;
  rubInst.computeBoundingSphere();
  rubInst.castShadow = true;
  rubInst.receiveShadow = true;
  root.add(rubInst);

  // Real cannon-es physics debris (kicked by feet & bullets, trip hazard for sprinting players & AI!)
  populateUnrecordPhysicsDebris(root, physics, grounding.roundShadowTex, track);

  // Contact AO grounding decals
  grounding.addSquareShadow(root, 0, 2.2, 6.2, 5.2, 0.45, 0.01);
  grounding.addSquareShadow(root, -2.78, 0.55, 1.15, 1.15, 0.55, 0.01);
  grounding.addSquareShadow(root, -3.52, 0.68, 1.15, 1.15, 0.52, 0.01);
  grounding.addSquareShadow(root, -11.4, 17.6, 2.6, 5.2, 0.5, 0.01);
  grounding.addSquareShadow(root, -13.4, 5.2, 2.8, 1.9, 0.52, 0.01);
  grounding.addCornerGrimeRun(root, 0, 0.03, 24, 0, {
    floorY: 0,
    ceilH: 4.5,
    floorH: 0.48,
    floorSpread: 0.42,
    includeCeiling: false,
    baseboardOffset: 0.0,
  });

  const setDaylight = (tod: TimeOfDayState, timeSec: number, lampPower: number) => {
    skyDome.update(tod, timeSec);
    applyUnifiedSunLight(sunLight, sunTarget, 0, 2.5, -5.0, baseSunIntensity, tod, 60);
    applyUnifiedHemisphereFill(hemiFill, tod);
    const flicker = 0.96 + Math.sin(timeSec * 4.5) * 0.025;
    vestibuleLights.vestLight.intensity = vestibuleLights.baseVestIntensity * lampPower * flicker;
    vestibuleLights.tubeMat.emissiveIntensity = 1.5 * lampPower * flicker;
    room2.updateDaylight(tod, timeSec, lampPower);
    room3.updateDaylight(tod, timeSec, lampPower);
  };

  return {
    root,
    sunLight,
    sunTarget,
    baseSunIntensity,
    shootableWalls,
    interactables,
    spawn: { pos: [0, 1.68, 11.4], yaw: 0, pitch: 0.04 },
    zoneNameAt: (pos: THREE.Vector3) => {
      if (pos.z < -17.6) {
        if (pos.x >= 3.1) return 'Unrecord · 3. szoba: Irodafolyosó';
        return pos.z < -24.8
          ? 'Unrecord · 3. szoba: Ügyeleti szerverszoba'
          : 'Unrecord · 3. szoba: Elhagyatott iroda';
      }
      if (pos.z < -4.92) {
        return pos.y > 3.6
          ? 'Unrecord · 2. szoba: Felső galéria'
          : 'Unrecord · 2. szoba: Lépcsőház';
      }
      if (pos.z < 0.0) return 'Unrecord · Előtér';
      if (pos.z < 4.3) return 'Unrecord · Főbejárat és lépcső';
      if (pos.x < -9.5) return 'Unrecord · Nyugati rakodóudvar';
      if (pos.x > 9.5) return 'Unrecord · Keleti konténeres udvar';
      if (pos.z > 20.5) return 'Unrecord · Hátsó kapu és parkoló';
      return 'Unrecord · Bejárati udvar';
    },
    setDaylight,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
