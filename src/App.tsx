import {
  ArrowLeft,
  Backpack,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Crosshair,
  DoorOpen,
  Flashlight,
  Footprints,
  Maximize2,
  Minimize2,
  Sliders,
  Users,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CoopPanel } from './components/CoopPanel';
import { FactoryMapPanel } from './components/FactoryMapPanel';
import { GraphicsPanel } from './components/GraphicsPanel';
import { RaidPanel } from './components/RaidPanel';
import { StashPanel } from './components/StashPanel';
import { TimePanel } from './components/TimePanel';
import { UpgradePanel } from './components/UpgradePanel';
import { CoopClient, CoopRoomSnapshot } from './game/coopClient';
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
  FactorySpawnId,
  GraphicsSettings,
  HideoutSaveState,
  InteractTarget,
  ItemDefId,
  MapId,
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
  const coopClientRef = useRef<CoopClient | null>(null);
  const [coopStatus, setCoopStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [coopRoom, setCoopRoom] = useState<CoopRoomSnapshot | null>(null);
  const [coopSelfId, setCoopSelfId] = useState<string | null>(null);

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
  const handleRunRaidRef = useRef<(zoneIndex: number) => void>(() => {});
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
      onPointerLockChange: (locked) => {
        if (locked) {
          if (panelRef.current !== 'none') {
            engineRef.current?.exitPointerLock();
          } else {
            engineRef.current?.setInputBlocked(false);
          }
        }
      },
      onHitMarker: (isMetal) => {
        setHitMarker(isMetal ? 'metal' : 'paper');
        if (hitTimerRef.current) window.clearTimeout(hitTimerRef.current);
        hitTimerRef.current = window.setTimeout(() => setHitMarker('none'), 130);
      },
      onToast: (msg) => showToastRef.current(msg),
      onTimeChange: (hour) => {
        setSave((prev) => ({
          ...prev,
          graphics: {
            ...(prev.graphics ?? DEFAULT_GRAPHICS),
            timeOfDayMode: 'manual',
            timeOfDayHour: hour,
          },
        }));
      },
      onFactoryExtract: (extractId, extractLabel) => {
        if (extractId === 'unrecord_room2') {
          engine.returnToHideout('Unrecord bejárat');
          openPanelRef.current('none');
          return;
        }
        handleRunRaidRef.current(1);
        engine.returnToHideout(extractLabel);
        openPanelRef.current('none');
      },
    });
    engineRef.current = engine;
    engine.setInputBlocked(true);

    const coop = new CoopClient({
      onStatusChange: (st) => setCoopStatus(st),
      onRoomUpdate: (room, selfId) => {
        setCoopRoom(room);
        setCoopSelfId(selfId);
        if (room) {
          engine.syncCoopPlayers(room.players, selfId);
        } else {
          engine.clearCoopAvatars();
        }
      },
      onPlayerMoved: (p) => engine.applyRemotePlayerMove(p),
      onPlayerLeft: (id) => engine.removeRemotePlayer(id),
      onPlayerShot: (shot) => engine.playRemoteShot(shot),
      onDeployMap: (mapId) => {
        if (mapId === 'unrecord') {
          engine.travelToUnrecord();
        } else if (mapId === 'factory') {
          engine.travelToFactory('forklifts');
        } else {
          engine.returnToHideout();
        }
        openPanelRef.current('none');
        engine.setInputBlocked(false);
      },
      onError: (msg) => showToastRef.current(msg),
    });
    coopClientRef.current = coop;
    engine.attachCoopClient(coop);

    return () => {
      engine.attachCoopClient(null);
      coop.dispose();
      coopClientRef.current = null;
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

  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleToggleFullscreen = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
        const lockStatus = await engineRef.current?.lockKeyboard();
        if (lockStatus === 'locked') {
          showToast('Teljes képernyő aktív — billentyűzár bekapcsolva (Ctrl+W tiltva).');
        } else if (lockStatus === 'iframe') {
          showToast('A beágyazott előnézetben a böngésző tiltja a billentyűzárat — nyisd meg külön lapon!');
        } else if (lockStatus === 'unsupported') {
          showToast('Teljes képernyő aktív (ez a böngésző nem támogatja a billentyűzárat).');
        } else {
          showToast('Teljes képernyő aktív, de a böngésző elutasította a billentyűzárat.');
        }
      }
    } catch {
      showToast('A böngésző vagy a beágyazott ablak tiltja a teljes képernyőt.');
    }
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

  handleRunRaidRef.current = handleRunRaid;

  const handleTeleport = (stationId: StationId) => {
    if (engineRef.current?.getActiveMap() !== 'hideout') {
      engineRef.current?.returnToHideout();
    }
    engineRef.current?.teleportToStation(stationId);
    setPanel('none');
    engineRef.current?.setInputBlocked(false);
    showToast(`Áthelyezve: ${STATIONS[stationId].name}`);
  };

  const handleParkourStart = () => {
    if (engineRef.current?.getActiveMap() !== 'hideout') {
      engineRef.current?.returnToHideout();
    }
    engineRef.current?.teleportToParkour();
    setPanel('none');
    engineRef.current?.setInputBlocked(false);
  };

  const handleDeployFactory = (spawnId: FactorySpawnId) => {
    engineRef.current?.travelToFactory(spawnId);
    setPanel('none');
    engineRef.current?.setInputBlocked(false);
  };

  const handleReturnHideout = () => {
    engineRef.current?.returnToHideout();
    setPanel('none');
    engineRef.current?.setInputBlocked(false);
  };

  const handleSoloUnrecord = () => {
    engineRef.current?.travelToUnrecord();
    setPanel('none');
    engineRef.current?.setInputBlocked(false);
  };

  const handleCoopDeploy = (mapId: MapId) => {
    coopClientRef.current?.deployMap(mapId);
    if (mapId === 'unrecord') engineRef.current?.travelToUnrecord();
    else if (mapId === 'factory') engineRef.current?.travelToFactory('forklifts');
    else engineRef.current?.returnToHideout();
    setPanel('none');
    engineRef.current?.setInputBlocked(false);
  };

  const handleCopyRoomCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Szobakód másolva: ${code}`);
    } catch {
      showToast(`Szobakód: ${code}`);
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0d0e0f]">
      {/* Isolated WebGL Viewport Container */}
      <div
        ref={mountRef}
        onClick={() => {
          if (entered && panel === 'none') {
            engineRef.current?.setInputBlocked(false);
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
            {telemetry.timeOfDayClock && (
              <>
                <span className="text-xs text-[#6f6b62]" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => openPanel(panel === 'time' ? 'none' : 'time')}
                  title="Időállítás megnyitása (N)"
                  className="pointer-events-auto flex items-center gap-1.5 hover:text-[#f0d08a] transition-colors cursor-pointer"
                >
                  <span className="font-mono-tabular text-xs text-[#d6b26f] underline decoration-[#d6b26f]/40 underline-offset-2">
                    {telemetry.timeOfDayClock}
                  </span>
                  {telemetry.timeOfDayLabel && (
                    <span className="text-[11px] text-[#9e9a90]">{telemetry.timeOfDayLabel}</span>
                  )}
                </button>
              </>
            )}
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
          {/* Subtle Russian PSO / Mil-Dot optical scope overlay when zoomed into KSVK optic */}
          {telemetry.weapon?.scoped && telemetry.ragdollState === 'standing' && (
            <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
              <div className="h-full w-full bg-[radial-gradient(circle_at_center,transparent_30%,rgba(5,6,7,0.92)_38%,rgba(3,4,5,0.98)_100%)]" />
              <svg
                className="absolute inset-0 h-full w-full"
                viewBox="0 0 1000 1000"
                preserveAspectRatio="xMidYMid slice"
              >
                {/* Thin main crosshairs */}
                <line x1="180" y1="500" x2="465" y2="500" stroke="rgba(12,14,14,0.88)" strokeWidth="2.2" />
                <line x1="535" y1="500" x2="820" y2="500" stroke="rgba(12,14,14,0.88)" strokeWidth="2.2" />
                <line x1="500" y1="220" x2="500" y2="480" stroke="rgba(12,14,14,0.75)" strokeWidth="1.6" />
                <line x1="500" y1="528" x2="500" y2="800" stroke="rgba(12,14,14,0.88)" strokeWidth="2.2" />
                {/* Heavy outer stadia bars */}
                <line x1="180" y1="500" x2="360" y2="500" stroke="#090a0b" strokeWidth="6" />
                <line x1="640" y1="500" x2="820" y2="500" stroke="#090a0b" strokeWidth="6" />
                <line x1="500" y1="650" x2="500" y2="800" stroke="#090a0b" strokeWidth="6" />
                {/* Central illuminated PSO chevron */}
                <path
                  d="M488 514 L500 500 L512 514"
                  fill="none"
                  stroke="#d96b38"
                  strokeWidth="2.4"
                />
                {/* Drop compensation chevrons */}
                <path d="M492 544 L500 534 L508 544" fill="none" stroke="rgba(14,16,16,0.9)" strokeWidth="1.8" />
                <path d="M492 574 L500 564 L508 574" fill="none" stroke="rgba(14,16,16,0.9)" strokeWidth="1.8" />
                <path d="M492 606 L500 596 L508 606" fill="none" stroke="rgba(14,16,16,0.9)" strokeWidth="1.8" />
                {/* Windage ticks */}
                {[-105, -70, -35, 35, 70, 105].map((dx) => (
                  <line
                    key={dx}
                    x1={500 + dx}
                    y1="491"
                    x2={500 + dx}
                    y2="509"
                    stroke="rgba(12,14,14,0.86)"
                    strokeWidth="2"
                  />
                ))}
              </svg>
            </div>
          )}

          {/* Minimal ragdoll fall vignette & recovery prompt */}
          {(telemetry.ragdollState === 'falling' || telemetry.ragdollState === 'down') && (
            <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-end pb-24">
              <div className="fixed inset-0 -z-10 bg-[radial-gradient(circle_at_center,transparent_42%,rgba(18,12,10,0.72)_100%)]" />
              {telemetry.ragdollState === 'down' && (
                <div className="border border-[#c89d54]/70 bg-[#111314]/92 px-4 py-2 text-center">
                  <div className="text-xs font-semibold text-[#f0ebdf]">[SPACE] Felkelés</div>
                  <div className="text-[11px] text-[#aba69a]">
                    {telemetry.fallReason === 'recoil'
                      ? 'A visszarúgás fellökött — támaszd le a villát (Z)'
                      : 'Megcsúsztál egy fizikai tárgyon'}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="pointer-events-none fixed left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
            {telemetry.weapon?.scoped ? null : telemetry.weapon?.aiming ? (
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

          {/* Subtle red edge vignette on incoming AI gunshot hit */}
          {(telemetry.activeMap === 'factory' || telemetry.activeMap === 'unrecord') &&
            (telemetry.damageFlash ?? 0) > 0.05 && (
              <div className="pointer-events-none fixed inset-0 z-20 bg-[radial-gradient(circle_at_center,transparent_40%,rgba(165,24,18,0.68)_100%)]" />
            )}

          {/* Compact Combat Status HUD (HP, alive enemies, kills) */}
          {(telemetry.activeMap === 'factory' || telemetry.activeMap === 'unrecord') && (
            <div className="pointer-events-none fixed right-5 top-14 z-10 min-w-[168px] border border-[#524e45]/75 bg-[#101213]/90 px-3.5 py-2 text-right">
              <div className="flex items-center justify-between gap-3 text-[11px] font-mono-tabular">
                <span className="text-[#a8a397]">HP</span>
                <span
                  className={
                    (telemetry.playerHp ?? 100) <= 35
                      ? 'font-semibold text-[#e05d4f]'
                      : 'font-semibold text-[#8fc77f]'
                  }
                >
                  {telemetry.playerHp ?? 100}
                </span>
              </div>
              <svg
                className="mt-1 h-1.5 w-full bg-[#242626]"
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <rect
                  x="0"
                  y="0"
                  height="4"
                  width={Math.max(0, Math.min(100, telemetry.playerHp ?? 100))}
                  fill={(telemetry.playerHp ?? 100) <= 35 ? '#d94d3f' : '#8fc77f'}
                />
              </svg>
              <div className="mt-1.5 flex items-center justify-end gap-2 font-mono-tabular text-[11px]">
                <span className="text-[#c89d54]">
                  ELLENFÉL: {telemetry.enemyAlive ?? 0}/{telemetry.enemyTotal ?? 0}
                </span>
                <span className="text-[#6f6b62]">·</span>
                <span className="text-[#d4cfc3]">ÖLÉS: {telemetry.enemyKills ?? 0}</span>
              </div>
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
                T: táv · Y: visszaállítás · 1-4: fegyver
              </div>
            </div>
          )}

          {/* Compact Parkour Timer, Checkpoint & Action HUD Badge */}
          {telemetry.parkour?.active && (
            <div className="pointer-events-none fixed right-5 top-14 z-10 border border-[#5c513a]/80 bg-[#101213]/90 px-3.5 py-2 text-right">
              <div className="flex items-center justify-end gap-2 font-mono-tabular text-xs">
                <span className="text-[#c89d54]">
                  {telemetry.parkour.elapsedSec.toFixed(2)} mp
                </span>
                <span className="text-[#6f6b62]">·</span>
                <span className="text-[#8fc77f]">
                  CP {telemetry.parkour.checkpoint}/{telemetry.parkour.totalCheckpoints}
                </span>
              </div>
              {telemetry.parkour.bestSec !== null && (
                <div className="mt-0.5 font-mono-tabular text-[10px] text-[#9c988d]">
                  Legjobb: {telemetry.parkour.bestSec.toFixed(2)} mp
                </div>
              )}
              {telemetry.parkour.action !== 'none' && (
                <div className="mt-1 font-display text-xs font-semibold uppercase tracking-wide text-[#f0d084]">
                  {telemetry.parkour.action === 'vault'
                    ? 'Átszökkenés'
                    : telemetry.parkour.action === 'mantle'
                      ? 'Felkapaszkodás'
                      : telemetry.parkour.action === 'slide'
                        ? 'Csúszás'
                        : 'Gurulás'}
                </div>
              )}
              {telemetry.parkour.hint && (
                <div className="mt-0.5 text-[10px] text-[#aba69a]">
                  {telemetry.parkour.hint}
                </div>
              )}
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
                    {telemetry.heartRateBpm ? ` ${telemetry.heartRateBpm} BPM` : ''}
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
              {telemetry.musicTrack && (
                <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[9px] font-mono-tabular text-[#8f8b80]">
                  <span
                    className={
                      telemetry.musicTier === 'fast'
                        ? 'text-[#e07a44]'
                        : telemetry.musicTier === 'mid'
                          ? 'text-[#d6b26f]'
                          : 'text-[#8ba38e]'
                    }
                  >
                    {telemetry.musicTier === 'fast'
                      ? 'GYORS'
                      : telemetry.musicTier === 'mid'
                        ? 'FESZÜLT'
                        : 'LASSÚ'}
                  </span>
                  <span>·</span>
                  <span>{telemetry.musicTrack}</span>
                </div>
              )}

              {telemetry.weapon.requiresBrace && (
                <div
                  className={`mt-1 text-[10px] font-mono-tabular ${
                    telemetry.weapon.bipodDeployed ? 'text-[#8fc77f]' : 'text-[#e09348]'
                  }`}
                >
                  {telemetry.weapon.bipodDeployed
                    ? 'VILLA LETÁMASZTVA (Z: feloldás)'
                    : telemetry.weapon.canBrace
                      ? 'Z: LETÁMASZTÁS (különben fellök!)'
                      : 'NINCS LETÁMASZTVA (C + Z)'}
                </div>
              )}

              <div className="mt-1 text-[10px] text-[#88847a]">
                Bal: lövés · Jobb: célzás · R: tár · X: váll · Z: villa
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
                onClick={handleParkourStart}
                className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Footprints className="h-3.5 w-3.5 text-[#e0b25c]" />
                Parkour
              </button>
              <button
                onClick={() => openPanel('coop')}
                className="flex items-center gap-1.5 border border-[#6e8a62]/80 bg-[#1a2219] px-3 py-1.5 text-xs font-semibold text-[#cbe5bf] hover:border-[#8fc77f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Users className="h-3.5 w-3.5 text-[#8fc77f]" />
                {coopRoom ? `Co-op (${coopRoom.players.length}/4)` : 'Co-op'}
              </button>
              <button
                onClick={() => openPanel('factory_map')}
                className="flex items-center gap-1.5 border border-[#c89d54]/70 bg-[#262115] px-3 py-1.5 text-xs font-semibold text-[#f2d38a] hover:border-[#f0cf80] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Compass className="h-3.5 w-3.5 text-[#f0c05a]" />
                {telemetry.activeMap === 'factory' ? 'Térkép (M)' : 'Factory'}
              </button>
              {telemetry.activeMap === 'factory' || telemetry.activeMap === 'unrecord' ? (
                <button
                  onClick={handleReturnHideout}
                  className="flex items-center gap-1.5 border border-[#6e8a62] bg-[#1a2417] px-3 py-1.5 text-xs font-medium text-[#cbe5bf] hover:border-[#8fc77f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5 text-[#8fc77f]" />
                  Pince-94
                </button>
              ) : (
                <button
                  onClick={() => openPanel('raid')}
                  className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <DoorOpen className="h-3.5 w-3.5 text-[#8fc77f]" />
                  Portya
                </button>
              )}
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
                onClick={() => openPanel('time')}
                className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Clock className="h-3.5 w-3.5 text-[#e6a84c]" />
                {telemetry.timeOfDayClock ? `Idő: ${telemetry.timeOfDayClock}` : 'Idő (N)'}
              </button>
              <button
                onClick={() => openPanel('graphics')}
                className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sliders className="h-3.5 w-3.5 text-[#b5b0a4]" />
                Grafika (O)
              </button>
              <button
                onClick={handleToggleFullscreen}
                title="Teljes képernyő (Chromiumban a Ctrl+W-t is letiltja)"
                className="flex items-center gap-1.5 border border-[#3d3f3a] bg-[#1d2021] px-3 py-1.5 text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5 text-[#c89d54]" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 text-[#b5b0a4]" />
                )}
                {isFullscreen ? 'Kilépés' : 'Teljes képernyő'}
              </button>
              <span className="hidden pl-2 text-[11px] text-[#8d897f] xl:inline whitespace-nowrap">
                WASD · Q/E Kihajlás · C Guggolás · 1-4 Fegyver · R Töltés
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
          onOpenFactory={() => openPanel('factory_map')}
          onClose={handleClosePanel}
        />
      )}

      {panel === 'factory_map' && (
        <FactoryMapPanel
          activeMap={telemetry.activeMap ?? 'hideout'}
          playerMapPos={telemetry.playerMapPos}
          onDeploy={handleDeployFactory}
          onReturnHideout={handleReturnHideout}
          onClose={handleClosePanel}
        />
      )}

      {panel === 'time' && (
        <TimePanel
          settings={save.graphics ?? DEFAULT_GRAPHICS}
          telemetry={telemetry}
          onChange={handleGraphicsChange}
          onClose={handleClosePanel}
        />
      )}

      {panel === 'coop' && (
        <CoopPanel
          status={coopStatus}
          room={coopRoom}
          selfId={coopSelfId}
          activeMap={telemetry.activeMap ?? 'hideout'}
          onCreateRoom={(n) => coopClientRef.current?.createRoom(n, 'unrecord')}
          onJoinRoom={(code, n) => coopClientRef.current?.joinRoom(code, n)}
          onLeaveRoom={() => coopClientRef.current?.leaveRoom()}
          onDeployMap={handleCoopDeploy}
          onSoloUnrecord={handleSoloUnrecord}
          onCopyCode={handleCopyRoomCode}
          onClose={handleClosePanel}
        />
      )}
    </div>
  );
}
