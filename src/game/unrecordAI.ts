import * as THREE from 'three';
import { BunkerPhysics, DynamicProp, GROUP_DEFAULT } from './physics';
import { HumanoidRagdoll, RagdollBoneName } from './ragdoll';
import type { EnemyHitResult, EnemyShotEvent } from './factoryAI';
import type { WeaponId } from './types';
import { WEAPON_SPECS } from './weapons';

export type TacticalState =
  | 'patrol'
  | 'alert'
  | 'seek_cover'
  | 'in_cover'
  | 'peek_lean'
  | 'flank_sprint'
  | 'retreat_ally'
  | 'dead';

export type AIParkourKind = 'vault' | 'mantle' | 'jump';

type ZoneId = 'courtyard' | 'vestibule' | 'r2_ground' | 'r2_upper' | 'r3_corr' | 'r3_office' | 'r3_server';

interface CoverNode {
  id: string;
  zone: ZoneId;
  pos: [number, number, number];
  kind: 'low' | 'full';
  /** Unit XZ vector pointing FROM cover position INTO the blocking obstacle (away from safe side). */
  protectDir: [number, number];
  /** Valid lateral lean directions around this obstacle (-1 = left, +1 = right relative to protectDir). */
  leanSides: (-1 | 1)[];
}

interface NavNode {
  id: string;
  pos: [number, number, number];
  neighbors: string[];
}

interface TacticalDef {
  id: string;
  name: string;
  squad: number;
  coatColor: number;
  vestColor: number;
  helmetColor: number;
  patchColor: number;
  hasHelmet: boolean;
  hasVisor: boolean;
  maxHp: number;
  waypoints: [number, number, number][];
  reactionBase: number;
  accuracy: number;
  aggression: number; // 0.35..0.85
}

const G0 = 0.0;
const G1 = 1.2;
const MID_Y = 2.7;
const TOP_Y = 4.2;

// Real cover nodes positioned flush behind solid props/walls/columns on the Unrecord map
const COVER_NODES: CoverNode[] = [
  // Courtyard (y = 0.0)
  { id: 'c_bar_l1', zone: 'courtyard', pos: [-5.9, G0, 2.7], kind: 'low', protectDir: [0.15, 0.98], leanSides: [-1, 1] },
  { id: 'c_bar_l2', zone: 'courtyard', pos: [-8.5, G0, 7.6], kind: 'low', protectDir: [0.3, 0.95], leanSides: [-1, 1] },
  { id: 'c_dump_w', zone: 'courtyard', pos: [-14.2, G0, 3.6], kind: 'full', protectDir: [0.42, 0.9], leanSides: [-1, 1] },
  { id: 'c_sedan_w', zone: 'courtyard', pos: [-12.6, G0, 16.0], kind: 'low', protectDir: [0.45, 0.89], leanSides: [-1, 1] },
  { id: 'c_bulk_r', zone: 'courtyard', pos: [4.35, G0, -0.15], kind: 'low', protectDir: [0, 1], leanSides: [-1, 1] },
  { id: 'c_cont_e', zone: 'courtyard', pos: [13.2, G0, 2.8], kind: 'full', protectDir: [0.3, 0.95], leanSides: [-1, 1] },
  { id: 'c_porch_l', zone: 'courtyard', pos: [-2.85, G1, 0.45], kind: 'full', protectDir: [0.7, 0.7], leanSides: [1] },
  { id: 'c_porch_r', zone: 'courtyard', pos: [2.85, G1, 0.45], kind: 'full', protectDir: [-0.7, 0.7], leanSides: [-1] },

  // Room 2 Ground Floor (y = 1.2)
  { id: 'r2_crate1', zone: 'r2_ground', pos: [2.2, G1, -9.8], kind: 'low', protectDir: [0.1, 0.99], leanSides: [-1, 1] },
  { id: 'r2_desk', zone: 'r2_ground', pos: [0.55, G1, -13.25], kind: 'low', protectDir: [0.32, 0.95], leanSides: [-1, 1] },
  { id: 'r2_col_e1', zone: 'r2_ground', pos: [3.1, G1, -10.85], kind: 'full', protectDir: [0, 1], leanSides: [-1, 1] },
  { id: 'r2_col_e2', zone: 'r2_ground', pos: [3.1, G1, -15.25], kind: 'full', protectDir: [0, 1], leanSides: [-1, 1] },
  { id: 'r2_col_w', zone: 'r2_ground', pos: [-1.4, G1, -15.25], kind: 'full', protectDir: [0, 1], leanSides: [-1, 1] },
  { id: 'r2_crate3', zone: 'r2_ground', pos: [4.35, G1, -14.85], kind: 'low', protectDir: [-0.15, 0.98], leanSides: [-1, 1] },
  { id: 'r2_cart', zone: 'r2_ground', pos: [-0.7, G1, -16.85], kind: 'low', protectDir: [0, 1], leanSides: [-1, 1] },
  { id: 'r2_jamb_l', zone: 'r2_ground', pos: [-2.1, G1, -6.05], kind: 'full', protectDir: [0.6, 0.8], leanSides: [1] },

  // Room 2 Upper Gallery (y = 4.2)
  { id: 'r2_ucrate', zone: 'r2_upper', pos: [5.45, TOP_Y, -7.45], kind: 'low', protectDir: [-0.2, 0.98], leanSides: [-1] },
  { id: 'r2_ugal_n', zone: 'r2_upper', pos: [5.7, TOP_Y, -16.25], kind: 'full', protectDir: [-0.7, -0.7], leanSides: [-1] },

  // Room 3 Corridor, Office & Server Room (y = 4.2)
  { id: 'r3_ccab1', zone: 'r3_corr', pos: [5.85, TOP_Y, -20.2], kind: 'full', protectDir: [0.1, 0.99], leanSides: [-1] },
  { id: 'r3_ccrate1', zone: 'r3_corr', pos: [5.5, TOP_Y, -24.7], kind: 'low', protectDir: [0.15, 0.98], leanSides: [-1] },
  { id: 'r3_ccab2', zone: 'r3_corr', pos: [3.85, TOP_Y, -28.0], kind: 'full', protectDir: [-0.15, -0.98], leanSides: [1] },
  { id: 'r3_od1', zone: 'r3_office', pos: [-4.4, TOP_Y, -21.25], kind: 'low', protectDir: [0, 1], leanSides: [-1, 1] },
  { id: 'r3_od2', zone: 'r3_office', pos: [-1.8, TOP_Y, -21.25], kind: 'low', protectDir: [0, 1], leanSides: [-1, 1] },
  { id: 'r3_otipped', zone: 'r3_office', pos: [-0.4, TOP_Y, -22.75], kind: 'low', protectDir: [0.85, 0.52], leanSides: [-1, 1] },
  { id: 'r3_ofcab', zone: 'r3_office', pos: [-5.1, TOP_Y, -20.1], kind: 'full', protectDir: [-0.95, 0.3], leanSides: [1] },
  { id: 'r3_sconsole', zone: 'r3_server', pos: [-3.4, TOP_Y, -28.3], kind: 'low', protectDir: [0, 1], leanSides: [-1, 1] },
  { id: 'r3_scrate', zone: 'r3_server', pos: [1.55, TOP_Y, -28.45], kind: 'low', protectDir: [0.3, -0.95], leanSides: [-1] },
  { id: 'r3_sdoor', zone: 'r3_server', pos: [2.2, TOP_Y, -26.0], kind: 'full', protectDir: [0.95, 0.3], leanSides: [-1] },
];

// Lightweight waypoint graph linking Courtyard → Vestibule → Room 2 → Stairs → Gallery → Room 3
// Includes direct parkour shortcut edges (porch mantle, mid-landing climb, balcony drop, broken window vault!)
const NAV_NODES: NavNode[] = [
  { id: 'nc_mid', pos: [0.0, G0, 9.2], neighbors: ['nc_l', 'nc_r', 'nc_porch'] },
  { id: 'nc_l', pos: [-6.8, G0, 6.2], neighbors: ['nc_mid', 'nc_wl', 'nc_sw', 'np_porch_l'] },
  { id: 'nc_wl', pos: [-12.2, G0, 7.6], neighbors: ['nc_l', 'nc_sw'] },
  { id: 'nc_sw', pos: [-10.0, G0, 14.5], neighbors: ['nc_l', 'nc_wl', 'nc_mid'] },
  { id: 'nc_r', pos: [8.4, G0, 6.2], neighbors: ['nc_mid', 'nc_er', 'np_porch_r'] },
  { id: 'nc_er', pos: [12.4, G0, 9.6], neighbors: ['nc_r'] },
  { id: 'np_porch_l', pos: [-2.6, G0, 2.5], neighbors: ['nc_l', 'nc_porch'] },
  { id: 'np_porch_r', pos: [2.6, G0, 2.8], neighbors: ['nc_r', 'nc_porch'] },
  { id: 'nc_porch', pos: [0.0, G1, 1.3], neighbors: ['nc_mid', 'np_porch_l', 'np_porch_r', 'n_vest'] },
  { id: 'n_vest', pos: [0.0, G1, -2.5], neighbors: ['nc_porch', 'n_r2s'] },
  { id: 'n_r2s', pos: [0.0, G1, -6.5], neighbors: ['n_vest', 'n_r2e', 'n_r2m', 'n_stl'] },
  { id: 'n_r2e', pos: [4.6, G1, -11.5], neighbors: ['n_r2s', 'n_r2n', 'n_gals'] },
  { id: 'n_r2m', pos: [0.2, G1, -11.5], neighbors: ['n_r2s', 'n_r2n', 'n_r2e', 'n_midl'] },
  { id: 'n_r2n', pos: [0.6, G1, -15.6], neighbors: ['n_r2m', 'n_r2e', 'n_midl'] },
  { id: 'n_stl', pos: [-5.15, G1, -7.2], neighbors: ['n_r2s', 'n_midl'] },
  { id: 'n_midl', pos: [-4.0, MID_Y, -12.0], neighbors: ['n_stl', 'n_stu', 'n_r2m', 'n_r2n'] },
  { id: 'n_stu', pos: [-2.7, TOP_Y, -6.9], neighbors: ['n_midl', 'n_gals'] },
  { id: 'n_gals', pos: [4.6, TOP_Y, -6.4], neighbors: ['n_stu', 'n_gale', 'n_r2e'] },
  { id: 'n_gale', pos: [4.75, TOP_Y, -13.2], neighbors: ['n_gals', 'n_r3in'] },
  { id: 'n_r3in', pos: [4.75, TOP_Y, -18.5], neighbors: ['n_gale', 'n_r3c1'] },
  { id: 'n_r3c1', pos: [4.75, TOP_Y, -21.1], neighbors: ['n_r3in', 'n_r3c2', 'n_r3os', 'n_r3win_e'] },
  { id: 'n_r3c2', pos: [4.75, TOP_Y, -27.0], neighbors: ['n_r3c1', 'n_r3sn', 'n_r3win_e'] },
  // Direct parkour vault link straight through Room 3's broken observation window (x = 3.1, z = -23.9)
  { id: 'n_r3win_e', pos: [3.95, TOP_Y, -23.9], neighbors: ['n_r3c1', 'n_r3c2', 'n_r3win_w'] },
  { id: 'n_r3win_w', pos: [2.15, TOP_Y, -23.9], neighbors: ['n_r3win_e', 'n_r3os', 'n_r3om', 'n_r3sd'] },
  { id: 'n_r3os', pos: [1.5, TOP_Y, -21.1], neighbors: ['n_r3c1', 'n_r3om', 'n_r3sd', 'n_r3win_w'] },
  { id: 'n_r3om', pos: [-2.8, TOP_Y, -22.2], neighbors: ['n_r3os', 'n_r3sd', 'n_r3win_w'] },
  { id: 'n_r3sd', pos: [-0.75, TOP_Y, -25.8], neighbors: ['n_r3os', 'n_r3om', 'n_r3sn', 'n_r3sm', 'n_r3win_w'] },
  { id: 'n_r3sn', pos: [2.0, TOP_Y, -27.0], neighbors: ['n_r3c2', 'n_r3sd', 'n_r3sm'] },
  { id: 'n_r3sm', pos: [-3.2, TOP_Y, -28.0], neighbors: ['n_r3sd', 'n_r3sn'] },
];

interface ParkourEdgeSpec {
  from: string;
  to: string;
  kind: AIParkourKind;
  midOffsetY: number;
  dur: number;
}

// Explicit directed parkour transitions matching physical props & broken window sill on the Unrecord map
const PARKOUR_EDGES: ParkourEdgeSpec[] = [
  { from: 'np_porch_l', to: 'nc_porch', kind: 'mantle', midOffsetY: 0.48, dur: 0.56 },
  { from: 'nc_porch', to: 'np_porch_l', kind: 'jump', midOffsetY: 0.52, dur: 0.46 },
  { from: 'np_porch_r', to: 'nc_porch', kind: 'mantle', midOffsetY: 0.48, dur: 0.56 },
  { from: 'nc_porch', to: 'np_porch_r', kind: 'jump', midOffsetY: 0.52, dur: 0.46 },
  { from: 'n_r2m', to: 'n_midl', kind: 'mantle', midOffsetY: 0.58, dur: 0.62 },
  { from: 'n_r2n', to: 'n_midl', kind: 'mantle', midOffsetY: 0.58, dur: 0.62 },
  { from: 'n_midl', to: 'n_r2m', kind: 'jump', midOffsetY: 0.55, dur: 0.52 },
  { from: 'n_midl', to: 'n_r2n', kind: 'jump', midOffsetY: 0.55, dur: 0.52 },
  { from: 'n_gals', to: 'n_r2e', kind: 'jump', midOffsetY: 1.1, dur: 0.62 },
  { from: 'n_r3win_e', to: 'n_r3win_w', kind: 'vault', midOffsetY: 2.75, dur: 0.48 },
  { from: 'n_r3win_w', to: 'n_r3win_e', kind: 'vault', midOffsetY: 2.75, dur: 0.48 },
];

const PARKOUR_EDGE_MAP = new Map<string, ParkourEdgeSpec>();
for (const e of PARKOUR_EDGES) PARKOUR_EDGE_MAP.set(`${e.from}->${e.to}`, e);

const NAV_MAP = new Map<string, NavNode>();
for (const n of NAV_NODES) NAV_MAP.set(n.id, n);

// Unrecord-style pixelated face censor mosaic texture (crisp NearestFilter chunky blocks)
function makePixelatedFaceTexture(seed: number): THREE.CanvasTexture {
  const cols = 8;
  const rows = 8;
  const cell = 12;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d')!;
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Soft pixelated rounded face silhouette (skip outer corner pixels)
      const isCorner = (r === 0 || r === rows - 1) && (c === 0 || c === cols - 1);
      if (isCorner) continue;

      let baseR = 166;
      let baseG = 132;
      let baseB = 108;
      // Upper forehead/brow slightly darker; eye band shadowed like balaclava + eyes
      if (r === 0) {
        baseR = 72;
        baseG = 72;
        baseB = 68;
      } else if (r === 2 || r === 3) {
        if (c === 2 || c === 5) {
          baseR = 46;
          baseG = 40;
          baseB = 36;
        } else {
          baseR = 148;
          baseG = 114;
          baseB = 92;
        }
      } else if (r >= 6) {
        // Lower chin / balaclava neck shadow
        baseR = 64;
        baseG = 64;
        baseB = 62;
      }
      const jitter = Math.round((rand() - 0.5) * 34);
      const cr = Math.max(20, Math.min(230, baseR + jitter));
      const cg = Math.max(20, Math.min(220, baseG + jitter));
      const cb = Math.max(20, Math.min(210, baseB + jitter));
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(c * cell, r * cell, cell, cell);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

const TACTICAL_DEFS: TacticalDef[] = [
  // Squad 1 — Room 2 Ground Floor (South/Center Atrium — NO spawns at the entrance/courtyard!)
  {
    id: 'unr_r2_s1',
    name: 'Őr · Fogadócsarnok NY',
    squad: 1,
    coatColor: 0x3b4438,
    vestColor: 0x262925,
    helmetColor: 0x2f3630,
    patchColor: 0xc28a3a,
    hasHelmet: true,
    hasVisor: false,
    maxHp: 95,
    waypoints: [
      [-1.4, G1, -10.8],
      [-2.2, G1, -14.2],
      [0.6, G1, -11.4],
    ],
    reactionBase: 0.34,
    accuracy: 0.72,
    aggression: 0.62,
  },
  {
    id: 'unr_r2_s2',
    name: 'Őr · Lépcsőház K',
    squad: 1,
    coatColor: 0x453e35,
    vestColor: 0x2a2722,
    helmetColor: 0x242628,
    patchColor: 0xc28a3a,
    hasHelmet: false,
    hasVisor: false,
    maxHp: 95,
    waypoints: [
      [4.2, G1, -10.6],
      [3.1, G1, -14.8],
      [1.8, G1, -9.8],
    ],
    reactionBase: 0.32,
    accuracy: 0.7,
    aggression: 0.58,
  },
  // Squad 2 — Room 2 (Atrium, Stairwell & Gallery)
  {
    id: 'unr_r2_g1',
    name: 'Scav · Lépcsőház D',
    squad: 2,
    coatColor: 0x3c434d,
    vestColor: 0x2b2926,
    helmetColor: 0x2a3034,
    patchColor: 0x5c8ab5,
    hasHelmet: true,
    hasVisor: false,
    maxHp: 105,
    waypoints: [
      [2.2, G1, -9.8],
      [-0.5, G1, -10.8],
      [4.2, G1, -8.5],
    ],
    reactionBase: 0.28,
    accuracy: 0.76,
    aggression: 0.65,
  },
  {
    id: 'unr_r2_g2',
    name: 'Scav · Lépcsőház É',
    squad: 2,
    coatColor: 0x4c473b,
    vestColor: 0x2c2e28,
    helmetColor: 0x212325,
    patchColor: 0x5c8ab5,
    hasHelmet: false,
    hasVisor: false,
    maxHp: 100,
    waypoints: [
      [0.55, G1, -13.25],
      [4.35, G1, -14.85],
      [-0.7, G1, -16.6],
    ],
    reactionBase: 0.29,
    accuracy: 0.74,
    aggression: 0.5,
  },
  {
    id: 'unr_r2_gal',
    name: 'Lövész · Felső galéria',
    squad: 2,
    coatColor: 0x2c3336,
    vestColor: 0x3a3326,
    helmetColor: 0x28302c,
    patchColor: 0x5c8ab5,
    hasHelmet: true,
    hasVisor: true,
    maxHp: 110,
    waypoints: [
      [5.45, TOP_Y, -7.45],
      [4.75, TOP_Y, -13.2],
      [5.5, TOP_Y, -15.8],
    ],
    reactionBase: 0.25,
    accuracy: 0.82,
    aggression: 0.55,
  },
  // Squad 3 — Room 3 (Corridor, Office & Server Room)
  {
    id: 'unr_r3_corr',
    name: 'Raider · Irodafolyosó',
    squad: 3,
    coatColor: 0x323438,
    vestColor: 0x3e3226,
    helmetColor: 0x292d2b,
    patchColor: 0xc24f45,
    hasHelmet: true,
    hasVisor: true,
    maxHp: 115,
    waypoints: [
      [5.6, TOP_Y, -20.2],
      [5.2, TOP_Y, -24.7],
      [3.95, TOP_Y, -27.8],
    ],
    reactionBase: 0.24,
    accuracy: 0.8,
    aggression: 0.72,
  },
  {
    id: 'unr_r3_off',
    name: 'Raider · Elhagyatott iroda',
    squad: 3,
    coatColor: 0x473932,
    vestColor: 0x272b2a,
    helmetColor: 0x212325,
    patchColor: 0xc24f45,
    hasHelmet: false,
    hasVisor: false,
    maxHp: 110,
    waypoints: [
      [-1.8, TOP_Y, -21.25],
      [-4.2, TOP_Y, -21.25],
      [-0.4, TOP_Y, -22.75],
    ],
    reactionBase: 0.26,
    accuracy: 0.78,
    aggression: 0.62,
  },
  {
    id: 'unr_r3_srv',
    name: 'Parancsnok · Szerverszoba',
    squad: 3,
    coatColor: 0x232629,
    vestColor: 0x433b2e,
    helmetColor: 0x1e2221,
    patchColor: 0xc24f45,
    hasHelmet: true,
    hasVisor: true,
    maxHp: 135,
    waypoints: [
      [-3.4, TOP_Y, -28.3],
      [1.55, TOP_Y, -28.45],
      [2.1, TOP_Y, -26.0],
    ],
    reactionBase: 0.22,
    accuracy: 0.85,
    aggression: 0.68,
  },
];

interface ArticulatedRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  upperArmL: THREE.Group;
  forearmL: THREE.Group;
  upperArmR: THREE.Group;
  forearmR: THREE.Group;
  thighL: THREE.Group;
  shinL: THREE.Group;
  thighR: THREE.Group;
  shinR: THREE.Group;
  muzzle: THREE.Object3D;
  flashMesh: THREE.Mesh;
  weaponModels: Record<WeaponId, THREE.Group>;
  hitMeshes: { mesh: THREE.Mesh; zone: 'head' | 'torso' | 'legs'; bone: RagdollBoneName }[];
}

interface TacticalUnit {
  def: TacticalDef;
  rig: ArticulatedRig;
  ragdoll: HumanoidRagdoll;
  weaponId: WeaponId;
  state: TacticalState;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  reloadTimer: number;
  pos: THREE.Vector3;
  yaw: number;
  wpIndex: number;
  waitTimer: number;
  reactionTimer: number;
  sawPlayerAt: number;
  lastKnownPos: THREE.Vector3;
  hasLastKnown: boolean;
  fireCooldown: number;
  burstLeft: number;
  flashTimer: number;
  flinchTimer: number;
  hitFlashMat: THREE.MeshStandardMaterial;
  respawnTimer: number;
  walkPhase: number;
  stateTimer: number;
  coverNode: CoverNode | null;
  leanSide: -1 | 1;
  peekCount: number;
  recentHits: number[];
  rallyTarget: TacticalUnit | null;
  rallyCooldown: number;
  navPath: THREE.Vector3[];
  navNodeIds: string[];
  // Active parkour state (quadratic Bézier vault / mantle / jump!)
  parkourKind: AIParkourKind | null;
  parkourTimer: number;
  parkourDur: number;
  parkourStart: THREE.Vector3;
  parkourMid: THREE.Vector3;
  parkourEnd: THREE.Vector3;
  parkourSide: -1 | 1;
  parkourCooldown: number;
  // Non-lethal ragdoll knockdowns (debris sprint slip OR unbraced KSVK recoil!)
  ragdollMode: 'none' | 'falling' | 'down' | 'recovering';
  ragdollReason: 'slip' | 'recoil' | null;
  ragdollTimer: number;
  slipCooldown: number;
  // Animated pose blending (0..1 / -1..1)
  crouchBlend: number;
  leanBlend: number;
  sprintBlend: number;
  aimBlend: number;
  movingSpeed: number;
}

function pickRandomWeapon(): WeaponId {
  const r = Math.random();
  if (r < 0.22) return 'makarov';
  if (r < 0.60) return 'ak74m';
  if (r < 0.84) return 'toz34';
  return 'ksvk';
}

const WEAPON_MUZZLE_LOCAL_Y: Record<WeaponId, number> = {
  makarov: -0.22,
  ak74m: -0.45,
  toz34: -0.58,
  ksvk: -0.78,
};

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpQ = new THREE.Quaternion();
const _tmpRay = new THREE.Raycaster();
const _muzzleWorld = new THREE.Vector3();
const _aimTarget = new THREE.Vector3();
const _shotDir = new THREE.Vector3();

const RESPAWN_SECONDS = 20.0;
const MAX_ENEMY_RANGE = 42;
const WALK_SPEED = 1.9;
const ALERT_SPEED = 3.1;
const SPRINT_SPEED = 5.25;
const RETREAT_SPEED = 5.75;

function findNearestNavNode(pos: THREE.Vector3): NavNode {
  let best = NAV_NODES[0];
  let bestScore = Infinity;
  for (const n of NAV_NODES) {
    const dy = Math.abs(n.pos[1] - pos.y);
    const d = Math.hypot(n.pos[0] - pos.x, n.pos[2] - pos.z) + dy * 3.8;
    if (d < bestScore) {
      bestScore = d;
      best = n;
    }
  }
  return best;
}

function buildNavPath(from: THREE.Vector3, to: THREE.Vector3): { pts: THREE.Vector3[]; ids: string[] } {
  const distDirect = Math.hypot(to.x - from.x, to.z - from.z);
  const dyDirect = Math.abs(to.y - from.y);
  if (distDirect < 4.5 && dyDirect < 0.7) {
    return { pts: [to.clone()], ids: [''] };
  }

  const start = findNearestNavNode(from);
  const goal = findNearestNavNode(to);
  if (start.id === goal.id) return { pts: [to.clone()], ids: [goal.id] };

  const queue: string[] = [start.id];
  const prev = new Map<string, string | null>([[start.id, null]]);
  while (queue.length > 0) {
    const curId = queue.shift()!;
    if (curId === goal.id) break;
    const cur = NAV_MAP.get(curId);
    if (!cur) continue;
    for (const nextId of cur.neighbors) {
      if (!prev.has(nextId)) {
        prev.set(nextId, curId);
        queue.push(nextId);
      }
    }
  }

  if (!prev.has(goal.id)) return { pts: [to.clone()], ids: [''] };
  const pts: THREE.Vector3[] = [];
  const ids: string[] = [];
  let cursor: string | null = goal.id;
  while (cursor) {
    const node = NAV_MAP.get(cursor);
    if (node) {
      pts.push(new THREE.Vector3(node.pos[0], node.pos[1], node.pos[2]));
      ids.push(node.id);
    }
    cursor = prev.get(cursor) ?? null;
  }
  pts.reverse();
  ids.reverse();
  if (pts.length > 1 && Math.hypot(pts[0].x - from.x, pts[0].z - from.z) < 1.35) {
    pts.shift();
    ids.shift();
  }
  pts.push(to.clone());
  ids.push('');
  return { pts, ids };
}

export class UnrecordAIManager {
  public readonly root = new THREE.Group();
  public readonly hitMeshes: THREE.Object3D[] = [];
  public kills = 0;

  private readonly physics: BunkerPhysics;
  private readonly enemies: TacticalUnit[] = [];
  private readonly meshToEnemy = new Map<
    THREE.Object3D,
    { unit: TacticalUnit; zone: 'head' | 'torso' | 'legs'; bone: RagdollBoneName }
  >();
  private readonly disposables: { dispose: () => void }[] = [];
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly balaclavaMat: THREE.MeshStandardMaterial;
  private readonly bootMat: THREE.MeshStandardMaterial;
  private readonly gunMetalMat: THREE.MeshStandardMaterial;
  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly flashMat: THREE.MeshBasicMaterial;
  private elapsed = 0;
  private lastRallyToastAt = -99;
  public onCallout?: (msg: string) => void;
  public onParkour?: (kind: AIParkourKind, pos: THREE.Vector3) => void;
  public onFall?: (
    event: 'slip' | 'recoil' | 'getup',
    pos: THREE.Vector3,
    label?: string,
  ) => void;

  constructor(physics: BunkerPhysics, isSoftwareGl: boolean) {
    this.physics = physics;
    this.skinMat = this.track(new THREE.MeshStandardMaterial({ color: 0xc29b7d, roughness: 0.86 }));
    this.balaclavaMat = this.track(new THREE.MeshStandardMaterial({ color: 0x202322, roughness: 0.94 }));
    this.bootMat = this.track(new THREE.MeshStandardMaterial({ color: 0x1a1b19, roughness: 0.9 }));
    this.gunMetalMat = this.track(new THREE.MeshStandardMaterial({ color: 0x232629, roughness: 0.44, metalness: 0.8 }));
    this.woodMat = this.track(new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.78 }));
    this.flashMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffd578, transparent: true, opacity: 0.95 }));

    for (let defIdx = 0; defIdx < TACTICAL_DEFS.length; defIdx++) {
      const def = TACTICAL_DEFS[defIdx];
      const coatMat = this.track(new THREE.MeshStandardMaterial({ color: def.coatColor, roughness: 0.88 }));
      const vestMat = this.track(new THREE.MeshStandardMaterial({ color: def.vestColor, roughness: 0.82 }));
      const helmMat = this.track(new THREE.MeshStandardMaterial({ color: def.helmetColor, roughness: 0.52, metalness: 0.4 }));
      const pantsMat = this.track(new THREE.MeshStandardMaterial({ color: 0x282b29, roughness: 0.92 }));
      const patchMat = this.track(new THREE.MeshStandardMaterial({ color: def.patchColor, roughness: 0.7 }));
      const faceTex = this.track(makePixelatedFaceTexture(1337 + defIdx * 7919));
      const faceMosaicMat = this.track(
        new THREE.MeshStandardMaterial({
          map: faceTex,
          emissiveMap: faceTex,
          emissive: 0xffffff,
          emissiveIntensity: 0.22,
          roughness: 0.95,
          transparent: true,
          alphaTest: 0.2,
          side: THREE.DoubleSide,
        }),
      );

      const rig = this.buildRig(
        coatMat,
        vestMat,
        helmMat,
        pantsMat,
        patchMat,
        faceMosaicMat,
        def.hasHelmet,
        def.hasVisor,
        isSoftwareGl,
      );
      this.root.add(rig.root);

      const ragdoll = new HumanoidRagdoll(
        this.physics.world,
        this.physics.getRagdollMaterial(),
        this.physics.bounds,
        GROUP_DEFAULT,
        'factory',
      );

      const startWp = def.waypoints[0];
      const weaponId = pickRandomWeapon();
      const spec = WEAPON_SPECS[weaponId];
      const unit: TacticalUnit = {
        def,
        rig,
        ragdoll,
        weaponId,
        state: 'patrol',
        hp: def.maxHp,
        maxHp: def.maxHp,
        ammo: spec.magSize,
        maxAmmo: spec.magSize,
        reloadTimer: 0,
        pos: new THREE.Vector3(startWp[0], startWp[1], startWp[2]),
        yaw: 0,
        wpIndex: 1 % def.waypoints.length,
        waitTimer: 0.4 + Math.random() * 1.4,
        reactionTimer: def.reactionBase,
        sawPlayerAt: -99,
        lastKnownPos: new THREE.Vector3(),
        hasLastKnown: false,
        fireCooldown: 0.5,
        burstLeft: 0,
        flashTimer: 0,
        flinchTimer: 0,
        hitFlashMat: coatMat,
        respawnTimer: 0,
        walkPhase: Math.random() * Math.PI * 2,
        stateTimer: 0,
        coverNode: null,
        leanSide: Math.random() > 0.5 ? 1 : -1,
        peekCount: 0,
        recentHits: [],
        rallyTarget: null,
        rallyCooldown: 0,
        navPath: [],
        navNodeIds: [],
        parkourKind: null,
        parkourTimer: 0,
        parkourDur: 0.45,
        parkourStart: new THREE.Vector3(),
        parkourMid: new THREE.Vector3(),
        parkourEnd: new THREE.Vector3(),
        parkourSide: 1,
        parkourCooldown: 0,
        ragdollMode: 'none',
        ragdollReason: null,
        ragdollTimer: 0,
        slipCooldown: 0,
        crouchBlend: 0,
        leanBlend: 0,
        sprintBlend: 0,
        aimBlend: 0,
        movingSpeed: 0,
      };

      this.applyWeaponModel(unit);
      this.applyPose(unit, 0.016);
      this.enemies.push(unit);

      for (const hm of rig.hitMeshes) {
        this.hitMeshes.push(hm.mesh);
        this.meshToEnemy.set(hm.mesh, { unit, zone: hm.zone, bone: hm.bone });
      }
    }
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private buildRig(
    coatMat: THREE.MeshStandardMaterial,
    vestMat: THREE.MeshStandardMaterial,
    helmMat: THREE.MeshStandardMaterial,
    pantsMat: THREE.MeshStandardMaterial,
    patchMat: THREE.MeshStandardMaterial,
    faceMosaicMat: THREE.MeshStandardMaterial,
    hasHelmet: boolean,
    hasVisor: boolean,
    isSoftwareGl: boolean,
  ): ArticulatedRig {
    const root = new THREE.Group();
    const hitMeshes: { mesh: THREE.Mesh; zone: 'head' | 'torso' | 'legs'; bone: RagdollBoneName }[] = [];
    const cast = !isSoftwareGl;

    const addBox = (
      parent: THREE.Object3D,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      zone?: 'head' | 'torso' | 'legs',
      bone?: RagdollBoneName,
    ) => {
      const m = new THREE.Mesh(this.track(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      parent.add(m);
      if (zone && bone) hitMeshes.push({ mesh: m, zone, bone });
      return m;
    };

    const pelvis = new THREE.Group();
    pelvis.position.y = 0.94;
    root.add(pelvis);
    addBox(pelvis, 0.34, 0.18, 0.22, 0, 0, 0, pantsMat, 'torso', 'pelvis');
    // Tactical belt & dump pouch
    addBox(pelvis, 0.36, 0.06, 0.24, 0, 0.07, 0, vestMat, 'torso', 'pelvis');
    addBox(pelvis, 0.12, 0.14, 0.08, -0.11, -0.02, 0.14, vestMat, 'torso', 'pelvis');

    const torso = new THREE.Group();
    torso.position.y = 0.09;
    pelvis.add(torso);
    addBox(torso, 0.38, 0.46, 0.22, 0, 0.23, 0, coatMat, 'torso', 'torso');
    // Plate carrier with mag pouches & back radio pack
    addBox(torso, 0.37, 0.34, 0.27, 0, 0.24, 0.0, vestMat, 'torso', 'torso');
    addBox(torso, 0.07, 0.13, 0.06, -0.09, 0.18, -0.15, vestMat, 'torso', 'torso');
    addBox(torso, 0.07, 0.13, 0.06, 0.0, 0.18, -0.15, vestMat, 'torso', 'torso');
    addBox(torso, 0.07, 0.13, 0.06, 0.09, 0.18, -0.15, vestMat, 'torso', 'torso');
    // Radio pack & short whip antenna
    addBox(torso, 0.22, 0.24, 0.1, 0, 0.28, 0.16, vestMat, 'torso', 'torso');
    const ant = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.008, 0.01, 0.24, 6)), this.gunMetalMat);
    ant.position.set(-0.08, 0.49, 0.16);
    torso.add(ant);

    // Head + balaclava + helmet/visor
    const head = new THREE.Group();
    head.position.set(0, 0.56, 0);
    torso.add(head);
    const skull = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.22, 0.24, 0.23)), this.balaclavaMat);
    skull.castShadow = cast;
    head.add(skull);
    hitMeshes.push({ mesh: skull, zone: 'head', bone: 'head' });
    // Exposed eye-band skin strip + Unrecord-style pixelated face censor mosaic (front & cheek sides)
    addBox(head, 0.17, 0.055, 0.02, 0, 0.025, -0.112, this.skinMat, 'head', 'head');
    const faceCensorFront = new THREE.Mesh(this.track(new THREE.PlaneGeometry(0.25, 0.25)), faceMosaicMat);
    faceCensorFront.position.set(0, 0.0, -0.142);
    faceCensorFront.rotation.y = Math.PI;
    head.add(faceCensorFront);
    const faceCensorL = new THREE.Mesh(this.track(new THREE.PlaneGeometry(0.16, 0.22)), faceMosaicMat);
    faceCensorL.position.set(-0.128, 0.0, -0.055);
    faceCensorL.rotation.y = -Math.PI * 0.5;
    head.add(faceCensorL);
    const faceCensorR = new THREE.Mesh(this.track(new THREE.PlaneGeometry(0.16, 0.22)), faceMosaicMat);
    faceCensorR.position.set(0.128, 0.0, -0.055);
    faceCensorR.rotation.y = Math.PI * 0.5;
    head.add(faceCensorR);

    if (hasHelmet) {
      const helm = new THREE.Mesh(
        this.track(new THREE.SphereGeometry(0.148, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)),
        helmMat,
      );
      helm.position.y = 0.03;
      helm.castShadow = cast;
      head.add(helm);
      hitMeshes.push({ mesh: helm, zone: 'head', bone: 'head' });
      if (hasVisor) {
        const visor = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.22, 0.09, 0.04)), this.gunMetalMat);
        visor.position.set(0, 0.02, -0.13);
        visor.rotation.x = -0.12;
        head.add(visor);
        hitMeshes.push({ mesh: visor, zone: 'head', bone: 'head' });
      }
    } else {
      const beanie = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.24, 0.11, 0.25)), helmMat);
      beanie.position.y = 0.088;
      head.add(beanie);
      hitMeshes.push({ mesh: beanie, zone: 'head', bone: 'head' });
    }

    // Arms + squad arm patches
    const upperArmL = new THREE.Group();
    upperArmL.position.set(-0.24, 0.4, 0);
    torso.add(upperArmL);
    addBox(upperArmL, 0.115, 0.3, 0.115, 0, -0.14, 0, coatMat, 'torso', 'upperArmL');
    addBox(upperArmL, 0.122, 0.055, 0.07, -0.008, -0.08, 0, patchMat);
    const forearmL = new THREE.Group();
    forearmL.position.set(0, -0.28, 0);
    upperArmL.add(forearmL);
    addBox(forearmL, 0.092, 0.27, 0.092, 0, -0.12, 0, coatMat, 'torso', 'forearmL');

    const upperArmR = new THREE.Group();
    upperArmR.position.set(0.24, 0.4, 0);
    torso.add(upperArmR);
    addBox(upperArmR, 0.115, 0.3, 0.115, 0, -0.14, 0, coatMat, 'torso', 'upperArmR');
    addBox(upperArmR, 0.122, 0.055, 0.07, 0.008, -0.08, 0, patchMat);
    const forearmR = new THREE.Group();
    forearmR.position.set(0, -0.28, 0);
    upperArmR.add(forearmR);
    addBox(forearmR, 0.092, 0.27, 0.092, 0, -0.12, 0, coatMat, 'torso', 'forearmR');

    // 4 distinct randomized weapon silhouettes sharing the right-forearm mount!
    const weaponMount = new THREE.Group();
    weaponMount.position.set(-0.02, -0.22, -0.18);
    weaponMount.rotation.x = Math.PI * 0.5;
    forearmR.add(weaponMount);

    // PM Makarov pistol
    const pmGrp = new THREE.Group();
    addBox(pmGrp, 0.028, 0.17, 0.036, 0, -0.09, 0.02, this.gunMetalMat);
    addBox(pmGrp, 0.026, 0.05, 0.09, 0, -0.01, -0.02, this.woodMat);
    weaponMount.add(pmGrp);

    // AK-74M rifle
    const akGrp = new THREE.Group();
    addBox(akGrp, 0.044, 0.5, 0.06, 0, -0.16, 0, this.gunMetalMat);
    addBox(akGrp, 0.04, 0.22, 0.055, 0, 0.16, 0.01, this.woodMat);
    addBox(akGrp, 0.036, 0.17, 0.068, 0, -0.1, 0.075, this.woodMat);
    addBox(akGrp, 0.032, 0.08, 0.035, 0, -0.06, -0.05, this.gunMetalMat);
    weaponMount.add(akGrp);

    // TOZ-34 over/under double-barrel shotgun
    const tozGrp = new THREE.Group();
    addBox(tozGrp, 0.04, 0.34, 0.08, 0, 0.14, 0.0, this.woodMat);
    addBox(tozGrp, 0.044, 0.58, 0.054, 0, -0.26, 0.02, this.gunMetalMat);
    addBox(tozGrp, 0.046, 0.2, 0.042, 0, -0.14, 0.04, this.woodMat);
    weaponMount.add(tozGrp);

    // KSVK-94 heavy 12.7mm anti-materiel sniper rifle with scope & dual-baffle brake
    const ksvkGrp = new THREE.Group();
    const ksvkOlive = this.track(new THREE.MeshStandardMaterial({ color: 0x3b4032, roughness: 0.85 }));
    addBox(ksvkGrp, 0.058, 0.48, 0.086, 0, 0.06, 0.0, this.gunMetalMat);
    addBox(ksvkGrp, 0.062, 0.26, 0.068, 0, -0.2, 0.01, ksvkOlive);
    addBox(ksvkGrp, 0.036, 0.54, 0.036, 0, -0.48, 0.02, this.gunMetalMat);
    addBox(ksvkGrp, 0.078, 0.12, 0.052, 0, -0.74, 0.02, this.gunMetalMat); // muzzle brake
    addBox(ksvkGrp, 0.042, 0.24, 0.05, 0, -0.02, -0.09, this.gunMetalMat); // optic scope
    addBox(ksvkGrp, 0.042, 0.14, 0.11, 0, 0.16, 0.07, this.gunMetalMat); // rear bullpup mag
    weaponMount.add(ksvkGrp);

    const weaponModels: Record<WeaponId, THREE.Group> = {
      makarov: pmGrp,
      ak74m: akGrp,
      toz34: tozGrp,
      ksvk: ksvkGrp,
    };

    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, -0.45, 0);
    weaponMount.add(muzzle);
    const flashMesh = new THREE.Mesh(this.track(new THREE.OctahedronGeometry(0.115, 0)), this.flashMat);
    flashMesh.position.set(0, -0.49, 0);
    flashMesh.visible = false;
    weaponMount.add(flashMesh);

    // Legs + knee pads
    const thighL = new THREE.Group();
    thighL.position.set(-0.1, -0.05, 0);
    pelvis.add(thighL);
    addBox(thighL, 0.145, 0.42, 0.145, 0, -0.21, 0, pantsMat, 'legs', 'thighL');
    const shinL = new THREE.Group();
    shinL.position.set(0, -0.42, 0);
    thighL.add(shinL);
    addBox(shinL, 0.125, 0.42, 0.132, 0, -0.21, 0, pantsMat, 'legs', 'shinL');
    addBox(shinL, 0.135, 0.09, 0.05, 0, -0.04, -0.065, vestMat); // knee pad
    addBox(shinL, 0.13, 0.1, 0.22, 0, -0.42, -0.04, this.bootMat, 'legs', 'shinL');

    const thighR = new THREE.Group();
    thighR.position.set(0.1, -0.05, 0);
    pelvis.add(thighR);
    addBox(thighR, 0.145, 0.42, 0.145, 0, -0.21, 0, pantsMat, 'legs', 'thighR');
    const shinR = new THREE.Group();
    shinR.position.set(0, -0.42, 0);
    thighR.add(shinR);
    addBox(shinR, 0.125, 0.42, 0.132, 0, -0.21, 0, pantsMat, 'legs', 'shinR');
    addBox(shinR, 0.135, 0.09, 0.05, 0, -0.04, -0.065, vestMat);
    addBox(shinR, 0.13, 0.1, 0.22, 0, -0.42, -0.04, this.bootMat, 'legs', 'shinR');

    return {
      root,
      pelvis,
      torso,
      head,
      upperArmL,
      forearmL,
      upperArmR,
      forearmR,
      thighL,
      shinL,
      thighR,
      shinR,
      muzzle,
      flashMesh,
      weaponModels,
      hitMeshes,
    };
  }

  private applyWeaponModel(unit: TacticalUnit): void {
    (Object.keys(unit.rig.weaponModels) as WeaponId[]).forEach((wid) => {
      unit.rig.weaponModels[wid].visible = wid === unit.weaponId;
    });
    const my = WEAPON_MUZZLE_LOCAL_Y[unit.weaponId];
    unit.rig.muzzle.position.set(0, my, 0);
    unit.rig.flashMesh.position.set(0, my - 0.04, 0);
    const scale = unit.weaponId === 'ksvk' ? 1.85 : unit.weaponId === 'toz34' ? 1.45 : unit.weaponId === 'makarov' ? 0.72 : 1.0;
    unit.rig.flashMesh.scale.setScalar(scale);
  }

  public getAliveCount(): number {
    let n = 0;
    for (const e of this.enemies) if (e.state !== 'dead') n++;
    return n;
  }

  public getTotalCount(): number {
    return this.enemies.length;
  }

  /**
   * Returns 0..1 tension based on nearby alerted/engaged tactical enemies so player
   * heart rate (and adaptive music) escalates smoothly during active firefights.
   */
  public getCombatTension(playerPos: THREE.Vector3): number {
    let tension = 0;
    for (const e of this.enemies) {
      if (e.state === 'dead' || e.state === 'patrol') continue;
      const dist = e.pos.distanceTo(playerPos);
      if (dist > 34) continue;
      const prox = Math.max(0.15, 1 - dist / 34);
      const weight =
        e.state === 'peek_lean' || e.state === 'flank_sprint'
          ? 0.52
          : e.state === 'in_cover' || e.state === 'seek_cover' || e.state === 'retreat_ally'
            ? 0.36
            : 0.24;
      tension += prox * weight;
    }
    return Math.min(1, tension);
  }

  public resetAll(): void {
    this.kills = 0;
    this.lastRallyToastAt = -99;
    for (const e of this.enemies) {
      this.respawnEnemy(e, null);
    }
  }

  public deactivateRagdolls(): void {
    for (const e of this.enemies) {
      e.ragdoll.deactivate();
    }
  }

  public notifyGunshot(origin: THREE.Vector3): void {
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const dist = e.pos.distanceTo(origin);
      const vertDiff = Math.abs(e.pos.y - origin.y);
      if (dist < 28 && vertDiff < 6.5) {
        e.lastKnownPos.copy(origin);
        e.hasLastKnown = true;
        if (e.state === 'patrol') {
          e.state = 'alert';
          e.stateTimer = 4.5;
          e.reactionTimer = Math.max(0.22, e.def.reactionBase + 0.1);
          const nav = buildNavPath(e.pos, origin);
          e.navPath = nav.pts;
          e.navNodeIds = nav.ids;
        }
      }
    }
  }

  public tryHitEnemy(
    hitObj: THREE.Object3D,
    hitPoint: THREE.Vector3,
    rayDir: THREE.Vector3,
    baseDamage: number,
    bulletImpulse = 7.4,
  ): EnemyHitResult | null {
    const info = this.meshToEnemy.get(hitObj);
    if (!info) return null;

    const { unit, zone, bone } = info;
    if (unit.state === 'dead') {
      unit.ragdoll.applyBulletImpulse(bone, hitPoint, rayDir, bulletImpulse);
      return {
        enemyId: unit.def.id,
        enemyName: unit.def.name,
        zone,
        bone,
        damage: 0,
        killed: false,
        hitCorpse: true,
        point: hitPoint.clone(),
        normal: rayDir.clone().negate(),
      };
    }

    const mult = zone === 'head' ? 2.8 : zone === 'legs' ? 0.65 : 1.0;
    const dmg = Math.round(baseDamage * mult);
    unit.hp = Math.max(0, unit.hp - dmg);
    unit.flinchTimer = 0.16;
    unit.hitFlashMat.emissive.setHex(0x6b1812);
    unit.recentHits.push(this.elapsed);
    unit.recentHits = unit.recentHits.filter((ts) => this.elapsed - ts < 3.0);

    const killed = unit.hp <= 0;
    if (killed) {
      unit.state = 'dead';
      unit.ragdollMode = 'none';
      unit.coverNode = null;
      unit.parkourKind = null;
      unit.respawnTimer = RESPAWN_SECONDS;
      unit.rig.flashMesh.visible = false;
      this.kills += 1;
      if (!unit.ragdoll.active) {
        unit.ragdoll.activate({
          feetPos: unit.pos.clone(),
          yaw: unit.yaw,
          pitch: 0,
          crouching: unit.crouchBlend > 0.5,
          baseVelocity: new THREE.Vector3(0, 0, 0),
          reason: 'external',
          impulseDir: rayDir.clone().normalize(),
          impulseStrength: Math.min(1.65, Math.max(0.55, bulletImpulse / 14)),
          hitBone: bone,
          hitPoint: hitPoint.clone(),
          bulletImpulse,
        });
      } else {
        unit.ragdoll.applyBulletImpulse(bone, hitPoint, rayDir, bulletImpulse);
      }
    } else if (unit.ragdollMode !== 'none') {
      unit.ragdoll.applyBulletImpulse(bone, hitPoint, rayDir, bulletImpulse);
    } else {
      const approxAttacker = hitPoint.clone().addScaledVector(rayDir, -8.0);
      unit.lastKnownPos.copy(approxAttacker);
      unit.hasLastKnown = true;
      unit.sawPlayerAt = this.elapsed;
      unit.reactionTimer = Math.min(unit.reactionTimer, 0.22);

      // Check if unit is in trouble -> retreat & sprint to nearest living teammate to pull them in!
      const inTrouble =
        unit.hp <= unit.maxHp * 0.48 || (unit.recentHits.length >= 2 && unit.hp <= unit.maxHp * 0.72);
      if (inTrouble && unit.rallyCooldown <= 0 && unit.state !== 'retreat_ally') {
        const ally = this.findNearestAlly(unit, 3.8, 38.0);
        if (ally) {
          this.startRetreatToAlly(unit, ally);
        } else {
          this.assignBestCover(unit, approxAttacker, 'seek_cover');
        }
      } else if (unit.state !== 'retreat_ally' && unit.state !== 'seek_cover') {
        // Under fire while exposed or peeking -> duck straight back or sprint to better cover!
        if (unit.state === 'peek_lean' && unit.coverNode) {
          unit.state = 'in_cover';
          unit.stateTimer = 0.8 + Math.random() * 0.7;
          unit.leanSide = Math.random() > 0.5 ? 1 : -1;
        } else {
          this.assignBestCover(unit, approxAttacker, 'seek_cover');
        }
      }
    }

    return {
      enemyId: unit.def.id,
      enemyName: unit.def.name,
      zone,
      bone,
      damage: dmg,
      killed,
      point: hitPoint.clone(),
      normal: rayDir.clone().negate(),
    };
  }

  private findNearestAlly(unit: TacticalUnit, minDist: number, maxDist: number): TacticalUnit | null {
    let best: TacticalUnit | null = null;
    let bestScore = Infinity;
    for (const other of this.enemies) {
      if (other === unit || other.state === 'dead') continue;
      const d = unit.pos.distanceTo(other.pos);
      if (d < minDist || d > maxDist) continue;
      // Prefer teammates not yet engaged in combat so retreating genuinely brings fresh backup
      const bonus = other.state === 'patrol' ? -6 : other.def.squad === unit.def.squad ? -3 : 0;
      const score = d + bonus;
      if (score < bestScore) {
        bestScore = score;
        best = other;
      }
    }
    return best;
  }

  private startRetreatToAlly(unit: TacticalUnit, ally: TacticalUnit): void {
    unit.state = 'retreat_ally';
    unit.rallyTarget = ally;
    unit.coverNode = null;
    unit.stateTimer = 8.5;
    unit.rallyCooldown = 14.0;
    const nav = buildNavPath(unit.pos, ally.pos);
    unit.navPath = nav.pts;
    unit.navNodeIds = nav.ids;
    // Immediately alert the teammate faintly over radio if close, then fully rally on arrival
    if (this.elapsed - this.lastRallyToastAt > 7.5 && this.onCallout) {
      this.lastRallyToastAt = this.elapsed;
      this.onCallout(`Riadó! ${unit.def.name} erősítésért sprintel: ${ally.def.name}`);
    }
  }

  private isCoverTaken(node: CoverNode, exclude: TacticalUnit): boolean {
    for (const e of this.enemies) {
      if (e === exclude || e.state === 'dead') continue;
      if (e.coverNode === node) return true;
      if (Math.hypot(e.pos.x - node.pos[0], e.pos.z - node.pos[2]) < 0.9 && Math.abs(e.pos.y - node.pos[1]) < 1.2) {
        return true;
      }
    }
    return false;
  }

  private pickBestCover(
    unit: TacticalUnit,
    threatPos: THREE.Vector3,
    preferDifferent = false,
  ): CoverNode | null {
    let best: CoverNode | null = null;
    let bestScore = -Infinity;

    for (const node of COVER_NODES) {
      if (preferDifferent && node === unit.coverNode) continue;
      if (this.isCoverTaken(node, unit)) continue;

      const dy = Math.abs(node.pos[1] - unit.pos.y);
      if (dy > 3.2) continue;

      const distFromUnit = Math.hypot(node.pos[0] - unit.pos.x, node.pos[2] - unit.pos.z);
      if (distFromUnit > 18.0) continue;

      const toThreatX = threatPos.x - node.pos[0];
      const toThreatZ = threatPos.z - node.pos[2];
      const distFromThreat = Math.hypot(toThreatX, toThreatZ);
      if (distFromThreat < 2.1 || distFromThreat > 32.0) continue;

      const dirX = toThreatX / distFromThreat;
      const dirZ = toThreatZ / distFromThreat;
      // Cover quality: how directly the obstacle sits between this position and the threat
      const align = node.protectDir[0] * dirX + node.protectDir[1] * dirZ;
      if (align < 0.15) continue;

      // Prefer ideal engagement range (6..16m), strong alignment, close sprint distance, & slight bonus for same floor
      const idealRangeScore = 1.0 - Math.min(1.0, Math.abs(distFromThreat - 10.5) / 14.0);
      const floorPenalty = dy > 0.8 ? -4.5 : 0;
      const kindBonus = node.kind === 'full' ? 1.15 : 0.9;
      const score = align * 8.5 + idealRangeScore * 3.0 + kindBonus - distFromUnit * 0.42 + floorPenalty;

      if (score > bestScore) {
        bestScore = score;
        best = node;
      }
    }
    return best;
  }

  private assignBestCover(
    unit: TacticalUnit,
    threatPos: THREE.Vector3,
    targetState: 'seek_cover' | 'flank_sprint' = 'seek_cover',
  ): boolean {
    const node = this.pickBestCover(unit, threatPos, targetState === 'flank_sprint');
    if (!node) return false;
    unit.coverNode = node;
    unit.state = targetState;
    unit.stateTimer = 5.5;
    unit.peekCount = 0;
    unit.leanSide = node.leanSides[Math.floor(Math.random() * node.leanSides.length)];
    const nav = buildNavPath(unit.pos, new THREE.Vector3(node.pos[0], node.pos[1], node.pos[2]));
    unit.navPath = nav.pts;
    unit.navNodeIds = nav.ids;
    return true;
  }

  private alertNearbyAllies(source: TacticalUnit, threatPos: THREE.Vector3, radius: number): void {
    for (const other of this.enemies) {
      if (other === source || other.state === 'dead') continue;
      if (other.pos.distanceTo(source.pos) <= radius) {
        other.lastKnownPos.copy(threatPos);
        other.hasLastKnown = true;
        if (other.state === 'patrol' || other.state === 'alert') {
          if (!this.assignBestCover(other, threatPos, 'seek_cover')) {
            other.state = 'alert';
            other.stateTimer = 5.0;
            const nav = buildNavPath(other.pos, threatPos);
            other.navPath = nav.pts;
            other.navNodeIds = nav.ids;
          }
        }
      }
    }
  }

  private respawnEnemy(unit: TacticalUnit, playerPos: THREE.Vector3 | null): void {
    unit.ragdoll.deactivate();
    let bestWp = unit.def.waypoints[0];
    if (playerPos) {
      let bestDist = -1;
      for (const wp of unit.def.waypoints) {
        const d = Math.hypot(wp[0] - playerPos.x, wp[2] - playerPos.z);
        if (d > bestDist) {
          bestDist = d;
          bestWp = wp;
        }
      }
    }
    unit.pos.set(bestWp[0], bestWp[1], bestWp[2]);
    // Re-randomize weapon on respawn for varied co-op encounters
    unit.weaponId = pickRandomWeapon();
    const spec = WEAPON_SPECS[unit.weaponId];
    unit.maxAmmo = spec.magSize;
    unit.ammo = spec.magSize;
    this.applyWeaponModel(unit);
    unit.hp = unit.maxHp;
    unit.reloadTimer = 0;
    unit.state = 'patrol';
    unit.wpIndex = (unit.def.waypoints.indexOf(bestWp) + 1) % unit.def.waypoints.length;
    unit.waitTimer = 0.7;
    unit.reactionTimer = unit.def.reactionBase;
    unit.burstLeft = 0;
    unit.fireCooldown = 0.65;
    unit.flashTimer = 0;
    unit.flinchTimer = 0;
    unit.hasLastKnown = false;
    unit.coverNode = null;
    unit.rallyTarget = null;
    unit.rallyCooldown = 0;
    unit.recentHits = [];
    unit.navPath = [];
    unit.navNodeIds = [];
    unit.parkourKind = null;
    unit.parkourTimer = 0;
    unit.parkourCooldown = 0;
    unit.ragdollMode = 'none';
    unit.ragdollReason = null;
    unit.ragdollTimer = 0;
    unit.slipCooldown = 0;
    unit.crouchBlend = 0;
    unit.leanBlend = 0;
    unit.sprintBlend = 0;
    unit.aimBlend = 0;
    unit.hitFlashMat.emissive.setHex(0x000000);
    unit.rig.flashMesh.visible = false;
    this.resetRigLocalPose(unit.rig);
    this.applyPose(unit, 0.016);
  }

  private resetRigLocalPose(rig: ArticulatedRig): void {
    rig.pelvis.position.set(0, 0.94, 0);
    rig.pelvis.quaternion.identity();
    rig.torso.position.set(0, 0.09, 0);
    rig.torso.quaternion.identity();
    rig.head.quaternion.identity();
    rig.upperArmL.quaternion.identity();
    rig.forearmL.quaternion.identity();
    rig.upperArmR.quaternion.identity();
    rig.forearmR.quaternion.identity();
    rig.thighL.quaternion.identity();
    rig.shinL.quaternion.identity();
    rig.thighR.quaternion.identity();
    rig.shinR.quaternion.identity();
  }

  private hasLineOfSight(eyePos: THREE.Vector3, targetPos: THREE.Vector3, walls: THREE.Object3D[]): boolean {
    _tmpDir.subVectors(targetPos, eyePos);
    const dist = _tmpDir.length();
    if (dist < 0.25) return true;
    _tmpDir.divideScalar(dist);
    _tmpRay.set(eyePos, _tmpDir);
    _tmpRay.far = dist - 0.14;
    const hit = _tmpRay.intersectObjects(walls, false)[0];
    return !hit;
  }

  private moveAlongPath(unit: TacticalUnit, speed: number, dt: number): boolean {
    if (unit.navPath.length === 0) {
      unit.movingSpeed = 0;
      return true;
    }
    const target = unit.navPath[0];
    const targetId = unit.navNodeIds[0] ?? '';
    const dx = target.x - unit.pos.x;
    const dz = target.z - unit.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.52) {
      const prevId = targetId;
      unit.navPath.shift();
      unit.navNodeIds.shift();
      if (unit.navPath.length === 0) {
        unit.movingSpeed = 0;
        return true;
      }
      // Check if the next nav edge is an explicit parkour vault / mantle / drop-jump!
      const nextId = unit.navNodeIds[0] ?? '';
      if (prevId && nextId && unit.parkourCooldown <= 0) {
        const edge = PARKOUR_EDGE_MAP.get(`${prevId}->${nextId}`);
        if (edge) {
          const endPos = unit.navPath[0];
          const midY = Math.max(unit.pos.y, endPos.y) + edge.midOffsetY - (edge.kind === 'vault' ? 0.35 : 0);
          this.startParkour(unit, edge.kind, endPos, midY, edge.dur);
          return false;
        }
      }
      return false;
    }

    const dirX = dx / d;
    const dirZ = dz / d;
    const targetYaw = Math.atan2(-dx, -dz);
    unit.yaw = this.lerpAngle(unit.yaw, targetYaw, dt * (speed > 4.0 ? 10.5 : 6.2));

    // Dynamic obstacle / ledge / drop parkour probe while sprinting or hurrying!
    if (speed >= ALERT_SPEED && unit.parkourCooldown <= 0 && d > 1.2) {
      if (this.tryDynamicParkour(unit, dirX, dirZ, d)) {
        return false;
      }
    }

    const step = Math.min(d, speed * dt);
    unit.pos.x += dirX * step;
    unit.pos.z += dirZ * step;
    unit.movingSpeed = speed;
    return false;
  }

  private startParkour(
    unit: TacticalUnit,
    kind: AIParkourKind,
    endPos: THREE.Vector3,
    midY: number,
    dur: number,
  ): void {
    unit.parkourKind = kind;
    unit.parkourTimer = 0;
    unit.parkourDur = dur;
    unit.parkourSide = Math.random() > 0.5 ? 1 : -1;
    unit.parkourCooldown = kind === 'vault' ? 1.35 : 1.75;
    unit.parkourStart.copy(unit.pos);
    unit.parkourEnd.copy(endPos);
    unit.parkourMid.set(
      (unit.pos.x + endPos.x) * 0.5,
      midY,
      (unit.pos.z + endPos.z) * 0.5,
    );
    const dx = endPos.x - unit.pos.x;
    const dz = endPos.z - unit.pos.z;
    if (dx * dx + dz * dz > 0.01) {
      unit.yaw = Math.atan2(-dx, -dz);
    }
    this.onParkour?.(kind, unit.pos);
  }

  private tryDynamicParkour(unit: TacticalUnit, dirX: number, dirZ: number, distToTarget: number): boolean {
    const feetY = unit.pos.y;
    const hNear = this.physics.getSupportHeight(
      unit.pos.x + dirX * 0.78,
      unit.pos.z + dirZ * 0.78,
      feetY + 1.85,
      0.22,
      0.55,
    );
    const hMid = this.physics.getSupportHeight(
      unit.pos.x + dirX * 1.48,
      unit.pos.z + dirZ * 1.48,
      feetY + 1.85,
      0.22,
      0.55,
    );
    const hFar = this.physics.getSupportHeight(
      unit.pos.x + dirX * 2.35,
      unit.pos.z + dirZ * 2.35,
      feetY + 1.85,
      0.22,
      0.55,
    );

    const riseNear = hNear - feetY;
    const riseMid = hMid - feetY;
    const topRise = Math.max(riseNear, riseMid);

    // 1. Vault straight over low cover/crate/desk/barrier into cover or sprint! (midY = 2*rise ensures Bézier peak clears top)
    if (distToTarget > 1.8 && topRise >= 0.44 && topRise <= 1.28 && hFar <= feetY + 0.36) {
      const endPos = new THREE.Vector3(
        unit.pos.x + dirX * 2.3,
        hFar,
        unit.pos.z + dirZ * 2.3,
      );
      this.startParkour(unit, 'vault', endPos, feetY + topRise * 2.0 + 0.38, 0.44);
      return true;
    }

    // 2. Mantle/climb up onto higher crate/porch/platform/ledge!
    if (distToTarget > 1.4 && riseMid >= 0.56 && riseMid <= 1.72 && Math.abs(hFar - hMid) < 0.35) {
      const endPos = new THREE.Vector3(
        unit.pos.x + dirX * 1.85,
        hMid,
        unit.pos.z + dirZ * 1.85,
      );
      this.startParkour(unit, 'mantle', endPos, hMid + riseMid * 0.35 + 0.65, 0.56);
      return true;
    }

    // 3. Athletic drop-jump off elevated ledge/porch/gallery!
    if (distToTarget > 1.5 && hMid < feetY - 0.85 && hFar < feetY - 0.85 && hFar >= -0.3) {
      const endPos = new THREE.Vector3(
        unit.pos.x + dirX * 2.25,
        hFar,
        unit.pos.z + dirZ * 2.25,
      );
      this.startParkour(unit, 'jump', endPos, Math.max(feetY, hFar) + 0.95, 0.48);
      return true;
    }

    return false;
  }

  private triggerUnitFall(
    unit: TacticalUnit,
    reason: 'slip' | 'recoil',
    impulseDir: THREE.Vector3,
    slipSide?: 'left' | 'right',
    propLabel?: string,
  ): void {
    if (unit.ragdollMode !== 'none' || unit.state === 'dead') return;
    unit.ragdollMode = 'falling';
    unit.ragdollReason = reason;
    unit.ragdollTimer = reason === 'recoil' ? 2.35 : 2.15;
    unit.slipCooldown = 3.2;
    unit.parkourKind = null;
    unit.rig.flashMesh.visible = false;
    const baseVel =
      reason === 'slip'
        ? new THREE.Vector3(impulseDir.x * unit.movingSpeed * 0.65, 0, impulseDir.z * unit.movingSpeed * 0.65)
        : new THREE.Vector3(0, 0, 0);
    unit.ragdoll.activate({
      feetPos: unit.pos.clone(),
      yaw: unit.yaw,
      pitch: 0,
      crouching: unit.crouchBlend > 0.5,
      baseVelocity: baseVel,
      reason,
      impulseDir: impulseDir.clone().normalize(),
      impulseStrength: reason === 'recoil' ? 1.25 : 1.05,
      hand: 'right',
      slipSide,
    });
    this.onFall?.(reason, unit.pos, propLabel);
    if (this.onCallout && this.elapsed - this.lastRallyToastAt > 5.0) {
      this.lastRallyToastAt = this.elapsed;
      this.onCallout(
        reason === 'recoil'
          ? `${unit.def.name} hátraesett a KSVK visszarúgásától!`
          : `${unit.def.name} megcsúszott ezen: ${propLabel ?? 'törmelék'}!`,
      );
    }
  }

  private syncRigFromRagdoll(unit: TacticalUnit): void {
    const { pelvis } = unit.ragdoll.bones;
    unit.rig.root.position.set(0, 0, 0);
    unit.rig.root.rotation.set(0, 0, 0);
    unit.rig.pelvis.position.set(pelvis.body.position.x, pelvis.body.position.y, pelvis.body.position.z);
    unit.rig.pelvis.quaternion.set(
      pelvis.body.quaternion.x,
      pelvis.body.quaternion.y,
      pelvis.body.quaternion.z,
      pelvis.body.quaternion.w,
    );
    unit.ragdoll.computeLocalQuat('pelvis', 'torso', _tmpQ);
    unit.rig.torso.quaternion.copy(_tmpQ);
    unit.ragdoll.computeLocalQuat('torso', 'head', _tmpQ);
    unit.rig.head.quaternion.copy(_tmpQ);
    unit.ragdoll.computeLocalQuat('torso', 'upperArmL', _tmpQ);
    unit.rig.upperArmL.quaternion.copy(_tmpQ);
    unit.ragdoll.computeLocalQuat('upperArmL', 'forearmL', _tmpQ);
    unit.rig.forearmL.quaternion.copy(_tmpQ);
    unit.ragdoll.computeLocalQuat('torso', 'upperArmR', _tmpQ);
    unit.rig.upperArmR.quaternion.copy(_tmpQ);
    unit.ragdoll.computeLocalQuat('upperArmR', 'forearmR', _tmpQ);
    unit.rig.forearmR.quaternion.copy(_tmpQ);
    unit.ragdoll.computeLocalQuat('pelvis', 'thighL', _tmpQ);
    unit.rig.thighL.quaternion.copy(_tmpQ);
    unit.ragdoll.computeLocalQuat('thighL', 'shinL', _tmpQ);
    unit.rig.shinL.quaternion.copy(_tmpQ);
    unit.ragdoll.computeLocalQuat('pelvis', 'thighR', _tmpQ);
    unit.rig.thighR.quaternion.copy(_tmpQ);
    unit.ragdoll.computeLocalQuat('thighR', 'shinR', _tmpQ);
    unit.rig.shinR.quaternion.copy(_tmpQ);
  }

  private fireWeapon(
    unit: TacticalUnit,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    distToPlayer: number,
    shootableWalls: THREE.Object3D[],
    onEnemyShot: (ev: EnemyShotEvent) => void,
  ): void {
    const spec = WEAPON_SPECS[unit.weaponId];
    unit.rig.root.updateMatrixWorld(true);
    unit.rig.muzzle.getWorldPosition(_muzzleWorld);

    // Same weapon physics as the player: real pellet count, spread, RPM, mag size, impulse, & KSVK unbraced recoil!
    const braced = unit.crouchBlend > 0.35 && unit.coverNode !== null;
    const baseSpread = braced ? spec.spreadAds : spec.spreadHip;
    const aiDispersion = (1.0 - unit.def.accuracy) * 0.055;
    const totalSpread = (baseSpread + aiDispersion) * (braced ? 0.9 : 1.15);

    const propMeshes = this.physics.props.map((pr) => pr.mesh);
    const damagePerPellet =
      unit.weaponId === 'ksvk'
        ? 44
        : unit.weaponId === 'toz34'
          ? 7.5
          : unit.weaponId === 'ak74m'
            ? 14
            : 12;

    for (let p = 0; p < spec.pellets; p++) {
      _aimTarget.set(
        playerPos.x + (Math.random() - 0.5) * 2 * totalSpread * distToPlayer,
        playerPos.y - 0.22 + (Math.random() - 0.5) * 2 * totalSpread * distToPlayer * 0.72,
        playerPos.z + (Math.random() - 0.5) * 2 * totalSpread * distToPlayer,
      );
      _shotDir.copy(_aimTarget).sub(_muzzleWorld).normalize();
      _tmpRay.set(_muzzleWorld, _shotDir);
      _tmpRay.far = MAX_ENEMY_RANGE;

      const wallHit = _tmpRay.intersectObjects(shootableWalls, false)[0];
      const propHit = propMeshes.length > 0 ? _tmpRay.intersectObjects(propMeshes, true)[0] : undefined;
      const wallDist = wallHit ? wallHit.distance : Infinity;
      const propDist = propHit ? propHit.distance : Infinity;
      const playerDist = this.rayHitPlayerCapsule(_muzzleWorld, _shotDir, playerPos, 0.36);

      const closestEnv = Math.min(wallDist, propDist);
      const hitPlayer = playerAlive && playerDist !== null && playerDist < closestEnv;
      const hitProp = !hitPlayer && propHit !== undefined && propDist <= wallDist;

      let endPoint: THREE.Vector3;
      if (hitPlayer) {
        endPoint = _muzzleWorld.clone().addScaledVector(_shotDir, playerDist!);
      } else if (hitProp && propHit) {
        endPoint = propHit.point.clone();
        // Apply EXACT player bullet impulse to hit dynamic debris props!
        let obj: THREE.Object3D | null = propHit.object;
        let matched: DynamicProp | undefined;
        while (obj && !matched) {
          matched = this.physics.props.find((pr) => pr.mesh === obj);
          obj = obj.parent;
        }
        if (matched) {
          this.physics.applyBulletImpulse(matched, propHit.point, _shotDir, spec.impulse);
        }
      } else if (wallHit) {
        endPoint = wallHit.point.clone();
      } else {
        endPoint = _muzzleWorld.clone().addScaledVector(_shotDir, 32);
      }

      onEnemyShot({
        origin: _muzzleWorld.clone(),
        endPoint,
        hitPlayer,
        damage: hitPlayer ? Math.round(damagePerPellet * (0.85 + Math.random() * 0.3)) : 0,
        shooterPos: unit.pos.clone(),
        weaponId: p === 0 ? unit.weaponId : undefined,
        impulse: spec.impulse,
      });
    }

    unit.rig.flashMesh.visible = true;
    unit.flashTimer = unit.weaponId === 'ksvk' ? 0.085 : 0.055;
    unit.ammo = Math.max(0, unit.ammo - 1);
    unit.burstLeft -= 1;

    const baseInterval = 60 / spec.rpm;
    unit.fireCooldown =
      unit.weaponId === 'ksvk'
        ? baseInterval + 0.45 + Math.random() * 0.55
        : unit.weaponId === 'toz34'
          ? baseInterval + 0.25 + Math.random() * 0.35
          : unit.burstLeft > 0
            ? Math.max(0.11, baseInterval * (1.05 + Math.random() * 0.25))
            : 0.6 + Math.random() * 0.45;

    if (unit.ammo <= 0) {
      unit.reloadTimer = spec.reloadSec * (1.0 + Math.random() * 0.18);
      unit.burstLeft = 0;
    }

    // Identical KSVK-94 unbraced recoil physics: firing without bracing throws the AI backward into a ragdoll fall!
    if (spec.requiresBrace && !braced) {
      const recoilDir = new THREE.Vector3(Math.sin(unit.yaw), 0, Math.cos(unit.yaw));
      this.triggerUnitFall(unit, 'recoil', recoilDir);
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    daylightFactor: number,
    shootableWalls: THREE.Object3D[],
    onEnemyShot: (ev: EnemyShotEvent) => void,
  ): void {
    this.elapsed += dt;
    const sightRange = 22 + THREE.MathUtils.clamp(daylightFactor, 0, 1) * 16;
    const fovCos = Math.cos(THREE.MathUtils.degToRad(68));

    for (const unit of this.enemies) {
      if (unit.flinchTimer > 0) {
        unit.flinchTimer = Math.max(0, unit.flinchTimer - dt);
        if (unit.flinchTimer === 0) unit.hitFlashMat.emissive.setHex(0x000000);
      }
      if (unit.rallyCooldown > 0) unit.rallyCooldown = Math.max(0, unit.rallyCooldown - dt);
      if (unit.parkourCooldown > 0) unit.parkourCooldown = Math.max(0, unit.parkourCooldown - dt);
      if (unit.slipCooldown > 0) unit.slipCooldown = Math.max(0, unit.slipCooldown - dt);

      if (unit.state === 'dead') {
        unit.respawnTimer -= dt;
        unit.ragdoll.update(dt, (x, z, y) => this.physics.getSupportHeight(x, z, y + 0.35, 0.25, 0.2));
        this.syncRigFromRagdoll(unit);
        if (unit.respawnTimer <= 0) this.respawnEnemy(unit, playerPos);
        continue;
      }

      // Active non-lethal ragdoll fall (debris sprint slip OR unbraced KSVK recoil knockdown!)
      if (unit.ragdollMode !== 'none') {
        unit.ragdollTimer -= dt;
        unit.ragdoll.update(dt, (x, z, y) => this.physics.getSupportHeight(x, z, y + 0.35, 0.25, 0.2));
        this.syncRigFromRagdoll(unit);
        if (unit.ragdollTimer <= 0) {
          const { pelvis } = unit.ragdoll.bones;
          const rx = pelvis.body.position.x;
          const rz = pelvis.body.position.z;
          const ry = this.physics.getSupportHeight(rx, rz, pelvis.body.position.y + 0.9, 0.25, 0.7);
          unit.pos.set(rx, ry, rz);
          unit.ragdoll.deactivate();
          unit.ragdollMode = 'none';
          unit.ragdollReason = null;
          this.resetRigLocalPose(unit.rig);
          unit.crouchBlend = 0.85;
          this.onFall?.('getup', unit.pos);
          // Immediately scramble into cover after getting up
          if (unit.hasLastKnown) {
            this.assignBestCover(unit, unit.lastKnownPos, 'seek_cover');
          }
        }
        continue;
      }

      if (unit.flashTimer > 0) {
        unit.flashTimer -= dt;
        if (unit.flashTimer <= 0) unit.rig.flashMesh.visible = false;
      }
      if (unit.fireCooldown > 0) unit.fireCooldown -= dt;
      if (unit.reloadTimer > 0) {
        unit.reloadTimer -= dt;
        if (unit.reloadTimer <= 0) unit.ammo = unit.maxAmmo;
      }

      // Active quadratic Bézier parkour arc (Vault / Mantle / Jump)
      if (unit.parkourKind) {
        unit.parkourTimer += dt;
        const u = Math.min(1, unit.parkourTimer / unit.parkourDur);
        const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        const inv = 1 - ease;
        unit.pos.set(
          inv * inv * unit.parkourStart.x + 2 * inv * ease * unit.parkourMid.x + ease * ease * unit.parkourEnd.x,
          inv * inv * unit.parkourStart.y + 2 * inv * ease * unit.parkourMid.y + ease * ease * unit.parkourEnd.y,
          inv * inv * unit.parkourStart.z + 2 * inv * ease * unit.parkourMid.z + ease * ease * unit.parkourEnd.z,
        );
        this.applyParkourPose(unit, u);
        if (u >= 1) {
          const landedKind = unit.parkourKind;
          unit.parkourKind = null;
          unit.crouchBlend = landedKind === 'vault' ? 0.8 : 0.45;
          const landY = this.physics.getSupportHeight(unit.pos.x, unit.pos.z, unit.pos.y + 0.85, 0.25, 0.7);
          unit.pos.y = landY;
          if (unit.navPath.length > 0 && Math.hypot(unit.navPath[0].x - unit.pos.x, unit.navPath[0].z - unit.pos.z) < 0.9) {
            unit.navPath.shift();
            unit.navNodeIds.shift();
          }
          if (landedKind === 'jump') this.onParkour?.('jump', unit.pos);
        }
        continue;
      }

      // Compute effective eye height & lateral lean offset for real cover peek LOS!
      const eyeH = 1.56 - unit.crouchBlend * 0.44;
      const sideX = Math.cos(unit.yaw) * unit.leanBlend * 0.34;
      const sideZ = -Math.sin(unit.yaw) * unit.leanBlend * 0.34;
      _tmpV1.set(unit.pos.x + sideX, unit.pos.y + eyeH, unit.pos.z + sideZ);
      _tmpV2.set(playerPos.x, playerPos.y - 0.14, playerPos.z);
      const distToPlayer = _tmpV1.distanceTo(_tmpV2);

      let canSee = false;
      if (playerAlive && distToPlayer <= sightRange && Math.abs(playerPos.y - (unit.pos.y + 1.3)) < 7.5) {
        const toPX = (playerPos.x - unit.pos.x) / Math.max(0.01, distToPlayer);
        const toPZ = (playerPos.z - unit.pos.z) / Math.max(0.01, distToPlayer);
        const fwdX = -Math.sin(unit.yaw);
        const fwdZ = -Math.cos(unit.yaw);
        const dot = fwdX * toPX + fwdZ * toPZ;
        const alreadyEngaged = unit.state !== 'patrol';
        if (dot >= fovCos || distToPlayer < 6.5 || alreadyEngaged) {
          canSee = this.hasLineOfSight(_tmpV1, _tmpV2, shootableWalls);
        }
      }

      if (canSee) {
        unit.sawPlayerAt = this.elapsed;
        unit.lastKnownPos.copy(playerPos);
        unit.hasLastKnown = true;
        if (unit.state === 'patrol' || unit.state === 'alert') {
          this.alertNearbyAllies(unit, playerPos, 11.5);
          unit.reactionTimer = Math.max(0.18, unit.def.reactionBase * (distToPlayer < 9 ? 0.72 : 1.0));
          if (!this.assignBestCover(unit, playerPos, 'seek_cover')) {
            unit.state = 'peek_lean';
            unit.stateTimer = 2.2;
          }
        }
      }

      // ---- State Machine ----
      unit.movingSpeed = 0;
      const threatPos = unit.hasLastKnown ? unit.lastKnownPos : playerPos;

      switch (unit.state) {
        case 'patrol': {
          const wp = unit.def.waypoints[unit.wpIndex];
          const dx = wp[0] - unit.pos.x;
          const dz = wp[2] - unit.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.6) {
            unit.waitTimer -= dt;
            if (unit.waitTimer <= 0) {
              unit.wpIndex = (unit.wpIndex + 1) % unit.def.waypoints.length;
              unit.waitTimer = 1.0 + Math.random() * 2.0;
            }
          } else {
            const targetYaw = Math.atan2(-dx, -dz);
            unit.yaw = this.lerpAngle(unit.yaw, targetYaw, dt * 4.2);
            const step = Math.min(d, WALK_SPEED * dt);
            unit.pos.x += (dx / d) * step;
            unit.pos.z += (dz / d) * step;
            unit.movingSpeed = WALK_SPEED;
          }
          break;
        }

        case 'alert': {
          unit.stateTimer -= dt;
          if (unit.navPath.length > 0) {
            const arrived = this.moveAlongPath(unit, ALERT_SPEED, dt);
            if (arrived) {
              if (!this.assignBestCover(unit, threatPos, 'seek_cover')) {
                unit.stateTimer = Math.min(unit.stateTimer, 2.0);
              }
            }
          } else if (unit.hasLastKnown) {
            const dx = threatPos.x - unit.pos.x;
            const dz = threatPos.z - unit.pos.z;
            unit.yaw = this.lerpAngle(unit.yaw, Math.atan2(-dx, -dz), dt * 7.5);
          }
          if (unit.stateTimer <= 0 && this.elapsed - unit.sawPlayerAt > 7.0) {
            unit.state = 'patrol';
            unit.coverNode = null;
          }
          break;
        }

        case 'seek_cover':
        case 'flank_sprint': {
          unit.stateTimer -= dt;
          const arrived = this.moveAlongPath(unit, SPRINT_SPEED, dt);
          if (arrived || unit.stateTimer <= 0) {
            if (unit.coverNode) {
              unit.state = 'in_cover';
              unit.stateTimer = 0.85 + Math.random() * 1.15;
            } else {
              unit.state = 'peek_lean';
              unit.stateTimer = 2.0;
            }
          }
          break;
        }

        case 'in_cover': {
          unit.stateTimer -= dt;
          // Face threat direction smoothly while crouching/tucked behind obstacle
          const dx = threatPos.x - unit.pos.x;
          const dz = threatPos.z - unit.pos.z;
          unit.yaw = this.lerpAngle(unit.yaw, Math.atan2(-dx, -dz), dt * 8.0);

          // Check if player flanked around this cover!
          if (unit.coverNode) {
            const dLen = Math.max(0.01, Math.hypot(dx, dz));
            const align =
              unit.coverNode.protectDir[0] * (dx / dLen) + unit.coverNode.protectDir[1] * (dz / dLen);
            if (align < 0.08 && this.elapsed - unit.sawPlayerAt < 4.0) {
              // Cover compromised — sprint to a new cover node!
              this.assignBestCover(unit, threatPos, 'flank_sprint');
              break;
            }
          }

          if (unit.reloadTimer <= 0 && unit.stateTimer <= 0) {
            if (this.elapsed - unit.sawPlayerAt > 11.0) {
              unit.state = 'alert';
              unit.stateTimer = 4.0;
              unit.coverNode = null;
            } else if (unit.peekCount >= 3 && Math.random() < unit.def.aggression) {
              if (!this.assignBestCover(unit, threatPos, 'flank_sprint')) {
                unit.state = 'peek_lean';
                unit.stateTimer = 1.65;
                unit.peekCount = 0;
              }
            } else {
              unit.state = 'peek_lean';
              unit.stateTimer = 1.55 + Math.random() * 0.95;
              unit.peekCount += 1;
              if (unit.coverNode) {
                unit.leanSide =
                  unit.coverNode.leanSides[Math.floor(Math.random() * unit.coverNode.leanSides.length)];
              }
            }
          }
          break;
        }

        case 'peek_lean': {
          unit.stateTimer -= dt;
          const dx = threatPos.x - unit.pos.x;
          const dz = threatPos.z - unit.pos.z;
          unit.yaw = this.lerpAngle(unit.yaw, Math.atan2(-dx, -dz), dt * 10.0);

          if (unit.reactionTimer > 0) {
            unit.reactionTimer = Math.max(0, unit.reactionTimer - dt);
          } else if (canSee && unit.reloadTimer <= 0 && unit.fireCooldown <= 0 && distToPlayer <= MAX_ENEMY_RANGE) {
            if (unit.burstLeft <= 0) unit.burstLeft = 2 + Math.floor(Math.random() * 3);
            this.fireWeapon(unit, playerPos, playerAlive, distToPlayer, shootableWalls, onEnemyShot);
          }

          // Duck back into cover after burst, reload, or peek duration
          if (unit.reloadTimer > 0 || unit.stateTimer <= 0) {
            if (unit.coverNode) {
              unit.state = 'in_cover';
              unit.stateTimer = unit.reloadTimer > 0 ? unit.reloadTimer + 0.3 : 1.0 + Math.random() * 1.1;
            } else if (!this.assignBestCover(unit, threatPos, 'seek_cover')) {
              unit.stateTimer = 1.6;
            }
          }
          break;
        }

        case 'retreat_ally': {
          unit.stateTimer -= dt;
          const ally = unit.rallyTarget;
          if (!ally || ally.state === 'dead') {
            const nextAlly = this.findNearestAlly(unit, 3.5, 38.0);
            if (nextAlly) {
              unit.rallyTarget = nextAlly;
              const nav = buildNavPath(unit.pos, nextAlly.pos);
              unit.navPath = nav.pts;
              unit.navNodeIds = nav.ids;
            } else {
              this.assignBestCover(unit, threatPos, 'seek_cover');
              break;
            }
          } else {
            const distToAlly = unit.pos.distanceTo(ally.pos);
            const arrived = this.moveAlongPath(unit, RETREAT_SPEED, dt);
            if (distToAlly < 4.2 || arrived || unit.stateTimer <= 0) {
              // Bring the teammate directly into the fight!
              ally.lastKnownPos.copy(threatPos);
              ally.hasLastKnown = true;
              ally.sawPlayerAt = this.elapsed;
              if (ally.state === 'patrol' || ally.state === 'alert') {
                if (!this.assignBestCover(ally, threatPos, 'seek_cover')) {
                  ally.state = 'peek_lean';
                  ally.stateTimer = 2.2;
                }
              }
              this.alertNearbyAllies(ally, threatPos, 11.0);
              unit.rallyTarget = null;
              if (!this.assignBestCover(unit, threatPos, 'seek_cover')) {
                unit.state = 'in_cover';
                unit.stateTimer = 1.4;
              }
            }
          }
          break;
        }
      }

      // Sprint slip-and-fall hazard: exact same cannon-es debris tripping as the player!
      if (unit.slipCooldown <= 0 && unit.movingSpeed >= 4.15 && !unit.parkourKind) {
        const velX = -Math.sin(unit.yaw) * unit.movingSpeed;
        const velZ = -Math.cos(unit.yaw) * unit.movingSpeed;
        const slip = this.physics.checkFootSlip(
          new THREE.Vector3(unit.pos.x, unit.pos.y + 1.56, unit.pos.z),
          new THREE.Vector3(velX, 0, velZ),
          1.56,
          true,
          null,
        );
        if (slip) {
          this.triggerUnitFall(unit, 'slip', slip.slipDir, slip.side, slip.prop.label);
          continue;
        }
      }

      // Snap foot Y smoothly to actual floor / stairs / upper gallery slab
      const floorY = this.physics.getSupportHeight(unit.pos.x, unit.pos.z, unit.pos.y + 0.85, 0.25, 0.7);
      unit.pos.y = THREE.MathUtils.lerp(unit.pos.y, floorY, Math.min(1, dt * 15));

      this.applyPose(unit, dt);
    }
  }

  private applyParkourPose(unit: TacticalUnit, u: number): void {
    const rig = unit.rig;
    const arc = Math.sin(u * Math.PI);
    rig.root.position.copy(unit.pos);
    rig.root.rotation.set(0, unit.yaw, 0);

    if (unit.parkourKind === 'vault') {
      const side = unit.parkourSide;
      // Athletic one-hand vault: hip swing sideways, torso pitched forward, left brace arm down, tucked legs!
      rig.pelvis.position.set(side * 0.14 * arc, 0.94 - 0.14 * arc, 0);
      rig.pelvis.rotation.set(-0.22 * arc, 0, side * 0.42 * arc);
      rig.torso.position.set(0, 0.09, 0);
      rig.torso.rotation.set(-0.48 * arc, 0, side * 0.28 * arc);
      rig.head.rotation.set(0.32 * arc, 0, -side * 0.22 * arc);
      rig.thighL.rotation.x = 1.05 * arc;
      rig.thighR.rotation.x = 0.85 * arc;
      rig.shinL.rotation.x = -1.55 * arc;
      rig.shinR.rotation.x = -1.35 * arc;
      rig.upperArmL.rotation.x = -0.35 * arc;
      rig.forearmL.rotation.x = 0.25 * arc;
      rig.upperArmR.rotation.x = 0.75 * arc;
      rig.forearmR.rotation.x = 0.35 * arc;
    } else if (unit.parkourKind === 'mantle') {
      // Ledge climb: both arms reach upward/forward to grab edge, deep forward heave, trailing leg kick!
      const reach = Math.sin(Math.min(1, u * 1.4) * Math.PI);
      const pull = Math.max(0, (u - 0.35) / 0.65);
      rig.pelvis.position.set(0, 0.94 - 0.16 * arc, 0);
      rig.pelvis.rotation.set(-0.18 * arc, 0, 0);
      rig.torso.position.set(0, 0.09, 0);
      rig.torso.rotation.set(-0.56 * arc, 0, 0);
      rig.head.rotation.set(0.35 * arc, 0, 0);
      rig.upperArmL.rotation.x = THREE.MathUtils.lerp(2.25, 0.55, pull);
      rig.upperArmR.rotation.x = THREE.MathUtils.lerp(2.1, 0.85, pull);
      rig.forearmL.rotation.x = 0.35 * reach;
      rig.forearmR.rotation.x = 0.3 * reach;
      rig.thighL.rotation.x = 0.98 * arc;
      rig.shinL.rotation.x = -1.52 * arc;
      rig.thighR.rotation.x = -0.42 * reach + 0.65 * pull;
      rig.shinR.rotation.x = -0.95 * arc;
    } else {
      // Running jump / ledge drop: dynamic staggered tuck & balancing arms
      rig.pelvis.position.set(0, 0.94 - 0.08 * arc, 0);
      rig.pelvis.rotation.set(0, 0, 0);
      rig.torso.position.set(0, 0.09, 0);
      rig.torso.rotation.set(-0.28 * arc, 0, 0);
      rig.head.rotation.set(0.18 * arc, 0, 0);
      rig.thighL.rotation.x = 0.92 * arc;
      rig.shinL.rotation.x = -1.35 * arc;
      rig.thighR.rotation.x = -0.42 * arc;
      rig.shinR.rotation.x = -0.82 * arc;
      rig.upperArmL.rotation.x = 0.85 * arc;
      rig.upperArmR.rotation.x = 0.72 * arc;
      rig.forearmL.rotation.x = 0.32;
      rig.forearmR.rotation.x = 0.25;
    }
  }

  private applyPose(unit: TacticalUnit, dt: number): void {
    const isSprinting =
      (unit.state === 'seek_cover' || unit.state === 'flank_sprint' || unit.state === 'retreat_ally') &&
      unit.movingSpeed > 3.5;

    let targetCrouch = 0;
    let targetLean = 0;
    let targetAim = 0;

    if (unit.state === 'in_cover') {
      targetCrouch = unit.coverNode?.kind === 'low' ? 1.0 : 0.42;
      targetLean = 0;
      targetAim = 0.25;
    } else if (unit.state === 'peek_lean') {
      if (unit.coverNode?.kind === 'low') {
        // Rise up from behind crate/desk to shoot over cover
        targetCrouch = 0.14;
        targetLean = unit.leanSide * 0.22;
      } else {
        // Deep tactical lean around pillar / wall corner / cabinet!
        targetCrouch = 0.28;
        targetLean = unit.leanSide * 1.0;
      }
      targetAim = 1.0;
    } else if (unit.state === 'alert') {
      targetCrouch = 0.12;
      targetAim = 0.75;
    } else if (isSprinting) {
      targetCrouch = unit.state === 'retreat_ally' ? 0.18 : 0.08;
      targetAim = 0.0;
    }

    const blend = Math.min(1, dt * 9.5);
    unit.crouchBlend = THREE.MathUtils.lerp(unit.crouchBlend, targetCrouch, blend);
    unit.leanBlend = THREE.MathUtils.lerp(unit.leanBlend, targetLean, Math.min(1, dt * 11.0));
    unit.sprintBlend = THREE.MathUtils.lerp(unit.sprintBlend, isSprinting ? 1 : 0, blend);
    unit.aimBlend = THREE.MathUtils.lerp(unit.aimBlend, targetAim, blend);

    const rig = unit.rig;
    rig.root.position.copy(unit.pos);
    rig.root.rotation.set(0, unit.yaw, 0);

    // Pelvis height & slight lateral weight shift during lean
    const pelvisY = 0.94 - unit.crouchBlend * 0.34 - Math.abs(unit.leanBlend) * 0.04;
    rig.pelvis.position.set(unit.leanBlend * 0.08, pelvisY, 0);
    rig.pelvis.rotation.set(0, 0, -unit.leanBlend * 0.08);

    // Torso tactical lean (lateral shift + roll), forward crouch/sprint hunch (-X tilts +Y toward -Z), backward flinch (+X)
    const flinch = unit.flinchTimer > 0 ? 0.22 : 0;
    const forwardPitch = -(unit.sprintBlend * 0.28 + unit.crouchBlend * 0.22) + flinch;
    rig.torso.position.set(unit.leanBlend * 0.22, 0.09, 0);
    rig.torso.rotation.set(forwardPitch, 0, -unit.leanBlend * 0.32);

    // Head counter-tilt so eyes stay level while leaning around corners or hunching forward
    rig.head.rotation.set(-forwardPitch * 0.45, 0, -unit.leanBlend * 0.12);

    // Legs: sprint vs walk vs crouch squat (+X swings downward leg forward toward -Z; -X bends shin backward toward +Z)
    if (unit.movingSpeed > 0.25) {
      const freq = unit.sprintBlend > 0.5 ? 13.5 : 8.2;
      unit.walkPhase += dt * freq;
      const amp = 0.44 + unit.sprintBlend * 0.36;
      const swing = Math.sin(unit.walkPhase) * amp;
      const crouchKnee = unit.crouchBlend * 0.52;
      rig.thighL.rotation.x = swing + crouchKnee;
      rig.thighR.rotation.x = -swing + crouchKnee;
      rig.shinL.rotation.x = -Math.max(0, -swing * 0.78) - crouchKnee * 1.55;
      rig.shinR.rotation.x = -Math.max(0, swing * 0.78) - crouchKnee * 1.55;
      // Subtle vertical running bounce
      rig.pelvis.position.y += Math.abs(Math.sin(unit.walkPhase)) * (0.025 + unit.sprintBlend * 0.035);
    } else {
      const crouchKnee = unit.crouchBlend * 0.88;
      rig.thighL.rotation.x = THREE.MathUtils.lerp(rig.thighL.rotation.x, crouchKnee, blend);
      rig.thighR.rotation.x = THREE.MathUtils.lerp(rig.thighR.rotation.x, crouchKnee * 0.72, blend);
      rig.shinL.rotation.x = THREE.MathUtils.lerp(rig.shinL.rotation.x, -crouchKnee * 1.52, blend);
      rig.shinR.rotation.x = THREE.MathUtils.lerp(rig.shinR.rotation.x, -crouchKnee * 1.24, blend);
    }

    // Arms: raised rifle ADS vs tucked reload vs sprint low-ready
    const armRun = unit.sprintBlend * Math.sin(unit.walkPhase) * 0.28;
    if (unit.reloadTimer > 0) {
      rig.upperArmR.rotation.x = THREE.MathUtils.lerp(rig.upperArmR.rotation.x, 0.82, blend);
      rig.forearmR.rotation.x = THREE.MathUtils.lerp(rig.forearmR.rotation.x, 0.42, blend);
      rig.upperArmL.rotation.x = THREE.MathUtils.lerp(rig.upperArmL.rotation.x, 0.96, blend);
      rig.upperArmL.rotation.z = THREE.MathUtils.lerp(rig.upperArmL.rotation.z, 0.48, blend);
    } else {
      const rUpper = THREE.MathUtils.lerp(0.45 + armRun, 1.42, unit.aimBlend);
      const rFore = THREE.MathUtils.lerp(0.42, 0.08, unit.aimBlend);
      const lUpper = THREE.MathUtils.lerp(0.28 - armRun * 0.6, 1.08, unit.aimBlend);
      const lZ = THREE.MathUtils.lerp(0.08, 0.42, unit.aimBlend);
      rig.upperArmR.rotation.x = THREE.MathUtils.lerp(rig.upperArmR.rotation.x, rUpper, blend);
      rig.forearmR.rotation.x = THREE.MathUtils.lerp(rig.forearmR.rotation.x, rFore, blend);
      rig.upperArmL.rotation.x = THREE.MathUtils.lerp(rig.upperArmL.rotation.x, lUpper, blend);
      rig.upperArmL.rotation.z = THREE.MathUtils.lerp(rig.upperArmL.rotation.z, lZ, blend);
    }
  }

  private rayHitPlayerCapsule(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    playerEye: THREE.Vector3,
    radius: number,
  ): number | null {
    const center = _tmpV1.set(playerEye.x, playerEye.y - 0.72, playerEye.z);
    const ocX = center.x - origin.x;
    const ocY = center.y - origin.y;
    const ocZ = center.z - origin.z;
    const t = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
    if (t < 0) return null;
    const px = origin.x + dir.x * t;
    const py = origin.y + dir.y * t;
    const pz = origin.z + dir.z * t;
    if (py < playerEye.y - 1.66 || py > playerEye.y + 0.14) return null;
    const dx = px - playerEye.x;
    const dz = pz - playerEye.z;
    if (dx * dx + dz * dz <= radius * radius) return t;
    return null;
  }

  private lerpAngle(cur: number, target: number, alpha: number): number {
    let diff = ((target - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return cur + diff * Math.min(1, alpha);
  }

  public dispose(): void {
    for (const e of this.enemies) e.ragdoll.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
