import { Check, Compass, Wrench, X } from 'lucide-react';
import {
  countItemInStash,
  formatRubles,
  ITEM_DEFS,
  STATION_ORDER,
  STATIONS,
} from '../game/hideoutData';
import { StationId, StationLevels, StashItem } from '../game/types';

interface UpgradePanelProps {
  levels: StationLevels;
  rubles: number;
  stash: StashItem[];
  focusedStation: StationId;
  onSelectStation: (id: StationId) => void;
  onUpgrade: (id: StationId) => void;
  onTeleport: (id: StationId) => void;
  onOpenRaid: () => void;
  onClose: () => void;
}

export function UpgradePanel({
  levels,
  rubles,
  stash,
  focusedStation,
  onSelectStation,
  onUpgrade,
  onTeleport,
  onOpenRaid,
  onClose,
}: UpgradePanelProps) {
  const def = STATIONS[focusedStation];
  const curLevel = levels[focusedStation];
  const nextLevelDef = def.levels.find((l) => l.level === curLevel + 1) ?? null;

  const canAffordRub = nextLevelDef?.cost ? rubles >= nextLevelDef.cost.rubles : false;
  const itemChecks = (nextLevelDef?.cost?.items ?? []).map((req) => {
    const have = countItemInStash(stash, req.defId);
    return { ...req, have, ok: have >= req.qty };
  });
  const canUpgrade = nextLevelDef !== null && canAffordRub && itemChecks.every((c) => c.ok);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090a0b]/82 p-4">
      <div className="flex max-h-[88vh] w-full max-w-[940px] flex-col border border-[#5a564c]/60 bg-[#141617] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#3a3b38] px-5 py-3.5">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-wide text-[#ece7dc]">
              Búvóhely fejlesztése
            </h2>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-[#9e9a90] font-mono-tabular">
              <span>Elérhető keret:</span>
              <span className="text-[#d6b26f] font-semibold">{formatRubles(rubles)}</span>
              <span aria-hidden="true">·</span>
              <span>Összes fejlesztési szint: {STATION_ORDER.reduce((a, id) => a + levels[id], 0)}/{STATION_ORDER.length * 3}</span>
            </div>
          </div>

          <button
            onClick={onClose}
            className="flex items-center gap-1 border border-[#4a4b45] bg-[#1e2122] px-3 py-1.5 text-xs font-medium text-[#ddd8cd] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" />
            Bezárás
          </button>
        </div>

        {/* Two-column list & details */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
          {/* Station List */}
          <div className="w-full shrink-0 overflow-y-auto border-b border-[#2e302c] bg-[#111314] md:w-72 md:border-b-0 md:border-r bunker-scroll">
            {STATION_ORDER.map((id) => {
              const s = STATIONS[id];
              const lvl = levels[id];
              const active = id === focusedStation;
              return (
                <button
                  key={id}
                  onClick={() => onSelectStation(id)}
                  className={`flex w-full items-center justify-between border-b border-[#232522] px-4 py-3.5 text-left transition-colors cursor-pointer ${
                    active ? 'bg-[#1f2220] text-[#f0ebdf]' : 'text-[#b5b0a4] hover:bg-[#181a19]'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{s.name}</div>
                    <div className="mt-0.5 text-xs text-[#878276]">{s.subtitle}</div>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-[#c89d54]">
                    {lvl}/{s.maxLevel}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Station Details */}
          <div className="flex flex-1 flex-col overflow-y-auto p-6 bunker-scroll">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-3xl font-semibold text-[#f0ebdf]">{def.name}</h3>
                <p className="mt-1 text-sm text-[#a6a195]">{def.subtitle}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onTeleport(focusedStation)}
                  className="flex items-center gap-1.5 border border-[#4a4c47] bg-[#1c1f20] px-3 py-2 text-xs font-medium text-[#ddd8cd] hover:border-[#c89d54] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Compass className="h-3.5 w-3.5" />
                  Odaugrás
                </button>
                {focusedStation === 'security' && (
                  <button
                    onClick={onOpenRaid}
                    className="flex items-center gap-1.5 bg-[#355240] px-3 py-2 text-xs font-semibold text-[#eaf4ec] hover:bg-[#3f644d] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Portya indítása
                  </button>
                )}
              </div>
            </div>

            {/* Level progression timeline */}
            <div className="mt-6 space-y-3">
              {def.levels.map((lvl) => {
                const done = curLevel >= lvl.level;
                const isNext = curLevel + 1 === lvl.level;
                return (
                  <div
                    key={lvl.level}
                    className={`border p-4 ${
                      done
                        ? 'border-[#546e4c] bg-[#171d16]'
                        : isNext
                          ? 'border-[#c89d54]/60 bg-[#191815]'
                          : 'border-[#2c2e2a] bg-[#111313] opacity-70'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-xs font-semibold text-[#d6b26f]">
                          {lvl.level}. szint
                        </span>
                        <span className="text-sm font-semibold text-[#ebe6da]">{lvl.title}</span>
                      </div>
                      {done && (
                        <span className="flex items-center gap-1 text-xs font-medium text-[#8fc77f]">
                          <Check className="h-3.5 w-3.5" />
                          Kész
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-[#aaa598]">{lvl.summary}</p>
                    <div className="mt-2 text-xs font-mono-tabular text-[#c9b998]">{lvl.bonusLabel}</div>
                  </div>
                );
              })}
            </div>

            {/* Upgrade Requirements */}
            {nextLevelDef?.cost ? (
              <div className="mt-6 border-t border-[#2d2f2b] pt-5">
                <div className="text-xs font-semibold text-[#d6d1c4]">
                  Következő fejlesztés ({nextLevelDef.level}. szint) igényei:
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div
                    className={`flex items-center justify-between border px-3 py-2 text-xs ${
                      canAffordRub
                        ? 'border-[#4a6144] bg-[#171c16] text-[#cfe0c8]'
                        : 'border-[#633834] bg-[#211514] text-[#e6aba5]'
                    }`}
                  >
                    <span>Készpénz</span>
                    <span className="font-mono-tabular font-semibold">
                      {formatRubles(nextLevelDef.cost.rubles)}
                    </span>
                  </div>

                  {itemChecks.map((req) => (
                    <div
                      key={req.defId}
                      className={`flex items-center justify-between border px-3 py-2 text-xs ${
                        req.ok
                          ? 'border-[#4a6144] bg-[#171c16] text-[#cfe0c8]'
                          : 'border-[#633834] bg-[#211514] text-[#e6aba5]'
                      }`}
                    >
                      <span className="truncate pr-2">{ITEM_DEFS[req.defId].shortName}</span>
                      <span className="font-mono-tabular font-semibold whitespace-nowrap">
                        {req.have}/{req.qty}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    disabled={!canUpgrade}
                    onClick={() => onUpgrade(focusedStation)}
                    className={`flex items-center gap-2 px-5 py-2.5 text-sm font-semibold transition-colors ${
                      canUpgrade
                        ? 'bg-[#c89d54] text-[#111210] hover:bg-[#d8ad62] cursor-pointer'
                        : 'bg-[#2a2c29] text-[#757168] cursor-not-allowed'
                    }`}
                  >
                    <Wrench className="h-4 w-4" />
                    Fejlesztés indítása
                  </button>
                  {!canUpgrade && (
                    <button
                      onClick={onOpenRaid}
                      className="text-xs font-medium text-[#d6b26f] underline underline-offset-4 hover:text-[#ebd09c] cursor-pointer"
                    >
                      Hiányzó anyag? Indíts gyors portyát a zsákmányért
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-6 border-t border-[#2d2f2b] pt-4 text-sm text-[#98c78a]">
                Ez az állomás elérte a legmagasabb fejlesztési szintet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
