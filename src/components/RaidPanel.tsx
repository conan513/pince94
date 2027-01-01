import { Backpack, Compass, DoorOpen, X } from 'lucide-react';
import { formatRubles, ITEM_DEFS, RAID_ZONES } from '../game/hideoutData';
import { RaidLootResult } from '../game/types';
import { ItemIcon } from './ItemIcon';

interface RaidPanelProps {
  securityLevel: number;
  lastResult: RaidLootResult | null;
  onRunRaid: (zoneIndex: number) => void;
  onOpenFactory: () => void;
  onClose: () => void;
}

export function RaidPanel({
  securityLevel,
  lastResult,
  onRunRaid,
  onOpenFactory,
  onClose,
}: RaidPanelProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090a0b]/82 p-4">
      <div className="flex max-h-[88vh] w-full max-w-[740px] flex-col border border-[#5a564c]/60 bg-[#141617] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#3a3b38] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <DoorOpen className="h-4 w-4 text-[#c89d54]" />
            <h2 className="font-display text-2xl font-semibold tracking-wide text-[#ece7dc]">
              Kijárat és utazás
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex items-center gap-1 border border-[#4a4b45] bg-[#1e2122] px-3 py-1.5 text-xs font-medium text-[#ddd8cd] hover:border-[#c89d54] transition-colors cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Bezárás
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-6 bunker-scroll">
          {/* Playable 3D Factory Deployment Hero */}
          <div className="flex flex-col justify-between gap-3 border border-[#c89d54]/75 bg-[#201c13] p-4 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-[#e6b355]" />
                <span className="font-display text-lg font-semibold tracking-wide text-[#f5ebd4]">
                  Factory · 16-os Vegyimű (Játszható 3D pálya)
                </span>
              </div>
              <div className="mt-1 text-xs text-[#c7bfa8]">
                Bejárható alagutak, Targoncák, Üvegfolyosó, Szivattyúház, Silók, 3 emeletes Iroda, Skybridge és 5 aktív kivonulási kapu.
              </div>
            </div>
            <button
              onClick={onOpenFactory}
              className="flex items-center justify-center gap-1.5 bg-[#c89d54] px-4 py-2.5 text-xs font-semibold text-[#111210] hover:bg-[#d8ad62] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Compass className="h-3.5 w-3.5" />
              Belépés (Térkép)
            </button>
          </div>

          <p className="text-xs text-[#9c978d]">
            Vagy indíts gyors automata portyát zsákmányszerzéshez a búvóhely fejlesztéséhez:
          </p>

          <div className="grid grid-cols-1 gap-3">
            {RAID_ZONES.map((zone, idx) => {
              const locked = idx > securityLevel - 1;
              return (
                <div
                  key={zone.name}
                  className={`flex flex-col justify-between gap-3 border p-4 sm:flex-row sm:items-center ${
                    locked ? 'border-[#2c2e2a] bg-[#101212] opacity-60' : 'border-[#454741] bg-[#181a1b]'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold text-[#eee9de]">{zone.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#9c978d] font-mono-tabular">
                      <span>Idő: {zone.durationLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatRubles(zone.rubMin)} – {formatRubles(zone.rubMax)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{zone.minItems}–{zone.maxItems} tárgy</span>
                    </div>
                  </div>
                  <button
                    disabled={locked}
                    onClick={() => onRunRaid(idx)}
                    className={`flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      locked
                        ? 'bg-[#252725] text-[#757068] cursor-not-allowed'
                        : 'bg-[#c89d54] text-[#111210] hover:bg-[#d8ad62] cursor-pointer'
                    }`}
                  >
                    <Backpack className="h-3.5 w-3.5" />
                    {locked ? `Páncélajtó ${idx + 1}. szint` : 'Indulás'}
                  </button>
                </div>
              );
            })}
          </div>

          {lastResult && (
            <div className="border border-[#4f6948] bg-[#151c14] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#cde3c7]">
                  Utolsó zsákmány · {lastResult.zoneName}
                </span>
                <span className="font-mono-tabular text-xs font-semibold text-[#d6b26f]">
                  +{formatRubles(lastResult.rublesFound + lastResult.soldOverflowRub)}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {lastResult.itemsFound.map((it, i) => (
                  <div
                    key={`${it.defId}-${i}`}
                    className="flex items-center gap-2 border border-[#2f3d2b] bg-[#111610] px-2.5 py-2"
                  >
                    <ItemIcon defId={it.defId} className="h-7 w-7 shrink-0" />
                    <div className="min-w-0">
                      <div className="truncate text-xs text-[#e6e1d5]">{ITEM_DEFS[it.defId].shortName}</div>
                      <div className="text-[10px] font-mono-tabular text-[#9ca899]">×{it.quantity}</div>
                    </div>
                  </div>
                ))}
              </div>
              {lastResult.soldOverflowRub > 0 && (
                <div className="mt-2 text-xs text-[#c7b38a]">
                  A megtelt helyek miatt néhány tárgy helyben eladásra került (+{formatRubles(lastResult.soldOverflowRub)}).
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
