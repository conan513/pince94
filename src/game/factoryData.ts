import { FactorySpawnId } from './types';

export interface FactorySpawnDef {
  id: FactorySpawnId;
  label: string;
  subtitle: string;
  pos: [number, number, number];
  yaw: number;
  floor: 'tunnel' | 'ground' | 'upper';
}

export interface FactoryExtractDef {
  id: string;
  label: string;
  sublabel: string;
  pos: [number, number, number];
  floor: 'tunnel' | 'ground' | 'upper';
}

export const FACTORY_WORLD = {
  minX: -42,
  maxX: 42,
  minZ: -34,
  maxZ: 34,
} as const;

export const FACTORY_LEVELS = {
  tunnel: 0.0,
  ground: 3.6,
  f2: 7.2,
  f3: 10.8,
  roof: 17.0,
} as const;

export const FACTORY_SPAWNS: FactorySpawnDef[] = [
  {
    id: 'forklifts',
    label: 'Targoncák (Red Blinker)',
    subtitle: 'ÉNy-i csarnok · rálátás a Glass Hallra és Gate 3-ra',
    pos: [-29.0, FACTORY_LEVELS.ground + 1.68, -14.5],
    yaw: -Math.PI / 2,
    floor: 'ground',
  },
  {
    id: 'glass_hall',
    label: 'Üvegfolyosó (Glass Hall)',
    subtitle: 'Északi ablakos folyosó az Iroda 1F felé',
    pos: [12.0, FACTORY_LEVELS.ground + 1.68, -24.5],
    yaw: Math.PI / 2,
    floor: 'ground',
  },
  {
    id: 'silos',
    label: 'Silók / Blue Container',
    subtitle: 'Vegyszertartályok és a vörös fülke tövében',
    pos: [-11.5, FACTORY_LEVELS.ground + 1.68, 9.5],
    yaw: -0.28,
    floor: 'ground',
  },
  {
    id: 'office_1f',
    label: 'Iroda 1F (Zuhanyzó)',
    subtitle: 'Keleti blokk · U-fordulós lépcsőházak a 3F Safe-hez',
    pos: [30.5, FACTORY_LEVELS.ground + 1.68, 7.5],
    yaw: Math.PI / 2,
    floor: 'ground',
  },
  {
    id: 'tunnels',
    label: 'Alagutak (Camera Bunker)',
    subtitle: 'Föld alatti boltozott csőrendszer · Cellars felé',
    pos: [-4.5, FACTORY_LEVELS.tunnel + 1.68, 2.5],
    yaw: -Math.PI / 2,
    floor: 'tunnel',
  },
];

export const FACTORY_EXTRACTS: FactoryExtractDef[] = [
  {
    id: 'gate3',
    label: 'Gate 3 kijárat',
    sublabel: 'Kettős acélajtó · vörös előtér · kivonulás a Pince-94-be',
    pos: [-39.6, FACTORY_LEVELS.ground, -26.8],
    floor: 'ground',
  },
  {
    id: 'gate0',
    label: 'Gate 0 kijárat',
    sublabel: 'DNy-i rakodókapu · kivonulás a búvóhelyre',
    pos: [-39.6, FACTORY_LEVELS.ground, 25.5],
    floor: 'ground',
  },
  {
    id: 'cellars',
    label: 'Cellars (Pince kijárat)',
    sublabel: 'Föld alatti páncélajtó · kivonulás a búvóhelyre',
    pos: [14.5, FACTORY_LEVELS.tunnel, 21.5],
    floor: 'tunnel',
  },
  {
    id: 'med_tent',
    label: 'Med Tent Gate',
    sublabel: 'Déli egészségügyi udvar · kivonulás',
    pos: [-3.0, FACTORY_LEVELS.ground, 31.6],
    floor: 'ground',
  },
  {
    id: 'office_window',
    label: 'Office Window (3F)',
    sublabel: '3. emeleti irodai ablak · kivonulás a búvóhelyre',
    pos: [30.5, FACTORY_LEVELS.f3, 22.4],
    floor: 'upper',
  },
];
