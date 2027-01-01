import {
  GraphicsSettings,
  HideoutSaveState,
  ItemDef,
  ItemDefId,
  StationDef,
  StationId,
  StashItem,
} from './types';

export const SAVE_STORAGE_KEY = 'pince94_hideout_save_v1';
export const STASH_COLS = 10;

export function getStashRows(stashLevel: number): number {
  if (stashLevel >= 3) return 10;
  if (stashLevel === 2) return 7;
  return 5;
}

export const ITEM_DEFS: Record<ItemDefId, ItemDef> = {
  ak74m: {
    id: 'ak74m',
    name: 'AK-74M gépkarabély',
    shortName: 'AK-74M',
    category: 'weapon',
    width: 4,
    height: 2,
    weightKg: 3.4,
    valueRub: 38500,
    maxStack: 1,
    rarity: 'rare',
    description: '1991-es szovjet szabványú 5,45×39 mm-es gépkarabély behajtható tusával.',
    accentColor: '#9c7849',
    meshKind: 'rifle',
  },
  makarov: {
    id: 'makarov',
    name: 'PM Makarov pisztoly',
    shortName: 'PM',
    category: 'weapon',
    width: 2,
    height: 1,
    weightKg: 0.73,
    valueRub: 8900,
    maxStack: 1,
    rarity: 'common',
    description: 'Megbízható, öreg 9×18 mm-es szolgálati maroklőfegyver bakelit markolattal.',
    accentColor: '#6d7379',
    meshKind: 'pistol',
  },
  toz34: {
    id: 'toz34',
    name: 'TOZ-34 vadászpuska',
    shortName: 'TOZ-34',
    category: 'weapon',
    width: 4,
    height: 1,
    weightKg: 3.15,
    valueRub: 18500,
    maxStack: 1,
    rarity: 'uncommon',
    description: 'Szovjet bock elrendezésű 12/70-es duplacsövű sörétes vadászpuska diófa tusával.',
    accentColor: '#7c5538',
    meshKind: 'rifle',
  },
  ammo_545: {
    id: 'ammo_545',
    name: '5,45×39 PS lőszer',
    shortName: '5.45 PS',
    category: 'ammo',
    width: 1,
    height: 1,
    weightKg: 0.42,
    valueRub: 4200,
    maxStack: 60,
    rarity: 'common',
    description: 'Acélmagvas katonai lőszer papírcsomagban, enyhén zsíros állapotban.',
    accentColor: '#5c6e4b',
    meshKind: 'ammo',
  },
  ammo_9x18: {
    id: 'ammo_9x18',
    name: '9×18 PM lőszer',
    shortName: '9x18 PM',
    category: 'ammo',
    width: 1,
    height: 1,
    weightKg: 0.35,
    valueRub: 1950,
    maxStack: 50,
    rarity: 'common',
    description: 'Régi raktárból származó pisztolylőszer kartondobozban.',
    accentColor: '#6f7254',
    meshKind: 'ammo',
  },
  ammo_12g: {
    id: 'ammo_12g',
    name: '12/70 sörétes lőszer',
    shortName: '12/70',
    category: 'ammo',
    width: 1,
    height: 1,
    weightKg: 0.48,
    valueRub: 2900,
    maxStack: 25,
    rarity: 'common',
    description: 'Piros műanyag hüvelyű durva sörét 12-es kaliberű puskákhoz.',
    accentColor: '#8d362d',
    meshKind: 'ammo',
  },
  tushonka: {
    id: 'tushonka',
    name: 'Marhahús konzerv (Tuszonka)',
    shortName: 'Tuszonka',
    category: 'food',
    width: 1,
    height: 1,
    weightKg: 0.45,
    valueRub: 4800,
    maxStack: 4,
    rarity: 'common',
    description: 'Zománcozott bádogdoboz, még mindig jól lezárva.',
    accentColor: '#a8643a',
    meshKind: 'can',
  },
  condensed_milk: {
    id: 'condensed_milk',
    name: 'Sűrített tej',
    shortName: 'Tej',
    category: 'food',
    width: 1,
    height: 1,
    weightKg: 0.38,
    valueRub: 6100,
    maxStack: 3,
    rarity: 'uncommon',
    description: 'Kék-fehér címkés klasszikus konzerv, nagy érték a kereskedőknél.',
    accentColor: '#486d8c',
    meshKind: 'can',
  },
  vodka: {
    id: 'vodka',
    name: 'Stolichnaya vodka',
    shortName: 'Vodka',
    category: 'food',
    width: 1,
    height: 2,
    weightKg: 0.82,
    valueRub: 9200,
    maxStack: 1,
    rarity: 'uncommon',
    description: 'Tiszta fertőtlenítő, cserealap vagy esti hangulatjavító.',
    accentColor: '#b5b8ba',
    meshKind: 'bottle',
  },
  ai2_medkit: {
    id: 'ai2_medkit',
    name: 'AI-2 elsősegély doboz',
    shortName: 'AI-2',
    category: 'med',
    width: 1,
    height: 1,
    weightKg: 0.18,
    valueRub: 4100,
    maxStack: 3,
    rarity: 'common',
    description: 'Narancssárga polgári védelmi gyógyszeres kazetta.',
    accentColor: '#c96f32',
    meshKind: 'medkit',
  },
  salewa: {
    id: 'salewa',
    name: 'Tábori elsősegély csomag',
    shortName: 'Salewa',
    category: 'med',
    width: 1,
    height: 2,
    weightKg: 0.65,
    valueRub: 15500,
    maxStack: 1,
    rarity: 'uncommon',
    description: 'Komplett kötszer, vérzéscsillapító és fertőtlenítő készlet.',
    accentColor: '#a6403c',
    meshKind: 'medkit',
  },
  bandage: {
    id: 'bandage',
    name: 'Steril pólya',
    shortName: 'Pólya',
    category: 'med',
    width: 1,
    height: 1,
    weightKg: 0.08,
    valueRub: 1600,
    maxStack: 5,
    rarity: 'common',
    description: 'Egyszerű pamut géztekercs viaszos papírban.',
    accentColor: '#b8b2a2',
    meshKind: 'small',
  },
  syringe: {
    id: 'syringe',
    name: 'Orvosi fecskendő készlet',
    shortName: 'Fecskendő',
    category: 'med',
    width: 1,
    height: 1,
    weightKg: 0.15,
    valueRub: 12400,
    maxStack: 2,
    rarity: 'uncommon',
    description: 'Lezárt steril injekciós csomag az orvosi sarok fejlesztéséhez.',
    accentColor: '#5c8c89',
    meshKind: 'small',
  },
  car_battery: {
    id: 'car_battery',
    name: 'Lada akkumulátor (12V)',
    shortName: 'Akkum.',
    category: 'electronics',
    width: 2,
    height: 2,
    weightKg: 14.5,
    valueRub: 29000,
    maxStack: 1,
    rarity: 'rare',
    description: 'Nehéz savas autóakkumulátor, nélkülözhetetlen a generátorhoz.',
    accentColor: '#484d52',
    meshKind: 'battery',
  },
  spark_plug: {
    id: 'spark_plug',
    name: 'Gyújtógyertya',
    shortName: 'Gyertya',
    category: 'tool',
    width: 1,
    height: 1,
    weightKg: 0.12,
    valueRub: 5400,
    maxStack: 4,
    rarity: 'common',
    description: 'Használható, tiszta elektródájú szovjet gyújtógyertya.',
    accentColor: '#b4aca0',
    meshKind: 'small',
  },
  bolts: {
    id: 'bolts',
    name: 'Acél csavarok és anyák',
    shortName: 'Csavarok',
    category: 'tool',
    width: 1,
    height: 1,
    weightKg: 0.6,
    valueRub: 6800,
    maxStack: 5,
    rarity: 'common',
    description: 'Különböző méretű M6–M10 csavarok zsíros vászonzacskóban.',
    accentColor: '#767a7d',
    meshKind: 'small',
  },
  duct_tape: {
    id: 'duct_tape',
    name: 'Szürke szigetelőszalag',
    shortName: 'Szalag',
    category: 'tool',
    width: 1,
    height: 1,
    weightKg: 0.25,
    valueRub: 4600,
    maxStack: 3,
    rarity: 'common',
    description: 'Minden pincei barkácsolás és csőfoltozás alapja.',
    accentColor: '#7f8488',
    meshKind: 'small',
  },
  wires: {
    id: 'wires',
    name: 'Rézkábel köteg',
    shortName: 'Kábel',
    category: 'electronics',
    width: 1,
    height: 1,
    weightKg: 0.4,
    valueRub: 5900,
    maxStack: 4,
    rarity: 'common',
    description: 'Gumiszigetelésű rézvezetékek a világításhoz és rádióhoz.',
    accentColor: '#b26b42',
    meshKind: 'small',
  },
  copper_coil: {
    id: 'copper_coil',
    name: 'Réz tekercs',
    shortName: 'Tekercs',
    category: 'electronics',
    width: 1,
    height: 2,
    weightKg: 1.4,
    valueRub: 18500,
    maxStack: 2,
    rarity: 'uncommon',
    description: 'Bontott transzformátorból kinyert vastag réztekercs.',
    accentColor: '#b8763e',
    meshKind: 'small',
  },
  toolbox: {
    id: 'toolbox',
    name: 'Vas szerszámosláda',
    shortName: 'Szerszámok',
    category: 'tool',
    width: 2,
    height: 2,
    weightKg: 5.8,
    valueRub: 21500,
    maxStack: 1,
    rarity: 'uncommon',
    description: 'Villáskulcsok, fogók, kalapács és satu-kiegészítők acél ládában.',
    accentColor: '#4c6578',
    meshKind: 'toolbox',
  },
  fuel_can: {
    id: 'fuel_can',
    name: 'Fém benzines kanna (10L)',
    shortName: 'Üzemanyag',
    category: 'tool',
    width: 2,
    height: 2,
    weightKg: 8.6,
    valueRub: 19800,
    maxStack: 1,
    rarity: 'uncommon',
    description: 'Katonai szabványú gázolajos kanna a generátor üzemeltetéséhez.',
    accentColor: '#6d7a52',
    meshKind: 'fuel',
  },
  radio_r105: {
    id: 'radio_r105',
    name: 'R-105 katonai rádió',
    shortName: 'R-105',
    category: 'electronics',
    width: 2,
    height: 2,
    weightKg: 4.5,
    valueRub: 31500,
    maxStack: 1,
    rarity: 'rare',
    description: 'Rövidhullámú szovjet adó-vevő antennával és jó állapotú csövekkel.',
    accentColor: '#56614d',
    meshKind: 'radio',
  },
  gas_mask: {
    id: 'gas_mask',
    name: 'GP-5 gázálarc szűrővel',
    shortName: 'GP-5',
    category: 'valuable',
    width: 2,
    height: 2,
    weightKg: 1.1,
    valueRub: 14200,
    maxStack: 1,
    rarity: 'uncommon',
    description: 'Eredeti szürke gumimaszk aktívszén-szűrővel.',
    accentColor: '#8d8f86',
    meshKind: 'mask',
  },
  watches: {
    id: 'watches',
    name: 'Aranyozott Raketa karóra',
    shortName: 'Raketa óra',
    category: 'valuable',
    width: 1,
    height: 1,
    weightKg: 0.09,
    valueRub: 27000,
    maxStack: 1,
    rarity: 'rare',
    description: 'Gyűjtői értékű 1990-es évek eleji mechanikus szovjet karóra.',
    accentColor: '#c9a34e',
    meshKind: 'small',
  },
};

export const STATION_ORDER: StationId[] = [
  'generator',
  'stash',
  'workbench',
  'range',
  'medstation',
  'ventilation',
  'security',
];

export const STATIONS: Record<StationId, StationDef> = {
  generator: {
    id: 'generator',
    name: 'Generátor',
    subtitle: 'Áramellátás és pincevilágítás',
    maxLevel: 3,
    interactionHint: 'Generátor kezelése',
    levels: [
      {
        level: 1,
        title: 'Hordozható aggregátor',
        summary: 'Egyetlen gyenge fényű kör és erős villogás.',
        cost: null,
        bonusLabel: '1.0 kW teljesítmény',
      },
      {
        level: 2,
        title: 'Felújított dízel egység',
        summary: 'Stabilabb áram, fényesebb fali lámpák és üzemanyag-hordó.',
        cost: {
          rubles: 25000,
          items: [
            { defId: 'spark_plug', qty: 1 },
            { defId: 'wires', qty: 1 },
          ],
        },
        bonusLabel: '3.5 kW teljesítmény',
      },
      {
        level: 3,
        title: 'AD-10 katonai generátor',
        summary: 'Teljes fényerejű búvóhely, burkolt vezérlőpult és stabil áram.',
        cost: {
          rubles: 65000,
          items: [
            { defId: 'car_battery', qty: 1 },
            { defId: 'fuel_can', qty: 1 },
            { defId: 'copper_coil', qty: 1 },
          ],
        },
        bonusLabel: '10 kW teljesítmény',
      },
    ],
  },
  stash: {
    id: 'stash',
    name: 'Raktár (Stash)',
    subtitle: 'Polcrendszer és fegyvertároló',
    maxLevel: 3,
    interactionHint: 'Raktár megnyitása',
    levels: [
      {
        level: 1,
        title: 'Rozsdás vaspolcok',
        summary: 'Alap 10×5 rácsos tároló és két fa láda.',
        cost: null,
        bonusLabel: '50 férőhely',
      },
      {
        level: 2,
        title: 'Bővített fém polcrendszer',
        summary: 'Új állványok, fegyverfal és 10×7 méretű raktár.',
        cost: {
          rubles: 30000,
          items: [
            { defId: 'bolts', qty: 2 },
            { defId: 'duct_tape', qty: 1 },
          ],
        },
        bonusLabel: '70 férőhely',
      },
      {
        level: 3,
        title: 'Páncélozott raktárzóna',
        summary: 'Teljes raktársor, nehéz katonai páncélszekrény és 10×10 rács.',
        cost: {
          rubles: 80000,
          items: [
            { defId: 'toolbox', qty: 1 },
            { defId: 'bolts', qty: 2 },
            { defId: 'wires', qty: 2 },
          ],
        },
        bonusLabel: '100 férőhely',
      },
    ],
  },
  workbench: {
    id: 'workbench',
    name: 'Műhely',
    subtitle: 'Fegyverjavítás és barkácsolás',
    maxLevel: 3,
    interactionHint: 'Műhely áttekintése',
    levels: [
      {
        level: 1,
        title: 'Régi fa munkaasztal',
        summary: 'Satu, egyszerű lámpa és alapvető kézi szerszámok.',
        cost: null,
        bonusLabel: 'Alap szerelés',
      },
      {
        level: 2,
        title: 'Felszerelt lakatos sarok',
        summary: 'Szerszámfal, acél borítás és tisztítóállvány AK-74M-hez.',
        cost: {
          rubles: 28000,
          items: [
            { defId: 'toolbox', qty: 1 },
            { defId: 'bolts', qty: 1 },
          ],
        },
        bonusLabel: 'Fegyvertisztítás + karbantartás',
      },
      {
        level: 3,
        title: 'Precíziós műhely',
        summary: 'Oszcilloszkóp, állványos fúrógép és erősebb munkalámpa.',
        cost: {
          rubles: 75000,
          items: [
            { defId: 'radio_r105', qty: 1 },
            { defId: 'copper_coil', qty: 1 },
          ],
        },
        bonusLabel: 'Teljes műhely kapacitás',
      },
    ],
  },
  medstation: {
    id: 'medstation',
    name: 'Orvosi sarok',
    subtitle: 'Ellátás és gyógyszertároló',
    maxLevel: 3,
    interactionHint: 'Orvosi állomás kezelése',
    levels: [
      {
        level: 1,
        title: 'Tábori ágy és doboz',
        summary: 'Egyszerű fém ágy és alap AI-2 gyógyszerkészlet.',
        cost: null,
        bonusLabel: 'Alap ellátás',
      },
      {
        level: 2,
        title: 'Kezelőszekrény és infúzió',
        summary: 'Zománcozott orvosi szekrény, infúzióállvány és steril világítás.',
        cost: {
          rubles: 22000,
          items: [
            { defId: 'bandage', qty: 2 },
            { defId: 'ai2_medkit', qty: 1 },
          ],
        },
        bonusLabel: 'Gyors felépülés',
      },
      {
        level: 3,
        title: 'Steril beavatkozó zóna',
        summary: 'Rozsdamentes kocsi, vizsgálólámpa és teljes műtőkészlet.',
        cost: {
          rubles: 58000,
          items: [
            { defId: 'salewa', qty: 1 },
            { defId: 'syringe', qty: 1 },
          ],
        },
        bonusLabel: 'Maximális egészség-visszaállítás',
      },
    ],
  },
  ventilation: {
    id: 'ventilation',
    name: 'Szellőzés és világítás',
    subtitle: 'Légtechnika és páramentesítés',
    maxLevel: 3,
    interactionHint: 'Szellőzőrendszer ellenőrzése',
    levels: [
      {
        level: 1,
        title: 'Lógó csupasz izzók',
        summary: 'Gyenge légcsere, nehéz párás pincelevegő.',
        cost: null,
        bonusLabel: 'Passzív légcsere',
      },
      {
        level: 2,
        title: 'Csöves fénycsövek és rács',
        summary: 'Horganyzott elszívó cső és ipari rácsos neonlámpák.',
        cost: {
          rubles: 24000,
          items: [
            { defId: 'duct_tape', qty: 1 },
            { defId: 'wires', qty: 1 },
          ],
        },
        bonusLabel: 'Tiszta levegő + kevesebb por',
      },
      {
        level: 3,
        title: 'Központi légtechnika',
        summary: 'Nagy teljesítményű ventilátor, szűrőház és kristálytiszta láthatóság.',
        cost: {
          rubles: 60000,
          items: [
            { defId: 'gas_mask', qty: 1 },
            { defId: 'copper_coil', qty: 1 },
          ],
        },
        bonusLabel: 'Optimális páratartalom',
      },
    ],
  },
  security: {
    id: 'security',
    name: 'Páncélajtó',
    subtitle: 'Kijárat és zsákmányszerző portyák',
    maxLevel: 3,
    interactionHint: 'Portya indítása (Kijárat)',
    levels: [
      {
        level: 1,
        title: 'Lakatolt vasajtó',
        summary: 'Alap kijárat a környékbeli lakótelep pincéibe.',
        cost: null,
        bonusLabel: 'Külső portya elérhető',
      },
      {
        level: 2,
        title: 'Megerősített retesz',
        summary: 'Dupla acél heveder, biztonsági kerék és jobb zsákmányterületek.',
        cost: {
          rubles: 32000,
          items: [
            { defId: 'bolts', qty: 2 },
            { defId: 'duct_tape', qty: 1 },
          ],
        },
        bonusLabel: '+35% portya zsákmányérték',
      },
      {
        level: 3,
        title: 'Bunker zsiliprendszer',
        summary: 'Szegecselt légzáró ajtó, riasztó és ritka ipari zóna hozzáférés.',
        cost: {
          rubles: 72000,
          items: [
            { defId: 'toolbox', qty: 1 },
            { defId: 'car_battery', qty: 1 },
          ],
        },
        bonusLabel: '+80% ritka zsákmány esély',
      },
    ],
  },
  range: {
    id: 'range',
    name: 'Lőtér',
    subtitle: 'Fegyverpróba és céltábla-csarnok',
    maxLevel: 3,
    interactionHint: 'Lőtér beállításai',
    levels: [
      {
        level: 1,
        title: 'Alap pincei lőállás',
        summary: 'Gumiabroncs golyófogó, kézi papírcéltábla, acél bukócélok és lengő gong.',
        cost: null,
        bonusLabel: '5–15 m gyakorlópálya · korlátlan próbalőszer',
      },
      {
        level: 2,
        title: 'Fénycsöves pálya és akusztika',
        summary: 'Hangszigetelő panelek, jobb sávvilágítás és megerősített acélterelők.',
        cost: {
          rubles: 26000,
          items: [
            { defId: 'bolts', qty: 2 },
            { defId: 'duct_tape', qty: 1 },
          ],
        },
        bonusLabel: 'Teljes sávvilágítás + hangcsillapítás',
      },
      {
        level: 3,
        title: 'Katonai gyakorló lőtér',
        summary: 'Páncéllemezes golyófogó fal, digitális kijelző és profi megvilágítás.',
        cost: {
          rubles: 68000,
          items: [
            { defId: 'toolbox', qty: 1 },
            { defId: 'wires', qty: 2 },
            { defId: 'car_battery', qty: 1 },
          ],
        },
        bonusLabel: 'Maximális lőtérfelszereltség',
      },
    ],
  },
};

export const DEFAULT_GRAPHICS: GraphicsSettings = {
  upscaleMode: 'quality',
  antiAliasing: 'smaa_msaa',
  sharpness: 0.72,
  exposure: 0.96,
  bloomEnabled: true,
  filmGrain: 0,
  fov: 86,
  sensitivity: 1.0,
  shadowsEnabled: true,
  dustEnabled: true,
  audioEnabled: true,
  masterVolume: 0.55,
  musicEnabled: true,
  musicVolume: 0.65,
  showColliders: false,
  bodycamOptics: 0.85,
  motionBlur: true,
  lensEffects: true,
  lensDirt: 0.45,
  lensFlare: 0.55,
  contrast: 1.16,
  eyeAdaptation: true,
  ssaoEnabled: true,
  timeOfDayMode: 'realtime',
  timeOfDayHour: 12.5,
  timeCycleSpeed: 0.25,
  texturePack: 'modernarch',
};

export const STARTER_STASH: StashItem[] = [
  { uid: 'init-1', defId: 'ak74m', x: 0, y: 0, rotated: false, quantity: 1 },
  { uid: 'init-2', defId: 'makarov', x: 4, y: 0, rotated: false, quantity: 1 },
  { uid: 'init-3', defId: 'ammo_545', x: 6, y: 0, rotated: false, quantity: 30 },
  { uid: 'init-4', defId: 'ammo_9x18', x: 7, y: 0, rotated: false, quantity: 24 },
  { uid: 'init-5', defId: 'tushonka', x: 8, y: 0, rotated: false, quantity: 2 },
  { uid: 'init-6', defId: 'ai2_medkit', x: 9, y: 0, rotated: false, quantity: 1 },
  { uid: 'init-7', defId: 'spark_plug', x: 4, y: 1, rotated: false, quantity: 1 },
  { uid: 'init-8', defId: 'wires', x: 5, y: 1, rotated: false, quantity: 1 },
  { uid: 'init-9', defId: 'bolts', x: 6, y: 1, rotated: false, quantity: 2 },
  { uid: 'init-10', defId: 'duct_tape', x: 7, y: 1, rotated: false, quantity: 1 },
  { uid: 'init-11', defId: 'bandage', x: 8, y: 1, rotated: false, quantity: 2 },
  { uid: 'init-12', defId: 'vodka', x: 9, y: 1, rotated: false, quantity: 1 },
  { uid: 'init-13', defId: 'toolbox', x: 0, y: 2, rotated: false, quantity: 1 },
  { uid: 'init-14', defId: 'fuel_can', x: 2, y: 2, rotated: false, quantity: 1 },
  { uid: 'init-15', defId: 'gas_mask', x: 4, y: 2, rotated: false, quantity: 1 },
];

export const DEFAULT_SAVE_STATE: HideoutSaveState = {
  version: 2,
  rubles: 45000,
  stations: {
    generator: 1,
    stash: 1,
    workbench: 1,
    medstation: 1,
    ventilation: 1,
    security: 1,
    range: 1,
  },
  stash: STARTER_STASH,
  raidsCompleted: 0,
  graphics: DEFAULT_GRAPHICS,
};

export const RAID_ZONES = [
  {
    name: 'Panelház pince és garázssor',
    durationLabel: '14 perc',
    rubMin: 8000,
    rubMax: 18000,
    minItems: 3,
    maxItems: 5,
    pool: [
      'bolts',
      'duct_tape',
      'wires',
      'spark_plug',
      'tushonka',
      'bandage',
      'ai2_medkit',
      'ammo_545',
      'ammo_9x18',
      'condensed_milk',
      'vodka',
    ] as ItemDefId[],
  },
  {
    name: 'Elhagyott transzformátorállomás',
    durationLabel: '22 perc',
    rubMin: 16000,
    rubMax: 32000,
    minItems: 4,
    maxItems: 6,
    pool: [
      'wires',
      'copper_coil',
      'car_battery',
      'toolbox',
      'fuel_can',
      'bolts',
      'radio_r105',
      'gas_mask',
      'makarov',
      'ammo_545',
    ] as ItemDefId[],
  },
  {
    name: 'Katonai raktárbázis (Északi blokk)',
    durationLabel: '28 perc',
    rubMin: 24000,
    rubMax: 52000,
    minItems: 4,
    maxItems: 7,
    pool: [
      'ak74m',
      'radio_r105',
      'car_battery',
      'salewa',
      'syringe',
      'watches',
      'fuel_can',
      'toolbox',
      'copper_coil',
      'gas_mask',
      'ammo_545',
    ] as ItemDefId[],
  },
];

export function loadSaveState(): HideoutSaveState {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return cloneDefault();
    const parsed = JSON.parse(raw) as Partial<HideoutSaveState>;
    const savedVersion = typeof parsed.version === 'number' ? parsed.version : 1;
    const loadedGraphics = { ...DEFAULT_GRAPHICS, ...(parsed.graphics ?? {}) };
    if (savedVersion < 2) {
      loadedGraphics.filmGrain = 0;
    }
    if (savedVersion < 3) {
      loadedGraphics.bodycamOptics = 0.78;
      loadedGraphics.fov = 86;
      loadedGraphics.bloomEnabled = true;
    }
    if (savedVersion < 4) {
      loadedGraphics.eyeAdaptation = true;
      loadedGraphics.sharpness = 0.72;
    }
    if (savedVersion < 5) {
      loadedGraphics.contrast = 1.12;
      loadedGraphics.exposure = 1.08;
      loadedGraphics.eyeAdaptation = true;
      loadedGraphics.ssaoEnabled = true;
    }
    if (savedVersion < 6) {
      loadedGraphics.bodycamOptics = 0.85;
      loadedGraphics.motionBlur = true;
      loadedGraphics.lensEffects = true;
      loadedGraphics.contrast = 1.16;
    }
    return {
      version: 6,
      rubles: typeof parsed.rubles === 'number' ? parsed.rubles : DEFAULT_SAVE_STATE.rubles,
      stations: { ...DEFAULT_SAVE_STATE.stations, ...(parsed.stations ?? {}) },
      stash: Array.isArray(parsed.stash) ? parsed.stash : STARTER_STASH,
      raidsCompleted: typeof parsed.raidsCompleted === 'number' ? parsed.raidsCompleted : 0,
      graphics: loadedGraphics,
    };
  } catch {
    return cloneDefault();
  }
}

export function saveStateToStorage(state: HideoutSaveState): void {
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function cloneDefault(): HideoutSaveState {
  return {
    ...DEFAULT_SAVE_STATE,
    stations: { ...DEFAULT_SAVE_STATE.stations },
    stash: DEFAULT_SAVE_STATE.stash.map((it) => ({ ...it })),
    graphics: { ...DEFAULT_GRAPHICS },
  };
}

export function getItemSize(item: Pick<StashItem, 'defId' | 'rotated'>): { w: number; h: number } {
  const def = ITEM_DEFS[item.defId];
  return item.rotated ? { w: def.height, h: def.width } : { w: def.width, h: def.height };
}

export function canPlaceItem(
  stash: StashItem[],
  rows: number,
  x: number,
  y: number,
  w: number,
  h: number,
  ignoreUid?: string,
): boolean {
  if (x < 0 || y < 0 || x + w > STASH_COLS || y + h > rows) return false;
  for (const other of stash) {
    if (other.uid === ignoreUid) continue;
    const os = getItemSize(other);
    const overlaps = x < other.x + os.w && x + w > other.x && y < other.y + os.h && y + h > other.y;
    if (overlaps) return false;
  }
  return true;
}

export function findFreeSlot(
  stash: StashItem[],
  rows: number,
  defId: ItemDefId,
): { x: number; y: number; rotated: boolean } | null {
  const def = ITEM_DEFS[defId];
  const orientations: [number, number, boolean][] =
    def.width === def.height
      ? [[def.width, def.height, false]]
      : [
          [def.width, def.height, false],
          [def.height, def.width, true],
        ];

  for (const [w, h, rotated] of orientations) {
    for (let y = 0; y <= rows - h; y++) {
      for (let x = 0; x <= STASH_COLS - w; x++) {
        if (canPlaceItem(stash, rows, x, y, w, h)) {
          return { x, y, rotated };
        }
      }
    }
  }
  return null;
}

export function countItemInStash(stash: StashItem[], defId: ItemDefId): number {
  return stash.reduce((sum, item) => (item.defId === defId ? sum + item.quantity : sum), 0);
}

export function removeItemsFromStash(
  stash: StashItem[],
  defId: ItemDefId,
  qtyToRemove: number,
): StashItem[] {
  let remaining = qtyToRemove;
  const next: StashItem[] = [];
  for (const item of stash) {
    if (item.defId === defId && remaining > 0) {
      if (item.quantity <= remaining) {
        remaining -= item.quantity;
        continue;
      } else {
        next.push({ ...item, quantity: item.quantity - remaining });
        remaining = 0;
        continue;
      }
    }
    next.push(item);
  }
  return next;
}

export function totalStashWeight(stash: StashItem[]): number {
  return stash.reduce((sum, it) => sum + ITEM_DEFS[it.defId].weightKg * it.quantity, 0);
}

export function totalStashValue(stash: StashItem[], rubles: number): number {
  const itemsVal = stash.reduce((sum, it) => {
    const def = ITEM_DEFS[it.defId];
    const unit = def.maxStack > 1 ? def.valueRub / Math.min(def.maxStack, 15) : def.valueRub;
    return sum + Math.round(unit * (def.maxStack > 1 ? Math.min(it.quantity, def.maxStack) : 1));
  }, 0);
  return rubles + itemsVal;
}

export function getSingleItemSellValue(item: StashItem): number {
  const def = ITEM_DEFS[item.defId];
  if (def.maxStack === 1) return def.valueRub;
  const fraction = Math.max(0.25, item.quantity / Math.max(1, def.maxStack));
  return Math.round(def.valueRub * (0.4 + fraction * 0.9));
}

export function autoSortStash(stash: StashItem[], rows: number): StashItem[] {
  const sorted = [...stash].sort((a, b) => {
    const da = ITEM_DEFS[a.defId];
    const db = ITEM_DEFS[b.defId];
    const areaDiff = db.width * db.height - da.width * da.height;
    if (areaDiff !== 0) return areaDiff;
    return da.category.localeCompare(db.category);
  });

  const placed: StashItem[] = [];
  for (const item of sorted) {
    const slot = findFreeSlot(placed, rows, item.defId);
    if (slot) {
      placed.push({ ...item, x: slot.x, y: slot.y, rotated: slot.rotated });
    } else {
      placed.push(item);
    }
  }
  return placed;
}

export function formatRubles(value: number): string {
  return `${Math.round(value).toLocaleString('hu-HU')} ₽`;
}

export function generateUid(): string {
  return `it_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
