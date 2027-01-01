export type StationId =
  | 'generator'
  | 'stash'
  | 'workbench'
  | 'medstation'
  | 'ventilation'
  | 'security'
  | 'range';

export type ItemCategory =
  | 'weapon'
  | 'ammo'
  | 'med'
  | 'food'
  | 'tool'
  | 'electronics'
  | 'valuable';

export type ItemDefId =
  | 'ak74m'
  | 'makarov'
  | 'toz34'
  | 'ammo_545'
  | 'ammo_9x18'
  | 'ammo_12g'
  | 'tushonka'
  | 'vodka'
  | 'condensed_milk'
  | 'ai2_medkit'
  | 'salewa'
  | 'bandage'
  | 'car_battery'
  | 'spark_plug'
  | 'bolts'
  | 'duct_tape'
  | 'wires'
  | 'toolbox'
  | 'fuel_can'
  | 'radio_r105'
  | 'gas_mask'
  | 'watches'
  | 'copper_coil'
  | 'syringe';

export interface ItemDef {
  id: ItemDefId;
  name: string;
  shortName: string;
  category: ItemCategory;
  width: number;
  height: number;
  weightKg: number;
  valueRub: number;
  maxStack: number;
  rarity: 'common' | 'uncommon' | 'rare';
  description: string;
  accentColor: string;
  meshKind:
    | 'rifle'
    | 'pistol'
    | 'ammo'
    | 'can'
    | 'bottle'
    | 'medkit'
    | 'battery'
    | 'radio'
    | 'fuel'
    | 'toolbox'
    | 'mask'
    | 'small';
}

export interface StashItem {
  uid: string;
  defId: ItemDefId;
  x: number;
  y: number;
  rotated: boolean;
  quantity: number;
}

export interface StationCost {
  rubles: number;
  items: { defId: ItemDefId; qty: number }[];
}

export interface StationLevelDef {
  level: number;
  title: string;
  summary: string;
  cost: StationCost | null; // null for level 1 (base)
  bonusLabel: string;
}

export interface StationDef {
  id: StationId;
  name: string;
  subtitle: string;
  maxLevel: number;
  levels: StationLevelDef[];
  interactionHint: string;
}

export type StationLevels = Record<StationId, number>;

export type AntiAliasingMode = 'smaa_msaa' | 'smaa' | 'fxaa' | 'off';

export interface GraphicsSettings {
  upscaleMode: 'ultra' | 'quality' | 'balanced' | 'performance';
  antiAliasing?: AntiAliasingMode;
  sharpness: number; // 0..1
  exposure: number; // 0.7..1.6
  bloomEnabled: boolean;
  filmGrain: number; // 0..1
  fov: number; // 65..95
  sensitivity: number; // 0.4..2.0
  shadowsEnabled: boolean;
  dustEnabled: boolean;
  audioEnabled: boolean;
  masterVolume: number; // 0..1
  musicEnabled?: boolean;
  musicVolume?: number; // 0..1
  showColliders?: boolean;
  bodycamOptics?: number; // 0..1 (fisheye distortion, edge CA, lens housing)
  motionBlur?: boolean; // directional/radial camera turn & sprint motion blur
  lensEffects?: boolean; // dynamic ISO noise, halation, glass dust & muzzle blowout
  lensDirt?: number; // 0..1 (protective glass smudges, droplets, scratches, dust)
  lensFlare?: number; // 0..1 (optical ghosts, anamorphic streak, bright glare veil)
  contrast?: number; // 0.8..1.6 (filmic S-curve contrast)
  eyeAdaptation?: boolean; // dynamic auto-exposure / eye adaptation
  ssaoEnabled?: boolean; // screen-space ambient occlusion
  timeOfDayMode?: 'realtime' | 'cycle' | 'manual';
  timeOfDayHour?: number; // 0..24
  timeCycleSpeed?: number; // game hours per real second when mode === 'cycle'
  texturePack?: 'modernarch' | 'procedural';
}

export type ActivePanel =
  | 'none'
  | 'stash'
  | 'upgrades'
  | 'graphics'
  | 'raid'
  | 'time'
  | 'factory_map'
  | 'coop';

export type MapId = 'hideout' | 'factory' | 'unrecord';

export type FactorySpawnId =
  | 'forklifts'
  | 'glass_hall'
  | 'silos'
  | 'office_1f'
  | 'tunnels';

export type FactoryFloorId = 'tunnel' | 'ground' | 'upper';

export type PropMaterialSound = 'metal' | 'wood' | 'glass' | 'rubber' | 'plastic';

export type WeaponId = 'makarov' | 'ak74m' | 'toz34' | 'ksvk';

export type WeaponHand = 'right' | 'left';

export type FireMode = 'semi' | 'auto';

export type ReloadState = 'calm' | 'stressed';

export type RagdollState = 'standing' | 'falling' | 'down' | 'recovering';

export type FallReason = 'recoil' | 'slip' | null;

export type ParkourAction = 'none' | 'vault' | 'mantle' | 'slide' | 'roll';

export interface ParkourHudState {
  active: boolean;
  action: ParkourAction;
  running: boolean;
  elapsedSec: number;
  bestSec: number | null;
  checkpoint: number;
  totalCheckpoints: number;
  hint: string | null;
}

export type ReloadVariantId =
  | 'tactical_calm'
  | 'deliberate_rock'
  | 'smooth_breech'
  | 'magwell_miss'
  | 'slippery_grip'
  | 'short_stroke'
  | 'panic_slap';

export interface WeaponHudState {
  weaponId: WeaponId;
  name: string;
  caliber: string;
  ammo: number;
  magSize: number;
  fireMode: FireMode;
  canToggleAuto: boolean;
  reloading: boolean;
  reloadState: ReloadState | null;
  reloadVariantLabel: string | null;
  reloadProgress: number; // 0..1
  stress: number; // 0..1
  aiming: boolean;
  requiresBrace?: boolean;
  bipodDeployed?: boolean;
  canBrace?: boolean;
  scoped?: boolean;
}

export interface RangeHudStats {
  inRange: boolean;
  hits: number;
  shots: number;
  score: number;
  targetDistance: 5 | 10 | 15;
  lastHitLabel: string | null;
}

export interface InteractTarget {
  kind: 'station' | 'prop' | 'raid_door' | 'range_control' | 'extract';
  id: string;
  label: string;
  sublabel: string;
  stationId?: StationId;
  action?: 'cycle_dist' | 'reset_targets' | 'bench';
  extractId?: string;
}

export interface RaidLootResult {
  zoneName: string;
  durationLabel: string;
  rublesFound: number;
  itemsFound: { defId: ItemDefId; quantity: number }[];
  storedCount: number;
  soldOverflowRub: number;
}

export interface HideoutSaveState {
  version: number;
  rubles: number;
  stations: StationLevels;
  stash: StashItem[];
  raidsCompleted: number;
  graphics: GraphicsSettings;
}

export interface EngineTelemetry {
  fps: number;
  frameMs: number;
  rendererLabel: string;
  isSoftwareGl: boolean;
  propCount: number;
  flashlightOn: boolean;
  crouching: boolean;
  pointerLocked: boolean;
  holdingPropLabel: string | null;
  playerZone: string;
  weapon: WeaponHudState | null;
  rangeStats: RangeHudStats;
  ragdollState?: RagdollState;
  fallReason?: FallReason;
  dominantHand?: WeaponHand;
  parkour?: ParkourHudState;
  timeOfDayLabel?: string;
  timeOfDayClock?: string;
  timeOfDayHour?: number;
  sunElevationDeg?: number;
  activeMap?: MapId;
  playerMapPos?: { x: number; y: number; z: number; yaw: number };
  playerHp?: number;
  enemyAlive?: number;
  enemyTotal?: number;
  enemyKills?: number;
  damageFlash?: number;
  coopRoomCode?: string | null;
  coopPlayerCount?: number;
  heartRateBpm?: number;
  musicTier?: 'slow' | 'mid' | 'fast';
  musicTrack?: string;
}
