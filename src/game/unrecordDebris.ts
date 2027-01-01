import * as THREE from 'three';
import { createModernArchMaterial } from './modernArchMat';
import { BunkerPhysics } from './physics';
import { PropMaterialSound } from './types';

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type DebrisKind =
  | 'concrete_chunk'
  | 'brick'
  | 'wood_plank'
  | 'tin_can'
  | 'bottle'
  | 'metal_pipe'
  | 'cardboard_box'
  | 'paint_can';

interface DebrisPlacement {
  kind: DebrisKind;
  x: number;
  floorY: number;
  z: number;
  yaw?: number;
}

/**
 * Populates the Unrecord co-op map (Courtyard, Room 2 Atrium/Gallery, Room 3 Office/Corridor/Server)
 * with real cannon-es rigid-body debris that players and sprinting AI can kick, shoot, and trip over!
 * Every prop mass is <= 9.5 kg so physics.checkFootSlip triggers realistically for both players & AI.
 */
export function populateUnrecordPhysicsDebris(
  root: THREE.Group,
  physics: BunkerPhysics,
  contactShadowTex: THREE.Texture | undefined,
  track: <T extends { dispose: () => void }>(item: T) => T,
): number {
  const rng = makeRng(941994);

  const concreteMat = createModernArchMaterial('concrete_floor', track, {
    repeatX: 1,
    repeatY: 1,
    color: 0xa8a59b,
    roughness: 0.94,
    metalness: 0.03,
  });

  const brickMat = createModernArchMaterial('brick_wall', track, {
    repeatX: 1,
    repeatY: 1,
    color: 0xb06c50,
    roughness: 0.9,
    metalness: 0.04,
  });

  const woodMat = createModernArchMaterial('crate_wood', track, {
    repeatX: 1,
    repeatY: 1,
    color: 0x9b7952,
    roughness: 0.88,
    metalness: 0.02,
  });

  const rustMetalMat = createModernArchMaterial('rusted_metal', track, {
    repeatX: 1,
    repeatY: 1,
    color: 0x7d6d60,
    roughness: 0.68,
    metalness: 0.72,
  });

  const tinCanMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8d8f86,
      roughness: 0.42,
      metalness: 0.82,
      envMapIntensity: 0.8,
    }),
  );

  const paintCanMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb05334,
      roughness: 0.56,
      metalness: 0.35,
      envMapIntensity: 0.58,
    }),
  );

  const cardboardMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x866d4a,
      roughness: 0.95,
      metalness: 0.02,
      envMapIntensity: 0.32,
    }),
  );

  const bottleMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x506e46,
      roughness: 0.14,
      metalness: 0.0,
      transmission: 0.72,
      transparent: true,
      opacity: 0.82,
      ior: 1.48,
      thickness: 0.06,
      envMapIntensity: 1.25,
    }),
  );

  // Curated placements across every tactical zone (avoiding direct player spawn at (0, 1.68, 11.4))
  const G0 = 0.0;
  const G1 = 1.2;
  const TOP = 4.2;

  const placements: DebrisPlacement[] = [
    // --- Courtyard (y = 0.0) ---
    { kind: 'brick', x: -3.2, floorY: G0, z: 8.6 },
    { kind: 'concrete_chunk', x: -4.8, floorY: G0, z: 6.4 },
    { kind: 'wood_plank', x: -6.2, floorY: G0, z: 5.0 },
    { kind: 'bottle', x: -2.4, floorY: G0, z: 6.0 },
    { kind: 'paint_can', x: -7.9, floorY: G0, z: 8.8 },
    { kind: 'tin_can', x: -10.4, floorY: G0, z: 6.8 },
    { kind: 'cardboard_box', x: -11.6, floorY: G0, z: 9.6 },
    { kind: 'metal_pipe', x: -8.8, floorY: G0, z: 12.2 },
    { kind: 'concrete_chunk', x: 3.1, floorY: G0, z: 8.4 },
    { kind: 'brick', x: 5.4, floorY: G0, z: 6.2 },
    { kind: 'tin_can', x: 2.2, floorY: G0, z: 5.6 },
    { kind: 'wood_plank', x: 7.2, floorY: G0, z: 4.8 },
    { kind: 'paint_can', x: 9.2, floorY: G0, z: 7.4 },
    { kind: 'bottle', x: 4.8, floorY: G0, z: 10.2 },
    { kind: 'concrete_chunk', x: 11.2, floorY: G0, z: 6.0 },
    { kind: 'cardboard_box', x: 6.4, floorY: G0, z: 13.0 },
    { kind: 'metal_pipe', x: -2.8, floorY: G0, z: 14.2 },
    { kind: 'brick', x: 1.9, floorY: G0, z: 15.0 },

    // --- Room 2 Ground Floor: Atrium & Stairwell (y = 1.2) ---
    { kind: 'concrete_chunk', x: 0.8, floorY: G1, z: -7.8 },
    { kind: 'brick', x: 2.8, floorY: G1, z: -8.6 },
    { kind: 'wood_plank', x: -1.4, floorY: G1, z: -9.4 },
    { kind: 'bottle', x: 4.2, floorY: G1, z: -9.2 },
    { kind: 'tin_can', x: 1.6, floorY: G1, z: -10.4 },
    { kind: 'metal_pipe', x: 3.9, floorY: G1, z: -11.8 },
    { kind: 'paint_can', x: -0.9, floorY: G1, z: -11.6 },
    { kind: 'concrete_chunk', x: 2.6, floorY: G1, z: -12.6 },
    { kind: 'brick', x: -1.2, floorY: G1, z: -13.6 },
    { kind: 'cardboard_box', x: 4.6, floorY: G1, z: -13.4 },
    { kind: 'bottle', x: 1.2, floorY: G1, z: -14.8 },
    { kind: 'wood_plank', x: -0.4, floorY: G1, z: -15.4 },
    { kind: 'tin_can', x: 3.0, floorY: G1, z: -15.8 },
    { kind: 'concrete_chunk', x: 1.9, floorY: G1, z: -16.2 },
    { kind: 'paint_can', x: -2.6, floorY: G1, z: -8.2 },
    { kind: 'brick', x: -2.2, floorY: G1, z: -11.0 },

    // --- Room 2 Upper Gallery (y = 4.2) ---
    { kind: 'concrete_chunk', x: 4.3, floorY: TOP, z: -8.4 },
    { kind: 'brick', x: 5.1, floorY: TOP, z: -10.2 },
    { kind: 'tin_can', x: 4.4, floorY: TOP, z: -12.0 },
    { kind: 'bottle', x: 5.0, floorY: TOP, z: -13.6 },
    { kind: 'wood_plank', x: 4.5, floorY: TOP, z: -15.0 },
    { kind: 'metal_pipe', x: 5.2, floorY: TOP, z: -16.2 },

    // --- Room 3 Corridor (y = 4.2) ---
    { kind: 'brick', x: 4.6, floorY: TOP, z: -19.6 },
    { kind: 'concrete_chunk', x: 5.1, floorY: TOP, z: -21.8 },
    { kind: 'metal_pipe', x: 4.3, floorY: TOP, z: -23.4 },
    { kind: 'tin_can', x: 4.9, floorY: TOP, z: -25.4 },
    { kind: 'cardboard_box', x: 4.5, floorY: TOP, z: -27.2 },
    { kind: 'bottle', x: 5.2, floorY: TOP, z: -28.0 },

    // --- Room 3 Abandoned Office (y = 4.2) ---
    { kind: 'cardboard_box', x: -2.4, floorY: TOP, z: -19.8 },
    { kind: 'wood_plank', x: -0.9, floorY: TOP, z: -21.0 },
    { kind: 'bottle', x: 1.8, floorY: TOP, z: -22.8 },
    { kind: 'concrete_chunk', x: -3.2, floorY: TOP, z: -22.8 },
    { kind: 'brick', x: -1.4, floorY: TOP, z: -23.5 },
    { kind: 'paint_can', x: -4.2, floorY: TOP, z: -22.2 },

    // --- Room 3 Server Room (y = 4.2) ---
    { kind: 'metal_pipe', x: -1.8, floorY: TOP, z: -26.4 },
    { kind: 'tin_can', x: 0.9, floorY: TOP, z: -26.8 },
    { kind: 'concrete_chunk', x: -3.0, floorY: TOP, z: -27.4 },
    { kind: 'cardboard_box', x: -0.8, floorY: TOP, z: -28.2 },
    { kind: 'paint_can', x: 1.6, floorY: TOP, z: -27.6 },
  ];

  // Shared geometries for light draw/memory footprint
  const chunkGeo = track(new THREE.DodecahedronGeometry(0.14, 0));
  const brickGeo = track(new THREE.BoxGeometry(0.24, 0.085, 0.12));
  const plankGeo = track(new THREE.BoxGeometry(0.84, 0.042, 0.15));
  const tinGeo = track(new THREE.CylinderGeometry(0.056, 0.056, 0.13, 10));
  const paintGeo = track(new THREE.CylinderGeometry(0.105, 0.105, 0.22, 12));
  const pipeGeo = track(new THREE.CylinderGeometry(0.036, 0.036, 0.72, 10));
  pipeGeo.rotateZ(Math.PI * 0.5);
  const boxGeo = track(new THREE.BoxGeometry(0.42, 0.28, 0.34));
  const bottleBodyGeo = track(new THREE.CylinderGeometry(0.042, 0.044, 0.18, 10));
  const bottleNeckGeo = track(new THREE.CylinderGeometry(0.017, 0.03, 0.08, 8));

  let created = 0;

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    const yaw = p.yaw ?? rng() * Math.PI * 2;
    let mesh: THREE.Object3D;
    let label: string;
    let mass: number;
    let sound: PropMaterialSound;
    let halfH: number;
    let shapes: Parameters<BunkerPhysics['addDynamicProp']>[0]['shapes'];
    let euler: [number, number, number] = [0, yaw, 0];

    switch (p.kind) {
      case 'concrete_chunk': {
        const sx = 0.85 + rng() * 0.55;
        const sy = 0.65 + rng() * 0.38;
        const sz = 0.85 + rng() * 0.45;
        const m = new THREE.Mesh(chunkGeo, concreteMat);
        m.scale.set(sx, sy, sz);
        m.castShadow = true;
        m.receiveShadow = true;
        mesh = m;
        label = 'Betontörmelék';
        mass = 3.2 + rng() * 2.4;
        sound = 'wood'; // dull stone thud
        halfH = 0.12 * sy;
        shapes = [{ kind: 'box', width: 0.24 * sx, height: halfH * 2, depth: 0.24 * sz }];
        break;
      }
      case 'brick': {
        const m = new THREE.Mesh(brickGeo, brickMat);
        m.castShadow = true;
        m.receiveShadow = true;
        mesh = m;
        label = 'Tégla';
        mass = 2.1;
        sound = 'wood';
        halfH = 0.0425;
        shapes = [{ kind: 'box', width: 0.24, height: 0.085, depth: 0.12 }];
        break;
      }
      case 'wood_plank': {
        const m = new THREE.Mesh(plankGeo, woodMat);
        m.castShadow = true;
        m.receiveShadow = true;
        mesh = m;
        label = 'Törött deszka';
        mass = 2.4;
        sound = 'wood';
        halfH = 0.021;
        shapes = [{ kind: 'box', width: 0.84, height: 0.042, depth: 0.15 }];
        break;
      }
      case 'tin_can': {
        const m = new THREE.Mesh(tinGeo, tinCanMat);
        m.castShadow = true;
        m.receiveShadow = true;
        mesh = m;
        label = 'Bádogdoboz';
        mass = 0.45;
        sound = 'metal';
        halfH = 0.065;
        shapes = [{ kind: 'cylinder', radiusTop: 0.056, radiusBottom: 0.056, height: 0.13 }];
        if (rng() > 0.4) {
          euler = [Math.PI * 0.5, yaw, 0];
          halfH = 0.056;
        }
        break;
      }
      case 'paint_can': {
        const m = new THREE.Mesh(paintGeo, paintCanMat);
        m.castShadow = true;
        m.receiveShadow = true;
        mesh = m;
        label = 'Festékes vödör';
        mass = 1.9;
        sound = 'metal';
        halfH = 0.11;
        shapes = [{ kind: 'cylinder', radiusTop: 0.105, radiusBottom: 0.105, height: 0.22 }];
        if (rng() > 0.58) {
          euler = [Math.PI * 0.5, yaw, 0];
          halfH = 0.105;
        }
        break;
      }
      case 'metal_pipe': {
        const m = new THREE.Mesh(pipeGeo, rustMetalMat);
        m.castShadow = true;
        m.receiveShadow = true;
        mesh = m;
        label = 'Rozsdás vascső';
        mass = 3.8;
        sound = 'metal';
        halfH = 0.036;
        shapes = [{ kind: 'box', width: 0.72, height: 0.072, depth: 0.072 }];
        break;
      }
      case 'cardboard_box': {
        const m = new THREE.Mesh(boxGeo, cardboardMat);
        m.castShadow = true;
        m.receiveShadow = true;
        mesh = m;
        label = 'Kartonláda';
        mass = 1.4;
        sound = 'plastic';
        halfH = 0.14;
        shapes = [{ kind: 'box', width: 0.42, height: 0.28, depth: 0.34 }];
        break;
      }
      case 'bottle': {
        const grp = new THREE.Group();
        const body = new THREE.Mesh(bottleBodyGeo, bottleMat);
        body.position.y = -0.025;
        body.castShadow = true;
        const neck = new THREE.Mesh(bottleNeckGeo, bottleMat);
        neck.position.y = 0.1;
        grp.add(body, neck);
        mesh = grp;
        label = 'Üvegpalack';
        mass = 0.65;
        sound = 'glass';
        halfH = 0.125;
        shapes = [{ kind: 'cylinder', radiusTop: 0.042, radiusBottom: 0.044, height: 0.25 }];
        if (rng() > 0.45) {
          euler = [Math.PI * 0.5, yaw, 0];
          halfH = 0.046;
        }
        break;
      }
    }

    mesh.position.set(p.x, p.floorY + halfH + 0.015, p.z);
    mesh.rotation.set(euler[0], euler[1], euler[2]);
    root.add(mesh);

    physics.addDynamicProp({
      id: `unr_debris_${i}_${p.kind}`,
      label,
      mesh,
      shapes,
      mass,
      sound,
      position: [p.x, p.floorY + halfH + 0.015, p.z],
      euler,
      linearDamping: 0.12,
      angularDamping: 0.18,
      contactShadowTex,
      shadowParent: root,
      shadowFloorY: p.floorY,
    });
    created++;
  }

  return created;
}
