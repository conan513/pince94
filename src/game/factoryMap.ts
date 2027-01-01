import * as THREE from 'three';
import { createFactoryTextures, FactoryTextureSet } from './factoryTextures';
import { createGroundingKit } from './grounding';
import { BunkerPhysics } from './physics';
import { TextureLibrary } from './textures';
import { FACTORY_EXTRACTS, FACTORY_LEVELS, FACTORY_SPAWNS, FACTORY_WORLD } from './factoryData';
export { FACTORY_EXTRACTS, FACTORY_LEVELS, FACTORY_SPAWNS, FACTORY_WORLD };
export type { FactoryExtractDef, FactorySpawnDef } from './factoryData';

export interface BuiltFactoryMap {
  root: THREE.Group;
  shootableWalls: THREE.Object3D[];
  interactables: THREE.Object3D[];
  zoneNameAt: (pos: THREE.Vector3) => string;
  setDaylight: (
    skyColor: THREE.Color,
    windowEmissiveIntensity: number,
    spotColor: THREE.Color,
    spotIntensityScale: number,
    sunOffsetX: number,
    sunReachZ: number,
    sunDir?: THREE.Vector3,
  ) => void;
  update: (elapsed: number, dt: number) => void;
  setTexturePack: (pack: 'modernarch' | 'procedural') => void;
  dispose: () => void;
}

function tileMat(
  map: THREE.CanvasTexture,
  bump: THREE.CanvasTexture | null,
  rx: number,
  ry: number,
  color: number,
  roughness: number,
  metalness: number,
  bumpScale = 0.05,
  normal?: THREE.CanvasTexture | null,
  cloneSink?: THREE.Texture[],
): THREE.MeshStandardMaterial {
  const m = map.clone();
  m.needsUpdate = true;
  m.repeat.set(rx, ry);
  cloneSink?.push(m);
  const n = normal ? normal.clone() : null;
  if (n) {
    n.needsUpdate = true;
    n.repeat.set(rx, ry);
    cloneSink?.push(n);
  }
  const b = !n && bump ? bump.clone() : null;
  if (b) {
    b.needsUpdate = true;
    b.repeat.set(rx, ry);
    cloneSink?.push(b);
  }
  const finalRough = Math.max(0.22, Math.min(0.96, roughness));
  const autoEnv = metalness > 0.6
    ? 1.38
    : metalness > 0.3
      ? 0.96
      : finalRough < 0.45
        ? 1.18
        : 0.56;
  const params: THREE.MeshPhysicalMaterialParameters = {
    color,
    map: m,
    roughness: finalRough,
    metalness,
    envMapIntensity: autoEnv,
    clearcoat: !metalness && finalRough < 0.48 ? 0.72 : 0.0,
    clearcoatRoughness: 0.18,
  };
  if (n) {
    params.normalMap = n;
    const ns = Math.max(1.0, Math.min(1.85, bumpScale * 22));
    params.normalScale = new THREE.Vector2(ns, ns);
  } else if (b) {
    params.bumpMap = b;
    params.bumpScale = bumpScale * 1.6;
  }
  return new THREE.MeshPhysicalMaterial(params);
}

export function buildFactoryMap(
  textures: TextureLibrary,
  physics: BunkerPhysics,
  isSoftwareGl: boolean,
  renderer?: THREE.WebGLRenderer,
  initialPack: 'modernarch' | 'procedural' = 'modernarch',
): BuiltFactoryMap {
  const root = new THREE.Group();
  const shootableWalls: THREE.Object3D[] = [];
  const interactables: THREE.Object3D[] = [];
  const disposables: { dispose: () => void }[] = [];
  const flareLights: { light: THREE.PointLight; base: number; seed: number }[] = [];
  const redBlinkerLights: { light: THREE.PointLight; mat: THREE.MeshStandardMaterial }[] = [];
  const lampLights: { light: THREE.PointLight; mat: THREE.MeshStandardMaterial; base: number; seed: number }[] = [];
  const skylightSpots: {
    spot: THREE.SpotLight;
    target: THREE.Object3D;
    base: number;
    shaft: THREE.Mesh;
    shaftMat: THREE.MeshBasicMaterial;
    baseX: number;
    baseZ: number;
  }[] = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const grounding = createGroundingKit(disposables, textures.contactShadowMap);

  // Dedicated high-authenticity Soviet industrial textures (ModernArch 128x PBR with procedural fallback)
  const ftex: FactoryTextureSet | null = renderer ? createFactoryTextures(renderer, initialPack) : null;
  if (ftex) disposables.push(ftex);
  const clonedTex: THREE.Texture[] = [];
  const refreshClones = () => {
    for (const t of clonedTex) t.needsUpdate = true;
  };
  const unsubHideoutTex = textures.onTextureUpdate(refreshClones);
  const unsubFactoryTex = ftex ? ftex.onTextureUpdate(refreshClones) : null;
  disposables.push({
    dispose: () => {
      unsubHideoutTex();
      unsubFactoryTex?.();
      for (const t of clonedTex) t.dispose();
    },
  });

  const floorConcreteMat = track(
    ftex
      ? tileMat(ftex.concreteFloorMap, ftex.concreteFloorBump, 14, 11, 0xc8c6be, 0.88, 0.05, 0.05, ftex.concreteFloorNormal, clonedTex)
      : tileMat(textures.concreteFloor.map, textures.concreteFloor.bumpMap, 12, 10, 0xb0b0a8, 0.9, 0.04, 0.05, textures.concreteFloor.normalMap, clonedTex),
  );
  const tunnelConcreteMat = track(
    ftex
      ? tileMat(ftex.concreteFloorMap, ftex.concreteFloorBump, 10, 8, 0x7c7c74, 0.88, 0.06, 0.07, ftex.concreteFloorNormal, clonedTex)
      : tileMat(textures.concreteFloor.map, textures.concreteFloor.bumpMap, 8, 6, 0x72736b, 0.9, 0.06, 0.06, textures.concreteFloor.normalMap, clonedTex),
  );
  const dadoWallMat = track(
    ftex
      ? tileMat(ftex.dadoWallMap, ftex.dadoWallBump, 3, 1, 0xd8d5cc, 0.88, 0.04, 0.05, ftex.dadoWallNormal, clonedTex)
      : tileMat(textures.bunkerWall.map, textures.bunkerWall.bumpMap, 4, 2, 0xa8b5ad, 0.9, 0.04, 0.05, textures.bunkerWall.normalMap, clonedTex),
  );
  const wallBrickMat = track(
    ftex
      ? tileMat(ftex.brickWallMap, ftex.brickWallBump, 9, 4, 0xd4c8ba, 0.92, 0.02, 0.08, ftex.brickWallNormal, clonedTex)
      : tileMat(textures.brickWall.map, textures.brickWall.bumpMap, 8, 3.5, 0xc4b8a8, 0.92, 0.02, 0.08, textures.brickWall.normalMap, clonedTex),
  );
  const concreteWallMat = track(
    tileMat(textures.pillarConcrete.map, textures.pillarConcrete.bumpMap, 2, 4, 0xb4b3ab, 0.9, 0.03, 0.06, textures.pillarConcrete.normalMap, clonedTex),
  );
  const ceilingMat = track(
    tileMat(textures.ceilingConcrete.map, textures.ceilingConcrete.bumpMap, 10, 8, 0x7c7e78, 0.95, 0.05, 0.04, textures.ceilingConcrete.normalMap, clonedTex),
  );
  const rustSteelMat = track(
    tileMat(textures.rustedMetal.map, textures.rustedMetal.bumpMap, 2, 2, 0xd4cbc0, 0.72, 0.68, 0.07, textures.rustedMetal.normalMap, clonedTex),
  );
  const darkSteelMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x2c3133, roughness: 0.48, metalness: 0.86, anisotropy: 0.38, envMapIntensity: 1.25 }),
  );
  const chromeMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0xc8ced0, roughness: 0.12, metalness: 1.0, envMapIntensity: 1.85 }),
  );
  const oliveDoorMat = track(
    tileMat(textures.oliveSteel.map, textures.oliveSteel.bumpMap, 1.2, 1.5, 0xcad1c2, 0.56, 0.48, 0.03, textures.oliveSteel.normalMap, clonedTex),
  );
  const blueCorrMat = track(
    ftex
      ? tileMat(ftex.corrugatedBlue, ftex.corrugatedBump, 2.5, 1, 0xffffff, 0.54, 0.58, 0.08, ftex.corrugatedBlueNormal, clonedTex)
      : tileMat(textures.galvanizedSteel.map, textures.galvanizedSteel.bumpMap, 3, 1.5, 0x2c5674, 0.58, 0.52, 0.06, textures.galvanizedSteel.normalMap, clonedTex),
  );
  const redCorrMat = track(
    ftex
      ? tileMat(ftex.corrugatedRed, ftex.corrugatedBump, 2.5, 1, 0xffffff, 0.62, 0.44, 0.08, ftex.corrugatedRedNormal, clonedTex)
      : tileMat(textures.rustedMetal.map, textures.rustedMetal.bumpMap, 2, 2, 0x8d3629, 0.68, 0.42, 0.06, textures.rustedMetal.normalMap, clonedTex),
  );
  const grateMat = track(
    ftex
      ? tileMat(ftex.grateMap, ftex.grateBump, 6, 1.5, 0xd8dcde, 0.44, 0.88, 0.08, ftex.grateNormal, clonedTex)
      : new THREE.MeshPhysicalMaterial({ color: 0x454a4d, roughness: 0.46, metalness: 0.88, envMapIntensity: 1.3 }),
  );
  const showerTileMat = track(
    ftex
      ? tileMat(ftex.showerTileMap, ftex.showerTileBump, 4, 2, 0xffffff, 0.28, 0.0, 0.05, ftex.showerTileNormal, clonedTex)
      : tileMat(textures.medTile.map, textures.medTile.bumpMap, 4, 2, 0xb6cabd, 0.34, 0.0, 0.02, textures.medTile.normalMap, clonedTex),
  );
  const officeFloorMat = track(
    ftex
      ? tileMat(ftex.officeWoodMap, null, 6, 6, 0xffffff, 0.58, 0.0, 0.02, ftex.officeWoodNormal, clonedTex)
      : tileMat(textures.workbenchWood.map, textures.workbenchWood.bumpMap, 4, 4, 0xb09678, 0.62, 0.0, 0.03, textures.workbenchWood.normalMap, clonedTex),
  );
  const yellowRailMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0xc9942a, roughness: 0.36, metalness: 0.35, clearcoat: 0.68, clearcoatRoughness: 0.22, envMapIntensity: 1.2 }),
  );
  const yellowHazardMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd1a036,
      map: textures.hazardStripeMap,
      roughness: 0.64,
      metalness: 0.08,
      envMapIntensity: 0.68,
    }),
  );
  const forkliftYellowMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0xcf8c1f, roughness: 0.34, metalness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.18, envMapIntensity: 1.32 }),
  );
  const forkliftRedMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0xa23326, roughness: 0.36, metalness: 0.22, clearcoat: 0.78, clearcoatRoughness: 0.18, envMapIntensity: 1.28 }),
  );
  const woodCrateMat = track(
    tileMat(textures.crateWood.map, textures.crateWood.bumpMap, 1, 1, 0xd8cdb8, 0.92, 0.0, 0.05, textures.crateWood.normalMap, clonedTex),
  );
  const deskWoodMat = track(
    tileMat(textures.workbenchWood.map, textures.workbenchWood.bumpMap, 2, 1, 0xc8b298, 0.56, 0.0, 0.03, textures.workbenchWood.normalMap, clonedTex),
  );
  const palletWoodMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x8b704d, roughness: 0.94, metalness: 0.0, specularIntensity: 0.22, envMapIntensity: 0.42 }),
  );
  const cardboardMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x8e7453, map: textures.cardboardMap, roughness: 0.94, metalness: 0.0, specularIntensity: 0.2, envMapIntensity: 0.4 }),
  );
  const rubberMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x1e1f20, roughness: 0.94, metalness: 0.0, specularIntensity: 0.18, envMapIntensity: 0.35 }),
  );
  const ceramicWhiteMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0xd0d5cc, roughness: 0.2, metalness: 0.0, ior: 1.56, clearcoat: 0.94, clearcoatRoughness: 0.1, envMapIntensity: 1.48 }),
  );
  const redValveMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x9e2c24, roughness: 0.34, metalness: 0.3, clearcoat: 0.82, clearcoatRoughness: 0.16, envMapIntensity: 1.32 }),
  );
  const tentCanvasMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x4b5840, roughness: 0.96, metalness: 0.0, sheen: 0.65, sheenRoughness: 0.85, specularIntensity: 0.15, envMapIntensity: 0.36, side: THREE.DoubleSide }),
  );
  const sandbagMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x7b7159, roughness: 0.96, metalness: 0.0, sheen: 0.52, sheenRoughness: 0.9, specularIntensity: 0.15, envMapIntensity: 0.34 }),
  );
  const glassPaneMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x9cb8c4,
      roughness: 0.12,
      metalness: 0.0,
      ior: 1.52,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.65,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const skylightGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2d5e8,
      emissive: 0xaec8e6,
      emissiveIntensity: 1.5,
      roughness: 0.22,
      side: THREE.DoubleSide,
    }),
  );

  // Helpers
  const addBox = (
    id: string,
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    opts?: { collide?: boolean; shoot?: boolean; castShadow?: boolean; receiveShadow?: boolean },
  ) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = opts?.castShadow ?? !isSoftwareGl;
    mesh.receiveShadow = opts?.receiveShadow ?? true;
    root.add(mesh);
    if (opts?.collide !== false) physics.addStaticBox(id, cx, cz, w, d, h, cy);
    if (opts?.shoot !== false) shootableWalls.push(mesh);
    return mesh;
  };

  const addStair = (
    id: string,
    xCenter: number,
    zStart: number,
    zEnd: number,
    yStart: number,
    yEnd: number,
    width: number,
    mat: THREE.Material,
    steps = 12,
  ) => {
    const dz = zEnd - zStart;
    const dy = yEnd - yStart;
    const stepD = Math.abs(dz) / steps;
    const stepH = Math.abs(dy) / steps;
    const signZ = dz >= 0 ? 1 : -1;
    const dirUp = dy >= 0;

    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const sz = zStart + dz * t;
      const topY = dirUp ? yStart + (i + 1) * stepH : yStart - i * stepH;
      const slabH = 0.22;
      addBox(`${id}_s${i}`, xCenter, topY - slabH * 0.5, sz, width, slabH, stepD + 0.08, mat, {
        castShadow: false,
      });
    }
    const len = Math.hypot(dz, dy);
    const angle = Math.atan2(dy, Math.abs(dz)) * (signZ > 0 ? -1 : 1);
    const railGeo = track(new THREE.BoxGeometry(0.11, 0.26, len));
    for (const side of [-1, 1]) {
      const stringer = new THREE.Mesh(railGeo, darkSteelMat);
      stringer.position.set(xCenter + side * (width * 0.5 + 0.05), (yStart + yEnd) * 0.5 - 0.14, (zStart + zEnd) * 0.5);
      stringer.rotation.x = angle;
      root.add(stringer);
    }
  };

  const addStairX = (
    id: string,
    zCenter: number,
    xStart: number,
    xEnd: number,
    yStart: number,
    yEnd: number,
    width: number,
    mat: THREE.Material,
    steps = 18,
  ) => {
    const dx = xEnd - xStart;
    const dy = yEnd - yStart;
    const stepD = Math.abs(dx) / steps;
    const stepH = Math.abs(dy) / steps;
    const signX = dx >= 0 ? 1 : -1;
    const dirUp = dy >= 0;

    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const sx = xStart + dx * t;
      const topY = dirUp ? yStart + (i + 1) * stepH : yStart - i * stepH;
      const slabH = 0.22;
      addBox(`${id}_s${i}`, sx, topY - slabH * 0.5, zCenter, stepD + 0.08, slabH, width, mat, {
        castShadow: false,
      });
    }
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, Math.abs(dx)) * (signX > 0 ? 1 : -1);
    const railGeo = track(new THREE.BoxGeometry(len, 0.26, 0.11));
    for (const side of [-1, 1]) {
      const stringer = new THREE.Mesh(railGeo, darkSteelMat);
      stringer.position.set((xStart + xEnd) * 0.5, (yStart + yEnd) * 0.5 - 0.14, zCenter + side * (width * 0.5 + 0.05));
      stringer.rotation.z = angle;
      root.add(stringer);
    }
  };

  const addRailing = (x1: number, z1: number, x2: number, z2: number, floorY: number, collide = true) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return;
    const cx = (x1 + x2) * 0.5;
    const cz = (z1 + z2) * 0.5;
    const horiz = Math.abs(dx) >= Math.abs(dz);
    addBox(
      `rl_${cx.toFixed(1)}_${cz.toFixed(1)}_${floorY.toFixed(1)}`,
      cx,
      floorY + 1.02,
      cz,
      horiz ? len : 0.08,
      0.08,
      horiz ? 0.08 : len,
      yellowRailMat,
      { collide, shoot: false, castShadow: false },
    );
    const midBar = new THREE.Mesh(
      track(new THREE.BoxGeometry(horiz ? len : 0.05, 0.05, horiz ? 0.05 : len)),
      yellowRailMat,
    );
    midBar.position.set(cx, floorY + 0.54, cz);
    root.add(midBar);
    const postCount = Math.max(2, Math.round(len / 2.2) + 1);
    const postGeo = track(new THREE.BoxGeometry(0.07, 1.04, 0.07));
    for (let i = 0; i < postCount; i++) {
      const f = postCount === 1 ? 0 : i / (postCount - 1);
      const post = new THREE.Mesh(postGeo, darkSteelMat);
      post.position.set(x1 + dx * f, floorY + 0.52, z1 + dz * f);
      root.add(post);
    }
  };

  const addSign = (title: string, sub: string, x: number, y: number, z: number, rotY: number, bg = '#232623', fg = '#e6c26e') => {
    const tex = ftex
      ? ftex.makeStencil(title, sub, bg, fg)
      : (() => {
          const c = document.createElement('canvas');
          c.width = 512;
          c.height = 160;
          const ctx = c.getContext('2d')!;
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, 512, 160);
          ctx.strokeStyle = fg;
          ctx.lineWidth = 8;
          ctx.strokeRect(8, 8, 496, 144);
          ctx.fillStyle = fg;
          ctx.font = 'bold 46px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(title, 256, 62);
          ctx.fillStyle = '#ddd';
          ctx.font = 'bold 26px monospace';
          ctx.fillText(sub, 256, 114);
          const t = new THREE.CanvasTexture(c);
          t.colorSpace = THREE.SRGBColorSpace;
          return track(t);
        })();
    const sign = new THREE.Mesh(
      track(new THREE.PlaneGeometry(3.0, 0.94)),
      track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62 })),
    );
    sign.position.set(x, y, z);
    sign.rotation.y = rotY;
    root.add(sign);
  };

  // Composite 4-part hanging Soviet enamel industrial cage lamp (mount plate + drop rod + shade + glowing bulb)
  const addIndustrialLamp = (x: number, ceilY: number, z: number, dropLen: number, inten: number, color: number, seed: number) => {
    const bulbY = ceilY - dropLen;
    const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, dropLen, 6)), darkSteelMat);
    rod.position.set(x, ceilY - dropLen * 0.5, z);
    root.add(rod);
    const plate = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 8)), darkSteelMat);
    plate.position.set(x, ceilY - 0.03, z);
    root.add(plate);
    const shade = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, 0.22, 12, 1, true)), oliveDoorMat);
    shade.position.set(x, bulbY + 0.09, z);
    root.add(shade);
    const bulbMat = track(
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.1, roughness: 0.2 }),
    );
    const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 10, 8)), bulbMat);
    bulb.position.set(x, bulbY - 0.02, z);
    root.add(bulb);
    const pl = new THREE.PointLight(color, inten, 24, 1.5);
    pl.position.set(x, bulbY - 0.16, z);
    root.add(pl);
    lampLights.push({ light: pl, mat: bulbMat, base: inten, seed });
  };

  // Composite wooden pallet stack (3 bottom runners + 5 top slats)
  const addPalletStack = (x: number, floorY: number, z: number, tiers: number, rotY = 0) => {
    const grp = new THREE.Group();
    grp.position.set(x, floorY, z);
    grp.rotation.y = rotY;
    const runnerGeo = track(new THREE.BoxGeometry(1.18, 0.09, 0.12));
    const slatGeo = track(new THREE.BoxGeometry(1.18, 0.03, 0.14));
    for (let t = 0; t < tiers; t++) {
      const y0 = t * 0.14;
      for (const rz of [-0.42, 0, 0.42]) {
        const r = new THREE.Mesh(runnerGeo, palletWoodMat);
        r.position.set(0, y0 + 0.045, rz);
        grp.add(r);
      }
      for (const sx of [-0.46, -0.23, 0, 0.23, 0.46]) {
        const s = new THREE.Mesh(slatGeo, palletWoodMat);
        s.rotation.y = Math.PI / 2;
        s.position.set(sx, y0 + 0.105, 0);
        grp.add(s);
      }
    }
    root.add(grp);
    grounding.addSquareShadow(root, x, z, 1.55, 1.38, 0.56, floorY);
    if (tiers >= 2) {
      physics.addStaticBox(`pal_${x.toFixed(1)}_${z.toFixed(1)}`, x, z, 1.2, 1.0, tiers * 0.14, floorY + tiers * 0.07, rotY);
    }
  };

  // Wooden industrial cable reel/spool
  const addCableReel = (x: number, floorY: number, z: number, radius = 0.78) => {
    const g = new THREE.Group();
    g.position.set(x, floorY + radius, z);
    const flangeGeo = track(new THREE.CylinderGeometry(radius, radius, 0.09, 16));
    const coreGeo = track(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.68, 16));
    const fl1 = new THREE.Mesh(flangeGeo, woodCrateMat);
    fl1.rotation.z = Math.PI / 2;
    fl1.position.x = -0.34;
    const fl2 = fl1.clone();
    fl2.position.x = 0.34;
    const core = new THREE.Mesh(coreGeo, darkSteelMat);
    core.rotation.z = Math.PI / 2;
    g.add(fl1, fl2, core);
    root.add(g);
    grounding.addRoundShadow(root, x, z, 1.45, radius * 2.45, 0.62, floorY);
    physics.addStaticBox(`reel_${x.toFixed(1)}_${z.toFixed(1)}`, x, z, 0.85, radius * 1.9, radius * 1.95, floorY + radius);
  };

  // Stacked sandbag cover wall
  const addSandbagWall = (x: number, floorY: number, z: number, len: number, rotY = 0) => {
    const g = new THREE.Group();
    g.position.set(x, floorY, z);
    g.rotation.y = rotY;
    const bagGeo = track(new THREE.BoxGeometry(0.68, 0.22, 0.36));
    const cols = Math.max(2, Math.round(len / 0.7));
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < cols; c++) {
        const b = new THREE.Mesh(bagGeo, sandbagMat);
        b.position.set((c - (cols - 1) * 0.5) * 0.68 + (r % 2) * 0.14, r * 0.21 + 0.11, 0);
        b.rotation.y = ((r * 7 + c * 3) % 5 - 2) * 0.04;
        g.add(b);
      }
    }
    root.add(g);
    const w = Math.abs(Math.sin(rotY)) > 0.5 ? 0.55 : len;
    const d = Math.abs(Math.sin(rotY)) > 0.5 ? len : 0.55;
    grounding.addSquareShadow(root, x, z, w + 0.45, d + 0.45, 0.64, floorY);
    physics.addStaticBox(`sb_${x.toFixed(1)}_${z.toFixed(1)}`, x, z, w, d, 0.88, floorY + 0.44);
  };

  // Valve handwheel accent
  const addValveWheel = (x: number, y: number, z: number, rotX = 0, rotY = 0) => {
    const wheel = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.032, 6, 14)), redValveMat);
    wheel.position.set(x, y, z);
    wheel.rotation.set(rotX, rotY, 0);
    root.add(wheel);
  };

  // Wall segment with a centered walkable doorway opening, steel frame & lintel
  const addWallDoor = (
    id: string,
    cx: number,
    floorY: number,
    cz: number,
    length: number,
    height: number,
    thick: number,
    axis: 'x' | 'z',
    doorWidth: number,
    doorHeight: number,
    mat: THREE.Material,
    doorOffset = 0,
    frameMat: THREE.Material = darkSteelMat,
  ) => {
    const start = -length * 0.5;
    const end = length * 0.5;
    const dMin = Math.max(start + 0.15, doorOffset - doorWidth * 0.5);
    const dMax = Math.min(end - 0.15, doorOffset + doorWidth * 0.5);
    const leftLen = dMin - start;
    const rightLen = end - dMax;
    const lintelH = Math.max(0.18, height - doorHeight);
    const put = (suffix: string, offset: number, segLen: number, cy: number, segH: number, m: THREE.Material, collide = true) => {
      const px = axis === 'x' ? cx + offset : cx;
      const pz = axis === 'z' ? cz + offset : cz;
      const w = axis === 'x' ? segLen : thick;
      const d = axis === 'z' ? segLen : thick;
      addBox(`${id}_${suffix}`, px, cy, pz, w, segH, d, m, { collide, castShadow: false });
    };
    if (leftLen > 0.08) put('l', start + leftLen * 0.5, leftLen, floorY + height * 0.5, height, mat);
    if (rightLen > 0.08) put('r', dMax + rightLen * 0.5, rightLen, floorY + height * 0.5, height, mat);
    put('top', (dMin + dMax) * 0.5, dMax - dMin, floorY + doorHeight + lintelH * 0.5, lintelH, mat);
    // Steel jambs + header frame
    const jThick = thick + 0.06;
    const putJamb = (suffix: string, offset: number, segLen: number, cy: number, segH: number) => {
      const px = axis === 'x' ? cx + offset : cx;
      const pz = axis === 'z' ? cz + offset : cz;
      const w = axis === 'x' ? segLen : jThick;
      const d = axis === 'z' ? segLen : jThick;
      addBox(`${id}_${suffix}`, px, cy, pz, w, segH, d, frameMat, { collide: false, shoot: false, castShadow: false });
    };
    putJamb('j1', dMin + 0.04, 0.08, floorY + doorHeight * 0.5, doorHeight);
    putJamb('j2', dMax - 0.04, 0.08, floorY + doorHeight * 0.5, doorHeight);
    putJamb('jh', (dMin + dMax) * 0.5, dMax - dMin, floorY + doorHeight + 0.04, 0.08);
  };

  // Industrial metal shelving rack with stacked boxes
  const addShelfRack = (id: string, x: number, floorY: number, z: number, rotY = 0) => {
    const g = new THREE.Group();
    g.position.set(x, floorY, z);
    g.rotation.y = rotY;
    const postGeo = track(new THREE.BoxGeometry(0.06, 2.05, 0.06));
    for (const [px, pz] of [[-0.92, -0.28], [0.92, -0.28], [-0.92, 0.28], [0.92, 0.28]]) {
      const p = new THREE.Mesh(postGeo, darkSteelMat);
      p.position.set(px, 1.025, pz);
      g.add(p);
    }
    const shelfGeo = track(new THREE.BoxGeometry(1.92, 0.05, 0.62));
    for (const sy of [0.35, 0.95, 1.55, 2.02]) {
      const s = new THREE.Mesh(shelfGeo, oliveDoorMat);
      s.position.y = sy;
      g.add(s);
    }
    const box1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.4, 0.44)), cardboardMat);
    box1.position.set(-0.45, 1.18, 0);
    const box2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.34, 0.42)), woodCrateMat);
    box2.position.set(0.42, 0.55, 0);
    const box3 = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.36, 0.42)), cardboardMat);
    box3.position.set(0.15, 1.76, 0);
    g.add(box1, box2, box3);
    root.add(g);
    const w = Math.abs(Math.sin(rotY)) > 0.5 ? 0.66 : 1.96;
    const d = Math.abs(Math.sin(rotY)) > 0.5 ? 1.96 : 0.66;
    grounding.addSquareShadow(root, x, z, w + 0.55, d + 0.55, 0.62, floorY);
    physics.addStaticBox(id, x, z, w, d, 2.05, floorY + 1.025);
  };

  // Soviet radio / server rack with indicator LEDs
  const addServerRack = (id: string, x: number, floorY: number, z: number, rotY = 0) => {
    const g = new THREE.Group();
    g.position.set(x, floorY, z);
    g.rotation.y = rotY;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.82, 2.1, 0.72)), darkSteelMat);
    body.position.y = 1.05;
    g.add(body);
    const ledMat = track(new THREE.MeshBasicMaterial({ color: 0x5ce089 }));
    const ledRed = track(new THREE.MeshBasicMaterial({ color: 0xe64838 }));
    for (let i = 0; i < 4; i++) {
      const led = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.04, 0.04)), i === 2 ? ledRed : ledMat);
      led.position.set(-0.2 + i * 0.13, 1.55 - (i % 2) * 0.35, 0.37);
      g.add(led);
    }
    root.add(g);
    grounding.addSquareShadow(root, x, z, 1.32, 1.22, 0.68, floorY);
    physics.addStaticBox(id, x, z, 0.84, 0.74, 2.1, floorY + 1.05, rotY);
  };

  // Simple industrial wooden chair
  const addChair = (x: number, floorY: number, z: number, rotY = 0) => {
    const g = new THREE.Group();
    g.position.set(x, floorY, z);
    g.rotation.y = rotY;
    const seat = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.06, 0.44)), deskWoodMat);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.48, 0.06)), deskWoodMat);
    back.position.set(0, 0.72, -0.19);
    const legGeo = track(new THREE.BoxGeometry(0.05, 0.46, 0.05));
    for (const [lx, lz] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) {
      const l = new THREE.Mesh(legGeo, darkSteelMat);
      l.position.set(lx, 0.23, lz);
      g.add(l);
    }
    g.add(seat, back);
    root.add(g);
  };

  const T = FACTORY_LEVELS.tunnel;
  const G = FACTORY_LEVELS.ground;
  const F2 = FACTORY_LEVELS.f2;
  const F3 = FACTORY_LEVELS.f3;
  const ROOF = FACTORY_LEVELS.roof;

  // =========================================================================
  // 1. OUTER FACTORY ENCLOSURE (84m × 68m × 17m)
  // =========================================================================
  addBox('f_wall_n', 0, ROOF * 0.5, -33.9, 84, ROOF, 0.45, wallBrickMat, { castShadow: false });
  addBox('f_wall_s', 0, ROOF * 0.5, 33.9, 84, ROOF, 0.45, wallBrickMat, { castShadow: false });
  addBox('f_wall_w', -41.9, ROOF * 0.5, 0, 0.45, ROOF, 68, dadoWallMat, { castShadow: false });
  addBox('f_wall_e', 41.9, ROOF * 0.5, 0, 0.45, ROOF, 68, dadoWallMat, { castShadow: false });

  // Perimeter pure-black alphaMap grime seams along ground-floor hall walls (matches Hideout basement)
  grounding.addCornerGrimeRun(root, 0, -33.66, 83.2, 0, {
    floorY: G,
    ceilH: ROOF - G,
    floorH: 0.9,
    floorSpread: 1.1,
    baseboardOffset: 0,
    includeCeiling: true,
    ceilingH: 0.65,
  });
  grounding.addCornerGrimeRun(root, 0, 33.66, 83.2, Math.PI, {
    floorY: G,
    ceilH: ROOF - G,
    floorH: 0.9,
    floorSpread: 1.1,
    baseboardOffset: 0,
    includeCeiling: true,
    ceilingH: 0.65,
  });
  grounding.addCornerGrimeRun(root, -41.66, 0, 67.2, Math.PI / 2, {
    floorY: G,
    ceilH: ROOF - G,
    floorH: 0.9,
    floorSpread: 1.1,
    baseboardOffset: 0,
    includeCeiling: true,
    ceilingH: 0.65,
  });
  grounding.addCornerGrimeRun(root, 41.66, 0, 67.2, -Math.PI / 2, {
    floorY: G,
    ceilH: ROOF - G,
    floorH: 0.9,
    floorSpread: 1.1,
    baseboardOffset: 0,
    includeCeiling: true,
    ceilingH: 0.65,
  });

  // Exterior stencil signage inside main hall
  addSign('ЦЕХ № 16', 'CHEMICAL PLANT NO. 16 · FACTORY', -2.0, G + 10.2, -33.55, 0, '#2a241f', '#e5bc66');

  // =========================================================================
  // 2. UNDERGROUND TUNNELS, ARCH RIBS, DRAINAGE GRATES & CAMERA BUNKER DOOR (T = 0.0)
  // =========================================================================
  const tunFloor = new THREE.Mesh(track(new THREE.PlaneGeometry(84, 68)), tunnelConcreteMat);
  tunFloor.rotation.x = -Math.PI / 2;
  tunFloor.position.y = T;
  tunFloor.receiveShadow = true;
  root.add(tunFloor);
  shootableWalls.push(tunFloor);

  // Cellar perimeter containment walls (x ∈ [-28, 20], z ∈ [-20, 26])
  addBox('tun_w', -28.0, 1.65, 3.0, 0.45, 3.3, 46.0, wallBrickMat, { castShadow: false });
  addBox('tun_e', 20.0, 1.65, 3.0, 0.45, 3.3, 46.0, wallBrickMat, { castShadow: false });
  addBox('tun_n', -4.0, 1.65, -20.0, 48.4, 3.3, 0.45, wallBrickMat, { castShadow: false });
  addBox('tun_s', -4.0, 1.65, 26.0, 48.4, 3.3, 0.45, wallBrickMat, { castShadow: false });
  // Underground tunnel wall-floor/ceiling grime seams
  grounding.addCornerGrimeRun(root, -27.76, 3.0, 45.4, Math.PI / 2, { floorY: T, ceilH: 3.3, floorH: 0.56, floorSpread: 0.65, baseboardOffset: 0, includeCeiling: true });
  grounding.addCornerGrimeRun(root, 19.76, 3.0, 45.4, -Math.PI / 2, { floorY: T, ceilH: 3.3, floorH: 0.56, floorSpread: 0.65, baseboardOffset: 0, includeCeiling: true });
  grounding.addCornerGrimeRun(root, -4.0, -19.76, 47.6, 0, { floorY: T, ceilH: 3.3, floorH: 0.56, floorSpread: 0.65, baseboardOffset: 0, includeCeiling: true });
  grounding.addCornerGrimeRun(root, -4.0, 25.76, 47.6, Math.PI, { floorY: T, ceilH: 3.3, floorH: 0.56, floorSpread: 0.65, baseboardOffset: 0, includeCeiling: true });

  // Enclosed underground rooms (Camera Bunker Control, Valve Room, Cellars Storage)
  // 1) Camera Bunker Control Room (x ∈ [-27.8, -19.5], z ∈ [-6.8, 0.8])
  addBox('tun_cb_n', -23.65, 1.65, -6.8, 8.3, 3.3, 0.42, concreteWallMat, { castShadow: false });
  addBox('tun_cb_s', -23.65, 1.65, 0.8, 8.3, 3.3, 0.42, concreteWallMat, { castShadow: false });
  addWallDoor('tun_cb_e', -19.5, T, -3.0, 7.6, 3.3, 0.42, 'z', 2.0, 2.4, concreteWallMat, 0.4);
  addBox('tun_cb_console', -25.4, T + 0.55, -4.6, 1.0, 1.1, 2.6, oliveDoorMat);
  addBox('tun_cb_crt', -25.4, T + 1.32, -4.8, 0.48, 0.42, 0.48, darkSteelMat);
  addChair(-24.2, T, -4.5, -Math.PI / 2);

  // 2) North Valve Room (x ∈ [-15.5, -5.5], z ∈ [-19.8, -8.5])
  addBox('tun_vl_w', -15.5, 1.65, -14.15, 0.42, 3.3, 11.3, concreteWallMat, { castShadow: false });
  addBox('tun_vl_e', -5.5, 1.65, -14.15, 0.42, 3.3, 11.3, concreteWallMat, { castShadow: false });
  addWallDoor('tun_vl_s', -10.5, T, -8.5, 10.0, 3.3, 0.42, 'x', 2.2, 2.4, concreteWallMat, 1.4);
  for (const [vx, vz] of [[-13.0, -14.5], [-10.0, -14.5], [-7.6, -12.0]]) {
    const vp = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.28, 3.2, 12)), rustSteelMat);
    vp.position.set(vx, T + 1.6, vz);
    root.add(vp);
    addValveWheel(vx, T + 1.45, vz + 0.34, 0, 0);
  }
  addShelfRack('tun_vl_sh', -13.8, T, -17.8, 0);

  // 3) South Cellars Side Storage Room (x ∈ [-3.5, 9.5], z ∈ [14.0, 25.8])
  addBox('tun_cs_w', -3.5, 1.65, 19.9, 0.42, 3.3, 11.8, concreteWallMat, { castShadow: false });
  addWallDoor('tun_cs_n', 3.0, T, 14.0, 13.0, 3.3, 0.42, 'x', 2.2, 2.4, concreteWallMat, -1.8);
  addWallDoor('tun_cs_e', 9.5, T, 19.9, 11.8, 3.3, 0.42, 'z', 2.2, 2.4, concreteWallMat, 0.8);
  addShelfRack('tun_cs_sh1', -0.6, T, 23.6, 0);
  addShelfRack('tun_cs_sh2', 3.2, T, 23.6, 0);
  addBox('tun_cs_table', 1.2, T + 0.42, 18.8, 2.2, 0.84, 0.9, deskWoodMat);
  addChair(1.2, T, 17.8, 0);

  // East-central divider wall separating tunnel main hall from east stair alcove
  addWallDoor('tun_div_e', 5.0, T, -1.0, 14.0, 3.3, 0.45, 'z', 2.4, 2.45, concreteWallMat, 2.5);

  // Structural brick vault ribs along the tunnels
  for (let rx = -24; rx <= 16; rx += 6.5) {
    addBox(`tun_rib_${rx}`, rx, 3.12, 3.0, 0.35, 0.38, 45.6, wallBrickMat, {
      collide: false,
      shoot: false,
      castShadow: false,
    });
  }

  // Overhead insulated steam pipes & red valve wheels
  const pipeLongGeo = track(new THREE.CylinderGeometry(0.19, 0.19, 45, 10));
  for (const [px, py] of [
    [-23.5, 2.86],
    [-13.0, 2.82],
    [1.0, 2.86],
    [16.8, 2.86],
  ]) {
    const p = new THREE.Mesh(pipeLongGeo, rustSteelMat);
    p.rotation.x = Math.PI / 2;
    p.position.set(px, py, 3.0);
    root.add(p);
    addValveWheel(px + 0.25, 2.15, 2.0, 0, Math.PI / 2);
  }
  // Drainage floor grates & dark reflective water puddles
  const drainGrate = new THREE.Mesh(track(new THREE.PlaneGeometry(1.1, 36.0)), grateMat);
  drainGrate.rotation.x = -Math.PI / 2;
  drainGrate.position.set(-4.5, 0.02, 2.5);
  root.add(drainGrate);

  const puddleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x162228,
      roughness: 0.06,
      metalness: 0.3,
      transparent: true,
      opacity: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const pud = new THREE.Mesh(track(new THREE.PlaneGeometry(6.2, 9.0)), puddleMat);
  pud.rotation.x = -Math.PI / 2;
  pud.position.set(-14.5, 0.025, 3.0);
  root.add(pud);

  // Iconic "CAMERA BUNKER DOOR" (Delivery from the Past / Scav Extract landmark!)
  addBox('cam_bunk_frame', -27.5, 1.4, -2.5, 0.4, 2.8, 3.0, darkSteelMat);
  addBox('cam_bunk_door', -27.32, 1.25, -2.5, 0.16, 2.5, 2.2, oliveDoorMat);
  addSign('КАМЕРА / БУНКЕР', 'CAMERA BUNKER · PLANT', -27.1, 2.85, -2.5, Math.PI / 2, '#2a1a17', '#ff9b62');
  addSandbagWall(-21.5, T, -4.5, 2.8, Math.PI / 2);
  addPalletStack(-8.5, T, 7.5, 1);

  // =========================================================================
  // 3. MAIN GROUND FLOOR SLAB (Y = 3.6) WITH 3 REAL UNDERGROUND CUTOUTS
  //    ZERO gaps, ZERO overlaps across X ∈ [-42, 42], Z ∈ [-34, 34]
  //    Cutout 1 (NW): x ∈ [-22.0, -18.2], z ∈ [-18.0, -11.4]
  //    Cutout 2 (SW): x ∈ [-22.0, -18.2], z ∈ [11.4, 18.0]
  //    Cutout 3 (Cellars SE): x ∈ [12.6, 16.4], z ∈ [7.0, 13.6]
  // =========================================================================
  const sH = 0.34;
  const sCY = G - sH * 0.5;
  addBox('gs_w', -32.0, sCY, 0, 20.0, sH, 68.0, floorConcreteMat, { castShadow: false });
  addBox('gs_c1n', -20.1, sCY, -26.0, 3.8, sH, 16.0, floorConcreteMat, { castShadow: false });
  addBox('gs_c1m', -20.1, sCY, 0, 3.8, sH, 22.8, floorConcreteMat, { castShadow: false });
  addBox('gs_c1s', -20.1, sCY, 26.0, 3.8, sH, 16.0, floorConcreteMat, { castShadow: false });
  addBox('gs_mid', -2.8, sCY, 0, 30.8, sH, 68.0, floorConcreteMat, { castShadow: false });
  addBox('gs_c3n', 14.5, sCY, -13.5, 3.8, sH, 41.0, floorConcreteMat, { castShadow: false });
  addBox('gs_c3s', 14.5, sCY, 23.8, 3.8, sH, 20.4, floorConcreteMat, { castShadow: false });
  addBox('gs_e', 29.2, sCY, 0, 25.6, sH, 68.0, floorConcreteMat, { castShadow: false });

  // 3 wide underground stairwell descents (18 steps × 0.2m = 3.6m silky smooth!)
  addStair('st_tun_nw', -20.1, -11.4, -18.0, G, T, 3.4, concreteWallMat, 18);
  addStair('st_tun_sw', -20.1, 11.4, 18.0, G, T, 3.4, concreteWallMat, 18);
  addStair('st_tun_e', 14.5, 7.0, 13.6, G, T, 3.4, concreteWallMat, 18);
  addRailing(-22.0, -18.0, -22.0, -11.4, G);
  addRailing(-18.2, -18.0, -18.2, -11.4, G);
  addRailing(-22.0, -18.0, -18.2, -18.0, G);
  addRailing(-22.0, 11.4, -22.0, 18.0, G);
  addRailing(-18.2, 11.4, -18.2, 18.0, G);
  addRailing(-22.0, 18.0, -18.2, 18.0, G);
  addRailing(12.6, 7.0, 12.6, 13.6, G);
  addRailing(16.4, 7.0, 16.4, 13.6, G);
  addRailing(12.6, 13.6, 16.4, 13.6, G);

  // =========================================================================
  // 4. SAWTOOTH ROOF, WARREN TRUSSES, GANTRY CRANE & HOOK, SKYLIGHTS (Y = 17.0)
  // =========================================================================
  for (let bz = -28; bz <= 28; bz += 14) {
    addBox(`roof_${bz}`, 0, ROOF + 0.28, bz, 84, 0.56, 9.6, ceilingMat, {
      collide: false,
      shoot: false,
      castShadow: false,
    });
    // Bottom steel truss chord
    addBox(`truss_${bz}`, -6, ROOF - 0.8, bz, 68, 0.52, 0.42, darkSteelMat, {
      collide: false,
      shoot: false,
      castShadow: false,
    });
  }

  // Clerestory skylights driven dynamically by timeOfDay.ts
  for (const sz of [-21, -7, 7, 21]) {
    const pane = new THREE.Mesh(track(new THREE.PlaneGeometry(76, 4.4)), skylightGlassMat);
    pane.position.set(-4, ROOF - 0.05, sz);
    pane.rotation.x = Math.PI / 2;
    root.add(pane);

    const spot = new THREE.SpotLight(0xffe7c2, 220, 38, Math.PI / 4.0, 0.56, 1.3);
    spot.position.set(-4, ROOF - 0.4, sz);
    spot.castShadow = !isSoftwareGl && (sz === -7 || sz === 7);
    if (spot.castShadow) {
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.bias = -0.0004;
      spot.shadow.normalBias = 0.04;
    }
    const target = new THREE.Object3D();
    target.position.set(-4, G, sz);
    root.add(spot, target);
    spot.target = target;

    const shaftMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffe4b8,
        transparent: true,
        opacity: 0.036,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(2.3, 5.1, 13.4, 14, 1, true)), shaftMat);
    shaft.position.set(-4, (ROOF + G) * 0.5, sz);
    root.add(shaft);
    skylightSpots.push({ spot, target, base: 225, shaft, shaftMat, baseX: -4, baseZ: sz });
  }

  // Concrete structural columns with monolithic stepped bases, ceiling capitals, grime skirts & rounded-square SDF shadows
  for (const cz of [-24, -12, 0, 12, 24]) {
    for (const cx of [-25, -8, 9]) {
      addBox(`col_${cx}_${cz}`, cx, (G + ROOF) * 0.5, cz, 0.95, ROOF - G, 0.95, concreteWallMat);
      grounding.addMonolithicPillarCollars(root, cx, cz, 0.95, 0.95, G, ROOF - G, concreteWallMat, {
        collarHeight: 0.24,
        stepHeight: 0.11,
        baseExpand: 0.24,
        stepExpand: 0.1,
        capitalHeight: 0.28,
        skirtHeight: 0.68,
        shadowScale: 2.45,
        shadowOpacity: 0.72,
        castShadow: !isSoftwareGl,
      });
    }
  }

  // Overhead yellow industrial gantry crane + trolley + cables + hanging iron hook!
  addBox('crane_n', -6, 14.5, -12, 58, 0.85, 0.5, yellowRailMat, { collide: false, shoot: false, castShadow: false });
  addBox('crane_s', -6, 14.5, 12, 58, 0.85, 0.5, yellowRailMat, { collide: false, shoot: false, castShadow: false });
  addBox('crane_bridge', -1.5, 14.2, 0, 1.15, 0.72, 24.4, yellowRailMat, { collide: false, shoot: false, castShadow: false });
  addBox('crane_trolley', -1.5, 13.6, 5.5, 1.6, 0.55, 1.8, darkSteelMat, { collide: false, shoot: false, castShadow: false });
  const cableGeo = track(new THREE.CylinderGeometry(0.035, 0.035, 6.4, 6));
  for (const cx of [-1.85, -1.15]) {
    const c = new THREE.Mesh(cableGeo, darkSteelMat);
    c.position.set(cx, 10.3, 5.5);
    root.add(c);
  }
  const hookBlock = new THREE.Mesh(track(new THREE.BoxGeometry(0.85, 0.65, 0.45)), yellowHazardMat);
  hookBlock.position.set(-1.5, 7.05, 5.5);
  root.add(hookBlock);

  // =========================================================================
  // 5. GATE 3 DOUBLE-DOOR RED VESTIBULE (NW CORNER, x ∈ [-41, -28], z ∈ [-33, -20])
  // =========================================================================
  // Iconic two-chamber Gate 3 airlock: outer concrete vestibule + inner corrugated red room
  addWallDoor('g3_outer_e', -28.0, G, -27.2, 12.6, 4.0, 0.34, 'z', 2.4, 2.6, dadoWallMat, 1.8);
  addWallDoor('g3_outer_s', -34.8, G, -20.9, 13.8, 4.0, 0.34, 'x', 2.6, 2.6, dadoWallMat, 1.5);
  addWallDoor('g3_red_e', -32.2, G, -27.3, 12.6, 3.8, 0.28, 'z', 2.2, 2.5, redCorrMat, 1.2);
  addBox('g3_roof', -34.8, G + 3.9, -27.2, 14.0, 0.28, 13.0, darkSteelMat, { collide: false, shoot: false, castShadow: false });
  addSign('ВОРОТА 3', 'GATE 3 · OPEN EXTRACT', -31.8, G + 3.15, -26.8, Math.PI / 2, '#2a1815', '#ff9f78');
  addPalletStack(-35.2, G, -29.8, 2, 0.2);
  addShelfRack('g3_sh', -29.4, G, -31.6, 0);

  // =========================================================================
  // 6. FORKLIFTS HALL & "RED BLINKER" CORRIDOR (NW/West)
  // =========================================================================
  const buildForklift = (id: string, x: number, z: number, rotY: number, bodyMat: THREE.Material) => {
    const g = new THREE.Group();
    g.position.set(x, G, z);
    g.rotation.y = rotY;
    const ch = new THREE.Mesh(track(new THREE.BoxGeometry(1.22, 0.64, 2.1)), bodyMat);
    ch.position.y = 0.56;
    ch.castShadow = !isSoftwareGl;
    g.add(ch);
    const cw = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.78, 0.58)), darkSteelMat);
    cw.position.set(0, 0.74, -0.84);
    g.add(cw);
    const wGeo = track(new THREE.CylinderGeometry(0.29, 0.29, 0.22, 14));
    for (const [wx, wz] of [[-0.64, 0.74], [0.64, 0.74], [-0.6, -0.8], [0.6, -0.8]]) {
      const w = new THREE.Mesh(wGeo, rubberMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.29, wz);
      g.add(w);
    }
    const mastGeo = track(new THREE.BoxGeometry(0.12, 2.75, 0.14));
    for (const mx of [-0.4, 0.4]) {
      const m = new THREE.Mesh(mastGeo, darkSteelMat);
      m.position.set(mx, 1.52, 1.08);
      g.add(m);
    }
    const forkGeo = track(new THREE.BoxGeometry(0.13, 0.06, 1.3));
    for (const fx of [-0.34, 0.34]) {
      const f = new THREE.Mesh(forkGeo, darkSteelMat);
      f.position.set(fx, 0.16, 1.68);
      g.add(f);
    }
    const postGeo = track(new THREE.BoxGeometry(0.07, 1.44, 0.07));
    for (const [px, pz] of [[-0.54, -0.64], [0.54, -0.64], [-0.54, 0.6], [0.54, 0.6]]) {
      const p = new THREE.Mesh(postGeo, darkSteelMat);
      p.position.set(px, 1.58, pz);
      g.add(p);
    }
    const rf = new THREE.Mesh(track(new THREE.BoxGeometry(1.16, 0.08, 1.32)), darkSteelMat);
    rf.position.set(0, 2.32, -0.02);
    g.add(rf);
    const seat = new THREE.Mesh(track(new THREE.BoxGeometry(0.48, 0.4, 0.46)), rubberMat);
    seat.position.set(0, 1.05, -0.18);
    g.add(seat);
    const beacon = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.08, 0.1, 0.16, 10)),
      track(new THREE.MeshStandardMaterial({ color: 0xffa838, emissive: 0xff851a, emissiveIntensity: 2.0 })),
    );
    beacon.position.set(0, 2.44, -0.45);
    g.add(beacon);
    root.add(g);
    grounding.addSquareShadow(root, x, z, 2.35, 3.35, 0.68, G);
    shootableWalls.push(ch);
    physics.addStaticBox(id, x, z, 1.4, 2.4, 2.35, G + 1.18, rotY);
  };

  buildForklift('fk_1', -27.5, -12.0, 0.38, forkliftYellowMat);
  buildForklift('fk_2', -34.5, -6.5, Math.PI * 0.56, forkliftRedMat);
  buildForklift('fk_3', 2.0, 16.5, -0.45, forkliftYellowMat);

  // Iconic "Red Blinker" rotating/pulsing warning beacon in NW hallway!
  const rbMat = track(
    new THREE.MeshStandardMaterial({ color: 0xff3b28, emissive: 0xff2214, emissiveIntensity: 3.0 }),
  );
  const rbGlobe = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 12, 10)), rbMat);
  rbGlobe.position.set(-40.8, G + 3.4, -13.5);
  root.add(rbGlobe);
  const rbLight = new THREE.PointLight(0xff3824, 34, 18, 1.6);
  rbLight.position.set(-39.8, G + 3.4, -13.5);
  root.add(rbLight);
  redBlinkerLights.push({ light: rbLight, mat: rbMat });

  addPalletStack(-31.8, G, -17.5, 3, 0.15);
  addPalletStack(-23.8, G, -16.8, 2, -0.1);
  addCableReel(-35.5, G, -16.2, 0.85);
  addCableReel(-16.0, G, -16.5, 0.72);

  // =========================================================================
  // 7. GLASS HALLWAY (North corridor connecting Forklifts ↔ Office 1F North)
  // =========================================================================
  addBox('gl_low_s', 1.0, G + 0.58, -21.2, 38.0, 1.16, 0.26, dadoWallMat);
  addBox('gl_low_n', 1.0, G + 0.58, -27.8, 38.0, 1.16, 0.26, dadoWallMat);
  for (let gx = -18; gx <= 20; gx += 3.8) {
    addBox(`gl_m_s_${gx}`, gx, G + 2.1, -21.2, 0.18, 3.1, 0.24, darkSteelMat);
    addBox(`gl_m_n_${gx}`, gx, G + 2.1, -27.8, 0.18, 3.1, 0.24, darkSteelMat);
    if (gx < 18 && Math.abs(gx + 6) > 2 && Math.abs(gx - 5) > 2) {
      const pS = new THREE.Mesh(track(new THREE.PlaneGeometry(3.6, 2.0)), glassPaneMat);
      pS.position.set(gx + 1.9, G + 2.2, -21.2);
      root.add(pS);
    }
    if (gx < 18 && Math.abs(gx - 1) > 2) {
      const pN = new THREE.Mesh(track(new THREE.PlaneGeometry(3.6, 2.0)), glassPaneMat);
      pN.position.set(gx + 1.9, G + 2.2, -27.8);
      root.add(pN);
    }
  }
  addBox('gl_roof', 1.0, G + 3.78, -24.5, 38.4, 0.26, 6.9, darkSteelMat, { collide: false, shoot: false, castShadow: false });
  addPalletStack(-2.5, G, -24.5, 2, 0.08);
  addPalletStack(8.2, G, -25.6, 2, -0.15);

  // =========================================================================
  // 8. GIANT CHEMICAL SILOS & HORIZONTAL BOILER (West-Central)
  // =========================================================================
  const buildSilo = (id: string, cx: number, cz: number, radius: number, height: number) => {
    const grp = new THREE.Group();
    grp.position.set(cx, G, cz);
    const body = new THREE.Mesh(track(new THREE.CylinderGeometry(radius, radius, height, 28)), rustSteelMat);
    body.position.y = height * 0.5 + 1.0;
    body.castShadow = !isSoftwareGl;
    body.receiveShadow = true;
    grp.add(body);
    shootableWalls.push(body);

    const domePts = [
      new THREE.Vector2(radius, 0),
      new THREE.Vector2(radius * 0.9, 0.6),
      new THREE.Vector2(radius * 0.58, 1.15),
      new THREE.Vector2(0, 1.4),
    ];
    const dome = new THREE.Mesh(track(new THREE.LatheGeometry(domePts, 24)), rustSteelMat);
    dome.position.y = height + 1.0;
    grp.add(dome);

    const ringGeo = track(new THREE.TorusGeometry(radius + 0.09, 0.09, 8, 28));
    for (const ry of [1.3, height * 0.38 + 1.0, height * 0.72 + 1.0, height + 0.9]) {
      const ring = new THREE.Mesh(ringGeo, darkSteelMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ry;
      grp.add(ring);
    }
    const legGeo = track(new THREE.BoxGeometry(0.48, 1.4, 0.48));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(legGeo, darkSteelMat);
      leg.position.set(Math.cos(a) * (radius - 0.35), 0.7, Math.sin(a) * (radius - 0.35));
      grp.add(leg);
    }
    // Safety ladder w/ curved cage hoops
    const lRailGeo = track(new THREE.BoxGeometry(0.06, height + 0.6, 0.06));
    for (const lx of [-0.25, 0.25]) {
      const r = new THREE.Mesh(lRailGeo, yellowRailMat);
      r.position.set(lx, height * 0.5 + 1.0, radius + 0.16);
      grp.add(r);
    }
    const hoopGeo = track(new THREE.TorusGeometry(0.45, 0.03, 6, 12, Math.PI));
    for (let y = 3.2; y < height + 0.8; y += 1.4) {
      const h = new THREE.Mesh(hoopGeo, yellowRailMat);
      h.rotation.x = Math.PI / 2;
      h.position.set(0, y, radius + 0.22);
      grp.add(h);
    }
    root.add(grp);
    grounding.addRoundShadow(root, cx, cz, radius * 2.55, radius * 2.55, 0.72, G);
    physics.addStaticCylinder(id, cx, G + (height + 1.0) * 0.5, cz, radius, height + 1.0);
  };

  buildSilo('silo_n', -13.0, -3.5, 2.85, 8.2);
  buildSilo('silo_s', -13.0, 5.8, 2.85, 7.6);
  // Horizontal boiler tank near silos
  const boiler = new THREE.Mesh(track(new THREE.CylinderGeometry(1.15, 1.15, 5.4, 20)), oliveDoorMat);
  boiler.rotation.x = Math.PI / 2;
  boiler.position.set(-26.0, G + 1.55, 6.0);
  root.add(boiler);
  grounding.addSquareShadow(root, -26.0, 6.0, 3.2, 6.2, 0.66, G);
  shootableWalls.push(boiler);
  physics.addStaticBox('boiler_w', -26.0, 6.0, 2.35, 5.4, 2.6, G + 1.3);
  addValveWheel(-24.8, G + 1.55, 6.0, 0, Math.PI / 2);

  // =========================================================================
  // 9. ICONIC "DELIVERY FROM THE PAST" ELEVATED RED METAL SHACK (F2 = 7.2)
  //    Perched over Forklifts/Silos with stairs up & catwalk bridge!
  // =========================================================================
  const shackX = -26.0;
  const shackZ = -1.5;
  addBox('shack_deck', shackX, F2 - 0.14, shackZ, 6.2, 0.28, 5.4, grateMat);
  // 4 H-beam legs down to ground floor with base plates & contact shadows
  for (const [lx, lz] of [[-2.8, -2.4], [2.8, -2.4], [-2.8, 2.4], [2.8, 2.4]]) {
    addBox(`shack_leg_${lx}_${lz}`, shackX + lx, (G + F2) * 0.5, shackZ + lz, 0.28, F2 - G, 0.28, darkSteelMat);
    addBox(`shack_foot_${lx}_${lz}`, shackX + lx, G + 0.03, shackZ + lz, 0.48, 0.06, 0.48, darkSteelMat, { collide: false, shoot: false, castShadow: false });
    grounding.addSquareShadow(root, shackX + lx, shackZ + lz, 1.05, 1.05, 0.68, G);
  }
  // Red corrugated metal cabin walls (4-wall room with real framed East doorway)
  addBox('shack_w', shackX - 2.9, F2 + 1.35, shackZ, 0.22, 2.7, 5.2, redCorrMat);
  addBox('shack_n', shackX, F2 + 1.35, shackZ - 2.5, 6.0, 2.7, 0.22, redCorrMat);
  addBox('shack_s', shackX, F2 + 1.35, shackZ + 2.5, 6.0, 2.7, 0.22, redCorrMat);
  addWallDoor('shack_e', shackX + 2.9, F2, shackZ, 5.2, 2.7, 0.22, 'z', 1.85, 2.25, redCorrMat, -0.35);
  addBox('shack_roof', shackX, F2 + 2.76, shackZ, 6.4, 0.22, 5.6, darkSteelMat, { collide: false, shoot: false, castShadow: false });
  addBox('shack_desk', shackX - 1.2, F2 + 0.42, shackZ - 1.2, 1.5, 0.84, 0.78, deskWoodMat);
  addBox('shack_cab', shackX - 1.8, F2 + 0.75, shackZ + 1.4, 0.65, 1.5, 0.9, oliveDoorMat);
  addChair(shackX - 1.1, F2, shackZ - 0.35, Math.PI);
  // Metal staircase from Ground floor right up to Red Shack East landing (clear of boiler & shack south wall)
  addStair('st_shack', -21.2, 8.4, 2.4, G, F2, 2.0, grateMat, 18);
  // Elevated bridge staircase from Red Shack East Deck (-19.4, F2) up onto Skybridge West end (-11.0, F3),
  // routed cleanly down the middle gap between silo_n (z_max=-0.65) and silo_s (z_min=2.95)
  addBox('shack_east_land', -21.2, F2 - 0.14, -0.7, 3.6, 0.28, 6.2, grateMat);
  addStairX('st_shack_sky', 1.15, -19.4, -11.0, F2, F3, 2.0, grateMat, 18);
  addRailing(shackX - 3.0, shackZ - 2.6, shackX - 3.0, shackZ + 2.6, F2);
  addSign('ОФИС · 2F', 'RED SHACK · DELIVERY', shackX + 0.1, F2 + 2.2, shackZ + 2.64, 0, '#361a16', '#f2bd79');

  // =========================================================================
  // 10. PUMPING STATION (Fully enclosed 4-wall pump house + inner Operator Booth!)
  // =========================================================================
  addBox('pump_base', 6.8, G + 0.18, -12.0, 11.4, 0.36, 8.6, concreteWallMat);
  addBox('pump_n', 6.8, G + 2.2, -16.1, 11.4, 4.0, 0.34, dadoWallMat);
  addBox('pump_e', 12.3, G + 2.2, -12.0, 0.34, 4.0, 8.6, dadoWallMat);
  addWallDoor('pump_w', 1.1, G + 0.36, -12.0, 8.6, 3.84, 0.34, 'z', 2.2, 2.5, dadoWallMat, 1.2);
  addWallDoor('pump_s', 6.8, G + 0.36, -7.8, 11.4, 3.84, 0.34, 'x', 2.2, 2.5, dadoWallMat, 1.8);
  addBox('pump_roof', 6.8, G + 4.3, -12.0, 11.8, 0.3, 9.0, darkSteelMat, { collide: false, shoot: false, castShadow: false });
  // Inner Operator Booth (x ∈ [8.6, 12.2], z ∈ [-16.0, -11.4])
  addWallDoor('pump_booth_w', 8.6, G + 0.36, -13.7, 4.6, 3.84, 0.24, 'z', 1.5, 2.3, dadoWallMat, 0.6);
  addBox('pump_booth_s', 10.4, G + 2.28, -11.4, 3.7, 3.84, 0.24, dadoWallMat, { castShadow: false });
  // Twin olive pressure tanks + gauges + military generator
  for (const pz of [-13.6, -10.5]) {
    const tank = new THREE.Mesh(track(new THREE.CylinderGeometry(1.05, 1.05, 4.2, 18)), oliveDoorMat);
    tank.rotation.z = Math.PI / 2;
    tank.position.set(5.0, G + 1.65, pz);
    root.add(tank);
    shootableWalls.push(tank);
    physics.addStaticBox(`ptank_${pz}`, 5.0, pz, 4.2, 2.1, 2.2, G + 1.1);
  }
  addBox('pump_ctrl', 11.2, G + 1.28, -14.2, 1.2, 2.0, 2.0, oliveDoorMat);
  addBox('pump_desk', 10.4, G + 0.78, -12.2, 1.4, 0.82, 0.75, deskWoodMat);
  addBox('pump_crt', 10.2, G + 1.4, -12.2, 0.45, 0.4, 0.42, darkSteelMat);
  addBox('pump_gen', 6.8, G + 0.9, -9.8, 1.8, 1.15, 1.2, darkSteelMat);
  addSign('НАСОСНАЯ', 'PUMPING STATION', 6.8, G + 3.65, -7.6, 0, '#1e261f', '#b4d6a8');

  // Overhead chemical pipe linking Pumping Station to Silos
  const pipeBridge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.32, 22, 12)), rustSteelMat);
  pipeBridge.rotation.z = Math.PI / 2;
  pipeBridge.position.set(-2.8, G + 6.8, -6.0);
  root.add(pipeBridge);

  // =========================================================================
  // 11. BLUE CORRUGATED SHIPPING CONTAINERS & MED TENT
  // =========================================================================
  const addContainer = (id: string, cx: number, cz: number, rotY = 0) => {
    const w = 6.2;
    const h = 2.7;
    const d = 2.5;
    const grp = new THREE.Group();
    grp.position.set(cx, G + h * 0.5, cz);
    grp.rotation.y = rotY;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), blueCorrMat);
    body.castShadow = !isSoftwareGl;
    body.receiveShadow = true;
    grp.add(body);
    shootableWalls.push(body);
    const postGeo = track(new THREE.BoxGeometry(0.18, h + 0.05, 0.18));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, darkSteelMat);
        post.position.set(sx * (w * 0.5 - 0.05), 0, sz * (d * 0.5 - 0.05));
        grp.add(post);
      }
    }
    // End lock bars
    const barGeo = track(new THREE.CylinderGeometry(0.03, 0.03, h - 0.3, 6));
    for (const bz of [-0.55, 0.55]) {
      const b = new THREE.Mesh(barGeo, chromeMat);
      b.position.set(w * 0.5 + 0.04, 0, bz);
      grp.add(b);
    }
    root.add(grp);
    const bw = Math.abs(Math.sin(rotY)) > 0.5 ? d : w;
    const bd = Math.abs(Math.sin(rotY)) > 0.5 ? w : d;
    physics.addStaticBox(id, cx, cz, bw, bd, h, G + h * 0.5);
  };

  addContainer('cont_mid', 3.5, 5.2, 0);
  addContainer('cont_west', -24.5, 16.5, Math.PI / 2);
  addContainer('cont_south', -14.0, 26.2, 0.06);

  // Med Tent & Sandbag Perimeter (Reworked Factory South courtyard)
  const tentGrp = new THREE.Group();
  tentGrp.position.set(-3.0, G, 26.0);
  const tentRoof = new THREE.Mesh(track(new THREE.CylinderGeometry(3.0, 3.0, 7.2, 14, 1, true, 0, Math.PI)), tentCanvasMat);
  tentRoof.rotation.z = Math.PI / 2;
  tentRoof.position.y = 1.65;
  tentGrp.add(tentRoof);
  const crossMat = track(new THREE.MeshBasicMaterial({ color: 0xcc332a }));
  const cr1 = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.3, 0.08)), crossMat);
  cr1.position.set(0, 3.55, -2.95);
  const cr2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 1.1, 0.08)), crossMat);
  cr2.position.set(0, 3.55, -2.95);
  tentGrp.add(cr1, cr2);
  root.add(tentGrp);
  addBox('med_stretcher_1', -1.2, G + 0.32, 25.6, 2.0, 0.64, 0.72, darkSteelMat);
  addBox('med_crate', -4.8, G + 0.38, 25.8, 1.3, 0.76, 0.85, oliveDoorMat);
  addSandbagWall(-3.0, G, 21.8, 4.2, 0);
  addSign('МЕДПУНКТ', 'MED TENT GATE', -3.0, G + 3.4, 29.8, Math.PI, '#1d261a', '#9ee08e');

  // Gate 0 SW Bay Bollards + enclosed SW Guardhouse (x ∈ [-41.6, -32.2], z ∈ [15.5, 21.8])
  addBox('g0_bay_beam', -39.5, G + 4.4, 25.5, 4.5, 0.6, 8.6, yellowHazardMat, { collide: false, shoot: false });
  addSign('ВОРОТА 0', 'GATE 0 · EXTRACT', -39.0, G + 3.65, 25.5, Math.PI / 2, '#24221b', '#f0c46c');
  addBox('g0_gh_n', -36.9, G + 1.85, 15.5, 9.4, 3.7, 0.3, dadoWallMat);
  addWallDoor('g0_gh_e', -32.2, G, 18.65, 6.3, 3.7, 0.3, 'z', 1.9, 2.4, dadoWallMat, 0);
  addWallDoor('g0_gh_s', -36.9, G, 21.8, 9.4, 3.7, 0.3, 'x', 1.9, 2.4, dadoWallMat, 2.0);
  addBox('g0_gh_roof', -36.9, G + 3.82, 18.65, 9.8, 0.24, 6.7, darkSteelMat, { collide: false, shoot: false, castShadow: false });
  addBox('g0_gh_desk', -38.8, G + 0.42, 17.5, 1.9, 0.84, 0.82, deskWoodMat);
  addChair(-37.8, G, 17.6, -Math.PI / 2);
  addShelfRack('g0_gh_sh', -35.8, G, 16.4, 0);
  addSign('ПОСТ 0', 'GUARDHOUSE · 0', -32.0, G + 3.05, 18.65, Math.PI / 2, '#22211d', '#e8c47a');

  // SE Chemical Lab / Storage Room (x ∈ [9.6, 19.6], z ∈ [16.5, 28.5], clear of st_tun_e ending at z=13.6)
  addBox('lab_n', 14.6, G + 1.9, 16.5, 10.0, 3.8, 0.3, dadoWallMat);
  addBox('lab_s', 14.6, G + 1.9, 28.5, 10.0, 3.8, 0.3, dadoWallMat);
  addWallDoor('lab_w', 9.6, G, 22.5, 12.0, 3.8, 0.3, 'z', 2.2, 2.5, dadoWallMat, -1.2);
  addBox('lab_roof', 14.6, G + 3.92, 22.5, 10.4, 0.26, 12.4, darkSteelMat, { collide: false, shoot: false, castShadow: false });
  addShelfRack('lab_sh1', 12.2, G, 27.6, 0);
  addShelfRack('lab_sh2', 15.6, G, 27.6, 0);
  addBox('lab_table', 15.8, G + 0.42, 21.8, 1.2, 0.84, 4.2, deskWoodMat);
  addBox('lab_cab', 18.8, G + 0.8, 19.0, 0.7, 1.6, 1.4, oliveDoorMat);
  addChair(14.7, G, 21.6, -Math.PI / 2);
  addSign('ЛАБОРАТОРИЯ', 'CHEMICAL STORAGE', 9.4, G + 3.1, 21.3, -Math.PI / 2, '#1c2623', '#9fd6c2');

  // =========================================================================
  // 12. 3-STORY OFFICE BLOCK (x ∈ [20, 41.5], z ∈ [-24, +24])
  //     Full enclosed multi-room floor plans on ALL 3 stories!
  // =========================================================================
  // West facade wall of Office block with framed doorways facing Main Hall
  addBox('off_w_n', 20.0, (G + ROOF) * 0.5, -19.2, 0.44, ROOF - G, 9.6, dadoWallMat);
  addBox('off_w_s', 20.0, (G + ROOF) * 0.5, 19.2, 0.44, ROOF - G, 9.6, dadoWallMat);
  addWallDoor('off_w_1f', 20.0, G, 0, 28.8, 3.6, 0.44, 'z', 3.4, 2.7, dadoWallMat, 0);
  addBox('off_w_b2', 20.0, F2 + 0.58, 0, 0.44, 1.16, 28.8, dadoWallMat);
  addBox('off_w_b3a', 20.0, F3 + 0.58, -9.2, 0.44, 1.16, 10.4, dadoWallMat);
  addBox('off_w_b3b', 20.0, F3 + 0.58, 9.2, 0.44, 1.16, 10.4, dadoWallMat);

  addBox('off_n_end', 30.8, (G + ROOF) * 0.5, -24.0, 21.8, ROOF - G, 0.44, wallBrickMat);
  addBox('off_s_l', 24.4, (G + ROOF) * 0.5, 24.0, 8.8, ROOF - G, 0.44, wallBrickMat);
  addBox('off_s_r', 36.8, (G + ROOF) * 0.5, 24.0, 9.6, ROOF - G, 0.44, wallBrickMat);
  addBox('off_s_mid_lo', 30.5, (G + F3 + 0.88) * 0.5, 24.0, 3.4, F3 + 0.88 - G, 0.44, wallBrickMat);
  addBox('off_s_mid_hi', 30.5, (F3 + 3.25 + ROOF) * 0.5, 24.0, 3.4, ROOF - (F3 + 3.25), 0.44, wallBrickMat);

  // --- 1F ROOMS (Showers, Utility/Boiler, Foreman Office, North Storage, South First-Aid) ---
  // 1F Showers & Locker Room (x ∈ [25.5, 41.5], z ∈ [1.0, 13.0]) — FULLY enclosed w/ 2 doorways
  addWallDoor('sh_wall_w', 25.5, G, 7.0, 12.0, 3.6, 0.28, 'z', 2.2, 2.5, showerTileMat, -0.5);
  addWallDoor('sh_wall_n', 33.4, G, 1.0, 16.0, 3.6, 0.28, 'x', 2.0, 2.45, showerTileMat, -4.4);
  addWallDoor('sh_wall_s', 33.4, G, 13.0, 16.0, 3.6, 0.28, 'x', 2.0, 2.45, showerTileMat, -4.2);
  for (let i = 0; i < 4; i++) {
    const sx = 28.0 + i * 2.7;
    addBox(`sh_div_${i}`, sx, G + 1.25, 9.6, 0.16, 2.5, 2.8, showerTileMat, { castShadow: false });
    const sp = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 6)), chromeMat);
    sp.position.set(sx + 1.1, G + 1.5, 11.4);
    root.add(sp);
  }
  addBox('sh_lockers', 39.8, G + 1.0, 6.2, 0.72, 2.0, 8.2, oliveDoorMat);
  addBox('sh_bench_1', 31.2, G + 0.24, 4.4, 5.2, 0.48, 0.56, deskWoodMat);
  addBox('sh_bench_2', 36.8, G + 0.24, 4.4, 3.6, 0.48, 0.56, deskWoodMat);
  for (let i = 0; i < 4; i++) {
    addBox(`sh_sink_${i}`, 28.5 + i * 1.9, G + 0.78, 1.48, 0.72, 0.24, 0.55, ceramicWhiteMat);
  }
  addSign('ДУШЕВАЯ', 'SHOWERS · LOCKERS 1F', 25.3, G + 2.8, 7.0, -Math.PI / 2, '#1d2b27', '#a6d9c8');

  // 1F Electrical / Utility Room (x ∈ [25.5, 34.5], z ∈ [-11.5, 1.0])
  addWallDoor('f1_ut_w', 25.5, G, -5.25, 12.5, 3.6, 0.28, 'z', 2.0, 2.45, dadoWallMat, 0.5);
  addWallDoor('f1_ut_n', 30.0, G, -11.5, 9.0, 3.6, 0.28, 'x', 2.0, 2.45, dadoWallMat, -1.2);
  addWallDoor('f1_ut_e', 34.5, G, -5.25, 12.5, 3.6, 0.28, 'z', 1.8, 2.4, dadoWallMat, 0.4);
  addBox('f1_ut_panel', 30.4, G + 1.15, -10.8, 2.4, 2.1, 0.75, oliveDoorMat);
  addBox('f1_ut_xfmr', 32.8, G + 0.85, -9.2, 1.4, 1.7, 1.4, darkSteelMat);
  addShelfRack('f1_ut_sh', 26.8, G, -9.8, Math.PI / 2);

  // 1F Security / Foreman Office (x ∈ [34.5, 41.5], z ∈ [-11.5, 1.0])
  addWallDoor('f1_fm_n', 38.0, G, -11.5, 7.0, 3.6, 0.28, 'x', 1.8, 2.4, dadoWallMat, 0);
  addBox('f1_fm_desk', 39.2, G + 0.42, -5.8, 1.1, 0.84, 2.2, deskWoodMat);
  addBox('f1_fm_crt', 39.4, G + 1.05, -5.5, 0.46, 0.42, 0.46, darkSteelMat);
  addChair(38.1, G, -5.8, -Math.PI / 2);
  addBox('f1_fm_cab', 40.6, G + 0.8, -9.5, 0.7, 1.6, 1.3, oliveDoorMat);

  // 1F North Storage Room (x ∈ [25.5, 41.5], z ∈ [-24.0, -14.8])
  addWallDoor('f1_ns_s', 33.5, G, -14.8, 16.0, 3.6, 0.28, 'x', 2.4, 2.5, dadoWallMat, -4.5);
  addBox('f1_ns_div', 34.5, G + 1.8, -19.4, 0.28, 3.6, 9.2, dadoWallMat);
  addWallDoor('f1_ns_mid', 34.5, G, -19.4, 9.2, 3.6, 0.28, 'z', 2.0, 2.45, dadoWallMat, 1.6);
  addShelfRack('f1_ns_sh1', 28.5, G, -22.9, 0);
  addShelfRack('f1_ns_sh2', 31.8, G, -22.9, 0);
  addShelfRack('f1_ns_sh3', 38.2, G, -22.9, 0);
  addBox('f1_ns_crate', 39.2, G + 0.45, -17.5, 1.2, 0.9, 1.2, woodCrateMat);

  // 1F South First-Aid / Coat Room (x ∈ [25.5, 41.5], z ∈ [13.0, 24.0])
  addWallDoor('f1_sf_w', 25.5, G, 18.5, 11.0, 3.6, 0.28, 'z', 2.0, 2.45, dadoWallMat, 0);
  addBox('f1_sf_bed', 38.4, G + 0.38, 17.8, 2.2, 0.76, 1.0, oliveDoorMat);
  addBox('f1_sf_desk', 34.5, G + 0.42, 22.4, 2.0, 0.84, 0.9, deskWoodMat);
  addShelfRack('f1_sf_sh', 29.0, G, 22.9, 0);
  addBox('f1_sf_med', 40.6, G + 0.85, 21.0, 0.65, 1.7, 1.2, ceramicWhiteMat);

  // --- Office 2F floor slab (Y = 7.2) with U-turn enclosed North & South 1F→2F stairwells ---
  addBox('f2_main', 33.4, F2 - 0.14, 0, 16.0, 0.28, 48.0, officeFloorMat, { castShadow: false });
  addBox('f2_land_n', 22.8, F2 - 0.14, -22.2, 5.2, 0.28, 3.6, officeFloorMat, { castShadow: false });
  addBox('f2_land_s', 22.8, F2 - 0.14, 22.2, 5.2, 0.28, 3.6, officeFloorMat, { castShadow: false });
  // U-turn enclosed landings at mid-height (Y = 5.4)
  addBox('f2_mid_n', 22.8, 5.4 - 0.12, -16.8, 5.0, 0.24, 2.2, concreteWallMat, { castShadow: false });
  addStair('st_off_n1a', 21.4, -12.2, -16.2, G, 5.4, 2.2, concreteWallMat, 9);
  addStair('st_off_n1b', 24.0, -16.8, -20.8, 5.4, F2, 2.2, concreteWallMat, 9);
  addBox('f2_mid_s', 22.8, 5.4 - 0.12, 16.8, 5.0, 0.24, 2.2, concreteWallMat, { castShadow: false });
  addStair('st_off_s1a', 21.4, 12.2, 16.2, G, 5.4, 2.2, concreteWallMat, 9);
  addStair('st_off_s1b', 24.0, 16.8, 20.8, 5.4, F2, 2.2, concreteWallMat, 9);
  addRailing(25.4, -20.4, 25.4, -12.0, F2);
  addRailing(25.4, 12.0, 25.4, 20.4, F2);

  // --- 2F ROOMS (Central hallway x ∈ [25.4, 29.0] + E-W stair hall z ∈ [-1.4, 1.4]) ---
  // 2F North Archive Room (x ∈ [29.0, 41.5], z ∈ [-24.0, -12.2])
  addWallDoor('f2_ar_w', 29.0, F2, -18.1, 11.8, 3.6, 0.26, 'z', 2.0, 2.45, dadoWallMat, 0.5);
  addBox('f2_ar_s', 35.2, F2 + 1.8, -12.2, 12.6, 3.6, 0.26, dadoWallMat, { castShadow: false });
  addShelfRack('f2_ar_sh1', 33.2, F2, -22.9, 0);
  addShelfRack('f2_ar_sh2', 36.8, F2, -22.9, 0);
  addBox('f2_ar_cab', 40.5, F2 + 0.8, -18.0, 0.7, 1.6, 2.6, oliveDoorMat);
  addBox('f2_ar_desk', 33.0, F2 + 0.42, -16.5, 2.0, 0.84, 0.9, deskWoodMat);
  addChair(33.0, F2, -15.4, 0);

  // 2F Breach Room (x ∈ [29.0, 35.2], z ∈ [-12.2, -1.4]) — iconic kicked door!
  addWallDoor('f2_br_w', 29.0, F2, -6.8, 10.8, 3.6, 0.26, 'z', 1.65, 2.4, dadoWallMat, 0.4);
  addBox('f2_br_e', 35.2, F2 + 1.8, -6.8, 0.26, 3.6, 10.8, dadoWallMat, { castShadow: false });
  addBox('f2_br_s', 32.1, F2 + 1.8, -1.4, 6.2, 3.6, 0.26, dadoWallMat, { castShadow: false });
  addBox('off2_breach_door', 29.55, F2 + 1.12, -5.1, 0.14, 2.24, 1.25, deskWoodMat, { collide: false });
  addBox('off2_desk1', 32.2, F2 + 0.42, -8.8, 2.0, 0.84, 0.95, deskWoodMat);
  addBox('off2_crt1', 32.0, F2 + 1.05, -8.9, 0.5, 0.44, 0.44, darkSteelMat);
  addChair(32.2, F2, -7.8, 0);
  addBox('off2_cab1', 34.4, F2 + 0.78, -4.0, 0.65, 1.56, 1.4, oliveDoorMat);

  // 2F Med / Workshop Room (x ∈ [29.0, 35.2], z ∈ [1.4, 12.2])
  addWallDoor('f2_ws_w', 29.0, F2, 6.8, 10.8, 3.6, 0.26, 'z', 1.8, 2.4, dadoWallMat, -0.4);
  addBox('f2_ws_n', 32.1, F2 + 1.8, 1.4, 6.2, 3.6, 0.26, dadoWallMat, { castShadow: false });
  addBox('f2_ws_e', 35.2, F2 + 1.8, 6.8, 0.26, 3.6, 10.8, dadoWallMat, { castShadow: false });
  addBox('f2_ws_bench', 32.2, F2 + 0.44, 10.6, 3.4, 0.88, 0.95, deskWoodMat);
  addShelfRack('f2_ws_sh', 34.1, F2, 4.8, Math.PI / 2);
  addChair(32.2, F2, 9.6, Math.PI);

  // 2F South Manager Room (x ∈ [29.0, 41.5], z ∈ [12.2, 24.0])
  addWallDoor('f2_mg_w', 29.0, F2, 18.1, 11.8, 3.6, 0.26, 'z', 2.0, 2.45, dadoWallMat, -0.6);
  addBox('f2_mg_n', 35.2, F2 + 1.8, 12.2, 12.6, 3.6, 0.26, dadoWallMat, { castShadow: false });
  addBox('f2_mg_desk', 37.5, F2 + 0.42, 18.0, 2.2, 0.84, 1.0, deskWoodMat);
  addBox('f2_mg_crt', 37.8, F2 + 1.05, 17.9, 0.48, 0.42, 0.44, darkSteelMat);
  addChair(37.5, F2, 19.1, Math.PI);
  addBox('f2_mg_cab', 40.5, F2 + 0.8, 15.0, 0.7, 1.6, 1.6, oliveDoorMat);
  addShelfRack('f2_mg_sh', 33.2, F2, 22.9, 0);

  // --- Office 3F floor slab (Y = 10.8) with 2F→3F wide East stair shafts ---
  addBox('f3_w', 27.6, F3 - 0.14, 0, 15.2, 0.28, 48.0, officeFloorMat, { castShadow: false });
  addBox('f3_en', 38.4, F3 - 0.14, -18.0, 6.4, 0.28, 12.0, officeFloorMat, { castShadow: false });
  addBox('f3_em', 38.4, F3 - 0.14, 0, 6.4, 0.28, 10.0, officeFloorMat, { castShadow: false });
  addBox('f3_es', 38.4, F3 - 0.14, 18.0, 6.4, 0.28, 12.0, officeFloorMat, { castShadow: false });
  addStair('st_off_n23', 37.6, -5.0, -12.0, F2, F3, 3.8, concreteWallMat, 18);
  addStair('st_off_s23', 37.6, 5.0, 12.0, F2, F3, 3.8, concreteWallMat, 18);
  addRailing(35.2, -12.0, 35.2, -5.0, F3);
  addRailing(35.2, 5.0, 35.2, 12.0, F3);

  // --- 3F ROOMS (Long hallway x ∈ [20.2, 26.8] + 4 fully enclosed Tarkov rooms!) ---
  // 1) Iconic 3F Safe Room / Main Office (x ∈ [26.8, 35.2], z ∈ [-6.5, 6.5])
  addWallDoor('off3_w_safe', 26.8, F3, 0, 13.0, 3.6, 0.28, 'z', 1.9, 2.45, dadoWallMat, 3.6, redCorrMat);
  addWallDoor('off3_n_safe', 31.0, F3, -6.5, 8.4, 3.6, 0.28, 'x', 1.85, 2.45, dadoWallMat, -1.2);
  addWallDoor('off3_s_safe', 31.0, F3, 6.5, 8.4, 3.6, 0.28, 'x', 1.85, 2.45, dadoWallMat, -1.2);
  addWallDoor('off3_e_safe', 35.2, F3, 0, 13.0, 3.6, 0.28, 'z', 1.8, 2.45, dadoWallMat, 0);
  // Safe with dial
  addBox('off3_safe', 32.8, F3 + 0.58, -3.6, 0.78, 1.16, 0.68, darkSteelMat);
  const dial = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12)), chromeMat);
  dial.rotation.x = Math.PI / 2;
  dial.position.set(32.8, F3 + 0.76, -3.24);
  root.add(dial);
  addBox('off3_desk_a', 30.2, F3 + 0.42, 0.4, 2.2, 0.84, 1.0, deskWoodMat);
  addBox('off3_desk_b', 31.2, F3 + 0.42, 1.4, 0.9, 0.84, 1.6, deskWoodMat);
  addBox('off3_crt', 29.8, F3 + 1.05, 0.3, 0.5, 0.44, 0.44, darkSteelMat);
  addChair(30.2, F3, -0.55, 0);
  addBox('off3_cab_1', 34.0, F3 + 0.78, 2.2, 0.65, 1.56, 1.15, oliveDoorMat);
  addBox('off3_cab_2', 34.0, F3 + 0.78, 3.5, 0.65, 1.56, 1.15, oliveDoorMat);

  // 2) 3F East Radio / Server Room (behind Safe Room on f3_em, x ∈ [35.2, 41.5], z ∈ [-5.0, 5.0])
  addBox('off3_srv_n', 38.4, F3 + 1.8, -5.0, 6.4, 3.6, 0.28, dadoWallMat, { castShadow: false });
  addBox('off3_srv_s', 38.4, F3 + 1.8, 5.0, 6.4, 3.6, 0.28, dadoWallMat, { castShadow: false });
  addServerRack('off3_srv_1', 40.3, F3, -2.6, -Math.PI / 2);
  addServerRack('off3_srv_2', 40.3, F3, 0.0, -Math.PI / 2);
  addServerRack('off3_srv_3', 40.3, F3, 2.6, -Math.PI / 2);

  // 3) 3F North Meeting / Briefing Room (x ∈ [26.8, 35.2], z ∈ [-24.0, -6.5])
  addWallDoor('off3_mt_w', 26.8, F3, -15.25, 17.5, 3.6, 0.28, 'z', 2.0, 2.45, dadoWallMat, 0.5);
  addWallDoor('off3_mt_e', 35.2, F3, -18.0, 12.0, 3.6, 0.28, 'z', 2.2, 2.45, dadoWallMat, 1.5);
  addBox('off3_mt_table', 31.2, F3 + 0.42, -15.2, 2.0, 0.84, 5.4, deskWoodMat);
  for (const cz of [-16.8, -14.8, -12.8]) {
    addChair(29.7, F3, cz, -Math.PI / 2);
    addChair(32.7, F3, cz, Math.PI / 2);
  }
  addShelfRack('off3_mt_sh', 31.2, F3, -22.9, 0);
  addSign('БРИФИНГ', 'BRIEFING ROOM · 3F', 34.95, F3 + 2.2, -13.5, -Math.PI / 2, '#1d2621', '#e0d6b8');

  // 4) 3F South File Room & Office Window Vestibule (x ∈ [26.8, 35.2], z ∈ [6.5, 16.5])
  addWallDoor('off3_fl_w', 26.8, F3, 11.5, 10.0, 3.6, 0.28, 'z', 2.0, 2.45, dadoWallMat, 0);
  addWallDoor('off3_fl_s', 31.0, F3, 16.5, 8.4, 3.6, 0.28, 'x', 2.4, 2.5, dadoWallMat, -0.5);
  addWallDoor('off3_fl_e', 35.2, F3, 14.5, 4.0, 3.6, 0.28, 'z', 2.0, 2.45, dadoWallMat, 0);
  addBox('off3_fl_cab1', 33.9, F3 + 0.8, 9.6, 0.7, 1.6, 2.2, oliveDoorMat);
  addBox('off3_fl_desk', 28.8, F3 + 0.42, 14.2, 1.8, 0.84, 0.9, deskWoodMat);
  addChair(28.8, F3, 13.2, 0);
  addSign('ОФИСЫ · 3 ЭТ.', 'SAFE · OFFICE WINDOW', 19.72, F3 + 3.0, 0, -Math.PI / 2, '#2b241c', '#f0cf88');

  // =========================================================================
  // 13. OVERHEAD SKYBRIDGE & RAFTERS (Y = 10.8, connected straight to Office 3F!)
  // =========================================================================
  addBox('sky_ew', 4.5, F3 - 0.14, 0, 31.0, 0.28, 4.6, grateMat);
  addRailing(-11.0, -2.25, 20.0, -2.25, F3);
  addRailing(-11.0, 2.25, 20.0, 2.25, F3);

  addBox('cat_ns', -5.5, F3 - 0.14, 0, 4.0, 0.28, 40.0, grateMat);
  addRailing(-7.4, -20.0, -7.4, -2.3, F3);
  addRailing(-7.4, 2.3, -7.4, 20.0, F3);
  addRailing(-3.6, -20.0, -3.6, -2.3, F3);
  addRailing(-3.6, 2.3, -3.6, 20.0, F3);

  // Silo stair access connecting Ground → F2 → F3 Catwalk!
  addBox('silo_plat', -12.5, F2 - 0.14, 15.0, 4.6, 0.28, 4.6, grateMat);
  addStair('st_silo_1', -12.5, 22.8, 17.4, G, F2, 2.8, grateMat, 18);
  addStair('st_silo_2', -9.2, 15.0, 21.0, F2, F3, 2.6, grateMat, 18);
  addBox('silo_br_3', -7.2, F3 - 0.14, 20.8, 6.2, 0.28, 3.0, grateMat);

  // =========================================================================
  // 14. TACTICAL COVER BARRIERS, RUBBLE & EXTRACTION GATES (5 Active Extracts)
  // =========================================================================
  for (const [bx, bz, bw, bd] of [
    [-3.0, -10.5, 3.0, 0.7],
    [13.8, -1.8, 0.7, 3.2],
    [-30.0, 12.5, 3.6, 0.7],
    [12.0, 25.0, 3.4, 0.7],
    [-1.5, 13.5, 2.8, 0.7],
  ]) {
    addBox(`cov_${bx}_${bz}`, bx, G + 0.58, bz, bw, 1.16, bd, yellowHazardMat);
  }
  addPalletStack(1.0, G, -4.0, 2, 0.3);
  addPalletStack(10.0, G, 1.8, 2, -0.2);

  // Glowing green extraction doors with wheel locking bars & green flares
  const exitTex = ftex
    ? ftex.makeStencil('ВЫХОД', 'EXIT · EXTRACT [E]', '#0d2e1b', '#7dffab', '#4dff8a')
    : (() => {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 160;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#0d2e1b';
        ctx.fillRect(0, 0, 512, 160);
        ctx.fillStyle = '#7dffab';
        ctx.font = 'bold 54px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ВЫХОД · EXIT', 256, 80);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return track(t);
      })();
  const exitMat = track(
    new THREE.MeshStandardMaterial({
      map: exitTex,
      emissive: 0x3dff88,
      emissiveMap: exitTex,
      emissiveIntensity: 1.7,
      roughness: 0.32,
    }),
  );
  const flareMat = track(
    new THREE.MeshStandardMaterial({ color: 0x4dff8a, emissive: 0x30ff76, emissiveIntensity: 3.0 }),
  );

  for (const ex of FACTORY_EXTRACTS) {
    const [exX, exY, exZ] = ex.pos;
    const grp = new THREE.Group();
    grp.position.set(exX, exY, exZ);
    grp.rotation.y =
      ex.id === 'gate3' || ex.id === 'gate0' ? Math.PI / 2 : Math.PI;

    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 3.1, 0.36)), darkSteelMat);
    frame.position.set(0, 1.55, -0.34);
    grp.add(frame);
    const door = new THREE.Mesh(track(new THREE.BoxGeometry(2.75, 2.75, 0.16)), oliveDoorMat);
    door.position.set(0, 1.375, -0.18);
    grp.add(door);
    // Horizontal steel locking wheel bar across blast door
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 0.12, 0.14)), darkSteelMat);
    bar.position.set(0, 1.28, -0.06);
    grp.add(bar);
    shootableWalls.push(frame, door, bar);
    const sign = new THREE.Mesh(track(new THREE.PlaneGeometry(1.9, 0.56)), exitMat);
    sign.position.set(0, 3.35, -0.14);
    grp.add(sign);
    const flareCan = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.085, 0.24, 10)), flareMat);
    flareCan.position.set(0.75, 0.12, 0.72);
    grp.add(flareCan);
    const fl = new THREE.PointLight(0x4dff8a, 16, 13, 1.6);
    fl.position.set(0, 1.9, 1.2);
    grp.add(fl);
    flareLights.push({ light: fl, base: 16, seed: exX * 0.3 + exZ * 0.2 });

    const proxy = new THREE.Mesh(
      track(new THREE.BoxGeometry(4.2, 3.6, 3.0)),
      track(new THREE.MeshBasicMaterial({ visible: false })),
    );
    proxy.position.set(0, 1.8, 0.6);
    proxy.userData = {
      interactKind: 'extract',
      extractId: ex.id,
      extractLabel: ex.label,
      extractSublabel: ex.sublabel,
    };
    grp.add(proxy);
    interactables.push(proxy);
    root.add(grp);
  }

  // =========================================================================
  // 15. HANGING INDUSTRIAL ENAMEL LAMPS (4-part fixtures, zero bare spheres!)
  // =========================================================================
  addIndustrialLamp(-28.0, ROOF, -14.0, 6.2, 48, 0xffd08f, 1.0); // Forklifts
  addIndustrialLamp(-34.8, G + 3.9, -26.8, 0.6, 26, 0xff623b, 2.2); // Gate 3 Red Vestibule
  addIndustrialLamp(3.0, G + 3.7, -24.5, 0.45, 36, 0xc3ddf8, 3.1); // Glass Hallway
  addIndustrialLamp(5.2, G + 4.2, -12.0, 0.55, 34, 0xffe0a8, 4.4); // Pumping Station
  addIndustrialLamp(10.4, G + 4.2, -13.6, 0.48, 24, 0xffe4ad, 4.8); // Pump Operator Booth
  addIndustrialLamp(-13.0, ROOF, 2.0, 5.5, 44, 0xffc67d, 5.2); // Silos
  addIndustrialLamp(-36.9, G + 3.7, 18.6, 0.45, 24, 0xffd898, 5.6); // Gate 0 Guardhouse
  addIndustrialLamp(14.8, G + 3.8, 22.5, 0.5, 30, 0xcfe8dc, 5.8); // SE Chemical Lab
  addIndustrialLamp(31.5, G + 3.55, 6.5, 0.42, 30, 0xd8eadb, 6.1); // Showers 1F
  addIndustrialLamp(29.8, G + 3.55, -5.2, 0.42, 26, 0xffd89a, 6.3); // 1F Utility Room
  addIndustrialLamp(38.0, G + 3.55, -5.8, 0.42, 24, 0xffdfa8, 6.5); // 1F Foreman Office
  addIndustrialLamp(32.0, G + 3.55, -19.2, 0.42, 26, 0xebd7ae, 6.7); // 1F North Storage
  addIndustrialLamp(33.5, G + 3.55, 18.5, 0.42, 26, 0xdbeee2, 6.9); // 1F South First-Aid
  addIndustrialLamp(32.0, F2 + 3.55, -6.8, 0.42, 28, 0xffe1aa, 7.0); // 2F Breach Room
  addIndustrialLamp(32.0, F2 + 3.55, 6.8, 0.42, 26, 0xdcebd8, 7.2); // 2F Workshop
  addIndustrialLamp(35.2, F2 + 3.55, -18.0, 0.42, 26, 0xffdba0, 7.4); // 2F North Archive
  addIndustrialLamp(35.2, F2 + 3.55, 18.0, 0.42, 26, 0xffe0aa, 7.6); // 2F South Manager
  addIndustrialLamp(31.0, F3 + 3.55, 0.0, 0.42, 34, 0xffd894, 8.3); // Office 3F Safe
  addIndustrialLamp(31.0, F3 + 3.55, -15.2, 0.42, 30, 0xe8f0e4, 8.5); // 3F Briefing Room
  addIndustrialLamp(31.0, F3 + 3.55, 11.5, 0.42, 26, 0xffe0ad, 8.7); // 3F File Room
  addIndustrialLamp(38.2, F3 + 3.55, 0.0, 0.42, 22, 0xa8e0c2, 8.9); // 3F Server Room
  addIndustrialLamp(-23.6, 3.25, -3.0, 0.35, 22, 0xffb878, 9.0); // Camera Bunker Room
  addIndustrialLamp(-10.5, 3.25, -14.0, 0.35, 22, 0xffc97e, 9.1); // Valve Room
  addIndustrialLamp(2.8, 3.25, 19.8, 0.35, 22, 0xffd6a0, 10.2); // Cellars Storage Room
  addIndustrialLamp(14.5, 3.25, 14.5, 0.35, 22, 0xffbd75, 11.4); // Cellars
  addIndustrialLamp(-3.0, G + 4.5, 26.0, 0.6, 30, 0xe8f2de, 12.1); // Med Tent

  // Subtle ambient industrial skylight fill
  const hemi = new THREE.HemisphereLight(0x8899aa, 0x35322c, 0.36);
  root.add(hemi);

  // =========================================================================
  // 16. DYNAMIC PHYSICS PROPS (crates, cardboard boxes, drums, toolboxes)
  // =========================================================================
  const addDynBox = (
    id: string,
    label: string,
    x: number,
    yFloor: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mass: number,
    mat: THREE.Material,
    sound: 'wood' | 'metal' | 'plastic',
  ) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    root.add(mesh);
    physics.addDynamicProp({
      id,
      label,
      mesh,
      shapes: [{ kind: 'box', width: w, height: h, depth: d }],
      mass,
      sound,
      position: [x, yFloor + h * 0.5 + 0.02, z],
      contactShadowTex: grounding.roundShadowTex,
      shadowParent: root,
      shadowFloorY: yFloor,
    });
  };
  const addDynDrum = (id: string, x: number, yFloor: number, z: number, color: number) => {
    const mat = track(new THREE.MeshStandardMaterial({ color, roughness: 0.54, metalness: 0.66 }));
    const mesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.3, 0.3, 0.88, 14)), mat);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    root.add(mesh);
    physics.addDynamicProp({
      id,
      label: 'Ipari olajoshordó',
      mesh,
      shapes: [{ kind: 'cylinder', radiusTop: 0.3, radiusBottom: 0.3, height: 0.88, segments: 12 }],
      mass: 16,
      sound: 'metal',
      position: [x, yFloor + 0.46, z],
      contactShadowTex: grounding.roundShadowTex,
      shadowParent: root,
      shadowFloorY: yFloor,
    });
  };

  addDynBox('fc_1', 'Fa lőszeres láda', -25.5, G, -14.8, 0.84, 0.52, 0.58, 11, woodCrateMat, 'wood');
  addDynBox('fc_2', 'Szállítási láda', -25.0, G, -13.4, 0.72, 0.68, 0.72, 13, woodCrateMat, 'wood');
  addDynBox('fc_3', 'Kartondoboz', -34.2, G, -28.0, 0.54, 0.44, 0.48, 4, cardboardMat, 'plastic');
  addDynBox('fc_4', 'Műszaki doboz', 9.0, G, -23.5, 0.62, 0.45, 0.45, 8, oliveDoorMat, 'metal');
  addDynBox('fc_5', 'Orvosi láda', -3.6, G, 23.6, 0.68, 0.42, 0.48, 7, oliveDoorMat, 'metal');
  addDynBox('fc_6', 'Safe irattartó', 29.0, F3, 3.0, 0.52, 0.4, 0.4, 5, cardboardMat, 'plastic');
  addDynBox('fc_7', 'Alagúti szerszámosláda', -2.5, T, 5.8, 0.58, 0.36, 0.34, 9, redCorrMat, 'metal');
  addDynBox('fc_8', 'Vörös fülke láda', shackX + 1.0, F2, shackZ - 0.8, 0.6, 0.42, 0.46, 7, woodCrateMat, 'wood');
  addDynDrum('fd_1', -30.5, G, -20.5, 0x3b667c);
  addDynDrum('fd_2', -29.6, G, -20.9, 0x8a3a2f);
  addDynDrum('fd_3', -9.0, G, -3.5, 0x8a3a2f);
  addDynDrum('fd_4', -0.5, G, 6.2, 0x456343);
  addDynDrum('fd_5', 16.0, G, -0.5, 0x3b667c);
  addDynDrum('fd_6', -16.0, T, 2.0, 0x8a3a2f);
  addDynDrum('fd_7', 8.5, T, 16.0, 0x456343);

  const zoneNameAt = (pos: THREE.Vector3): string => {
    const { x, y, z } = pos;
    if (y < G - 0.6) {
      if (x < -19.5 && z < 1.0 && z > -7.0) return 'Factory · Camera Bunker vezérlő (Alagút)';
      if (x > -15.5 && x < -5.5 && z < -8.5) return 'Factory · Szelepszoba (Valve Room)';
      if (x > -3.5 && x < 9.5 && z > 14.0) return 'Factory · Cellars raktár (Alagút)';
      if (x > 9 && z > 13) return 'Factory · Cellars (Alagút)';
      return 'Factory · Föld alatti alagutak';
    }
    if (x >= 20) {
      if (y >= F3 - 0.8) {
        if (z > 18) return 'Factory · Office Window (3F)';
        if (x > 35.2 && Math.abs(z) < 5.2) return 'Factory · Szerverszoba (3F)';
        if (x > 26.8 && z < -6.5) return 'Factory · Tárgyaló (3F)';
        if (x > 26.8 && z > 6.5) return 'Factory · Irattár (3F)';
        if (x > 26.8 && Math.abs(z) <= 6.5) return 'Factory · Safe Room (3F)';
        return 'Factory · Irodai folyosó (3F)';
      }
      if (y >= F2 - 0.8) {
        if (x > 29.0 && z < -12.2) return 'Factory · Északi Archívum (2F)';
        if (x > 29.0 && z < -1.4) return 'Factory · Breach Room (2F)';
        if (x > 29.0 && z > 1.4 && z < 12.2) return 'Factory · Műhely (2F)';
        if (x > 29.0 && z >= 12.2) return 'Factory · Vezetői iroda (2F)';
        return 'Factory · Irodai folyosó (2F)';
      }
      if (x > 25.5 && z > 1 && z < 13) return 'Factory · Zuhanyzó / Öltöző (1F)';
      if (x > 25.5 && x < 34.5 && z < 1 && z > -11.5) return 'Factory · Gépészeti szoba (1F)';
      if (x >= 34.5 && z < 1 && z > -11.5) return 'Factory · Művezető iroda (1F)';
      if (x > 25.5 && z <= -14.8) return 'Factory · Északi raktár (1F)';
      if (x > 25.5 && z >= 13.0) return 'Factory · Elsősegély / Ruhatár (1F)';
      return 'Factory · Irodaépület 1F';
    }
    if (y >= F3 - 0.9) return 'Factory · Skybridge / Főhíd';
    if (y >= F2 - 0.8 && x < -20 && Math.abs(z + 1.5) < 4.5) return 'Factory · Vörös fülke (Delivery)';
    if (z <= -21.0 && x > -19) return 'Factory · Üvegfolyosó (Glass Hall)';
    if (x < -28 && z < -20) return 'Factory · Gate 3 légzsilip (Kijárat)';
    if (x < -32.2 && z > 15.5 && z < 21.8) return 'Factory · Gate 0 őrház (1F)';
    if (x < -28 && z > 18) return 'Factory · Gate 0 (Kijárat)';
    if (x > 9.6 && x < 19.6 && z > 16.5 && z < 28.5) return 'Factory · Vegyszerraktár / Labor (1F)';
    if (x < -22 && z < -4) return 'Factory · Targoncák / Red Blinker';
    if (x > 8.6 && x < 12.3 && z < -11.4 && z > -16.1) return 'Factory · Szivattyú vezérlőfülke';
    if (x > 1 && x < 12.5 && z < -7.8 && z > -16.2) return 'Factory · Szivattyúház (Pumping)';
    if (x < -7 && z > -9 && z < 11) return 'Factory · Silók';
    if (x > -10 && x < 5 && z > 20) return 'Factory · Med Tent Gate';
    return 'Factory · Főcsarnok (Цех № 16)';
  };

  const setDaylight = (
    skyColor: THREE.Color,
    windowEmissiveIntensity: number,
    spotColor: THREE.Color,
    spotIntensityScale: number,
    sunOffsetX: number,
    sunReachZ: number,
    sunDir?: THREE.Vector3,
  ) => {
    skylightGlassMat.color.copy(skyColor);
    skylightGlassMat.emissive.copy(skyColor);
    skylightGlassMat.emissiveIntensity = Math.max(0.18, windowEmissiveIntensity * 1.15);
    hemi.color.copy(skyColor).lerp(new THREE.Color(0x28303b), 0.35);
    hemi.intensity = 0.14 + Math.min(1, spotIntensityScale) * 0.44;
    // Drive all 4 skylight shafts from one coherent distant solar vector so rays stay parallel
    const dropY = ROOF - G;
    const shiftX = sunDir
      ? THREE.MathUtils.clamp((-sunDir.x / Math.max(0.28, sunDir.y)) * dropY * 0.42, -9.5, 9.5)
      : THREE.MathUtils.clamp(sunOffsetX * 1.4, -9.5, 9.5);
    const shiftZ = sunDir
      ? THREE.MathUtils.clamp((-sunDir.z / Math.max(0.28, sunDir.y)) * dropY * 0.42, -7.5, 7.5)
      : THREE.MathUtils.clamp(sunReachZ * 0.85, -7.5, 7.5);
    const tiltZ = Math.atan2(shiftX, dropY);
    const tiltX = -Math.atan2(shiftZ, dropY);
    for (const s of skylightSpots) {
      s.spot.color.copy(spotColor);
      s.spot.intensity = s.base * Math.max(0.08, spotIntensityScale);
      s.target.position.set(s.baseX + shiftX, G, s.baseZ + shiftZ);
      s.shaftMat.color.copy(spotColor);
      s.shaftMat.opacity = THREE.MathUtils.clamp(spotIntensityScale * 0.038, 0.004, 0.048);
      s.shaft.position.set(s.baseX + shiftX * 0.5, (ROOF + G) * 0.5, s.baseZ + shiftZ * 0.5);
      s.shaft.rotation.set(tiltX, 0, tiltZ);
    }
  };

  const update = (elapsed: number, _dt: number) => {
    for (const f of flareLights) {
      f.light.intensity = f.base * (0.86 + Math.sin(elapsed * 8.5 + f.seed) * 0.14);
    }
    for (const rb of redBlinkerLights) {
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(elapsed * 5.2), 2.2);
      rb.light.intensity = 8 + pulse * 36;
      rb.mat.emissiveIntensity = 0.7 + pulse * 2.8;
    }
    for (const l of lampLights) {
      const wave = Math.sin(elapsed * 5.2 + l.seed) * Math.sin(elapsed * 19.0 + l.seed * 1.7);
      const flick = wave > 0.91 ? 0.54 : 0.96 + Math.sin(elapsed * 2.4 + l.seed) * 0.04;
      l.light.intensity = l.base * flick;
      l.mat.emissiveIntensity = 2.0 * flick;
    }
  };

  return {
    root,
    shootableWalls,
    interactables,
    zoneNameAt,
    setDaylight,
    update,
    setTexturePack: (pack) => {
      ftex?.setTexturePack(pack);
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
