import {
  Backpack,
  ChevronDown,
  ChevronUp,
  Crosshair,
  DoorOpen,
  Flashlight,
  Sliders,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GraphicsPanel } from './components/GraphicsPanel';
import { RaidPanel } from './components/RaidPanel';
import { StashPanel } from './components/StashPanel';
import { UpgradePanel } from './components/UpgradePanel';
import {
  autoSortStash,
  countItemInStash,
  DEFAULT_GRAPHICS,
  findFreeSlot,
  formatRubles,
  generateUid,
  getSingleItemSellValue,
  getStashRows,
  ITEM_DEFS,
  loadSaveState,
  RAID_ZONES,
  removeItemsFromStash,
  saveStateToStorage,
  STATIONS,
} from './game/hideoutData';
import { HideoutEngine } from './game/HideoutEngine';
import {
  ActivePanel,
  EngineTelemetry,
  GraphicsSettings,
  HideoutSaveState,
  InteractTarget,
  ItemDefId,
  RaidLootResult,
  StationId,
  StashItem,
} from './game/types';

const INITIAL_TELEMETRY: EngineTelemetry = {
  fps: 60,
  frameMs: 16.6,
  rendererLabel: 'WebGL2',
  isSoftwareGl: false,
  propCount: 14,
  flashlightOn: true,
  crouching: false,
  pointerLocked: false,
  holdingPropLabel: null,
  playerZone: 'Központi pincecsarnok',
  weapon: null,
  rangeStats: {
    inRange: false,
    hits: 0,
    shots: 0,
    score: 0,
    targetDistance: 10,
    lastHitLabel: null,
  },
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HideoutEngine | null>(null);

  const [save, setSave] = useState<HideoutSaveState>(() => loadSaveState());
  const [entered, setEntered] = useState(false);
  const [panel, setPanel] = useState<ActivePanel>('none');
  const [focusedStation, setFocusedStation] = useState<StationId>('generator');
  const [interactTarget, setInteractTarget] = useState<InteractTarget | null>(null);
  const [telemetry, setTelemetry] = useState<EngineTelemetry>(INITIAL_TELEMETRY);
  const [dockOpen, setDockOpen] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [hitMarker, setHitMarker] = useState<'none' | 'paper' | 'metal'>('none');
  const [lastRaidResult, setLastRaidResult] = useState<RaidLootResult | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const hitTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  // Persist save state to localStorage
  useEffect(() => {
    saveStateToStorage(save);
    engineRef.current?.syncState(save.stations, save.stash);
  }, [save]);

  // Ref for stable callbacks inside engine mount
  const openPanelRef = useRef<(p: ActivePanel, station?: StationId) => void>(() => {});
  const toggleDockRef = useRef<() => void>(() => {});
  const panelRef = useRef<ActivePanel>('none');
  panelRef.current = panel;

  const openPanel = useCallback((next: ActivePanel, station?: StationId) => {
    if (station) setFocusedStation(station);
    setPanel(next);
    engineRef.current?.setInputBlocked(next !== 'none');
  }, []);

  openPanelRef.current = openPanel;
  toggleDockRef.current = () => setDockOpen((v) => !v);

  // Mount Three.js engine once (strictly isolated from React state re-renders)
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const initial = loadSaveState();

    const engine = new HideoutEngine(el, initial.stations, initial.stash, initial.graphics, {
      onInteractTarget: (t) => setInteractTarget(t),
      onInteractPress: (target) => {
        if (target.kind === 'raid_door') {
          openPanelRef.current('raid');
        } else if (target.stationId === 'stash') {
          openPanelRef.current('stash');
        } else if (target.stationId) {
          openPanelRef.current('upgrades', target.stationId);
        }
      },
      onTelemetry: (t) => setTelemetry(t),
      onContextLost: () => setContextLost(true),
      onShortcutToggle: (which) => {
        if (which === 'help') {
          toggleDockRef.current();
          return;
        }
        const cur = panelRef.current;
        if (cur === which) {
          openPanelRef.current('none');
        } else {
          openPanelRef.current(which);
        }
      },
      onPointerLockChange: () => {
        // telemetry catches pointer lock state cleanly
      },
      onHitMarker: (isMetal) => {
        setHitMarker(isMetal ? 'metal' : 'paper');
        if (hitTimerRef.current) window.clearTimeout(hitTimerRef.current);
        hitTimerRef.current = window.setTimeout(() => setHitMarker('none'), 130);
      },
      onToast: (msg) => showToastRef.current(msg),
    });
    engineRef.current = engine;
    engine.setInputBlocked(true);

    return () => {
      engine.dispose();
      engineRef.current = null;
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (hitTimerRef.current) window.clearTimeout(hitTimerRef.current);
    };
  }, []);

  // Sync entry gate & panel blocking
  useEffect(() => {
    engineRef.current?.setInputBlocked(!entered || panel !== 'none');
  }, [entered, panel]);

  const handleEnterBasement = () => {
    setEntered(true);
    setPanel('none');
    engineRef.current?.setInputBlocked(false);
    engineRef.current?.requestPointerLock();
  };

  const handleClosePanel = () => {
    setPanel('none');
    engineRef.current?.setInputBlocked(false);
  };

  const handleMoveItem = (uid: string, x: number, y: number, rotated: boolean) => {
    setSave((prev) => ({
      ...prev,
      stash: prev.stash.map((it) => (it.uid === uid ? { ...it, x, y, rotated } : it)),
    }));
  };

  const handleSellItem = (uid: string) => {
    setSave((prev) => {
      const target = prev.stash.find((it) => it.uid === uid);
      if (!target) return prev;
      const val = getSingleItemSellValue(target);
      showToast(`Eladva: ${ITEM_DEFS[target.defId].shortName} (+${formatRubles(val)})`);
      return {
        ...prev,
        rubles: prev.rubles + val,
        stash: prev.stash.filter((it) => it.uid !== uid),
      };
    });
  };

  const handleDiscardItem = (uid: string) => {
    setSave((prev) => ({
      ...prev,
      stash: prev.stash.filter((it) => it.uid !== uid),
    }));
    showToast('Tárgy eltávolítva a raktárból.');
  };

  const handleSortStash = () => {
    setSave((prev) => {
      const rows = getStashRows(prev.stations.stash);
      return { ...prev, stash: autoSortStash(prev.stash, rows) };
    });
    showToast('Raktár rendezve.');
  };

  const handleUpgradeStation = (stationId: StationId) => {
    setSave((prev) => {
      const def = STATIONS[stationId];
      const cur = prev.stations[stationId];
      const nextLvl = def.levels.find((l) => l.level === cur + 1);
      if (!nextLvl?.cost) return prev;
      if (prev.rubles < nextLvl.cost.rubles) return prev;
      for (const req of nextLvl.cost.items) {
        if (countItemInStash(prev.stash, req.defId) < req.qty) return prev;
      }

      let nextStash = [...prev.stash];
      for (const req of nextLvl.cost.items) {
        nextStash = removeItemsFromStash(nextStash, req.defId, req.qty);
      }

      engineRef.current?.playUpgradeSound();
      showToast(`${def.name} fejlesztve → ${nextLvl.level}. szint!`);
      return {
        ...prev,
        rubles: prev.rubles - nextLvl.cost.rubles,
        stations: { ...prev.stations, [stationId]: nextLvl.level },
        stash: nextStash,
      };
    });
  };

  const handleGraphicsChange = (next: GraphicsSettings) => {
    setSave((prev) => ({ ...prev, graphics: next }));
    engineRef.current?.applyGraphics(next);
  };

  const handleRunRaid = (zoneIndex: number) => {
    const zone = RAID_ZONES[zoneIndex];
    if (!zone) return;

    setSave((prev) => {
      const secMult = prev.stations.security === 1 ? 1 : prev.stations.security === 2 ? 1.35 : 1.75;
      const rubFound = Math.round(
        (zone.rubMin + Math.random() * (zone.rubMax - zone.rubMin)) * secMult,
      );
      const count = zone.minItems + Math.floor(Math.random() * (zone.maxItems - zone.minItems + 1));
      const rows = getStashRows(prev.stations.stash);

      let nextStash: StashItem[] = [...prev.stash];
      const itemsFound: { defId: ItemDefId; quantity: number }[] = [];
      let storedCount = 0;
      let soldOverflowRub = 0;

      for (let i = 0; i < count; i++) {
        const defId = zone.pool[Math.floor(Math.random() * zone.pool.length)];
        const def = ITEM_DEFS[defId];
        const qty = def.category === 'ammo' ? 15 + Math.floor(Math.random() * 25) : 1;
        itemsFound.push({ defId, quantity: qty });

        const slot = findFreeSlot(nextStash, rows, defId);
        if (slot) {
          nextStash.push({
            uid: generateUid(),
            defId,
            x: slot.x,
            y: slot.y,
            rotated: slot.rotated,
            quantity: qty,
          });
          storedCount += 1;
        } else {
          soldOverflowRub += Math.round(def.valueRub * 0.7);
        }
      }

      setLastRaidResult({
        zoneName: zone.name,
        durationLabel: zone.durationLabel,
        rublesFound: rubFound,
        itemsFound,
        storedCount,
        soldOverflowRub,
      });

      showToast(`Portya kész: +${formatRubles(rubFound + soldOverflowRub)}, ${storedCount} tárgy raktározva`);

      return {
        ...prev,
        rubles: prev.rubles + rubFound + soldOverflowRub,
        stash: nextStash,
        raidsCompleted: prev.raidsCompleted + 1,
      };
    });
  };

  const handleTeleport = (stationId: StationId) => {
    engineRef.current?.teleportToStation(stationId);
    setPanel('none');
    engineRef.current?.setInputBlocked(false);
    showToast(`Áthelyezve: ${STATIONS[stationId].name}`);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0d0e0f]">
      {/* Isolated WebGL Viewport Container */}
      <div
        ref={mountRef}
        onClick={() => {
          if (entered && panel === 'none' && !telemetry.pointerLocked) {
            engineRef.current?.requestPointerLock();
          }
        }}
        className="h-full w-full cursor-crosshair"
      />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d0e0f] p-6 text-center">
          <div className="max-w-md border border-[#5a564c] bg-[#17191a] p-6">
            <h2 className="font-display text-2xl font-semibold text-[#ece7dc]">
              WebGL kapcsolat megszakadt
            </h2>
            <p className="mt-2 text-sm text-[#a6a195]">
              A böngésző grafikus kontextusa újraindítást igényel. Frissítsd az oldalt a pince folytatásához.
            </p>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Hideout Spec Readout */}
      {entered && (
        <div className="pointer-events-none fixed left-5 top-5 z-10 flex flex-col gap-0.5 border border-[#524e45]/50 bg-[#101213]/82 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <span className="font-display text-lg font-semibold tracking-wide text-[#ece7dc]">
              PINCE-94
            </span>
            <span className="text-xs text-[#8f8b80]" aria-hidden="true">·</span>
            <span className="text-xs text-[#b8b3a6]">{telemetry.playerZone}</span>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono-tabular text-[#d6b26f]">
            <span>{formatRubles(save.rubles)}</span>
            <span className="text-[#6f6b62]" aria-hidden="true">·</span>
            <span className="text-[#9e9a90]">{save.stash.length} tárgy</span>
            {telemetry.holdingPropLabel && (
              <>
                <span className="text-[#6f6b62]" aria-hidden="true">·</span>
                <span className="text-[#8fc77f]">Kézben: {telemetry.holdingPropLabel}</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Subtle Center FPS Crosshair, Hit Marker & Interaction Prompt */}
      {entered && panel === 'none' && (
        <>
          <div className="pointer-events-none fixed left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
            {telemetry.weapon?.aiming ? (
              <div className="h-0.5 w-0.5 rounded-full bg-[#d6b26f]/85" />
            ) : (
              <div className="h-1.5 w-1.5 rounded-full bg-[#e8e2d4]/80 ring-1 ring-black/60" />
            )}
            {hitMarker !== 'none' && (
              <div
                className={`absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 ${
                  hitMarker === 'metal' ? 'border-[#e8a846]' : 'border-[#ece6da]'
                }`}
              />
            )}
          </div>

          {interactTarget && (
            <div className="pointer-events-none fixed left-1/2 top-[56%] z-10 -translate-x-1/2 border border-[#c89d54]/60 bg-[#111314]/88 px-3.5 py-1.5 text-center">
              <div className="text-xs font-semibold text-[#f0ebdf]">
                [E] {interactTarget.label}
              </div>
              <div className="text-[11px] text-[#aba69a]">{interactTarget.sublabel}</div>
            </div>
          )}

          {/* Compact Shooting Range Scoreboard HUD when inside the gallery */}
          {telemetry.rangeStats.inRange && (
            <div className="pointer-events-none fixed right-5 top-14 z-10 border border-[#4a4c44]/70 bg-[#101213]/88 px-3.5 py-2 text-right">
              <div className="flex items-center justify-end gap-2 font-mono-tabular text-xs text-[#d6b26f]">
                <span>Táv: {telemetry.rangeStats.targetDistance} m</span>
                <span className="text-[#6f6b62]">·</span>
                <span className="text-[#8fc77f]">{telemetry.rangeStats.score} pt</span>
              </div>
              <div className="mt-0.5 font-mono-tabular text-[11px] text-[#aaa59a]">
                Találat: {telemetry.rangeStats.hits}/{telemetry.rangeStats.shots}
                {telemetry.rangeStats.lastHitLabel ? ` · ${telemetry.rangeStats.lastHitLabel}` : ''}
              </div>
              <div className="mt-0.5 text-[10px] text-[#7f7b72]">
                T: táv · Y: visszaállítás · 1-3: fegyver
              </div>
            </div>
          )}

          {/* Equipped Weapon & Ammo Readout */}
          {telemetry.weapon && (
            <div className="pointer-events-none fixed bottom-20 right-5 z-10 min-w-[205px] border border-[#4d4a41]/80 bg-[#111314]/90 px-4 py-2 text-right">
              <div className="flex items-center justify-end gap-2">
                <span className="font-display text-xl font-semibold tracking-wide text-[#f0ebdf]">
                  {telemetry.weapon.name}
                </span>
                <span className="font-mono-tabular text-xs text-[#9c988d]">
                  {telemetry.weapon.caliber}
                </span>
              </div>
              <div className="flex items-center justify-end gap-2 font-mono-tabular text-sm">
                {telemetry.weapon.reloading ? (
                  <span
                    className={
                      telemetry.weapon.reloadState === 'stressed'
                        ? 'text-[#e08245]'
                        : 'text-[#d6b26f]'
                    }
                  >
                    {telemetry.weapon.reloadVariantLabel ?? 'Újratöltés...'}
                  </span>
                ) : (
                  <>
                    <span className="font-semibold text-[#f0ebdf]">{telemetry.weapon.ammo}</span>
                    <span className="text-[#78746a]">/ ∞</span>
                  </>
                )}
                {telemetry.weapon.canToggleAuto && (
                  <span className="text-[11px] text-[#c89d54]">
                    · {telemetry.weapon.fireMode === 'auto' ? 'SOROZAT (V)' : 'EGYES (V)'}
                  </span>
                )}
              </div>

              {telemetry.weapon.reloading && (
                <div className="mt-1 h-1 w-full bg-[#242627]">
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      telemetry.weapon.reloadState === 'stressed'
                        ? 'bg-[#e08245]'
                        : 'bg-[#d6b26f]'
                    }`}
                    style={{ width: `${Math.round(telemetry.weapon.reloadProgress * 100)}%` }}
                  />
                </div>
              )}

              {telemetry.weapon.stress > 0.12 && (
                <div className="mt-1.5 flex items-center justify-end gap-2">
                  <span className="text-[10px] font-mono-tabular text-[#a59f92]">
                    {telemetry.weapon.stress >= 0.42 ? 'STRESSZ' : 'PULZUS'}
                  </span>
                  <div className="h-1 w-20 bg-[#222425]">
                    <div
                      className={`h-full transition-[width] duration-100 ${
                        telemetry.weapon.stress >= 0.42 ? 'bg-[#d86a3b]' : 'bg-[#b59c5b]'
                      }`}
                      style={{ width: `${Math.round(telemetry.weapon.stress * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="mt-1 text-[10px] text-[#88847a]">
                Bal klikk: lövés · Jobb klikk: célzás · R: tár · Q: elrak
              </div>
            </div>
          )}

          {!telemetry.pointerLocked && (
            <div className="pointer-events-none fixed right-5 top-5 z-10 border border-[#454741]/60 bg-[#101213]/78 px-3 py-1.5 text-[11px] text-[#b4afa2]">
              Kattints a körülnézéshez vagy húzd az egeret
            </div>
          )}
        </>
      )}

      {/* Transient Notification Toast */}
      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-5 z-40 -translate-x-1/2 border border-[#c89d54]/70 bg-[#141617]/95 px-4 py-2 text-xs font-medium text-[#f0ebdf]">
          {toast}
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      {entered && panel === 'none' && (
        <div className="fixed bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center">
          <button
            onClick={() => setDockOpen((v) => !v)}
            className="flex items-center gap-1 border border-b-0 border-[#4a4b45]/80 bg-[#131516]/90 px-3 py-1 text-[11px] text-[#b8b3a6] hover:text-[#f0ebdf] transition-colors cursor-pointer whitespace-nowrap"
          >
            {dockOpen ? (
              <>
                <ChevronDown className="h-3 w-3" /> Irányítás elrejtése (H)
              </>
            ) : (
              <>
                <ChevronUp className="h-3 w-3" /> Irányítás (H)
              </>
            )}
          </button>

          {dockOpen && (
            <div className="flex max-w-[94vw] items-center gap-1.5 overflow-x-auto border border-[#4a4b45]/80 bg-[#131516]/92 px-3 py-2">
              <button
                onClick={() => openPanel('stash')}
                className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Backpack className="h-3.5 w-3.5 text-[#c89d54]" />
                Raktár (Tab)
              </button>
              <button
                onClick={() => openPanel('upgrades', focusedStation)}
                className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Wrench className="h-3.5 w-3.5 text-[#c89d54]" />
                Fejlesztések (B)
              </button>
              <button
                onClick={() => handleTeleport('range')}
                className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Crosshair className="h-3.5 w-3.5 text-[#d6b26f]" />
                Lőtér
              </button>
              <button
                onClick={() => openPanel('raid')}
                className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <DoorOpen className="h-3.5 w-3.5 text-[#8fc77f]" />
                Portya
              </button>
              <button
                onClick={() => engineRef.current?.toggleFlashlight()}
                className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Flashlight
                  className={`h-3.5 w-3.5 ${telemetry.flashlightOn ? 'text-[#f0cf80]' : 'text-[#747066]'}`}
                />
                Lámpa (F)
              </button>
              <button
                onClick={() => openPanel('graphics')}
                className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sliders className="h-3.5 w-3.5 text-[#b5b0a4]" />
                Grafika (O)
              </button>
              <span className="hidden pl-2 text-[11px] text-[#8d897f] xl:inline whitespace-nowrap">
                WASD · 1-3 Fegyver · R Töltés · G Dobás
              </span>
            </div>
          )}
        </div>
      )}

      {/* Landing Overlay over Live 3D Bunker */}
      {!entered && (
        <div className="fixed inset-0 z-30 flex items-end justify-start bg-gradient-to-t from-[#0a0b0c]/88 via-[#0a0b0c]/32 to-transparent p-8 sm:p-12">
          <div className="max-w-lg">
            <div className="text-xs font-mono-tabular tracking-widest text-[#c89d54]">
              1994 · Kelet-európai zóna · B-04-es pincebázis
            </div>
            <h1 className="mt-2 font-display text-5xl font-bold leading-none tracking-tight text-[#f2ede3] sm:text-6xl">
              Pince-94 Búvóhely
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#c9c3b6]">
              Lépj be a saját, 1990-es évekbeli poszt-szovjet pincebázisodba. Járj körül belső
              nézetben, pakold át a ládákat valós fizikával, tárold a zsákmányt a rácsos raktárban,
              és fejleszd folyamatosan a generátortól a műhelyig.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                onClick={handleEnterBasement}
                className="bg-[#c89d54] px-6 py-3 text-sm font-semibold text-[#111210] hover:bg-[#d8ad62] transition-colors cursor-pointer"
              >
                Belépés a pincébe
              </button>
              <button
                onClick={() => {
                  setEntered(true);
                  openPanel('graphics');
                }}
                className="border border-[#5a564c] bg-[#141617]/90 px-5 py-3 text-sm font-medium text-[#e5e0d4] hover:border-[#c89d54] transition-colors cursor-pointer"
              >
                Grafikai beállítások
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Panels */}
      {panel === 'stash' && (
        <StashPanel
          stash={save.stash}
          stashLevel={save.stations.stash}
          rubles={save.rubles}
          onMoveItem={handleMoveItem}
          onSellItem={handleSellItem}
          onDiscardItem={handleDiscardItem}
          onSort={handleSortStash}
          onClose={handleClosePanel}
        />
      )}

      {panel === 'upgrades' && (
        <UpgradePanel
          levels={save.stations}
          rubles={save.rubles}
          stash={save.stash}
          focusedStation={focusedStation}
          onSelectStation={setFocusedStation}
          onUpgrade={handleUpgradeStation}
          onTeleport={handleTeleport}
          onOpenRaid={() => openPanel('raid')}
          onClose={handleClosePanel}
        />
      )}

      {panel === 'graphics' && (
        <GraphicsPanel
          settings={save.graphics ?? DEFAULT_GRAPHICS}
          telemetry={telemetry}
          onChange={handleGraphicsChange}
          onResetProps={() => {
            engineRef.current?.resetProps();
            showToast('Fizikai tárgyak visszaállítva.');
          }}
          onClose={handleClosePanel}
        />
      )}

      {panel === 'raid' && (
        <RaidPanel
          securityLevel={save.stations.security}
          lastResult={lastRaidResult}
          onRunRaid={handleRunRaid}
          onClose={handleClosePanel}
        />
      )}
    </div>
  );
}
