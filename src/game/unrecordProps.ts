import * as THREE from 'three';
import { createModernArchMaterial } from './modernArchMat';
import { BunkerPhysics } from './physics';

export type TrackFn = <T extends { dispose: () => void }>(item: T) => T;

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeStenciledMetalTexture(
  baseHex: string,
  text: string,
  subText: string,
  seed: number,
  ribbed = false,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 256);

  if (ribbed) {
    for (let x = 0; x < 512; x++) {
      const wave = Math.sin((x / 512) * Math.PI * 2 * 22);
      ctx.fillStyle = wave > 0 ? `rgba(255,255,255,${wave * 0.09})` : `rgba(0,0,0,${-wave * 0.16})`;
      ctx.fillRect(x, 0, 1, 256);
    }
  }

  for (let i = 0; i < 90; i++) {
    const sx = rng() * 512;
    const sw = 4 + rng() * 16;
    const sh = 24 + rng() * 150;
    const y0 = rng() < 0.65 ? 0 : 256 - sh;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + sh);
    g.addColorStop(0, `rgba(62,36,22,${0.22 + rng() * 0.25})`);
    g.addColorStop(1, 'rgba(62,36,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx, y0, sw, sh);
  }

  // Subtle scratches
  ctx.strokeStyle = 'rgba(215,215,210,0.16)';
  for (let i = 0; i < 40; i++) {
    ctx.lineWidth = 1 + rng() * 1.5;
    const x = rng() * 512;
    const y = rng() * 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 44, y + (rng() - 0.5) * 14);
    ctx.stroke();
  }

  if (text) {
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = '#e6e2d5';
    ctx.font = 'bold 42px monospace';
    ctx.fillText(text, 28, 72);
    if (subText) {
      ctx.font = 'bold 20px monospace';
      ctx.fillText(subText, 30, 102);
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makePlateTexture(label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d4d0c2';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#2a2a28';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = '#2a4576';
  ctx.fillRect(6, 6, 28, 52);
  ctx.fillStyle = '#1b1c1c';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 142, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeExitSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1d4a31';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#cfe6d4';
  ctx.lineWidth = 5;
  ctx.strokeRect(6, 6, 244, 84);
  ctx.fillStyle = '#e6f7ea';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('2. SZOBA →', 128, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCheckeredTileTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(6241);
  const size = 64;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const dark = (x + y) % 2 === 0;
      const base = dark ? 64 : 114;
      const v = Math.round((rng() - 0.5) * 18);
      ctx.fillStyle = `rgb(${base + v},${base + v - 2},${base + v - 6})`;
      ctx.fillRect(x * size, y * size, size, size);
      ctx.strokeStyle = 'rgba(28,26,24,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x * size, y * size, size, size);
    }
  }
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = `rgba(40,36,30,${0.08 + rng() * 0.16})`;
    ctx.fillRect(rng() * 512, rng() * 512, 2 + rng() * 14, 2 + rng() * 14);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = 8;
  return tex;
}

function makeBuildingFacadeTexture(
  baseHex: string,
  winRows: number,
  winCols: number,
  seed: number,
): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rc = document.createElement('canvas');
  rc.width = 512;
  rc.height = 512;
  const rctx = rc.getContext('2d')!;
  const rng = makeRng(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#e0e0e0';
  rctx.fillRect(0, 0, 512, 512);

  // Panel seams
  ctx.strokeStyle = 'rgba(42,42,40,0.38)';
  ctx.lineWidth = 3;
  for (let r = 0; r <= winRows; r++) {
    const y = (r / winRows) * 512;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  for (let col = 0; col <= winCols; col++) {
    const x = (col / winCols) * 512;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // Weathered stains
  for (let i = 0; i < 65; i++) {
    const sx = rng() * 512;
    const sw = 8 + rng() * 26;
    const sh = 60 + rng() * 240;
    const g = ctx.createLinearGradient(0, 0, 0, sh);
    g.addColorStop(0, `rgba(42,42,38,${0.08 + rng() * 0.16})`);
    g.addColorStop(1, 'rgba(42,42,38,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx, 0, sw, sh);
  }

  const cw = 512 / winCols;
  const ch = 512 / winRows;
  for (let r = 0; r < winRows; r++) {
    for (let col = 0; col < winCols; col++) {
      const wx = col * cw + cw * 0.2;
      const wy = r * ch + ch * 0.24;
      const ww = cw * 0.6;
      const wh = ch * 0.54;
      // Sill shadow
      ctx.fillStyle = 'rgba(34,34,32,0.45)';
      ctx.fillRect(wx - 4, wy + wh, ww + 8, 6);
      // Window frame
      ctx.fillStyle = '#3b3c39';
      ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);

      const roll = rng();
      if (roll < 0.22) {
        // Boarded up
        ctx.fillStyle = '#6a5b44';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.strokeStyle = '#3f3526';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(wx, wy + wh * 0.35);
        ctx.lineTo(wx + ww, wy + wh * 0.42);
        ctx.moveTo(wx, wy + wh * 0.72);
        ctx.lineTo(wx + ww, wy + wh * 0.64);
        ctx.stroke();
      } else if (roll < 0.32) {
        // Slightly warm interior curtain
        ctx.fillStyle = '#535859';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = '#757770';
        ctx.fillRect(wx, wy, ww * 0.35, wh);
        rctx.fillStyle = '#484848';
        rctx.fillRect(wx, wy, ww, wh);
      } else {
        // Dark overcast-reflecting glass
        ctx.fillStyle = '#2d3236';
        ctx.fillRect(wx, wy, ww, wh);
        const ref = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        ref.addColorStop(0, 'rgba(182,190,196,0.28)');
        ref.addColorStop(0.5, 'rgba(110,118,124,0.08)');
        ref.addColorStop(1, 'rgba(30,34,36,0.2)');
        ctx.fillStyle = ref;
        ctx.fillRect(wx, wy, ww, wh);
        rctx.fillStyle = '#262626';
        rctx.fillRect(wx, wy, ww, wh);
      }
      // Mullion cross
      ctx.fillStyle = '#3b3c39';
      ctx.fillRect(wx + ww * 0.48, wy, 3, wh);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const rough = new THREE.CanvasTexture(rc);
  return { map, rough };
}

export function buildWheelieBin(
  parent: THREE.Group,
  physics: BunkerPhysics,
  track: TrackFn,
  x: number,
  z: number,
  rotY: number,
  id: string,
  color = 0x2d6238,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  const bodyMat = createModernArchMaterial('olive_steel', track, { color, repeatX: 1, repeatY: 1, metalness: 0.12, normalScale: 0.6 });
  const darkMat = createModernArchMaterial('rusted_metal', track, { color: 0x3b3d3b, repeatX: 1, repeatY: 1, metalness: 0.15, normalScale: 0.55 });
  const metalMat = createModernArchMaterial('galvanized_steel', track, { repeatX: 1, repeatY: 1, metalness: 0.72, normalScale: 0.65 });

  // Tapered bin body via CylinderGeometry(4 sides) rotated 45 deg
  const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.9, 0.56)), bodyMat);
  body.position.set(0, 0.56, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Upper rim collar
  const rim = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.07, 0.64)), bodyMat);
  rim.position.set(0, 1.0, 0);
  rim.castShadow = true;
  group.add(rim);

  // Hinged lid with central molded ribs
  const lid = new THREE.Mesh(track(new THREE.BoxGeometry(0.61, 0.09, 0.63)), bodyMat);
  lid.position.set(0, 1.07, 0);
  lid.castShadow = true;
  group.add(lid);
  const lidRidge = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.04, 0.44)), bodyMat);
  lidRidge.position.set(0, 1.13, -0.02);
  group.add(lidRidge);

  // Rear grab handle bar
  const handle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.52, 8)), darkMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(0, 1.05, -0.34);
  group.add(handle);
  for (const s of [-0.2, 0.2]) {
    const bracket = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.05, 0.12)), darkMat);
    bracket.position.set(s, 1.03, -0.29);
    group.add(bracket);
  }

  // Rear axle + 2 rubber wheels
  const axle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 0.64, 8)), metalMat);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, 0.11, -0.22);
  group.add(axle);

  const wheelGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 0.055, 14));
  const hubGeo = track(new THREE.CylinderGeometry(0.04, 0.04, 0.062, 10));
  for (const s of [-0.31, 0.31]) {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(s, 0.11, -0.22);
    w.castShadow = true;
    group.add(w);
    const hub = new THREE.Mesh(hubGeo, metalMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(s, 0.11, -0.22);
    group.add(hub);
  }

  // Front foot pads resting flush on ground
  for (const s of [-0.2, 0.2]) {
    const foot = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.11, 0.1)), darkMat);
    foot.position.set(s, 0.055, 0.2);
    group.add(foot);
  }

  parent.add(group);
  physics.addStaticBox(id, x, z, 0.66, 0.68, 1.15, 0.575, rotY);
  return group;
}

export function buildIndustrialDumpster(
  parent: THREE.Group,
  physics: BunkerPhysics,
  shootableWalls: THREE.Object3D[],
  track: TrackFn,
  x: number,
  z: number,
  rotY: number,
  id: string,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotY;

  const sideTex = track(makeStenciledMetalTexture('#2e4738', '14-B', 'SZEMÉT', 5129, true));
  const bodyMat = track(new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.78, metalness: 0.38 }));
  const rustMat = createModernArchMaterial('rusted_metal', track, { repeatX: 1, repeatY: 1, metalness: 0.42, normalScale: 0.95 });
  const lidMat = createModernArchMaterial('olive_steel', track, { color: 0x3f4341, repeatX: 1, repeatY: 1, metalness: 0.15, normalScale: 0.55 });
  const trashMat = track(new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.55, metalness: 0.05 }));

  // Main steel tub
  const tub = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 1.15, 1.25)), bodyMat);
  tub.position.y = 0.72;
  tub.castShadow = true;
  tub.receiveShadow = true;
  group.add(tub);
  shootableWalls.push(tub);

  // Reinforcing rim & vertical corner posts
  const rim = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 0.08, 1.35)), rustMat);
  rim.position.y = 1.3;
  rim.castShadow = true;
  group.add(rim);
  for (const sx of [-1.05, 1.05]) {
    for (const sz of [-0.62, 0.62]) {
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 1.16, 0.08)), rustMat);
      post.position.set(sx, 0.72, sz);
      group.add(post);
    }
    // Side fork pockets
    const sleeve = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.16, 0.52)), rustMat);
    sleeve.position.set(sx * 1.04, 0.68, 0);
    group.add(sleeve);
  }

  // Garbage bags peeking inside
  const bagGeo = track(new THREE.DodecahedronGeometry(0.28, 1));
  for (const [bx, bz, s] of [
    [-0.5, 0.05, 1.1],
    [0.32, 0.15, 0.95],
    [0.62, -0.1, 1.05],
  ] as [number, number, number][]) {
    const bag = new THREE.Mesh(bagGeo, trashMat);
    bag.position.set(bx, 1.26, bz);
    bag.scale.set(s, s * 0.72, s * 0.92);
    group.add(bag);
  }

  // Dual plastic hinged lids (right lid propped ajar!)
  const lidL = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.07, 1.3)), lidMat);
  lidL.position.set(-0.54, 1.36, -0.02);
  lidL.rotation.x = 0.08;
  lidL.castShadow = true;
  group.add(lidL);

  const lidR = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.07, 1.3)), lidMat);
  lidR.position.set(0.54, 1.62, -0.44);
  lidR.rotation.x = -0.68;
  lidR.castShadow = true;
  group.add(lidR);

  // 4 caster wheels
  const wheelGeo = track(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10));
  for (const wx of [-0.88, 0.88]) {
    for (const wz of [-0.46, 0.46]) {
      const wheel = new THREE.Mesh(wheelGeo, lidMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.08, wz);
      group.add(wheel);
    }
  }

  parent.add(group);
  physics.addStaticBox(id, x, z, 2.24, 1.4, 1.42, 0.71, rotY);
  return group;
}

export function buildAbandonedSedan(
  parent: THREE.Group,
  physics: BunkerPhysics,
  shootableWalls: THREE.Object3D[],
  track: TrackFn,
  x: number,
  z: number,
  rotY: number,
  id: string,
  bodyColor = 0x5c6266,
): THREE.Group {
  const car = new THREE.Group();
  car.position.set(x, 0, z);
  car.rotation.y = rotY;

  const paintMat = track(
    new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: 0.62,
      metalness: 0.35,
    }),
  );
  const rustPatchMat = createModernArchMaterial('rusted_metal', track, { repeatX: 1, repeatY: 1, metalness: 0.3, normalScale: 0.9 });
  const trimMat = track(new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.84, metalness: 0.15 }));
  const tireMat = track(new THREE.MeshStandardMaterial({ color: 0x1c1d1e, roughness: 0.94, metalness: 0.02 }));
  const rimMat = createModernArchMaterial('galvanized_steel', track, { repeatX: 1, repeatY: 1, metalness: 0.78, normalScale: 0.65 });
  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x273034,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 0.6,
      clearcoatRoughness: 0.35,
    }),
  );
  const headlightMat = track(new THREE.MeshStandardMaterial({ color: 0xd9d6c5, roughness: 0.28, metalness: 0.1 }));
  const taillightMat = track(new THREE.MeshStandardMaterial({ color: 0x7c2620, roughness: 0.36, metalness: 0.1 }));
  const plateMat = track(new THREE.MeshStandardMaterial({ map: track(makePlateTexture('BR-492-K')), roughness: 0.65 }));

  // Lower body shell (boxy 90s European sedan silhouette)
  const lower = new THREE.Mesh(track(new THREE.BoxGeometry(1.78, 0.56, 4.35)), paintMat);
  lower.position.set(0, 0.56, 0);
  lower.castShadow = true;
  lower.receiveShadow = true;
  car.add(lower);
  shootableWalls.push(lower);

  // Subtle hood / trunk rust accent strips
  const hoodRust = new THREE.Mesh(track(new THREE.BoxGeometry(1.52, 0.02, 0.78)), rustPatchMat);
  hoodRust.position.set(0.05, 0.85, 1.48);
  car.add(hoodRust);

  // Cabin greenhouse
  const cabin = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.52, 2.02)), paintMat);
  cabin.position.set(0, 1.09, -0.18);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  car.add(cabin);
  shootableWalls.push(cabin);

  // Sloped windshield & rear glass
  const windshield = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.52, 0.08)), glassMat);
  windshield.position.set(0, 1.05, 0.94);
  windshield.rotation.x = -0.44;
  car.add(windshield);

  const rearGlass = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.5, 0.08)), glassMat);
  rearGlass.position.set(0, 1.05, -1.29);
  rearGlass.rotation.x = 0.42;
  car.add(rearGlass);

  // Side windows + pillars
  for (const s of [-0.79, 0.79]) {
    const win = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.38, 1.72)), glassMat);
    win.position.set(s, 1.09, -0.18);
    car.add(win);
    const bPillar = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.44, 0.11)), trimMat);
    bPillar.position.set(s, 1.09, -0.16);
    car.add(bPillar);
    // Side mirror
    const mirror = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.11, 0.12)), trimMat);
    mirror.position.set(s * 1.15, 0.9, 0.72);
    car.add(mirror);
  }

  // Front & rear bumpers
  for (const bz of [2.22, -2.22]) {
    const bumper = new THREE.Mesh(track(new THREE.BoxGeometry(1.86, 0.2, 0.18)), trimMat);
    bumper.position.set(0, 0.34, bz);
    bumper.castShadow = true;
    car.add(bumper);
  }

  // Radiator grille + headlights + taillights
  const grille = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 0.18, 0.04)), trimMat);
  grille.position.set(0, 0.62, 2.18);
  car.add(grille);

  for (const hx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.16, 0.05)), headlightMat);
    hl.position.set(hx, 0.63, 2.18);
    car.add(hl);
    const tl = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.16, 0.05)), taillightMat);
    tl.position.set(hx, 0.64, -2.18);
    car.add(tl);
  }

  // License plates
  const plateF = new THREE.Mesh(track(new THREE.PlaneGeometry(0.52, 0.13)), plateMat);
  plateF.position.set(0, 0.34, 2.316);
  car.add(plateF);
  const plateR = new THREE.Mesh(track(new THREE.PlaneGeometry(0.52, 0.13)), plateMat);
  plateR.rotation.y = Math.PI;
  plateR.position.set(0, 0.34, -2.316);
  car.add(plateR);

  // Roof antenna
  const antenna = new THREE.Mesh(track(new THREE.CylinderGeometry(0.006, 0.01, 0.56, 6)), trimMat);
  antenna.position.set(-0.48, 1.56, -0.78);
  antenna.rotation.x = -0.35;
  car.add(antenna);

  // 4 wheels grounded cleanly at y = 0 (radius = 0.31)
  const tireGeo = track(new THREE.CylinderGeometry(0.31, 0.31, 0.2, 18));
  const rimGeo = track(new THREE.CylinderGeometry(0.18, 0.18, 0.215, 12));
  const hubGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 0.23, 8));
  for (const wx of [-0.84, 0.84]) {
    for (const wz of [-1.32, 1.32]) {
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(wx, 0.31, wz);
      tire.castShadow = true;
      tire.receiveShadow = true;
      car.add(tire);

      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(wx, 0.31, wz);
      car.add(rim);

      const hub = new THREE.Mesh(hubGeo, trimMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(wx, 0.31, wz);
      car.add(hub);
    }
  }

  // Dark oil drip stain beneath engine bay
  const oil = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.72, 16)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0x20201e,
        roughness: 0.28,
        metalness: 0.1,
        transparent: true,
        opacity: 0.72,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    ),
  );
  oil.rotation.x = -Math.PI / 2;
  oil.position.set(0.1, 0.012, 1.1);
  car.add(oil);

  parent.add(car);
  physics.addStaticBox(id, x, z, 1.92, 4.5, 1.4, 0.7, rotY);
  return car;
}

export function buildShippingContainer(
  parent: THREE.Group,
  physics: BunkerPhysics,
  shootableWalls: THREE.Object3D[],
  track: TrackFn,
  x: number,
  z: number,
  rotY: number,
  id: string,
  colorHex = '#7c6f52',
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;

  const tex = track(makeStenciledMetalTexture(colorHex, 'UNR 409218', '22G1 · MAX 30.4T', 9182, true));
  const wallMat = track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.76, metalness: 0.38 }));
  const frameMat = createModernArchMaterial('rusted_metal', track, { repeatX: 2, repeatY: 1, metalness: 0.48, normalScale: 0.95 });
  const barMat = createModernArchMaterial('galvanized_steel', track, { repeatX: 1, repeatY: 2, metalness: 0.78, normalScale: 0.7 });
  const timberMat = createModernArchMaterial('crate_wood', track, { repeatX: 2, repeatY: 1, normalScale: 0.95 });

  // Timber sleepers keeping container slightly off asphalt
  for (const sx of [-2.4, 0, 2.4]) {
    const sleeper = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.14, 2.52)), timberMat);
    sleeper.position.set(sx, 0.07, 0);
    sleeper.receiveShadow = true;
    g.add(sleeper);
  }

  const w = 6.06;
  const h = 2.59;
  const d = 2.44;
  const cy = 0.14 + h * 0.5;

  const body = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), wallMat);
  body.position.y = cy;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  shootableWalls.push(body);

  // Corner frame beams & castings
  for (const sx of [-w * 0.5, w * 0.5]) {
    for (const sz of [-d * 0.5, d * 0.5]) {
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, h + 0.02, 0.14)), frameMat);
      post.position.set(sx, cy, sz);
      g.add(post);
    }
  }
  for (const sz of [-d * 0.5, d * 0.5]) {
    const topRail = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.06, 0.13, 0.12)), frameMat);
    topRail.position.set(0, 0.14 + h - 0.05, sz);
    g.add(topRail);
    const botRail = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.06, 0.14, 0.12)), frameMat);
    botRail.position.set(0, 0.21, sz);
    g.add(botRail);
  }

  // Double cargo doors with locking cam bars on -X end (facing courtyard)
  const seam = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, h - 0.22, 0.05)), frameMat);
  seam.position.set(-w * 0.5 - 0.02, cy, 0);
  g.add(seam);
  for (const bz of [-0.62, -0.22, 0.22, 0.62]) {
    const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, h - 0.24, 8)), barMat);
    bar.position.set(-w * 0.5 - 0.05, cy, bz);
    g.add(bar);
    const latch = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.08, 0.18)), barMat);
    latch.position.set(-w * 0.5 - 0.06, 1.15, bz + 0.06);
    g.add(latch);
  }

  parent.add(g);
  physics.addStaticBox(id, x, z, w, d, h + 0.14, (h + 0.14) * 0.5, rotY);
  return g;
}

export function buildOilDrum(
  parent: THREE.Group,
  physics: BunkerPhysics,
  track: TrackFn,
  x: number,
  z: number,
  color: number,
  id: string,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const bodyMat = createModernArchMaterial('rusted_metal', track, { color, repeatX: 1, repeatY: 1, metalness: 0.48, normalScale: 0.85 });
  const chimeMat = createModernArchMaterial('galvanized_steel', track, { color: 0x888b88, repeatX: 1, repeatY: 1, metalness: 0.55, normalScale: 0.7 });
  const cyl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 16)), bodyMat);
  cyl.position.y = 0.44;
  cyl.castShadow = true;
  cyl.receiveShadow = true;
  g.add(cyl);
  for (const ry of [0.03, 0.3, 0.58, 0.86]) {
    const rib = new THREE.Mesh(track(new THREE.TorusGeometry(0.294, 0.015, 6, 18)), chimeMat);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = ry;
    g.add(rib);
  }
  const bung = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 8)), chimeMat);
  bung.position.set(0.14, 0.89, 0.05);
  g.add(bung);
  parent.add(g);
  physics.addStaticCylinder(id, x, 0.44, z, 0.31, 0.88);
  return g;
}

export function buildWoodenPalletStack(
  parent: THREE.Group,
  physics: BunkerPhysics,
  track: TrackFn,
  x: number,
  z: number,
  count: number,
  rotY: number,
  id: string,
): void {
  const woodMat = createModernArchMaterial('crate_wood', track, { repeatX: 1, repeatY: 1, normalScale: 0.95 });
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const rng = makeRng(Math.round((x * 13 + z * 29) * 100));
  for (let i = 0; i < count; i++) {
    const pg = new THREE.Group();
    pg.position.set((rng() - 0.5) * 0.08, i * 0.145, (rng() - 0.5) * 0.06);
    pg.rotation.y = (rng() - 0.5) * 0.09;
    // 3 stringers
    for (const sz of [-0.36, 0, 0.36]) {
      const s = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.085, 0.08)), woodMat);
      s.position.set(0, 0.0425, sz);
      s.castShadow = true;
      s.receiveShadow = true;
      pg.add(s);
    }
    // 6 deck boards
    for (let b = 0; b < 6; b++) {
      const board = new THREE.Mesh(track(new THREE.BoxGeometry(1.2, 0.025, 0.11)), woodMat);
      board.position.set(0, 0.1, -0.375 + b * 0.15);
      board.castShadow = true;
      board.receiveShadow = true;
      pg.add(board);
    }
    g.add(pg);
  }
  parent.add(g);
  physics.addStaticBox(id, x, z, 1.24, 0.88, count * 0.145, count * 0.0725, rotY);
}

export function buildCableSpool(
  parent: THREE.Group,
  physics: BunkerPhysics,
  track: TrackFn,
  x: number,
  z: number,
  id: string,
): void {
  const woodMat = createModernArchMaterial('workbench_wood', track, { repeatX: 1, repeatY: 1, normalScale: 0.9 });
  const cableMat = track(new THREE.MeshStandardMaterial({ color: 0x222325, roughness: 0.65, metalness: 0.15 }));
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = 0.52;
  for (const fx of [-0.34, 0.34]) {
    const flange = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 20)), woodMat);
    flange.rotation.z = Math.PI / 2;
    flange.position.set(fx, 0.62, 0);
    flange.castShadow = true;
    flange.receiveShadow = true;
    g.add(flange);
  }
  const core = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.42, 0.62, 18)), cableMat);
  core.rotation.z = Math.PI / 2;
  core.position.set(0, 0.62, 0);
  core.castShadow = true;
  g.add(core);
  parent.add(g);
  physics.addStaticBox(id, x, z, 0.8, 1.26, 1.24, 0.62, 0.52);
}

export function buildJerseyBarrier(
  parent: THREE.Group,
  physics: BunkerPhysics,
  shootableWalls: THREE.Object3D[],
  track: TrackFn,
  x: number,
  z: number,
  rotY: number,
  len: number,
  mat: THREE.Material,
  id: string,
): void {
  const shape = new THREE.Shape();
  shape.moveTo(-0.31, 0);
  shape.lineTo(0.31, 0);
  shape.lineTo(0.31, 0.12);
  shape.lineTo(0.14, 0.38);
  shape.lineTo(0.1, 0.92);
  shape.lineTo(-0.1, 0.92);
  shape.lineTo(-0.14, 0.38);
  shape.lineTo(-0.31, 0.12);
  shape.closePath();

  const geo = track(new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 }));
  geo.translate(0, 0, -len * 0.5);
  geo.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, 0, z);
  mesh.rotation.y = rotY;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  shootableWalls.push(mesh);
  physics.addStaticBox(id, x, z, len, 0.62, 0.94, 0.47, rotY);
}

export function buildBranchingTree(
  parent: THREE.Group,
  track: TrackFn,
  tx: number,
  tz: number,
  height: number,
  seed: number,
  barkMat: THREE.Material,
): void {
  const rng = makeRng(seed);
  const g = new THREE.Group();
  g.position.set(tx, 0, tz);

  // Tapered main trunk tilted slightly
  const trunkH = height * 0.66;
  const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.17, trunkH, 7)), barkMat);
  trunk.position.y = trunkH * 0.5;
  trunk.rotation.z = (rng() - 0.5) * 0.1;
  trunk.rotation.x = (rng() - 0.5) * 0.08;
  trunk.castShadow = true;
  g.add(trunk);

  // Upper forked trunk tip
  const topH = height * 0.42;
  const top = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.07, topH, 6)), barkMat);
  top.position.set((rng() - 0.5) * 0.2, trunkH + topH * 0.36, (rng() - 0.5) * 0.2);
  top.rotation.z = (rng() - 0.5) * 0.28;
  g.add(top);

  const limbCount = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < limbCount; i++) {
    const yaw = (i / limbCount) * Math.PI * 2 + (rng() - 0.5) * 0.6;
    const attachY = height * (0.34 + (i / limbCount) * 0.42);
    const len = 1.6 + rng() * 2.1;
    const tilt = 0.42 + rng() * 0.48;

    const pivot = new THREE.Group();
    pivot.position.set(0, attachY, 0);
    pivot.rotation.y = yaw;
    pivot.rotation.z = tilt;

    const limb = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.048, len, 5)), barkMat);
    limb.position.y = len * 0.5;
    pivot.add(limb);

    // 2 forked secondary twigs per primary limb
    for (let t = 0; t < 2; t++) {
      const twigLen = 0.7 + rng() * 1.1;
      const twig = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.02, twigLen, 4)), barkMat);
      twig.position.y = len * (0.55 + t * 0.3);
      twig.rotation.z = (t === 0 ? 1 : -1) * (0.4 + rng() * 0.35);
      twig.rotation.x = (rng() - 0.5) * 0.4;
      twig.translateY(twigLen * 0.38);
      pivot.add(twig);
    }

    g.add(pivot);
  }
  parent.add(g);
}

export function buildSaggingCable(
  parent: THREE.Group,
  track: TrackFn,
  a: THREE.Vector3,
  b: THREE.Vector3,
  sag: number,
  radius = 0.016,
  mat?: THREE.Material,
): void {
  const cableMat = mat ?? track(new THREE.MeshBasicMaterial({ color: 0x1e2022 }));
  const mid = a.clone().lerp(b, 0.5);
  mid.y -= sag;
  const q1 = a.clone().lerp(b, 0.25);
  q1.y -= sag * 0.72;
  const q2 = a.clone().lerp(b, 0.75);
  q2.y -= sag * 0.72;
  const curve = new THREE.CatmullRomCurve3([a, q1, mid, q2, b]);
  const mesh = new THREE.Mesh(track(new THREE.TubeGeometry(curve, 18, radius, 5, false)), cableMat);
  parent.add(mesh);
}

export function buildBackgroundBuilding(
  parent: THREE.Group,
  track: TrackFn,
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
  baseHex: string,
  winRows: number,
  winCols: number,
  seed: number,
): void {
  const { map, rough } = makeBuildingFacadeTexture(baseHex, winRows, winCols, seed);
  track(map);
  track(rough);
  const facadeMat = track(new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 0.9, metalness: 0.05 }));
  const sideMat = createModernArchMaterial('bunker_wall', track, { color: new THREE.Color(baseHex).getHex(), repeatX: 2, repeatY: 3, normalScale: 0.8 });
  const roofMat = createModernArchMaterial('ceiling_concrete', track, { color: 0xa4a49c, repeatX: 2, repeatY: 2, normalScale: 0.75 });

  const mesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(w, h, d)),
    [sideMat, sideMat, roofMat, roofMat, facadeMat, facadeMat],
  );
  mesh.position.set(x, h * 0.5, z);
  parent.add(mesh);

  // Rooftop parapet trim + elevator/stair penthouse
  const parapet = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.35, 0.45, d + 0.35)), roofMat);
  parapet.position.set(x, h + 0.22, z);
  parent.add(parapet);

  const penthouse = new THREE.Mesh(
    track(new THREE.BoxGeometry(Math.min(4.2, w * 0.24), 2.1, Math.min(3.8, d * 0.38))),
    sideMat,
  );
  penthouse.position.set(x - w * 0.18, h + 1.05, z);
  parent.add(penthouse);
}

export interface VestibuleLightHandles {
  vestLight: THREE.PointLight;
  baseVestIntensity: number;
  tubeMat: THREE.MeshStandardMaterial;
}

export function buildEntranceVestibule(
  parent: THREE.Group,
  physics: BunkerPhysics,
  shootableWalls: THREE.Object3D[],
  interactables: THREE.Object3D[],
  track: TrackFn,
  concreteMat: THREE.Material,
  darkConcreteMat: THREE.Material,
): VestibuleLightHandles {
  const tileMat = createModernArchMaterial('med_tile', track, { repeatX: 3, repeatY: 3, normalScale: 0.85 });
  const wallPlasterMat = createModernArchMaterial('factory_dado', track, { repeatX: 2, repeatY: 1, normalScale: 0.95 });
  const dadoMat = createModernArchMaterial('bunker_wall', track, { color: 0xb8c0b8, repeatX: 2, repeatY: 0.6, normalScale: 0.9 });
  const doorSteelMat = createModernArchMaterial('galvanized_steel', track, { repeatX: 1, repeatY: 2, metalness: 0.68, normalScale: 0.75 });
  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x738086,
      transparent: true,
      opacity: 0.25,
      roughness: 0.16,
      metalness: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const redMat = createModernArchMaterial('factory_corr_red', track, { color: 0xc2483c, repeatX: 1, repeatY: 1, metalness: 0.22, normalScale: 0.65 });
  const mailMat = createModernArchMaterial('rusted_metal', track, { repeatX: 1, repeatY: 1, metalness: 0.52, normalScale: 0.95 });
  const exitMat = track(
    new THREE.MeshStandardMaterial({
      map: track(makeExitSignTexture()),
      emissive: 0x2e7d47,
      emissiveIntensity: 0.85,
      roughness: 0.4,
    }),
  );
  const tubeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xebf2ed,
      emissive: 0xd6e6dc,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    }),
  );

  // Vestibule floor (matches porch landingY = 1.20)
  const floor = new THREE.Mesh(track(new THREE.BoxGeometry(5.2, 0.2, 5.2)), tileMat);
  floor.position.set(0, 1.1, -2.55);
  floor.receiveShadow = true;
  parent.add(floor);
  shootableWalls.push(floor);
  physics.addStaticBox('unr_vest_floor', 0, -2.55, 5.2, 5.2, 0.2, 1.1);

  // Worn rubber entrance mat just inside doorway
  const matMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.18, 0.025, 0.85)),
    track(new THREE.MeshStandardMaterial({ color: 0x232422, roughness: 0.96 })),
  );
  matMesh.position.set(0, 1.213, -0.82);
  matMesh.receiveShadow = true;
  parent.add(matMesh);

  // Ceiling slab
  const ceil = new THREE.Mesh(track(new THREE.BoxGeometry(5.2, 0.2, 5.2)), darkConcreteMat);
  ceil.position.set(0, 3.85, -2.55);
  parent.add(ceil);

  // Side walls with lower dado paint band
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 2.8, 5.2)), wallPlasterMat);
    wall.position.set(side * 2.55, 2.52, -2.55);
    wall.receiveShadow = true;
    parent.add(wall);
    shootableWalls.push(wall);
    physics.addStaticBox(`unr_vest_wall_${side}`, side * 2.55, -2.55, 0.28, 5.2, 2.8, 2.52);

    const dado = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 1.15, 5.0)), dadoMat);
    dado.position.set(side * 2.4, 1.78, -2.55);
    parent.add(dado);
  }

  // Back wall framing deep shadowed stairwell opening
  const backL = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 2.8, 0.28)), wallPlasterMat);
  backL.position.set(-1.65, 2.52, -4.92);
  parent.add(backL);
  shootableWalls.push(backL);
  physics.addStaticBox('unr_vest_back_l', -1.65, -4.92, 1.9, 0.28, 2.8, 2.52);

  const backR = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 2.8, 0.28)), wallPlasterMat);
  backR.position.set(1.65, 2.52, -4.92);
  parent.add(backR);
  shootableWalls.push(backR);
  physics.addStaticBox('unr_vest_back_r', 1.65, -4.92, 1.9, 0.28, 2.8, 2.52);

  const backTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.6, 0.52, 0.28)), wallPlasterMat);
  backTop.position.set(0, 3.62, -4.92);
  parent.add(backTop);

  // Steel doorway frame leading straight through into Room 2 (Lépcsőház)
  const frameJambGeo = track(new THREE.BoxGeometry(0.1, 2.28, 0.34));
  for (const side of [-1, 1]) {
    const jamb = new THREE.Mesh(frameJambGeo, doorSteelMat);
    jamb.position.set(side * 0.72, 2.34, -4.92);
    parent.add(jamb);
  }
  const frameLintel = new THREE.Mesh(track(new THREE.BoxGeometry(1.54, 0.1, 0.34)), doorSteelMat);
  frameLintel.position.set(0, 3.44, -4.92);
  parent.add(frameLintel);

  // Illuminated green Room 2 directional sign over the open back doorway
  const exitCanvas = document.createElement('canvas');
  exitCanvas.width = 256;
  exitCanvas.height = 96;
  const ectx = exitCanvas.getContext('2d');
  if (ectx) {
    ectx.fillStyle = '#1d4a31';
    ectx.fillRect(0, 0, 256, 96);
    ectx.strokeStyle = '#dff2e5';
    ectx.lineWidth = 5;
    ectx.strokeRect(6, 6, 244, 84);
    ectx.fillStyle = '#dff2e5';
    ectx.font = 'bold 34px sans-serif';
    ectx.textAlign = 'center';
    ectx.textBaseline = 'middle';
    ectx.fillText('2. SZOBA ↑', 128, 48);
  }
  const exitTex = track(new THREE.CanvasTexture(exitCanvas));
  exitTex.colorSpace = THREE.SRGBColorSpace;
  const exitSignMat = track(
    new THREE.MeshStandardMaterial({
      map: exitTex,
      emissiveMap: exitTex,
      emissive: 0x3da862,
      emissiveIntensity: 0.9,
      roughness: 0.35,
    }),
  );
  const exitBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.25, 0.08)), exitSignMat);
  exitBox.position.set(0, 3.63, -4.75);
  parent.add(exitBox);

  // Double-leaf steel & glass entrance doors (right leaf kicked ajar inward so doorway is clear!)
  const makeDoorLeaf = (width: number, height: number): THREE.Group => {
    const leaf = new THREE.Group();
    const kick = new THREE.Mesh(track(new THREE.BoxGeometry(width, 0.96, 0.055)), doorSteelMat);
    kick.position.set(width * 0.5, 0.48, 0);
    kick.castShadow = true;
    leaf.add(kick);
    const stileL = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, height - 0.96, 0.055)), doorSteelMat);
    stileL.position.set(0.04, 0.96 + (height - 0.96) * 0.5, 0);
    leaf.add(stileL);
    const stileR = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, height - 0.96, 0.055)), doorSteelMat);
    stileR.position.set(width - 0.04, 0.96 + (height - 0.96) * 0.5, 0);
    leaf.add(stileR);
    const topRail = new THREE.Mesh(track(new THREE.BoxGeometry(width, 0.1, 0.055)), doorSteelMat);
    topRail.position.set(width * 0.5, height - 0.05, 0);
    leaf.add(topRail);
    const midBar = new THREE.Mesh(track(new THREE.BoxGeometry(width - 0.1, 0.04, 0.04)), doorSteelMat);
    midBar.position.set(width * 0.5, 1.56, 0);
    leaf.add(midBar);
    const pane = new THREE.Mesh(track(new THREE.BoxGeometry(width - 0.16, height - 1.1, 0.018)), glassMat);
    pane.position.set(width * 0.5, 0.96 + (height - 1.1) * 0.5, 0);
    leaf.add(pane);
    const handle = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.24, 0.09)), doorSteelMat);
    handle.position.set(width - 0.11, 1.02, 0.05);
    leaf.add(handle);
    return leaf;
  };

  // Left door leaf swung inward (clear sightline & path)
  const leftLeaf = makeDoorLeaf(0.64, 2.22);
  leftLeaf.position.set(-0.65, 1.2, -0.34);
  leftLeaf.rotation.y = 1.42;
  parent.add(leftLeaf);

  // Right door leaf swung wide inward
  const rightLeaf = makeDoorLeaf(0.64, 2.22);
  rightLeaf.position.set(0.65, 1.2, -0.34);
  rightLeaf.rotation.y = Math.PI - 1.42;
  parent.add(rightLeaf);

  // Right interior wall: rusted mailbox bank + intercom panel
  const mailBank = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 1.02, 1.32)), mailMat);
  mailBank.position.set(2.26, 2.42, -2.05);
  mailBank.castShadow = true;
  parent.add(mailBank);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const slot = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.04, 0.28)), darkConcreteMat);
      slot.position.set(2.13, 2.15 + row * 0.29, -2.45 + col * 0.4);
      parent.add(slot);
    }
  }

  // Left interior wall: red fire extinguisher box + concrete utility conduit
  const extBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.72, 0.42)), redMat);
  extBox.position.set(-2.28, 2.38, -2.15);
  parent.add(extBox);

  const conduit = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 4.4, 8)), doorSteelMat);
  conduit.rotation.x = Math.PI / 2;
  conduit.position.set(-2.32, 3.45, -2.4);
  parent.add(conduit);

  // Ceiling caged fluorescent fixture + subtle cool interior fill spilling out onto porch
  const cageHousing = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.08, 0.22)), doorSteelMat);
  cageHousing.position.set(0, 3.71, -2.0);
  parent.add(cageHousing);
  const tube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.028, 1.06, 8)), tubeMat);
  tube.rotation.z = Math.PI / 2;
  tube.position.set(0, 3.65, -2.0);
  parent.add(tube);

  const vestLight = new THREE.PointLight(0xd4e2da, 3.6, 8.2, 1.8);
  vestLight.position.set(0, 3.35, -1.9);
  parent.add(vestLight);

  // Interior corner cardboard boxes / abandoned crate
  const cardMat = createModernArchMaterial('crate_wood', track, { color: 0xc2ab88, repeatX: 1, repeatY: 1, normalScale: 0.85 });
  const box1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.44, 0.48)), cardMat);
  box1.position.set(-1.95, 1.42, -1.55);
  box1.rotation.y = 0.28;
  box1.castShadow = true;
  parent.add(box1);
  const box2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.34, 0.38)), cardMat);
  box2.position.set(-1.82, 1.81, -1.52);
  box2.rotation.y = -0.35;
  parent.add(box2);

  // Exterior bulkhead lamp mounted right above the main doorway
  const lampMount = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.16, 0.14)), doorSteelMat);
  lampMount.position.set(0, 3.72, 0.07);
  parent.add(lampMount);
  const lampBulb = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.1, 0.08)), tubeMat);
  lampBulb.position.set(0, 3.71, 0.12);
  parent.add(lampBulb);

  // Subtle concrete porch plinth around doorway inside vestibule
  const threshold = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.04, 0.56)), concreteMat);
  threshold.position.set(0, 1.22, -0.05);
  threshold.receiveShadow = true;
  parent.add(threshold);

  return {
    vestLight,
    baseVestIntensity: 3.6,
    tubeMat,
  };
}
