import * as THREE from 'three';
import {
  buildBunkerAtmosphere,
  BunkerAtmosphere,
  LampVolumetricSpec,
  WindowVolumetricSpec,
} from './atmosphere';
import {
  buildExteriorCourtyard,
  ExteriorCourtyardHandle,
  ExteriorWindowWellSpec,
} from './exteriorCourtyard';
import { createGroundingKit } from './grounding';
import { ITEM_DEFS } from './hideoutData';
import { buildParkourCourse, ParkourCourseHandle } from './parkourCourse';
import { BunkerPhysics, ColliderShapeSpec } from './physics';
import { buildShootingRange, ShootingRangeHandle } from './shootingRange';
import { applyWallBoxUVs, TextureLibrary } from './textures';
import { StationId, StationLevels, StashItem } from './types';

export interface StationHandle {
  id: StationId;
  root: THREE.Group;
  interactBox: THREE.Mesh;
  levelGroups: [THREE.Group, THREE.Group, THREE.Group];
  focusPoint: THREE.Vector3;
}

export interface BuiltHideout {
  root: THREE.Group;
  stations: Record<StationId, StationHandle>;
  lootShelfGroup: THREE.Group;
  interactables: THREE.Object3D[];
  shootableWalls: THREE.Object3D[];
  shootingRange: ShootingRangeHandle;
  parkourCourse: ParkourCourseHandle;
  lampLights: {
    light: THREE.PointLight;
    bulbMat: THREE.MeshStandardMaterial;
    baseIntensity: number;
    flickerSeed: number;
  }[];
  tubeFixtures: { group: THREE.Group; emissiveMat: THREE.MeshStandardMaterial }[];
  fanBlades: THREE.Object3D[];
  dustPoints: THREE.Points;
  atmosphere: BunkerAtmosphere;
  meterNeedle: THREE.Object3D;
  radioLed: THREE.MeshStandardMaterial;
  heaterGlow: THREE.MeshStandardMaterial;
  windowGlassMat: THREE.MeshStandardMaterial;
  exterior: ExteriorCourtyardHandle;
  sunLight: THREE.DirectionalLight;
  sunTarget: THREE.Object3D;
  baseSunIntensity: number;
  daylightWindows: {
    anchor: THREE.Object3D;
    bounce: THREE.PointLight;
    baseBounceIntensity: number;
    outwardNormal: THREE.Vector3;
  }[];
  giBounceLights: {
    light: THREE.PointLight;
    baseIntensity: number;
    driver: 'daylight' | 'lamp' | 'static';
    syncTodColor?: boolean;
  }[];
  applyStationLevels: (levels: StationLevels, stash: StashItem[]) => void;
  updateStashVisuals: (stash: StashItem[], stashLevel: number) => void;
  dispose: () => void;
}

function makeMat(
  params: THREE.MeshPhysicalMaterialParameters,
  tex?: { map?: THREE.Texture; bumpMap?: THREE.Texture; roughnessMap?: THREE.Texture; normalMap?: THREE.Texture },
): THREE.MeshPhysicalMaterial {
  const cfg: THREE.MeshPhysicalMaterialParameters = { ...params };
  const map = tex?.map ?? params.map;
  if (map) cfg.map = map;
  else delete cfg.map;
  const normalMap = tex?.normalMap ?? params.normalMap;
  if (normalMap) {
    cfg.normalMap = normalMap;
    cfg.normalScale = params.normalScale ?? new THREE.Vector2(1.2, 1.2);
    cfg.envMapIntensity = params.envMapIntensity ?? 0.9;
    delete cfg.bumpMap;
    delete cfg.bumpScale;
  } else {
    delete cfg.normalMap;
    delete cfg.normalScale;
    const bumpMap = tex?.bumpMap ?? params.bumpMap;
    if (bumpMap) {
      cfg.bumpMap = bumpMap;
      cfg.bumpScale = params.bumpScale ?? 0.025;
    } else {
      delete cfg.bumpMap;
    }
  }
  const roughnessMap = tex?.roughnessMap ?? params.roughnessMap;
  if (roughnessMap) cfg.roughnessMap = roughnessMap;
  else delete cfg.roughnessMap;
  return new THREE.MeshPhysicalMaterial(cfg);
}

function addContactShadow(
  parent: THREE.Object3D,
  tex: TextureLibrary,
  x: number,
  z: number,
  sx: number,
  sz: number,
  opacity = 0.45,
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(sx, sz);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    alphaMap: tex.contactShadowMap,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.008, z);
  parent.add(m);
  return m;
}

function buildCompositeAk74(darkMetalMat: THREE.Material, woodMat: THREE.Material, bakeliteMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // Stamped steel receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.068, 0.04), darkMetalMat);
  receiver.position.set(0, 0.03, 0);
  g.add(receiver);
  // Ribbed dust cover
  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.036), darkMetalMat);
  cover.position.set(-0.015, 0.072, 0);
  g.add(cover);
  // Barrel
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.44, 12), darkMetalMat);
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(0.34, 0.04, 0);
  g.add(barrel);
  // Muzzle brake
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.075, 10), darkMetalMat);
  muzzle.rotation.z = Math.PI / 2;
  muzzle.position.set(0.57, 0.04, 0);
  g.add(muzzle);
  // Gas tube
  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.23, 10), darkMetalMat);
  gasTube.rotation.z = Math.PI / 2;
  gasTube.position.set(0.24, 0.072, 0);
  g.add(gasTube);
  // Front sight tower
  const fSight = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.065, 0.016), darkMetalMat);
  fSight.position.set(0.5, 0.07, 0);
  g.add(fSight);
  // Handguard (wood / plum polymer)
  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.052, 0.042), woodMat);
  handguard.position.set(0.21, 0.048, 0);
  g.add(handguard);
  // Buttstock
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.088, 0.036), woodMat);
  stock.position.set(-0.26, 0.018, 0);
  stock.rotation.z = 0.09;
  g.add(stock);
  // Pistol grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.11, 0.03), bakeliteMat);
  grip.position.set(-0.085, -0.045, 0);
  grip.rotation.z = -0.32;
  g.add(grip);
  // Curved 5.45 magazine
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.19, 0.028), bakeliteMat);
  mag.position.set(0.08, -0.078, 0);
  mag.rotation.z = 0.22;
  g.add(mag);
  g.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return g;
}

function buildCrate(
  w: number,
  h: number,
  d: number,
  woodMat: THREE.Material,
  metalMat: THREE.Material,
  lidMat: THREE.Material = woodMat,
): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // Steel corner braces
  const stripH = 0.035;
  const topBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.012, stripH, d + 0.012), metalMat);
  topBand.position.y = h * 0.5 - 0.05;
  g.add(topBand);
  const botBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.012, stripH, d + 0.012), metalMat);
  botBand.position.y = -h * 0.5 + 0.05;
  g.add(botBand);
  // Lid bevel (clean planked wood without side stencil)
  const lid = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.04, d + 0.02), lidMat);
  lid.position.y = h * 0.5 + 0.012;
  lid.castShadow = true;
  lid.receiveShadow = true;
  g.add(lid);
  return g;
}

function buildOilDrum(colorHex: number, radius: number, height: number, tex: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const drumMat = makeMat(
    { color: colorHex, roughness: 0.48, metalness: 0.62, bumpScale: 0.018 },
    tex.galvanizedSteel,
  );
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x353735, roughness: 0.45, metalness: 0.78 });
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 18), drumMat);
  cyl.castShadow = true;
  cyl.receiveShadow = true;
  g.add(cyl);
  // Ribbed rolling hoops
  for (const ry of [-height * 0.48, -height * 0.16, height * 0.16, height * 0.48]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.008, 0.012, 8, 22), rimMat);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = ry;
    g.add(hoop);
  }
  // Bung cap on top
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 10), rimMat);
  cap.position.set(radius * 0.45, height * 0.5 + 0.012, 0);
  g.add(cap);
  return g;
}

function buildJerrycan(colorHex: number, tex: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const mat = makeMat({ color: colorHex, roughness: 0.44, metalness: 0.65, bumpScale: 0.012 }, tex.oliveSteel);
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2c29, roughness: 0.5, metalness: 0.75 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.42, 0.34), mat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // X-stamp rib hints on sides
  const rib = new THREE.Mesh(new THREE.BoxGeometry(0.202, 0.24, 0.2), mat);
  rib.position.y = -0.02;
  g.add(rib);
  // Handle bar
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.22), darkMat);
  handle.position.set(0, 0.24, -0.03);
  g.add(handle);
  // Spout
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.075, 10), darkMat);
  spout.position.set(0, 0.23, 0.11);
  spout.rotation.x = 0.25;
  g.add(spout);
  return g;
}

function buildAmmoBox(oliveMat: THREE.Material, darkMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.19, 0.17), oliveMat);
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.335, 0.03, 0.185), oliveMat);
  lid.position.y = 0.095;
  g.add(lid);
  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.025), darkMat);
  latch.position.set(0.17, 0.06, 0);
  g.add(latch);
  return g;
}

function buildToolbox(tex: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = makeMat({ color: 0x3b586e, roughness: 0.42, metalness: 0.68 }, tex.galvanizedSteel);
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x999d9e, roughness: 0.3, metalness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.24), bodyMat);
  base.castShadow = true;
  g.add(base);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.24), bodyMat);
  top.position.y = 0.135;
  g.add(top);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 10), steelMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.y = 0.19;
  g.add(handle);
  for (const lx of [-0.14, 0.14]) {
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.055, 0.02), steelMat);
    latch.position.set(lx, 0.1, 0.125);
    g.add(latch);
  }
  return g;
}

function buildShelfRack(
  width: number,
  height: number,
  depth: number,
  shelves: number,
  steelMat: THREE.Material,
  woodMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  const postW = 0.055;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(postW, height, postW), steelMat);
      post.position.set(sx * (width * 0.5 - postW * 0.5), height * 0.5, sz * (depth * 0.5 - postW * 0.5));
      post.castShadow = true;
      post.receiveShadow = true;
      g.add(post);
    }
  }
  for (let i = 0; i < shelves; i++) {
    const y = 0.14 + (i / Math.max(1, shelves - 1)) * (height - 0.34);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(width - 0.03, 0.038, depth - 0.03), woodMat);
    plank.position.y = y;
    plank.castShadow = true;
    plank.receiveShadow = true;
    g.add(plank);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.045, 0.025), steelMat);
    rail.position.set(0, y - 0.015, depth * 0.5 - 0.012);
    rail.castShadow = true;
    rail.receiveShadow = true;
    g.add(rail);
  }
  // Cross brace on back
  const brace = new THREE.Mesh(new THREE.BoxGeometry(width, 0.03, 0.02), steelMat);
  brace.position.set(0, height * 0.55, -depth * 0.5 + 0.015);
  brace.rotation.z = 0.38;
  brace.castShadow = true;
  g.add(brace);
  return g;
}

function buildInteractProxy(w: number, h: number, d: number, stationId: StationId): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({ visible: false });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.userData = { interactKind: 'station', stationId };
  return mesh;
}

function createShelfLootMesh(item: StashItem, mats: Record<string, THREE.Material>): THREE.Group {
  const def = ITEM_DEFS[item.defId];
  const g = new THREE.Group();
  switch (def.meshKind) {
    case 'rifle': {
      const ak = buildCompositeAk74(mats.gunmetal, mats.woodTrim, mats.bakelite);
      ak.scale.setScalar(0.88);
      ak.position.set(0, 0.07, 0);
      ak.rotation.y = 0.12;
      g.add(ak);
      break;
    }
    case 'pistol': {
      const slide = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.048, 0.032), mats.gunmetal);
      slide.position.y = 0.08;
      g.add(slide);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.028), mats.bakelite);
      grip.position.set(-0.075, 0.025, 0);
      grip.rotation.z = -0.22;
      g.add(grip);
      break;
    }
    case 'ammo': {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.14), mats.olive);
      m.position.y = 0.055;
      m.castShadow = true;
      g.add(m);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.022, 0.15), mats.brass);
      band.position.y = 0.075;
      g.add(band);
      break;
    }
    case 'can': {
      const cMat = new THREE.MeshStandardMaterial({ color: def.accentColor, roughness: 0.42, metalness: 0.52 });
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.125, 14), cMat);
      can.position.y = 0.062;
      can.castShadow = true;
      g.add(can);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.015, 14), mats.chrome);
      lid.position.y = 0.125;
      g.add(lid);
      break;
    }
    case 'bottle': {
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0xd8e6df,
        roughness: 0.12,
        metalness: 0.05,
        transparent: true,
        opacity: 0.65,
        clearcoat: 1,
      });
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.048, 0.22, 12), glassMat);
      b.position.y = 0.11;
      g.add(b);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.032, 0.09, 12), glassMat);
      neck.position.y = 0.255;
      g.add(neck);
      const label = new THREE.Mesh(
        new THREE.CylinderGeometry(0.049, 0.049, 0.085, 12),
        new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.8 }),
      );
      label.position.y = 0.11;
      g.add(label);
      break;
    }
    case 'medkit': {
      const mMat = new THREE.MeshStandardMaterial({ color: def.accentColor, roughness: 0.52, metalness: 0.12 });
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.12), mMat);
      box.position.y = 0.065;
      box.castShadow = true;
      g.add(box);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.072, 0.125), mats.enamelWhite);
      crossV.position.y = 0.065;
      g.add(crossV);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.025, 0.125), mats.enamelWhite);
      crossH.position.y = 0.065;
      g.add(crossH);
      break;
    }
    case 'battery': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.2), mats.rubberDark);
      body.position.y = 0.11;
      body.castShadow = true;
      g.add(body);
      for (const tx of [-0.08, 0.08]) {
        const term = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.04, 10), mats.chrome);
        term.position.set(tx, 0.235, 0.04);
        g.add(term);
      }
      break;
    }
    case 'radio': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.14), mats.olive);
      body.position.y = 0.11;
      body.castShadow = true;
      g.add(body);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.34, 8), mats.gunmetal);
      ant.position.set(0.11, 0.32, 0);
      g.add(ant);
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 12), mats.enamelWhite);
      dial.rotation.x = Math.PI / 2;
      dial.position.set(-0.05, 0.12, 0.072);
      g.add(dial);
      break;
    }
    case 'fuel': {
      const can = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.24), mats.olive);
      can.position.y = 0.15;
      can.castShadow = true;
      g.add(can);
      break;
    }
    case 'toolbox': {
      const tb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.18), mats.toolboxBlue);
      tb.position.y = 0.09;
      tb.castShadow = true;
      g.add(tb);
      break;
    }
    case 'mask': {
      const mask = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), mats.rubberGrey);
      mask.position.y = 0.095;
      g.add(mask);
      const filter = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.09, 12), mats.olive);
      filter.position.set(0, 0.05, 0.11);
      filter.rotation.x = Math.PI / 2;
      g.add(filter);
      break;
    }
    default: {
      const sMat = new THREE.MeshStandardMaterial({ color: def.accentColor, roughness: 0.48, metalness: 0.35 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.13), sMat);
      b.position.y = 0.045;
      b.castShadow = true;
      g.add(b);
      break;
    }
  }
  return g;
}

export function buildHideoutScene(tex: TextureLibrary, physics: BunkerPhysics): BuiltHideout {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Physically distinct PBR material palette:
  // Matte mineral dielectrics (low envMapIntensity) vs satin oil/varnish vs glazed ceramic vs anisotropic bare metals
  const floorMat = trackMat(makeMat({
    color: 0xdedfd9,
    roughness: 0.9,
    metalness: 0.0,
    ior: 1.5,
    specularIntensity: 0.36,
    normalScale: new THREE.Vector2(1.16, 1.16),
    envMapIntensity: 0.68,
  }, tex.concreteFloor));
  const wallMat = trackMat(makeMat({
    color: 0xeaeae6,
    roughness: 0.96, // driven by roughnessMap: satin oil-paint dado (~0.58) vs matte chalky plaster (~0.88)
    metalness: 0.0,
    ior: 1.48,
    specularIntensity: 0.48,
    clearcoat: 0.08,
    clearcoatRoughness: 0.42,
    normalScale: new THREE.Vector2(1.12, 1.12),
    envMapIntensity: 0.74,
  }, tex.bunkerWall));
  const pillarMat = trackMat(makeMat({
    color: 0xe0e0dc,
    roughness: 0.94,
    metalness: 0.0,
    ior: 1.5,
    specularIntensity: 0.28,
    normalScale: new THREE.Vector2(1.06, 1.06),
    envMapIntensity: 0.52,
  }, tex.pillarConcrete));
  const brickMat = trackMat(makeMat({
    color: 0xe6ddd2,
    roughness: 0.95,
    metalness: 0.0,
    ior: 1.48,
    specularIntensity: 0.24,
    normalScale: new THREE.Vector2(1.85, 1.85),
    envMapIntensity: 0.46,
  }, tex.brickWall));
  const ceilMat = trackMat(makeMat({
    color: 0xd8d8d2,
    roughness: 0.96,
    metalness: 0.0,
    specularIntensity: 0.22,
    normalScale: new THREE.Vector2(1.05, 1.05),
    envMapIntensity: 0.48,
  }, tex.ceilingConcrete));
  const rustSteelMat = trackMat(makeMat({
    color: 0xd6cec5,
    roughness: 0.84,
    metalness: 0.42,
    specularIntensity: 0.42,
    normalScale: new THREE.Vector2(1.6, 1.6),
    envMapIntensity: 0.82,
  }, tex.rustedMetal));
  const oliveMat = trackMat(makeMat({
    color: 0xd4dacd,
    roughness: 0.58,
    metalness: 0.36,
    clearcoat: 0.32,
    clearcoatRoughness: 0.36,
    normalScale: new THREE.Vector2(1.12, 1.12),
    envMapIntensity: 1.08,
  }, tex.oliveSteel));
  const galvMat = trackMat(makeMat({
    color: 0xd8dcde,
    roughness: 0.38,
    metalness: 0.92,
    anisotropy: 0.68,
    normalScale: new THREE.Vector2(1.05, 1.05),
    envMapIntensity: 1.48,
  }, tex.galvanizedSteel));
  const crateMat = trackMat(makeMat({
    color: 0xe6decb,
    roughness: 0.93,
    metalness: 0.0,
    specularIntensity: 0.26,
    sheen: 0.16,
    sheenRoughness: 0.88,
    normalScale: new THREE.Vector2(1.42, 1.42),
    envMapIntensity: 0.46,
  }, tex.crateWood));
  const crateLidMat = trackMat(makeMat({
    color: 0xded0b6,
    roughness: 0.93,
    metalness: 0.0,
    specularIntensity: 0.24,
    sheen: 0.14,
    sheenRoughness: 0.88,
    normalScale: new THREE.Vector2(1.32, 1.32),
    envMapIntensity: 0.44,
  }, tex.workbenchWood));
  const benchWoodMat = trackMat(makeMat({
    color: 0xe0d2bc,
    roughness: 0.68,
    metalness: 0.0,
    ior: 1.48,
    clearcoat: 0.38,
    clearcoatRoughness: 0.34,
    normalScale: new THREE.Vector2(1.3, 1.3),
    envMapIntensity: 0.94,
  }, tex.workbenchWood));
  const gunmetalMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0x26292b,
    roughness: 0.28,
    metalness: 0.92,
    anisotropy: 0.45,
    clearcoat: 0.22,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.45,
  }));
  const chromeMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0xd0d5d8,
    roughness: 0.08,
    metalness: 1.0,
    envMapIntensity: 1.9,
  }));
  const darkIronMat = trackMat(makeMat({
    color: 0x45494b,
    roughness: 0.56,
    metalness: 0.84,
    normalScale: new THREE.Vector2(1.05, 1.05),
    envMapIntensity: 1.15,
  }, tex.galvanizedSteel));
  const redValveMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0x98291f,
    roughness: 0.34,
    metalness: 0.25,
    clearcoat: 0.84,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.35,
  }));
  const bakeliteMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0x7c341d,
    roughness: 0.32,
    metalness: 0.0,
    ior: 1.62,
    clearcoat: 0.74,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.25,
  }));
  const enamelWhiteMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0xd6d2c8,
    roughness: 0.22,
    metalness: 0.04,
    ior: 1.56,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.42,
  }));
  const hazardMat = trackMat(new THREE.MeshPhysicalMaterial({
    map: tex.hazardStripeMap,
    roughness: 0.62,
    metalness: 0.1,
    clearcoat: 0.24,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.85,
  }));
  const medTileMat = trackMat(makeMat({
    color: 0xe4e8e2,
    roughness: 0.46,
    metalness: 0.0,
    ior: 1.54,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14,
    normalScale: new THREE.Vector2(1.22, 1.22),
    envMapIntensity: 1.48,
  }, tex.medTile));
  const rubberDarkMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0x1e2021,
    roughness: 0.94,
    metalness: 0.0,
    specularIntensity: 0.18,
    envMapIntensity: 0.34,
  }));
  const rubberGreyMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0x6f7169,
    roughness: 0.92,
    metalness: 0.0,
    specularIntensity: 0.2,
    envMapIntensity: 0.38,
  }));
  const brassMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0xc2974a,
    roughness: 0.24,
    metalness: 0.95,
    anisotropy: 0.4,
    envMapIntensity: 1.62,
  }));
  const toolboxBlueMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0x355874,
    roughness: 0.32,
    metalness: 0.45,
    clearcoat: 0.82,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.38,
  }));

  const lootMats: Record<string, THREE.Material> = {
    gunmetal: gunmetalMat,
    woodTrim: benchWoodMat,
    bakelite: bakeliteMat,
    olive: oliveMat,
    brass: brassMat,
    chrome: chromeMat,
    enamelWhite: enamelWhiteMat,
    rubberDark: rubberDarkMat,
    rubberGrey: rubberGreyMat,
    toolboxBlue: toolboxBlueMat,
  };

  // ================= 1. BUNKER SHELL (24m x 18m x 3.8m) =================
  const W = 24;
  const D = 18;
  const H = 3.8;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Subtle wet oil-sheen puddle reflecting windows, brick, teal walls & overhead lights
  const puddleMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x161c1d,
      roughness: 0.03,
      metalness: 0.12,
      ior: 1.333,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      iridescence: 0.32,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.85,
      transparent: true,
      alphaMap: tex.puddleAlphaMap,
      opacity: 0.74,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const puddle1 = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.7), puddleMat);
  puddle1.rotation.x = -Math.PI / 2;
  puddle1.position.set(-1.4, 0.012, 3.8);
  root.add(puddle1);

  const puddle2 = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.9), puddleMat);
  puddle2.rotation.x = -Math.PI / 2;
  puddle2.position.set(1.6, 0.012, -5.2);
  root.add(puddle2);

  // Ceiling slab
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  root.add(ceiling);

  // Solid shadow-casting roof slab directly above the cellar ceiling so the single global sun
  // DirectionalLight NEVER leaks through the roof and enters strictly through the 4 window cutouts!
  const roofBlockerMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x050506, colorWrite: false, depthWrite: false }),
  );
  const roofBlocker = new THREE.Mesh(new THREE.BoxGeometry(W + 1.0, 0.36, D + 1.0), roofBlockerMat);
  roofBlocker.position.set(0, H + 0.14, 0);
  roofBlocker.castShadow = true;
  roofBlocker.receiveShadow = false;
  root.add(roofBlocker);

  // Perimeter walls (world-space 1:1 UV density so every wall and lintel stays sharp and unstretched)
  // Segmented North wall leaving real cutouts for both cellar windows:
  //   Win #1: x ∈ [-7.325, -5.075], y ∈ [2.21, 3.29]
  //   Win #2: x ∈ [4.875, 7.125],   y ∈ [2.21, 3.29]
  const northWallSegments: THREE.Object3D[] = [];
  const addNorthSeg = (xMin: number, xMax: number, yMin: number, yMax: number) => {
    const wS = xMax - xMin;
    const hS = yMax - yMin;
    const m = new THREE.Mesh(
      applyWallBoxUVs(
        new THREE.BoxGeometry(wS, hS, 0.35),
        wS,
        hS,
        0.35,
        (yMin + yMax) * 0.5,
        3.8,
        H,
        xMin + 12,
      ),
      wallMat,
    );
    m.position.set((xMin + xMax) * 0.5, (yMin + yMax) * 0.5, -D * 0.5);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    northWallSegments.push(m);
  };
  addNorthSeg(-12, -7.325, 0, H);
  addNorthSeg(-7.325, -5.075, 0, 2.21);
  addNorthSeg(-7.325, -5.075, 3.29, H);
  addNorthSeg(-5.075, 4.875, 0, H);
  addNorthSeg(4.875, 7.125, 0, 2.21);
  addNorthSeg(4.875, 7.125, 3.29, H);
  addNorthSeg(7.125, 12, 0, H);

  // Segmented South wall leaving open doorway at x ∈ [2.5, 5.7], y ∈ [0, 2.9] into the Parkour Training Wing
  const southWallWest = new THREE.Mesh(applyWallBoxUVs(new THREE.BoxGeometry(14.5, H, 0.35), 14.5, H, 0.35, H * 0.5, 3.8, H, 1.2), wallMat);
  southWallWest.position.set(-4.75, H * 0.5, D * 0.5);
  southWallWest.castShadow = true;
  southWallWest.receiveShadow = true;
  root.add(southWallWest);

  const southWallEast = new THREE.Mesh(applyWallBoxUVs(new THREE.BoxGeometry(6.3, H, 0.35), 6.3, H, 0.35, H * 0.5, 3.8, H, 18.9), wallMat);
  southWallEast.position.set(8.85, H * 0.5, D * 0.5);
  southWallEast.castShadow = true;
  southWallEast.receiveShadow = true;
  root.add(southWallEast);

  const southWallLintel = new THREE.Mesh(applyWallBoxUVs(new THREE.BoxGeometry(3.2, 0.9, 0.35), 3.2, 0.9, 0.35, 3.35, 3.8, H, 15.7), wallMat);
  southWallLintel.position.set(4.1, 3.35, D * 0.5);
  southWallLintel.castShadow = true;
  southWallLintel.receiveShadow = true;
  root.add(southWallLintel);

  // Segmented West wall leaving real cutouts for both cellar windows:
  //   Win #3: z ∈ [-3.575, -1.425], y ∈ [2.23, 3.27]
  //   Win #4: z ∈ [0.625, 2.575],   y ∈ [2.25, 3.25]
  const westWallSegments: THREE.Object3D[] = [];
  const addWestSeg = (zMin: number, zMax: number, yMin: number, yMax: number) => {
    const dS = zMax - zMin;
    const hS = yMax - yMin;
    const m = new THREE.Mesh(
      applyWallBoxUVs(
        new THREE.BoxGeometry(0.35, hS, dS),
        0.35,
        hS,
        dS,
        (yMin + yMax) * 0.5,
        3.8,
        H,
        2.3 + (zMin + 9),
      ),
      wallMat,
    );
    m.position.set(-W * 0.5, (yMin + yMax) * 0.5, (zMin + zMax) * 0.5);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    westWallSegments.push(m);
  };
  addWestSeg(-9, -3.575, 0, H);
  addWestSeg(-3.575, -1.425, 0, 2.23);
  addWestSeg(-3.575, -1.425, 3.27, H);
  addWestSeg(-1.425, 0.625, 0, H);
  addWestSeg(0.625, 2.575, 0, 2.25);
  addWestSeg(0.625, 2.575, 3.25, H);
  addWestSeg(2.575, 9, 0, H);

  // Segmented East wall leaving open doorway at z ∈ [-7.4, -3.8], y ∈ [0, 2.8] into the Shooting Range
  const eastWallSouth = new THREE.Mesh(applyWallBoxUVs(new THREE.BoxGeometry(0.35, H, 12.8), 0.35, H, 12.8, H * 0.5, 3.8, H, 5.2), wallMat);
  eastWallSouth.position.set(W * 0.5, H * 0.5, 2.6);
  eastWallSouth.castShadow = true;
  eastWallSouth.receiveShadow = true;
  root.add(eastWallSouth);

  const eastWallNorth = new THREE.Mesh(applyWallBoxUVs(new THREE.BoxGeometry(0.35, H, 1.6), 0.35, H, 1.6, H * 0.5, 3.8, H, 0), wallMat);
  eastWallNorth.position.set(W * 0.5, H * 0.5, -8.2);
  eastWallNorth.castShadow = true;
  eastWallNorth.receiveShadow = true;
  root.add(eastWallNorth);

  const eastWallLintel = new THREE.Mesh(applyWallBoxUVs(new THREE.BoxGeometry(0.35, 1.0, 3.6), 0.35, 1.0, 3.6, 3.3, 3.8, H, 1.6), wallMat);
  eastWallLintel.position.set(W * 0.5, 3.3, -5.6);
  eastWallLintel.castShadow = true;
  eastWallLintel.receiveShadow = true;
  root.add(eastWallLintel);

  const shootableWalls: THREE.Object3D[] = [
    floor,
    ...northWallSegments,
    southWallWest,
    southWallEast,
    southWallLintel,
    ...westWallSegments,
    eastWallSouth,
    eastWallNorth,
    eastWallLintel,
  ];

  // Shared grounding kit: pure 0x000000 + linear dithered alphaMap AO decals (never glows grey-blue in shadow!)
  const grounding = createGroundingKit(disposables, tex.contactShadowMap);
  const addGrime = (cx: number, cz: number, len: number, rotY: number) =>
    grounding.addCornerGrimeRun(root, cx, cz, len, rotY, {
      floorY: 0,
      ceilH: H,
      floorH: 0.44,
      floorSpread: 0.52,
      includeCeiling: true,
    });

  // Concrete baseboard plinth around ALL 4 perimeter walls (properly split around doorways)
  // North wall (continuous)
  grounding.addBaseboard(root, 0, -D * 0.5 + 0.055, W, 0.44);
  addGrime(0, -D * 0.5 + 0.178, W - 0.35, 0);
  // South wall (split around Parkour doorway x ∈ [2.5, 5.7])
  grounding.addBaseboard(root, -4.75, D * 0.5 - 0.055, 14.5, 0.44);
  addGrime(-4.75, D * 0.5 - 0.178, 14.5, Math.PI);
  grounding.addBaseboard(root, 8.85, D * 0.5 - 0.055, 6.3, 0.44);
  addGrime(8.85, D * 0.5 - 0.178, 6.3, Math.PI);
  // West wall (continuous, trimmed inside N/S baseboards to avoid corner top-face z-fighting)
  grounding.addBaseboard(root, -W * 0.5 + 0.055, 0, 0.44, D - 0.55);
  addGrime(-W * 0.5 + 0.178, 0, D - 0.35, Math.PI / 2);
  // East wall (split around Shooting Range doorway z ∈ [-7.4, -3.8], trimmed inside N/S baseboards)
  grounding.addBaseboard(root, W * 0.5 - 0.055, -8.0625, 0.44, 1.325);
  addGrime(W * 0.5 - 0.178, -8.2, 1.6, -Math.PI / 2);
  grounding.addBaseboard(root, W * 0.5 - 0.055, 2.4625, 0.44, 12.525);
  addGrime(W * 0.5 - 0.178, 2.6, 12.8, -Math.PI / 2);

  // Ceiling concrete structural I-beams (1:1 world-space UVs — zero horizontal barcode stretching!)
  for (const bz of [-6, -3, 0, 3, 6]) {
    const beamGeo = applyWallBoxUVs(new THREE.BoxGeometry(W, 0.32, 0.34), W, 0.32, 0.34, H - 0.16, 3.8, 3.8, bz * 0.7);
    const beam = new THREE.Mesh(beamGeo, pillarMat);
    beam.position.set(0, H - 0.16, bz);
    beam.castShadow = true;
    beam.receiveShadow = true;
    root.add(beam);
  }

  // 4 reinforced concrete columns with stepped plinth bases, ceiling capitals, damp grime collars & yellow/black hazard bands
  const pillarPositions: [number, number][] = [
    [-4.1, -3.0],
    [4.1, -3.0],
    [-4.1, 3.0],
    [4.1, 3.0],
  ];
  for (let i = 0; i < pillarPositions.length; i++) {
    const [px, pz] = pillarPositions[i];
    const pGroup = new THREE.Group();
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.58, H, 0.58), pillarMat);
    col.position.y = H * 0.5;
    col.castShadow = true;
    col.receiveShadow = true;
    pGroup.add(col);
    grounding.addMonolithicPillarCollars(pGroup, 0, 0, 0.58, 0.58, 0, H, pillarMat, {
      collarHeight: 0.12,
      stepHeight: 0.055,
      baseExpand: 0.1,
      stepExpand: 0.04,
      capitalHeight: 0.12,
      skirtHeight: 0.34,
      shadowScale: 1.52 / 0.58,
      shadowOpacity: 0.72,
    });
    // Subtle worn lower hazard band (chipped Soviet paint, not oversized cartoon yellow cuff)
    const hazBand = new THREE.Mesh(new THREE.BoxGeometry(0.596, 0.28, 0.596), hazardMat);
    hazBand.position.y = 0.56;
    pGroup.add(hazBand);
    // Conduit pipe strapped to column side
    const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, H, 8), darkIronMat);
    conduit.position.set(0.32, H * 0.5, 0.16);
    conduit.castShadow = true;
    conduit.receiveShadow = true;
    pGroup.add(conduit);
    pGroup.position.set(px, 0, pz);
    root.add(pGroup);
    physics.addStaticBox(`pillar_${i}`, px, pz, 0.62, 0.62, H);
  }
  root.add(physics.debugGroup);

  // Overhead rusty heating & water pipes spanning the basement
  const pipeConfigs = [
    { z: -7.8, y: 3.35, r: 0.095, mat: rustSteelMat },
    { z: -7.45, y: 3.18, r: 0.068, mat: oliveMat },
    { z: 7.75, y: 3.32, r: 0.105, mat: rustSteelMat },
    { z: -2.75, y: 3.22, r: 0.06, mat: rustSteelMat },
  ];
  for (const pc of pipeConfigs) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(pc.r, pc.r, W - 0.5, 14), pc.mat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, pc.y, pc.z);
    pipe.castShadow = true;
    pipe.receiveShadow = true;
    root.add(pipe);
  }
  // Red valve wheels on the front pillar pipe
  for (const vx of [-5.8, 2.8, 6.2]) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 8), darkIronMat);
    stem.rotation.x = Math.PI / 2;
    stem.position.set(vx, 3.18, -7.32);
    root.add(stem);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 8, 16), redValveMat);
    wheel.position.set(vx, 3.18, -7.19);
    root.add(wheel);
  }

  // Partition brick wall framing Generator room (SW corner)
  const genWall = new THREE.Mesh(new THREE.BoxGeometry(5.8, H, 0.28), brickMat);
  genWall.position.set(-9.1, H * 0.5, 3.85);
  genWall.castShadow = true;
  genWall.receiveShadow = true;
  root.add(genWall);
  // Grounded contact shadow skirt directly under brick partition wall
  addContactShadow(root, tex, -9.1, 3.85, 6.35, 1.35, 0.62);
  physics.addStaticFromObject('wall_gen_div', genWall);

  // Medstation ceramic floor corner patch (SE corner)
  const medFloor = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 4.8), medTileMat);
  medFloor.rotation.x = -Math.PI / 2;
  medFloor.position.set(8.8, 0.016, 6.3);
  medFloor.receiveShadow = true;
  root.add(medFloor);

  // Bunker safety poster on pillar / wall
  const poster = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.92),
    trackMat(new THREE.MeshStandardMaterial({ map: tex.posterMap, roughness: 0.85 })),
  );
  poster.position.set(-3.79, 1.72, -3.0);
  poster.rotation.y = Math.PI / 2;
  root.add(poster);

  // ================= 1B. DAYLIGHT CELLAR WINDOWS, SHAFTS, RADIATORS, CARDBOARD & GRAFFITI =================
  // Lightly dusty translucent glass so the real 3D post-Soviet courtyard outside stays sharp & clear!
  const windowGlassMat = trackMat(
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
  const windowRevealMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c605c,
      roughness: 0.9,
      metalness: 0.04,
    }),
  );
  const windowSillMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x73766e,
      roughness: 0.78,
      metalness: 0.06,
    }),
  );
  const windowVolSpecs: WindowVolumetricSpec[] = [];
  const exteriorWells: ExteriorWindowWellSpec[] = [];
  const daylightWindows: BuiltHideout['daylightWindows'] = [];
  const radiatorMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd0c9ba,
      roughness: 0.36,
      metalness: 0.18,
      clearcoat: 0.72,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.25,
    }),
  );
  const cardboardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.cardboardMap,
      roughness: 0.95,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const buildCellarWindow = (
    x: number,
    y: number,
    z: number,
    rotY: number,
    w = 2.05,
    h = 1.05,
    castShadow = false,
  ) => {
    const wg = new THREE.Group();

    // Deep recessed concrete wall reveal (spans the 0.35m wall thickness + inner/outer lip)
    const revealDepth = 0.42;
    const revealZ = -0.19;
    const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.055, h + 0.08, revealDepth), windowRevealMat);
    jambL.position.set(-w * 0.5 - 0.015, 0, revealZ);
    jambL.castShadow = true;
    jambL.receiveShadow = true;
    const jambR = jambL.clone();
    jambR.position.x = w * 0.5 + 0.015;
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.055, revealDepth), windowRevealMat);
    lintel.position.set(0, h * 0.5 + 0.015, revealZ);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    // Projecting concrete window sill inside + outside
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.068, revealDepth + 0.18), windowSillMat);
    sill.position.set(0, -h * 0.5 - 0.015, revealZ + 0.02);
    sill.castShadow = true;
    sill.receiveShadow = true;
    wg.add(jambL, jambR, lintel, sill);

    // Recessed steel angle-iron casement frame + center mullion + horizontal sash bar (all cast real shadows!)
    const frameZ = -0.16;
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.075, 0.09), darkIronMat);
    frameTop.position.set(0, h * 0.5 - 0.01, frameZ);
    frameTop.castShadow = true;
    const frameBot = frameTop.clone();
    frameBot.position.y = -h * 0.5 + 0.01;
    const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.075, h + 0.02, 0.09), darkIronMat);
    frameL.position.set(-w * 0.5 + 0.01, 0, frameZ);
    frameL.castShadow = true;
    const frameR = frameL.clone();
    frameR.position.x = w * 0.5 - 0.01;
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.058, h, 0.085), darkIronMat);
    mullion.position.set(0, 0, frameZ);
    mullion.castShadow = true;
    const upperSash = new THREE.Mesh(new THREE.BoxGeometry(w, 0.036, 0.065), darkIronMat);
    upperSash.position.set(0, h * 0.18, frameZ);
    upperSash.castShadow = true;
    wg.add(frameTop, frameBot, frameL, frameR, mullion, upperSash);

    // Subtle dusty translucent glass pane showing the live 3D outdoor courtyard
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), windowGlassMat);
    pane.position.set(0, 0, frameZ - 0.01);
    pane.renderOrder = 2;
    wg.add(pane);

    // Rusted vertical security bars + horizontal crossbar mounted on the exterior side of the recess
    // castShadow = true so bars physically carve crisp shadow shafts into the real volumetric rays!
    const barZ = -0.29;
    const barCount = 7;
    for (let i = 1; i < barCount; i++) {
      const bx = -w * 0.5 + (i / barCount) * w;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, h + 0.04, 8), rustSteelMat);
      bar.position.set(bx, 0, barZ);
      bar.castShadow = true;
      wg.add(bar);
    }
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.026, 0.022), rustSteelMat);
    crossBar.position.set(0, 0.06, barZ + 0.005);
    crossBar.castShadow = true;
    wg.add(crossBar);

    // Record exterior light-well position at the wall outer face (-0.365 in local Z)
    const outPos = new THREE.Vector3(0, 0, -0.365).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    exteriorWells.push({
      x: x + outPos.x,
      z: z + outPos.z,
      rotY,
      width: w,
      sillY: y - h * 0.5,
    });

    // Record spec for sparkling dust motes in atmosphere.ts
    windowVolSpecs.push({
      position: new THREE.Vector3(x, y, z),
      rotY,
      width: w,
      height: h,
      isHero: castShadow,
    });

    // Subtle ambient skylight bounce right inside the recessed sill so even shaded windows
    // gently bleed cool sky color without looking like separate bright lamp hotspots
    const baseBounceI = 0.85;
    const winBounce = new THREE.PointLight(0xdce8f2, baseBounceI, 6.5, 2.0);
    winBounce.position.set(0, -0.25, 0.9);
    wg.add(winBounce);

    const outwardNormal = new THREE.Vector3(0, 0, -1)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY)
      .normalize();

    daylightWindows.push({
      anchor: wg,
      bounce: winBounce,
      baseBounceIntensity: baseBounceI,
      outwardNormal,
    });

    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    root.add(wg);
  };

  const buildRadiator = (x: number, y: number, z: number, rotY: number, fins = 10) => {
    const rg = new THREE.Group();
    const width = fins * 0.1;
    for (let i = 0; i < fins; i++) {
      const fx = -width * 0.5 + i * 0.1 + 0.05;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.56, 0.13), radiatorMat);
      fin.position.set(fx, 0, 0);
      fin.castShadow = true;
      fin.receiveShadow = true;
      rg.add(fin);
    }
    // Top & bottom manifold pipes
    for (const py of [-0.22, 0.22]) {
      const manifold = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.028, width + 0.34, 8),
        rustSteelMat,
      );
      manifold.rotation.z = Math.PI / 2;
      manifold.position.set(0, py, 0);
      rg.add(manifold);
    }
    rg.position.set(x, y, z);
    rg.rotation.y = rotY;
    root.add(rg);
  };

  // Upper barred daylight windows on North & West walls (hero windows cast crisp real object shadows!)
  buildCellarWindow(-6.2, 2.75, -8.81, 0, 2.25, 1.08, true);
  buildCellarWindow(6.0, 2.75, -8.81, 0, 2.25, 1.08, true);
  buildCellarWindow(-11.81, 2.75, -2.5, Math.PI / 2, 2.15, 1.04, true);
  buildCellarWindow(-11.81, 2.75, 1.6, Math.PI / 2, 1.95, 1.0, false);

  // ONE single global DirectionalLight sun covering ALL 3 Hideout rooms (Basement + Shooting Range + Parkour Wing):
  // strictly parallel sunlight rays from the exact skybox sunDir, ZERO separate fake room suns!
  // Combined bounds: x ∈ [-12, 31], z ∈ [-9, 26.8], y ∈ [0, 5.1] → center (9.5, 1.5, 8.9), half-extent ~29m
  const baseSunIntensity = 3.2;
  const sunLight = new THREE.DirectionalLight(0xfffbf4, baseSunIntensity);
  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(9.5, 1.5, 8.9);
  root.add(sunTarget);
  sunLight.target = sunTarget;
  sunLight.position.copy(sunTarget.position).addScaledVector(new THREE.Vector3(-0.32, 0.42, -0.85).normalize(), 60);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(4096, 4096);
  sunLight.shadow.camera.left = -29;
  sunLight.shadow.camera.right = 29;
  sunLight.shadow.camera.top = 29;
  sunLight.shadow.camera.bottom = -29;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 115;
  sunLight.shadow.bias = -0.00014;
  sunLight.shadow.normalBias = 0.015;
  sunLight.shadow.radius = 1.4;
  root.add(sunLight);

  // Real 3D post-Soviet outdoor courtyard & dynamic sky visible through all 4 windows
  const exterior = buildExteriorCourtyard(exteriorWells);
  root.add(exterior.root);

  // Classic Soviet cast-iron ribbed radiators mounted below windows & wall runs
  buildRadiator(-6.2, 0.55, -8.62, 0, 12);
  buildRadiator(6.0, 0.55, -8.62, 0, 12);
  buildRadiator(9.6, 0.55, -8.62, 0, 8);
  buildRadiator(-2.6, 0.55, 8.62, Math.PI, 10);

  // Fake additive floor patches removed so ALL bright pools come purely from real SpotLights & shadows!

  // Scattered flattened corrugated cardboard sheets (signature gritty foreground detail!)
  for (const [cx, cz, cw, cd, ry] of [
    [-5.2, -5.8, 1.45, 1.05, 0.28],
    [-3.7, -5.4, 1.2, 0.92, -0.15],
    [-8.2, -1.9, 1.38, 0.96, 0.42],
    [2.1, -5.4, 1.32, 0.95, 0.12],
    [-0.9, -2.2, 1.15, 0.85, -0.36],
  ] as [number, number, number, number, number][]) {
    const cb = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.014, cd), cardboardMat);
    cb.position.set(cx, 0.016, cz);
    cb.rotation.y = ry;
    cb.receiveShadow = true;
    root.add(cb);
  }

  // Distressed white stencil & red spray graffiti decals on foreground pillar & walls
  const whiteGrafMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: tex.graffitiWhiteMap,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const grafPillar = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 1.1), whiteGrafMat);
  grafPillar.position.set(-4.1, 1.65, -2.695);
  root.add(grafPillar);

  const grafNorth = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.55), whiteGrafMat);
  grafNorth.position.set(-3.4, 1.65, -8.81);
  root.add(grafNorth);

  const redGrafMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: tex.graffitiRedMap,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const redTag = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.35), redGrafMat);
  redTag.position.set(3.2, 1.48, -8.81);
  root.add(redTag);
  const redTag2 = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.18), redGrafMat);
  redTag2.position.set(-8.6, 1.42, -8.81);
  root.add(redTag2);

  // Grounded instanced concrete rubble & chipped plaster debris along walls, pillar bases, and floor edges
  const rubbleGeo = new THREE.DodecahedronGeometry(0.055, 0);
  disposables.push(rubbleGeo);
  const rubbleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7c7972, roughness: 0.94, metalness: 0.02 }),
  );
  const rubbleCount = 92;
  const rubbleInst = new THREE.InstancedMesh(rubbleGeo, rubbleMat, rubbleCount);
  rubbleInst.castShadow = true;
  rubbleInst.receiveShadow = true;
  const rDummy = new THREE.Object3D();
  const rCol = new THREE.Color();
  const rubbleClusters: [number, number, number][] = [
    [-4.1, -3.0, 1.15],
    [4.1, -3.0, 1.1],
    [-4.1, 3.0, 1.05],
    [4.1, 3.0, 1.1],
    [-8.6, -2.0, 1.7],
    [-5.2, -7.8, 1.9],
    [5.6, -7.8, 1.8],
    [2.6, -8.2, 1.4],
    [-1.2, -8.1, 1.3],
    [-10.8, -5.8, 1.6],
  ];
  let rSeed = 1337;
  const rRand = () => {
    rSeed = (rSeed * 1664525 + 1013904223) >>> 0;
    return rSeed / 4294967296;
  };
  for (let i = 0; i < rubbleCount; i++) {
    const [cx, cz, spread] = rubbleClusters[i % rubbleClusters.length];
    const ang = rRand() * Math.PI * 2;
    const dist = 0.25 + rRand() * spread;
    const sx = 0.65 + rRand() * 1.45;
    const sy = 0.28 + rRand() * 0.58;
    const sz = 0.65 + rRand() * 1.35;
    rDummy.position.set(
      THREE.MathUtils.clamp(cx + Math.cos(ang) * dist, -11.6, 11.4),
      0.018 * sy,
      THREE.MathUtils.clamp(cz + Math.sin(ang) * dist, -8.55, 8.55),
    );
    rDummy.rotation.set(rRand() * 0.6, rRand() * Math.PI * 2, rRand() * 0.6);
    rDummy.scale.set(sx, sy, sz);
    rDummy.updateMatrix();
    rubbleInst.setMatrixAt(i, rDummy.matrix);
    const shade = 0.55 + rRand() * 0.55;
    rCol.setRGB(0.56 * shade, 0.54 * shade, 0.5 * shade);
    rubbleInst.setColorAt(i, rCol);
  }
  rubbleInst.instanceMatrix.needsUpdate = true;
  if (rubbleInst.instanceColor) rubbleInst.instanceColor.needsUpdate = true;
  rubbleInst.computeBoundingSphere();
  root.add(rubbleInst);

  // ================= 2. CENTRAL REST AREA (90s Eastern-European Rug + CRT Radio) =================
  const restGroup = new THREE.Group();
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 2.5),
    trackMat(new THREE.MeshPhysicalMaterial({
      map: tex.rugMap,
      roughness: 0.96,
      metalness: 0.0,
      sheen: 0.68,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0x9a6d56),
      specularIntensity: 0.15,
      envMapIntensity: 0.35,
    })),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.018, 0.5);
  rug.receiveShadow = true;
  restGroup.add(rug);

  // Low timber side table
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.72), benchWoodMat);
  tableTop.position.set(0, 0.56, 0.35);
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  restGroup.add(tableTop);
  for (const lx of [-0.5, 0.5]) {
    for (const lz of [-0.28, 0.28]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.55, 0.055), darkIronMat);
      leg.position.set(lx, 0.275, 0.35 + lz);
      leg.castShadow = true;
      restGroup.add(leg);
      physics.addStaticFromObject(`center_table_leg_${lx}_${lz}`, leg);
    }
  }
  // Exact tabletop slab so objects sit flush on top AND roll underneath the table!
  physics.addStaticFromObject('center_table_top', tableTop);

  // Vintage 90s shortwave radio / small CRT TV on the table
  const radioBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.26), darkIronMat);
  radioBody.position.set(-0.22, 0.73, 0.32);
  radioBody.rotation.y = 0.22;
  radioBody.castShadow = true;
  restGroup.add(radioBody);
  const radioLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd98a36,
      emissive: 0xd98a36,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    }),
  );
  const radioScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.14), radioLed);
  radioScreen.position.set(-0.25, 0.74, 0.452);
  radioScreen.rotation.y = 0.22;
  restGroup.add(radioScreen);
  // Radio whip antenna
  const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.007, 0.56, 8), chromeMat);
  whip.position.set(-0.08, 1.12, 0.28);
  whip.rotation.z = -0.14;
  restGroup.add(whip);

  // Glowing electric coil space heater nearby
  const heaterFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.22), rustSteelMat);
  heaterFrame.position.set(1.3, 0.17, 0.9);
  heaterFrame.rotation.y = -0.6;
  heaterFrame.castShadow = true;
  restGroup.add(heaterFrame);
  const heaterGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff6b26,
      emissive: 0xff5a1f,
      emissiveIntensity: 2.2,
      roughness: 0.3,
    }),
  );
  const heaterCoils = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.18), heaterGlow);
  heaterCoils.position.set(1.23, 0.19, 0.8);
  heaterCoils.rotation.y = Math.PI - 0.6;
  restGroup.add(heaterCoils);
  const heaterLight = new THREE.PointLight(0xff7433, 2.4, 5.8, 2);
  heaterLight.position.set(1.1, 0.38, 0.72);
  restGroup.add(heaterLight);
  physics.addStaticBox('rest_heater', 1.3, 0.9, 0.42, 0.22, 0.34, 0.17, -0.6);
  physics.addStaticFromObject('rest_radio', radioBody);

  // Folding metal stool (exact seat & legs collision)
  const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 14), benchWoodMat);
  stoolSeat.position.set(0.32, 0.44, 1.18);
  stoolSeat.castShadow = true;
  restGroup.add(stoolSeat);
  for (let l = 0; l < 4; l++) {
    const a = (l / 4) * Math.PI * 2 + 0.4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.45, 8), darkIronMat);
    leg.position.set(0.32 + Math.cos(a) * 0.12, 0.22, 1.18 + Math.sin(a) * 0.12);
    leg.rotation.z = -Math.cos(a) * 0.15;
    leg.rotation.x = Math.sin(a) * 0.15;
    restGroup.add(leg);
  }
  physics.addStaticCylinder('rest_stool', 0.32, 0.23, 1.18, 0.18, 0.46);
  root.add(restGroup);

  // ================= 3. HANGING LAMPS & FLUORESCENT TUBES =================
  const lampPositions: [number, number, number, number][] = [
    [0, 3.05, 0.3, 0xf5ead9],
    [-8.4, 3.05, 0.0, 0xf2e8d8],
    [8.6, 3.05, -0.6, 0xf4e8d5],
    [-8.4, 3.05, 6.2, 0xf0e0c6],
    [8.6, 3.05, 6.2, 0xe3edf2],
    [0, 3.15, -6.2, 0xdfe9f0],
  ];
  const lampLights: BuiltHideout['lampLights'] = [];
  const lampVolSpecs: LampVolumetricSpec[] = [];
  const tubeFixtures: BuiltHideout['tubeFixtures'] = [];

  lampPositions.forEach(([lx, ly, lz, color], idx) => {
    const cordLen = H - ly;
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, cordLen, 6), rubberDarkMat);
    cord.position.set(lx, ly + cordLen * 0.5, lz);
    root.add(cord);

    // Classic Soviet enameled bell lampshade
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.22, 0.14, 16, 1, true),
      darkIronMat,
    );
    shade.position.set(lx, ly + 0.04, lz);
    root.add(shade);

    const bulbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      }),
    );
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), bulbMat);
    bulb.position.set(lx, ly - 0.02, lz);
    root.add(bulb);

    const baseI = idx === 0 ? 14.5 : 10.2;
    const light = new THREE.PointLight(color, baseI, 14.0, 2.0);
    light.position.set(lx, ly - 0.12, lz);
    // Single key ceiling shadow caster for performance + crisp mood
    if (idx === 0) {
      light.castShadow = true;
      light.shadow.mapSize.set(1024, 1024);
      light.shadow.bias = -0.0008;
      light.shadow.normalBias = 0.026;
    }
    root.add(light);
    lampLights.push({ light, bulbMat, baseIntensity: baseI, flickerSeed: idx * 3.7 + 1.1 });
    lampVolSpecs.push({ position: new THREE.Vector3(lx, ly - 0.02, lz), color, baseIntensity: baseI });

    // Upgradeable industrial fluorescent tube fixture hovering beside cord
    const fg = new THREE.Group();
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.075, 0.24), galvMat);
    housing.position.set(lx, ly + 0.52, lz);
    fg.add(housing);
    const emissiveMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6f2f5,
        emissive: 0xdaf0f7,
        emissiveIntensity: 2.4,
        roughness: 0.15,
      }),
    );
    for (const tz of [-0.055, 0.055]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.44, 10), emissiveMat);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(lx, ly + 0.46, lz + tz);
      fg.add(tube);
    }
    root.add(fg);
    tubeFixtures.push({ group: fg, emissiveMat });
  });

  // ================= 4. STATIONS =================
  const stations = {} as Record<StationId, StationHandle>;
  const interactables: THREE.Object3D[] = [];
  const registerStation = (handle: StationHandle) => {
    stations[handle.id] = handle;
    root.add(handle.root);
    handle.root.add(handle.interactBox);
    interactables.push(handle.interactBox);
  };

  // --- 4A. GENERATOR (SW Alcove: x = -8.8, z = 6.3) ---
  const genRoot = new THREE.Group();
  const genL1 = new THREE.Group();
  const genL2 = new THREE.Group();
  const genL3 = new THREE.Group();
  genRoot.add(genL1, genL2, genL3);

  // L1: Old pallet & small portable Soviet generator
  const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 1.0), crateMat);
  pallet.position.set(-9.2, 0.06, 6.4);
  pallet.receiveShadow = true;
  genL1.add(pallet);
  const smallFrame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.56, 0.58), rustSteelMat);
  smallFrame.position.set(-9.2, 0.4, 6.4);
  smallFrame.castShadow = true;
  genL1.add(smallFrame);
  const smallTank = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, 0.46), redValveMat);
  smallTank.position.set(-9.2, 0.76, 6.4);
  genL1.add(smallTank);
  const smallExhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.4, 12), darkIronMat);
  smallExhaust.rotation.z = Math.PI / 2;
  smallExhaust.position.set(-8.62, 0.58, 6.4);
  genL1.add(smallExhaust);
  addContactShadow(genRoot, tex, -9.2, 6.4, 2.1, 1.6, 0.55);

  // L2: Upgraded fuel drum & twin power cables
  const genDrum = buildOilDrum(0x7c2d24, 0.3, 0.88, tex);
  genDrum.position.set(-7.3, 0.44, 7.2);
  genL2.add(genDrum);
  const genCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-8.8, 0.15, 6.1),
    new THREE.Vector3(-7.6, 0.03, 5.2),
    new THREE.Vector3(-6.2, 0.03, 5.9),
    new THREE.Vector3(-5.8, 1.6, 7.4),
  ]);
  const cableMesh = new THREE.Mesh(new THREE.TubeGeometry(genCableCurve, 22, 0.025, 8, false), rubberDarkMat);
  genL2.add(cableMesh);
  const genCase = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.05, 0.92), oliveMat);
  genCase.position.set(-9.1, 0.64, 6.4);
  genCase.castShadow = true;
  genL2.add(genCase);

  // L3: AD-10 armored diesel enclosure + exhaust stack + voltage meter cabinet
  const ad10Exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.9, 12), galvMat);
  ad10Exhaust.position.set(-9.9, 2.2, 6.4);
  genL3.add(ad10Exhaust);
  const ad10Drum2 = buildOilDrum(0x36526c, 0.3, 0.88, tex);
  ad10Drum2.position.set(-6.5, 0.44, 7.2);
  genL3.add(ad10Drum2);
  const louver = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.52, 0.96), darkIronMat);
  louver.position.set(-9.1, 0.88, 6.4);
  genL3.add(louver);

  // Wall breaker box & analog voltage dial (always present)
  const breakerBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.92, 0.24), galvMat);
  breakerBox.position.set(-7.6, 1.65, 8.72);
  breakerBox.castShadow = true;
  genRoot.add(breakerBox);
  const dialFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 20),
    trackMat(new THREE.MeshBasicMaterial({ map: tex.meterDialMap })),
  );
  dialFace.position.set(-7.6, 1.82, 8.59);
  dialFace.rotation.y = Math.PI;
  genRoot.add(dialFace);
  const meterNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.12, 0.01), redValveMat);
  meterNeedle.position.set(-7.6, 1.82, 8.58);
  genRoot.add(meterNeedle);

  const genProxy = buildInteractProxy(2.8, 2.2, 2.4, 'generator');
  genProxy.position.set(-8.9, 1.1, 6.5);
  // Exact per-level generator colliders synced in applyStationLevels
  physics.addStaticFromObject('gen_l1_pallet', pallet);
  physics.addStaticFromObject('gen_l1_frame', smallFrame);
  physics.addStaticFromObject('gen_l1_tank', smallTank);
  physics.addStaticFromObject('gen_l1_exhaust', smallExhaust);
  physics.addStaticCylinder('gen_l2_drum', -7.3, 0.44, 7.2, 0.3, 0.88);
  physics.addStaticFromObject('gen_l2_case', genCase);
  physics.addStaticCylinder('gen_l3_drum2', -6.5, 0.44, 7.2, 0.3, 0.88);
  physics.addStaticFromObject('gen_l3_louver', louver);
  physics.addStaticFromObject('gen_l3_exhaust', ad10Exhaust);
  physics.addStaticFromObject('gen_breaker', breakerBox);
  registerStation({
    id: 'generator',
    root: genRoot,
    interactBox: genProxy,
    levelGroups: [genL1, genL2, genL3],
    focusPoint: new THREE.Vector3(-8.8, 1.1, 6.3),
  });

  // --- 4B. STORAGE / STASH BAY (West Wall: x = -11.0 to -9.0, z = -3.8 to +2.8) ---
  const stashRoot = new THREE.Group();
  const stashL1 = new THREE.Group();
  const stashL2 = new THREE.Group();
  const stashL3 = new THREE.Group();
  stashRoot.add(stashL1, stashL2, stashL3);

  const rack1 = buildShelfRack(2.8, 2.25, 0.78, 4, rustSteelMat, benchWoodMat);
  rack1.position.set(-11.2, 0, -1.6);
  rack1.rotation.y = Math.PI / 2;
  stashL1.add(rack1);
  const sCrate1 = buildCrate(0.88, 0.56, 0.58, crateMat, darkIronMat, crateLidMat);
  sCrate1.position.set(-10.8, 0.28, 1.2);
  stashL1.add(sCrate1);
  const sCrate2 = buildCrate(0.68, 0.44, 0.52, crateMat, darkIronMat, crateLidMat);
  sCrate2.position.set(-10.75, 0.8, 1.18);
  sCrate2.rotation.y = 0.22;
  stashL1.add(sCrate2);
  addContactShadow(stashRoot, tex, -10.8, -0.4, 2.0, 6.8, 0.48);

  const rack2 = buildShelfRack(2.8, 2.35, 0.78, 4, oliveMat, benchWoodMat);
  rack2.position.set(-11.2, 0, 1.5);
  rack2.rotation.y = Math.PI / 2;
  stashL2.add(rack2);
  const gunRackBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.85, 2.1), benchWoodMat);
  gunRackBack.position.set(-11.65, 1.25, -4.6);
  stashL2.add(gunRackBack);

  const safeBody = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.65, 0.82), rustSteelMat);
  safeBody.position.set(-11.15, 0.825, -4.6);
  safeBody.castShadow = true;
  safeBody.receiveShadow = true;
  stashL3.add(safeBody);
  const safeWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 8, 18), chromeMat);
  safeWheel.rotation.y = Math.PI / 2;
  safeWheel.position.set(-10.67, 0.96, -4.5);
  stashL3.add(safeWheel);
  const rack3 = buildShelfRack(2.4, 2.35, 0.78, 4, galvMat, benchWoodMat);
  rack3.position.set(-11.2, 0, -6.5);
  rack3.rotation.y = Math.PI / 2;
  stashL3.add(rack3);

  const lootShelfGroup = new THREE.Group();
  stashRoot.add(lootShelfGroup);

  const stashProxy = buildInteractProxy(1.8, 2.4, 6.8, 'stash');
  stashProxy.position.set(-10.9, 1.2, -0.6);
  // Exact rack & crate colliders matching each upgrade level
  physics.addStaticFromObject('stash_l1_rack', rack1);
  physics.addStaticFromObject('stash_l1_c1', sCrate1);
  physics.addStaticFromObject('stash_l1_c2', sCrate2);
  physics.addStaticFromObject('stash_l2_rack', rack2);
  physics.addStaticFromObject('stash_l2_gunback', gunRackBack);
  physics.addStaticFromObject('stash_l3_safe', safeBody);
  physics.addStaticFromObject('stash_l3_rack', rack3);
  registerStation({
    id: 'stash',
    root: stashRoot,
    interactBox: stashProxy,
    levelGroups: [stashL1, stashL2, stashL3],
    focusPoint: new THREE.Vector3(-10.6, 1.2, -0.6),
  });

  // --- 4C. WORKBENCH (East Wall: x = +10.9, z = -1.2) ---
  const wbRoot = new THREE.Group();
  const wbL1 = new THREE.Group();
  const wbL2 = new THREE.Group();
  const wbL3 = new THREE.Group();
  wbRoot.add(wbL1, wbL2, wbL3);

  // L1: Timber workbench, legs, vise, blueprint & AK-74M on cleaning mat
  const wbTop = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 3.6), benchWoodMat);
  wbTop.position.set(11.1, 0.9, -1.2);
  wbTop.castShadow = true;
  wbTop.receiveShadow = true;
  wbL1.add(wbTop);
  for (const lz of [-2.85, -1.2, 0.45]) {
    for (const lx of [10.68, 11.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.88, 0.08), darkIronMat);
      leg.position.set(lx, 0.44, lz);
      leg.castShadow = true;
      wbL1.add(leg);
      // Steel foot-plate flange + tight local contact shadow grounding each workbench leg
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.14), darkIronMat);
      foot.position.set(lx, 0.0125, lz);
      foot.receiveShadow = true;
      wbL1.add(foot);
      addContactShadow(wbL1, tex, lx, lz, 0.46, 0.46, 0.68);
    }
  }
  const vise = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.24), gunmetalMat);
  vise.position.set(10.8, 1.02, 0.12);
  wbL1.add(vise);
  const akMat = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.01, 1.28),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x262f28, roughness: 0.92 })),
  );
  akMat.position.set(11.06, 0.946, -1.2);
  wbL1.add(akMat);
  const heroAk = buildCompositeAk74(gunmetalMat, benchWoodMat, bakeliteMat);
  heroAk.rotation.y = Math.PI / 2;
  heroAk.position.set(11.06, 0.99, -1.22);
  wbL1.add(heroAk);
  const bpPoster = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 0.9),
    trackMat(new THREE.MeshStandardMaterial({ map: tex.blueprintMap, roughness: 0.72 })),
  );
  bpPoster.rotation.y = -Math.PI / 2;
  bpPoster.position.set(11.81, 1.85, -1.2);
  wbL1.add(bpPoster);
  addContactShadow(wbRoot, tex, 11.05, -1.2, 1.8, 4.4, 0.5);

  // L2: Pegboard tool wall + steel drawers + desk lamp
  const pegboard = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 1.25, 3.3),
    trackMat(new THREE.MeshStandardMaterial({ map: tex.pegboardMap, roughness: 0.8 })),
  );
  pegboard.position.set(11.78, 1.65, -1.2);
  wbL2.add(pegboard);
  const drawerCab = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.78, 0.95), toolboxBlueMat);
  drawerCab.position.set(11.1, 0.39, -2.35);
  wbL2.add(drawerCab);
  for (let i = 0; i < 4; i++) {
    const wrench = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.28 + i * 0.05, 0.045), chromeMat);
    wrench.position.set(11.73, 1.56, -0.15 - i * 0.16);
    wbL2.add(wrench);
  }

  // L3: Drill press + oscilloscope with faint green phosphor screen
  const drillBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.42), darkIronMat);
  drillBase.position.set(11.12, 0.98, -2.55);
  wbL3.add(drillBase);
  const drillCol = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.78, 12), chromeMat);
  drillCol.position.set(11.24, 1.38, -2.55);
  wbL3.add(drillCol);
  const drillHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.2), oliveMat);
  drillHead.position.set(11.12, 1.68, -2.55);
  wbL3.add(drillHead);
  const scope = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.42), galvMat);
  scope.position.set(11.14, 1.07, 0.28);
  wbL3.add(scope);
  const scopeScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.14),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x3b8f5e, emissive: 0x3bd47c, emissiveIntensity: 1.4 })),
  );
  scopeScreen.rotation.y = -Math.PI / 2;
  scopeScreen.position.set(10.955, 1.08, 0.28);
  wbL3.add(scopeScreen);

  const wbProxy = buildInteractProxy(1.8, 2.2, 4.0, 'workbench');
  wbProxy.position.set(11.0, 1.1, -1.2);
  // Exact workbench top, drawer cabinet, vise & upgrade tools
  physics.addStaticFromObject('wb_l1_top', wbTop);
  physics.addStaticFromObject('wb_l1_vise', vise);
  physics.addStaticBox('wb_l1_legs_l', 11.1, -2.85, 0.9, 0.08, 0.88, 0.44);
  physics.addStaticBox('wb_l1_legs_m', 11.1, -1.2, 0.9, 0.08, 0.88, 0.44);
  physics.addStaticBox('wb_l1_legs_r', 11.1, 0.45, 0.9, 0.08, 0.88, 0.44);
  physics.addStaticFromObject('wb_l2_drawer', drawerCab);
  physics.addStaticFromObject('wb_l3_drill', drillBase);
  physics.addStaticFromObject('wb_l3_scope', scope);
  registerStation({
    id: 'workbench',
    root: wbRoot,
    interactBox: wbProxy,
    levelGroups: [wbL1, wbL2, wbL3],
    focusPoint: new THREE.Vector3(10.8, 1.1, -1.2),
  });

  // --- 4D. MEDSTATION (SE Corner: x = 8.8, z = 6.2) ---
  const medRoot = new THREE.Group();
  const medL1 = new THREE.Group();
  const medL2 = new THREE.Group();
  const medL3 = new THREE.Group();
  medRoot.add(medL1, medL2, medL3);

  // L1: Soviet tubular steel cot + olive blanket + pillow + red cross kit
  const cotFrame = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.08, 0.96), darkIronMat);
  cotFrame.position.set(9.8, 0.48, 7.6);
  cotFrame.castShadow = true;
  medL1.add(cotFrame);
  for (const lx of [8.85, 10.75]) {
    const endRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.88, 0.96), darkIronMat);
    endRail.position.set(lx, 0.44, 7.6);
    medL1.add(endRail);
  }
  const mattress = new THREE.Mesh(
    new THREE.BoxGeometry(1.94, 0.14, 0.88),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x4c5947, roughness: 0.92 })),
  );
  mattress.position.set(9.8, 0.58, 7.6);
  mattress.castShadow = true;
  medL1.add(mattress);
  const pillow = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.12, 0.56),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xc2bcb0, roughness: 0.95 })),
  );
  pillow.position.set(10.52, 0.68, 7.6);
  medL1.add(pillow);
  const medBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.24, 0.28),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xa83832, roughness: 0.48 })),
  );
  medBox.position.set(7.6, 0.12, 7.8);
  medL1.add(medBox);
  addContactShadow(medRoot, tex, 9.8, 7.6, 2.5, 1.5, 0.48);

  // L2: Enamel Soviet medical cabinet + IV drip stand
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.82, 0.5), enamelWhiteMat);
  cab.position.set(7.65, 0.91, 8.45);
  cab.castShadow = true;
  medL2.add(cab);
  const ivPole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.9, 10), chromeMat);
  ivPole.position.set(8.65, 0.95, 6.75);
  medL2.add(ivPole);
  const ivBag = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.22, 0.06),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xd0e8ea, roughness: 0.2, transparent: true, opacity: 0.78 })),
  );
  ivBag.position.set(8.65, 1.72, 6.66);
  medL2.add(ivBag);

  // L3: Stainless surgical cart & overhead exam lamp
  const cartTop = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.04, 0.48), chromeMat);
  cartTop.position.set(9.4, 0.86, 5.8);
  medL3.add(cartTop);
  const cartBot = cartTop.clone();
  cartBot.position.y = 0.28;
  medL3.add(cartBot);
  for (const cx of [-0.34, 0.34]) {
    for (const cz of [-0.21, 0.21]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.86, 8), chromeMat);
      leg.position.set(9.4 + cx, 0.43, 5.8 + cz);
      medL3.add(leg);
    }
  }
  const examLampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 10), enamelWhiteMat);
  examLampArm.position.set(10.0, 2.9, 7.2);
  medL3.add(examLampArm);
  const examLampHead = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.1, 18), enamelWhiteMat);
  examLampHead.position.set(9.9, 2.22, 7.2);
  examLampHead.rotation.x = 0.25;
  medL3.add(examLampHead);

  const medProxy = buildInteractProxy(3.6, 2.2, 3.0, 'medstation');
  medProxy.position.set(9.1, 1.1, 7.2);
  physics.addStaticFromObject('med_l1_cot', mattress);
  physics.addStaticFromObject('med_l1_box', medBox);
  physics.addStaticFromObject('med_l2_cab', cab);
  physics.addStaticCylinder('med_l2_iv', 8.65, 0.95, 6.75, 0.06, 1.9);
  physics.addStaticFromObject('med_l3_cart_top', cartTop);
  physics.addStaticBox('med_l3_cart_body', 9.4, 5.8, 0.75, 0.48, 0.86, 0.43);
  registerStation({
    id: 'medstation',
    root: medRoot,
    interactBox: medProxy,
    levelGroups: [medL1, medL2, medL3],
    focusPoint: new THREE.Vector3(9.2, 1.0, 7.0),
  });

  // --- 4E. VENTILATION & LIGHTING (South Wall: x = 0, z = 8.4) ---
  const ventRoot = new THREE.Group();
  const ventL1 = new THREE.Group();
  const ventL2 = new THREE.Group();
  const ventL3 = new THREE.Group();
  ventRoot.add(ventL1, ventL2, ventL3);
  const fanBlades: THREE.Object3D[] = [];

  // Wall vent frame
  const ventFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.5, 0.22), rustSteelMat);
  ventFrame.position.set(0, 2.35, 8.76);
  ventL1.add(ventFrame);
  const ventHole = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 1.14), darkIronMat);
  ventHole.rotation.y = Math.PI;
  ventHole.position.set(0, 2.35, 8.64);
  ventL1.add(ventHole);

  const fanHub = new THREE.Group();
  fanHub.position.set(0, 2.35, 8.6);
  for (let b = 0; b < 5; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.025), galvMat);
    const ang = (b / 5) * Math.PI * 2;
    blade.position.set(Math.sin(ang) * 0.28, Math.cos(ang) * 0.28, 0);
    blade.rotation.z = -ang + 0.12;
    blade.rotation.y = 0.25;
    fanHub.add(blade);
  }
  ventL1.add(fanHub);
  fanBlades.push(fanHub);

  // L2: Galvanized overhead HVAC duct run
  const duct = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.46, 10.5), galvMat);
  duct.position.set(0, 3.45, 3.4);
  duct.castShadow = true;
  ventL2.add(duct);

  // L3: Dehumidifier & HEPA filter box on floor beneath vent
  const dehum = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.86, 0.56), galvMat);
  dehum.position.set(0, 0.43, 8.35);
  dehum.castShadow = true;
  ventL3.add(dehum);
  const ductSide = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.42, 0.64), galvMat);
  ductSide.position.set(0, 3.48, -1.6);
  ventL3.add(ductSide);

  const ventProxy = buildInteractProxy(2.8, 2.6, 1.8, 'ventilation');
  ventProxy.position.set(0, 1.4, 8.2);
  physics.addStaticFromObject('vent_l3_dehum', dehum);
  registerStation({
    id: 'ventilation',
    root: ventRoot,
    interactBox: ventProxy,
    levelGroups: [ventL1, ventL2, ventL3],
    focusPoint: new THREE.Vector3(0, 1.6, 8.0),
  });

  // --- 4F. SECURITY BLAST DOOR / RAID EXIT (North Wall: x = 0, z = -8.7) ---
  const secRoot = new THREE.Group();
  const secL1 = new THREE.Group();
  const secL2 = new THREE.Group();
  const secL3 = new THREE.Group();
  secRoot.add(secL1, secL2, secL3);

  // Heavy concrete door frame
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.65, 2.85, 0.48), darkIronMat);
  doorFrame.position.set(0, 1.425, -8.76);
  secL1.add(doorFrame);
  // Steel door leaf
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.98, 2.48, 0.14), rustSteelMat);
  doorLeaf.position.set(0, 1.28, -8.58);
  doorLeaf.castShadow = true;
  doorLeaf.receiveShadow = true;
  secL1.add(doorLeaf);
  // Illuminated Soviet exit sign above door
  const exitSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.exitSignMap,
      emissiveMap: tex.exitSignMap,
      emissive: 0x62b87b,
      emissiveIntensity: 1.2,
      roughness: 0.4,
    }),
  );
  const exitSign = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.36, 0.08), exitSignMat);
  exitSign.position.set(0, 3.04, -8.7);
  secL1.add(exitSign);
  // Steel lever handle
  const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.12), chromeMat);
  doorHandle.position.set(0.68, 1.15, -8.46);
  secL1.add(doorHandle);
  // Cold exterior slit light peeking under door
  const underDoor = new THREE.Mesh(
    new THREE.PlaneGeometry(1.92, 0.06),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x8bb6d4 })),
  );
  underDoor.position.set(0, 0.04, -8.49);
  secL1.add(underDoor);

  // L2: Heavy crossbar reinforcement bolts + yellow hazard strip
  const bar1 = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.12, 0.09), galvMat);
  bar1.position.set(0, 1.72, -8.48);
  secL2.add(bar1);
  const bar2 = bar1.clone();
  bar2.position.y = 0.72;
  secL2.add(bar2);
  const doorHaz = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 0.04), hazardMat);
  doorHaz.position.set(0, 0.2, -8.46);
  secL2.add(doorHaz);

  // L3: Vault locking wheel & red beacon lamp
  const lockWheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 10, 24), redValveMat);
  lockWheel.position.set(0.05, 1.24, -8.42);
  secL3.add(lockWheel);
  for (let s = 0; s < 3; s++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.03, 0.03), redValveMat);
    spoke.position.set(0.05, 1.24, -8.42);
    spoke.rotation.z = (s * Math.PI) / 3;
    secL3.add(spoke);
  }

  const secProxy = buildInteractProxy(2.6, 2.7, 1.4, 'security');
  secProxy.position.set(0, 1.35, -8.3);
  registerStation({
    id: 'security',
    root: secRoot,
    interactBox: secProxy,
    levelGroups: [secL1, secL2, secL3],
    focusPoint: new THREE.Vector3(0, 1.4, -8.2),
  });

  // --- 4G. SHOOTING RANGE GALLERY (East Extension: x = 12..31, z = -8.65..-3.05) ---
  const shootingRange = buildShootingRange(tex, physics, {
    floorMat,
    wallMat,
    ceilMat,
    rustSteelMat,
    oliveMat,
    galvMat,
    crateMat,
    benchWoodMat,
    gunmetalMat,
    chromeMat,
    darkIronMat,
    redValveMat,
    bakeliteMat,
    hazardMat,
    rubberDarkMat,
  }, grounding);
  root.add(shootingRange.root);
  shootableWalls.push(...shootingRange.shootables);
  interactables.push(...shootingRange.interactables);

  const rangeProxy = buildInteractProxy(1.4, 1.8, 1.4, 'range');
  rangeProxy.position.set(13.8, 1.3, -4.15);
  shootingRange.root.add(rangeProxy);
  interactables.push(rangeProxy);
  stations.range = {
    id: 'range',
    root: shootingRange.root,
    interactBox: rangeProxy,
    levelGroups: shootingRange.levelGroups,
    focusPoint: shootingRange.focusPoint,
  };

  // --- 4H. DEDICATED PARKOUR TRAINING WING (South Concrete Extension: x = -1.6..10.6, z = 9.0..26.8) ---
  const parkourCourse = buildParkourCourse(tex, physics, {
    floorMat,
    wallMat,
    ceilMat,
    rustSteelMat,
    oliveMat,
    galvMat,
    crateMat,
    benchWoodMat,
    darkIronMat,
    hazardMat,
    rubberDarkMat,
    redValveMat,
  }, grounding);
  root.add(parkourCourse.root);
  shootableWalls.push(...parkourCourse.shootables);

  // Real volumetric light shafts, god-rays, lamp haze cones, ground fog & GPU-lit dynamic dust
  const atmosphere = buildBunkerAtmosphere(windowVolSpecs, lampVolSpecs);
  root.add(atmosphere.root);
  const dustPoints = atmosphere.dustPoints;

  // ================= 6. INTERACTIVE RIGID-BODY PHYSICS PROPS (EXACT 3D SHAPES) =================
  const spawnProp = (
    id: string,
    label: string,
    mesh: THREE.Object3D,
    position: [number, number, number],
    shapes: ColliderShapeSpec[],
    mass: number,
    sound: 'metal' | 'wood' | 'glass' | 'rubber' | 'plastic',
    euler?: [number, number, number],
  ) => {
    root.add(mesh);
    physics.addDynamicProp({
      id,
      label,
      mesh,
      shapes,
      mass,
      sound,
      position,
      euler,
      contactShadowTex: tex.contactShadowMap,
      shadowParent: root,
    });
  };

  // Wooden military crates (exact Box matching body + lid height)
  spawnProp(
    'prop_crate_1',
    'Fa lőszeres láda',
    buildCrate(0.76, 0.44, 0.52, crateMat, darkIronMat, crateLidMat),
    [-2.4, 0.22, -4.6],
    [{ kind: 'box', width: 0.78, height: 0.472, depth: 0.54, offset: [0, 0.016, 0] }],
    6.5,
    'wood',
  );
  spawnProp(
    'prop_crate_2',
    'Katonai szállítóláda',
    buildCrate(0.64, 0.4, 0.46, crateMat, darkIronMat, crateLidMat),
    [-2.35, 0.67, -4.6],
    [{ kind: 'box', width: 0.66, height: 0.432, depth: 0.48, offset: [0, 0.016, 0] }],
    5.0,
    'wood',
  );
  spawnProp(
    'prop_crate_3',
    'Kis fa láda',
    buildCrate(0.54, 0.34, 0.4, crateMat, darkIronMat, crateLidMat),
    [3.1, 0.17, -4.8],
    [{ kind: 'box', width: 0.56, height: 0.372, depth: 0.42, offset: [0, 0.016, 0] }],
    3.8,
    'wood',
  );
  spawnProp(
    'prop_crate_4',
    'Csomag láda',
    buildCrate(0.58, 0.36, 0.44, crateMat, darkIronMat, crateLidMat),
    [-2.6, 0.18, 2.4],
    [{ kind: 'box', width: 0.6, height: 0.392, depth: 0.46, offset: [0, 0.016, 0] }],
    4.4,
    'wood',
  );

  // Steel oil drums (exact Cylinder — rolls naturally when tipped over!)
  const drumShapes: ColliderShapeSpec[] = [
    { kind: 'cylinder', radiusTop: 0.3, radiusBottom: 0.3, height: 0.88, segments: 18 },
  ];
  spawnProp('prop_drum_1', 'Acél olajoshordó', buildOilDrum(0x3a523b, 0.29, 0.88, tex), [-5.6, 0.44, -6.6], drumShapes, 16.0, 'metal');
  spawnProp('prop_drum_2', 'Rozsdás üzemanyaghordó', buildOilDrum(0x7c3b29, 0.29, 0.88, tex), [-6.28, 0.44, -6.35], drumShapes, 15.0, 'metal');
  spawnProp('prop_drum_3', 'Kék vegyszeres hordó', buildOilDrum(0x344e6a, 0.29, 0.88, tex), [5.6, 0.44, -6.2], drumShapes, 14.0, 'metal');

  // Compound Jerrycans (body + handle/spout top)
  const jerryShapes: ColliderShapeSpec[] = [
    { kind: 'box', width: 0.2, height: 0.42, depth: 0.34, offset: [0, 0, 0] },
    { kind: 'box', width: 0.09, height: 0.07, depth: 0.28, offset: [0, 0.24, 0.01] },
  ];
  spawnProp('prop_jerry_1', 'Benzines kanna (10L)', buildJerrycan(0x4f5e42, tex), [-4.9, 0.21, 5.4], jerryShapes, 4.4, 'metal');
  spawnProp('prop_jerry_2', 'Tartalék kanna', buildJerrycan(0x8c3024, tex), [-4.45, 0.21, 5.65], jerryShapes, 4.0, 'metal');

  // Steel ammo boxes (exact Box)
  const ammoShapes: ColliderShapeSpec[] = [
    { kind: 'box', width: 0.335, height: 0.205, depth: 0.185, offset: [0, 0.008, 0] },
  ];
  spawnProp('prop_ammo_1', '5.45 lőszeres doboz', buildAmmoBox(oliveMat, darkIronMat), [2.8, 0.105, 3.6], ammoShapes, 2.9, 'metal');
  spawnProp('prop_ammo_2', 'Lőszeres bádogdoboz', buildAmmoBox(oliveMat, darkIronMat), [3.15, 0.105, 3.85], ammoShapes, 2.9, 'metal');

  // Metal toolbox (exact Box matching body + lid + handle)
  const tbShapes: ColliderShapeSpec[] = [
    { kind: 'box', width: 0.46, height: 0.275, depth: 0.24, offset: [0, 0.028, 0] },
  ];
  spawnProp('prop_toolbox_1', 'Szerszámosláda', buildToolbox(tex), [6.2, 0.115, 1.4], tbShapes, 3.8, 'metal');

  // Lada tire (exact flat-lying cylinder rotated to match torus mesh orientation)
  const tireMesh = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.11, 14, 28), rubberDarkMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  spawnProp(
    'prop_tire_1',
    'Lada gumiabroncs',
    tireMesh,
    [5.1, 0.11, 4.3],
    [{ kind: 'cylinder', radiusTop: 0.39, radiusBottom: 0.39, height: 0.22, segments: 20, euler: [Math.PI / 2, 0, 0] }],
    6.4,
    'rubber',
    [Math.PI / 2, 0, 0],
  );

  // Vodka glass bottle centered at CoM so compound cylinder matches visual 1:1 on the central table!
  const vodkaRaw = createShelfLootMesh(
    { uid: 'tbl-v', defId: 'vodka', x: 0, y: 0, rotated: false, quantity: 1 },
    lootMats,
  );
  // Shift geometry down by 0.15 so origin sits near true center of mass
  vodkaRaw.children.forEach((ch) => {
    ch.position.y -= 0.15;
  });
  const vodkaShapes: ColliderShapeSpec[] = [
    { kind: 'cylinder', radiusTop: 0.048, radiusBottom: 0.048, height: 0.22, segments: 12, offset: [0, -0.04, 0] },
    { kind: 'cylinder', radiusTop: 0.022, radiusBottom: 0.032, height: 0.09, segments: 12, offset: [0, 0.105, 0] },
  ];
  spawnProp('prop_bottle_1', 'Vodkás üveg', vodkaRaw, [0.28, 0.742, 0.28], vodkaShapes, 0.95, 'glass');

  // ================= 7. DYNAMIC STATE APPLICATION =================
  const updateStashVisuals = (stash: StashItem[], stashLevel: number) => {
    while (lootShelfGroup.children.length > 0) {
      lootShelfGroup.remove(lootShelfGroup.children[0]);
    }
    const maxSlots = stashLevel === 1 ? 10 : stashLevel === 2 ? 18 : 26;
    const shelfYs = [0.22, 0.84, 1.46, 2.02];
    const itemsToShow = stash.slice(0, maxSlots);
    itemsToShow.forEach((it, idx) => {
      const rackIdx = idx < 10 ? 0 : idx < 18 ? 1 : 2;
      const localIdx = rackIdx === 0 ? idx : rackIdx === 1 ? idx - 10 : idx - 18;
      const shelfIdx = localIdx % shelfYs.length;
      const along = Math.floor(localIdx / shelfYs.length);
      const baseZ = rackIdx === 0 ? -1.6 : rackIdx === 1 ? 1.5 : -6.5;
      const zOffset = -0.92 + (along % 3) * 0.82;
      const m = createShelfLootMesh(it, lootMats);
      m.position.set(-11.15, shelfYs[shelfIdx], baseZ + zOffset);
      m.rotation.y = Math.PI / 2 + ((idx * 17) % 10 - 5) * 0.03;
      lootShelfGroup.add(m);
    });
  };

  const applyStationLevels = (levels: StationLevels, stash: StashItem[]) => {
    (Object.keys(stations) as StationId[]).forEach((id) => {
      const lvl = levels[id] ?? 1;
      const st = stations[id];
      st.levelGroups[0].visible = true;
      st.levelGroups[1].visible = lvl >= 2;
      st.levelGroups[2].visible = lvl >= 3;
    });

    // Activate / deactivate exact static colliders matching station upgrade levels
    physics.setStaticActiveByPrefix('gen_l2_', levels.generator >= 2);
    physics.setStaticActiveByPrefix('gen_l3_', levels.generator >= 3);
    physics.setStaticActiveByPrefix('stash_l2_', levels.stash >= 2);
    physics.setStaticActiveByPrefix('stash_l3_', levels.stash >= 3);
    physics.setStaticActiveByPrefix('wb_l2_', levels.workbench >= 2);
    physics.setStaticActiveByPrefix('wb_l3_', levels.workbench >= 3);
    physics.setStaticActiveByPrefix('med_l2_', levels.medstation >= 2);
    physics.setStaticActiveByPrefix('med_l3_', levels.medstation >= 3);
    physics.setStaticActiveByPrefix('vent_l3_', levels.ventilation >= 3);

    // Fluorescent tube visibility scales with Ventilation / Generator
    const showTubes = levels.ventilation >= 2 || levels.generator >= 3;
    tubeFixtures.forEach((f) => {
      f.group.visible = showTubes;
      f.emissiveMat.emissiveIntensity = levels.generator >= 3 ? 2.6 : 1.5;
    });

    // Dust & volumetric haze opacity dynamically scale with ventilation in atmosphere.update()

    updateStashVisuals(stash, levels.stash);
  };

  // ================= 7. MULTI-SURFACE COLORED GLOBAL ILLUMINATION BOUNCE RIG =================
  // Simulates indirect radiosity color bleeding from real bunker surfaces (no flat ambient wash!)
  const giBounceLights: BuiltHideout['giBounceLights'] = [];
  const addGiBounce = (
    x: number,
    y: number,
    z: number,
    color: number,
    intensity: number,
    distance: number,
    driver: 'daylight' | 'lamp' | 'static',
    syncTodColor = false,
  ) => {
    const l = new THREE.PointLight(color, intensity, distance, 2.0);
    l.position.set(x, y, z);
    root.add(l);
    giBounceLights.push({ light: l, baseIntensity: intensity, driver, syncTodColor });
  };
  // Terracotta red brick partition wall bleeding warm color onto floor, crates & nearby plaster
  addGiBounce(-7.8, 1.35, 2.75, 0xd45834, 4.4, 8.2, 'daylight');
  addGiBounce(-9.2, 1.35, 4.95, 0xd05330, 3.6, 7.2, 'lamp');
  // Soviet teal oil-paint dado bouncing cool cyan-teal light onto concrete floor & white radiators
  addGiBounce(-5.2, 0.95, -7.85, 0x3fa098, 3.4, 7.8, 'daylight');
  addGiBounce(4.6, 0.95, -7.85, 0x3fa098, 3.4, 7.8, 'daylight');
  addGiBounce(-10.8, 0.95, -2.5, 0x3c968f, 2.8, 6.8, 'daylight');
  addGiBounce(10.8, 0.95, 1.6, 0x3c968f, 2.8, 6.8, 'daylight');
  // Glazed green-white ceramic medical tiles bouncing cool sage-mint upward onto lower walls & cart
  addGiBounce(8.8, 0.85, 6.2, 0x9bd6bb, 3.8, 8.0, 'lamp');
  // Illuminated green Soviet exit sign spilling soft emerald light onto door lintel & frame
  addGiBounce(0, 2.95, -8.1, 0x4fd47a, 2.6, 5.2, 'lamp');
  // Cold sky slit under steel security door spilling icy blue bounce across floor threshold
  addGiBounce(0, 0.28, -7.8, 0x72b0e0, 2.1, 4.6, 'static');
  // Sunlit concrete floor -> ceiling beam indirect up-bounce (dynamically tracks Time of Day!)
  addGiBounce(-5.0, 1.65, -4.6, 0xdce8f2, 5.2, 11.5, 'daylight', true);
  addGiBounce(4.8, 1.65, -4.6, 0xdce8f2, 5.2, 11.5, 'daylight', true);

  return {
    root,
    stations,
    lootShelfGroup,
    interactables,
    shootableWalls,
    shootingRange,
    parkourCourse,
    lampLights,
    tubeFixtures,
    fanBlades,
    dustPoints,
    atmosphere,
    meterNeedle,
    radioLed,
    heaterGlow,
    windowGlassMat,
    exterior,
    sunLight,
    sunTarget,
    baseSunIntensity,
    daylightWindows,
    giBounceLights,
    applyStationLevels,
    updateStashVisuals,
    dispose() {
      exterior.dispose();
      parkourCourse.dispose();
      shootingRange.dispose();
      atmosphere.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
