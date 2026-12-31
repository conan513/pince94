import { ArrowUpDown, Coins, RotateCw, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  canPlaceItem,
  formatRubles,
  getItemSize,
  getSingleItemSellValue,
  getStashRows,
  ITEM_DEFS,
  STASH_COLS,
  totalStashValue,
  totalStashWeight,
} from '../game/hideoutData';
import { ItemCategory, StashItem } from '../game/types';
import { ItemIcon } from './ItemIcon';

const CELL_PX = 54;

const CATEGORIES: { id: 'all' | ItemCategory; label: string }[] = [
  { id: 'all', label: 'Összes' },
  { id: 'weapon', label: 'Fegyver' },
  { id: 'ammo', label: 'Lőszer' },
  { id: 'tool', label: 'Szerszám' },
  { id: 'electronics', label: 'Elektronika' },
  { id: 'med', label: 'Orvosi' },
  { id: 'food', label: 'Élelem' },
  { id: 'valuable', label: 'Érték' },
];

interface StashPanelProps {
  stash: StashItem[];
  stashLevel: number;
  rubles: number;
  onMoveItem: (uid: string, x: number, y: number, rotated: boolean) => void;
  onSellItem: (uid: string) => void;
  onDiscardItem: (uid: string) => void;
  onSort: () => void;
  onClose: () => void;
}

export function StashPanel({
  stash,
  stashLevel,
  rubles,
  onMoveItem,
  onSellItem,
  onDiscardItem,
  onSort,
  onClose,
}: StashPanelProps) {
  const rows = getStashRows(stashLevel);
  const [selectedUid, setSelectedUid] = useState<string | null>(stash[0]?.uid ?? null);
  const [draggingUid, setDraggingUid] = useState<string | null>(null);
  const [dragRotated, setDragRotated] = useState(false);
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(null);
  const [filter, setFilter] = useState<'all' | ItemCategory>('all');

  const selected = stash.find((it) => it.uid === selectedUid) ?? null;
  const dragging = stash.find((it) => it.uid === draggingUid) ?? null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose();
      if (e.code === 'KeyR') {
        if (dragging) {
          setDragRotated((v) => !v);
        } else if (selected) {
          const def = ITEM_DEFS[selected.defId];
          const nextRot = !selected.rotated;
          const w = nextRot ? def.height : def.width;
          const h = nextRot ? def.width : def.height;
          if (canPlaceItem(stash, rows, selected.x, selected.y, w, h, selected.uid)) {
            onMoveItem(selected.uid, selected.x, selected.y, nextRot);
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dragging, selected, stash, rows, onMoveItem, onClose]);

  const usedCells = stash.reduce((acc, it) => {
    const d = ITEM_DEFS[it.defId];
    return acc + d.width * d.height;
  }, 0);
  const totalCells = STASH_COLS * rows;
  const weight = totalStashWeight(stash);
  const netWorth = totalStashValue(stash, rubles);

  const canDropAt = (x: number, y: number): boolean => {
    if (!dragging) return false;
    const def = ITEM_DEFS[dragging.defId];
    const w = dragRotated ? def.height : def.width;
    const h = dragRotated ? def.width : def.height;
    return canPlaceItem(stash, rows, x, y, w, h, dragging.uid);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090a0b]/82 p-4">
      <div className="flex max-h-[90vh] w-full max-w-[1060px] flex-col border border-[#5a564c]/60 bg-[#141617] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#3a3b38] px-5 py-3.5">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-wide text-[#ece7dc]">
              Raktár (Stash) · {stashLevel}. szint
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#9e9a90] font-mono-tabular">
              <span>{usedCells}/{totalCells} rekesz</span>
              <span aria-hidden="true">·</span>
              <span>{weight.toFixed(1)} kg</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#d6b26f]">{formatRubles(rubles)}</span>
              <span aria-hidden="true">·</span>
              <span>Összérték: {formatRubles(netWorth)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onSort}
              className="flex items-center gap-1.5 border border-[#4a4b45] bg-[#1e2122] px-3 py-1.5 text-xs font-medium text-[#ddd8cd] hover:border-[#c89d54] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              Rendezés
            </button>
            <button
              onClick={onClose}
              className="flex items-center gap-1 border border-[#4a4b45] bg-[#1e2122] px-3 py-1.5 text-xs font-medium text-[#ddd8cd] hover:border-[#c89d54] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Bezárás
            </button>
          </div>
        </div>

        {/* Category Filter Strip */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#2b2d2b] bg-[#111314] px-5 py-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => setFilter(c.id)}
              className={`px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === c.id
                  ? 'bg-[#c89d54] text-[#111210]'
                  : 'text-[#a29e93] hover:bg-[#1f2224] hover:text-[#e8e3d8]'
              }`}
            >
              {c.label}
            </button>
          ))}
          <span className="ml-auto hidden text-xs text-[#7c786e] md:inline whitespace-nowrap">
            Húzás: áthelyezés · R: elforgatás
          </span>
        </div>

        {/* Body: Grid + Detail Inspector */}
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto p-5 lg:flex-row bunker-scroll">
          {/* Stash Grid */}
          <div className="shrink-0 overflow-x-auto">
            <div
              className="relative border border-[#3f413d] bg-[#0e1011]"
              style={{
                width: STASH_COLS * CELL_PX,
                height: rows * CELL_PX,
                backgroundImage:
                  'linear-gradient(to right, rgba(160,156,142,0.13) 1px, transparent 1px), linear-gradient(to bottom, rgba(160,156,142,0.13) 1px, transparent 1px)',
                backgroundSize: `${CELL_PX}px ${CELL_PX}px`,
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (!dragging) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const gx = Math.floor((e.clientX - rect.left) / CELL_PX);
                const gy = Math.floor((e.clientY - rect.top) / CELL_PX);
                setHoverCell({ x: gx, y: gy });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!dragging || !hoverCell) return;
                if (canDropAt(hoverCell.x, hoverCell.y)) {
                  onMoveItem(dragging.uid, hoverCell.x, hoverCell.y, dragRotated);
                }
                setDraggingUid(null);
                setHoverCell(null);
              }}
              onDragLeave={() => setHoverCell(null)}
            >
              {/* Drag drop validity highlight */}
              {dragging && hoverCell && (
                <div
                  className="pointer-events-none absolute z-10 border"
                  style={{
                    left: hoverCell.x * CELL_PX,
                    top: hoverCell.y * CELL_PX,
                    width:
                      (dragRotated ? ITEM_DEFS[dragging.defId].height : ITEM_DEFS[dragging.defId].width) * CELL_PX,
                    height:
                      (dragRotated ? ITEM_DEFS[dragging.defId].width : ITEM_DEFS[dragging.defId].height) * CELL_PX,
                    backgroundColor: canDropAt(hoverCell.x, hoverCell.y)
                      ? 'rgba(116, 179, 98, 0.25)'
                      : 'rgba(196, 72, 62, 0.3)',
                    borderColor: canDropAt(hoverCell.x, hoverCell.y) ? '#7ab868' : '#c94c42',
                  }}
                />
              )}

              {/* Items */}
              {stash.map((item) => {
                const def = ITEM_DEFS[item.defId];
                const { w, h } = getItemSize(item);
                const dimmed = filter !== 'all' && def.category !== filter;
                const isSelected = item.uid === selectedUid;
                return (
                  <button
                    key={item.uid}
                    draggable
                    onClick={() => setSelectedUid(item.uid)}
                    onDragStart={() => {
                      setDraggingUid(item.uid);
                      setDragRotated(item.rotated);
                      setSelectedUid(item.uid);
                    }}
                    onDragEnd={() => {
                      setDraggingUid(null);
                      setHoverCell(null);
                    }}
                    title={`${def.name} (${def.width}×${def.height})`}
                    className={`absolute flex flex-col justify-between overflow-hidden border p-1 text-left transition-opacity cursor-grab active:cursor-grabbing ${
                      isSelected
                        ? 'z-20 border-[#d6b064] bg-[#2a2c29]'
                        : 'border-[#4b4c46]/80 bg-[#1e2120]/95 hover:border-[#9e947d]'
                    } ${dimmed ? 'opacity-25' : 'opacity-100'}`}
                    style={{
                      left: item.x * CELL_PX + 1,
                      top: item.y * CELL_PX + 1,
                      width: w * CELL_PX - 2,
                      height: h * CELL_PX - 2,
                      borderBottomColor: def.rarity === 'rare' ? '#c89d54' : def.rarity === 'uncommon' ? '#65889c' : undefined,
                    }}
                  >
                    <span className="truncate text-[10px] font-medium leading-none text-[#e6e0d4]">
                      {def.shortName}
                    </span>
                    <div className="flex flex-1 items-center justify-center p-0.5">
                      <ItemIcon
                        defId={item.defId}
                        className={`max-h-full max-w-full ${item.rotated ? 'rotate-90' : ''}`}
                      />
                    </div>
                    {item.quantity > 1 && (
                      <span className="self-end text-[10px] font-semibold leading-none text-[#e8c682] font-mono-tabular">
                        ×{item.quantity}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inspector Side Column */}
          <div className="flex min-w-[260px] flex-1 flex-col border border-[#323430] bg-[#101213] p-4">
            {selected ? (
              (() => {
                const def = ITEM_DEFS[selected.defId];
                const sellVal = getSingleItemSellValue(selected);
                return (
                  <>
                    <div className="flex items-center justify-center border border-[#2a2c29] bg-[#17191a] p-4 h-36">
                      <ItemIcon defId={selected.defId} className="max-h-full max-w-[85%]" />
                    </div>
                    <h3 className="mt-4 font-display text-xl font-semibold text-[#eee9de]">{def.name}</h3>
                    <div className="mt-1 flex items-center gap-2 text-xs text-[#9c978d] font-mono-tabular">
                      <span>{def.width}×{def.height}</span>
                      <span aria-hidden="true">·</span>
                      <span>{(def.weightKg * selected.quantity).toFixed(2)} kg</span>
                      <span aria-hidden="true">·</span>
                      <span>×{selected.quantity}</span>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-[#b9b4a8]">{def.description}</p>

                    <div className="mt-auto space-y-2 pt-5 border-t border-[#292b28]">
                      <div className="flex items-center justify-between text-xs text-[#a39f94]">
                        <span>Eladási érték</span>
                        <span className="font-mono-tabular font-semibold text-[#d6b26f]">{formatRubles(sellVal)}</span>
                      </div>
                      <button
                        onClick={() => {
                          const nextRot = !selected.rotated;
                          const w = nextRot ? def.height : def.width;
                          const h = nextRot ? def.width : def.height;
                          if (canPlaceItem(stash, rows, selected.x, selected.y, w, h, selected.uid)) {
                            onMoveItem(selected.uid, selected.x, selected.y, nextRot);
                          }
                        }}
                        className="flex w-full items-center justify-center gap-1.5 border border-[#4a4c47] bg-[#1c1f20] px-3 py-2 text-xs font-medium text-[#e0dbd0] hover:border-[#c89d54] transition-colors cursor-pointer"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        Elforgatás (R)
                      </button>
                      <button
                        onClick={() => {
                          onSellItem(selected.uid);
                          setSelectedUid(null);
                        }}
                        className="flex w-full items-center justify-center gap-1.5 bg-[#c89d54] px-3 py-2 text-xs font-semibold text-[#111210] hover:bg-[#d8ad62] transition-colors cursor-pointer"
                      >
                        <Coins className="h-3.5 w-3.5" />
                        Eladás ({formatRubles(sellVal)})
                      </button>
                      <button
                        onClick={() => {
                          onDiscardItem(selected.uid);
                          setSelectedUid(null);
                        }}
                        className="flex w-full items-center justify-center gap-1.5 border border-[#5e3430] bg-[#241615] px-3 py-2 text-xs font-medium text-[#e09b94] hover:bg-[#351f1d] transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Eldobás
                      </button>
                    </div>
                  </>
                );
              })()
            ) : (
              <div className="flex flex-1 items-center justify-center text-center text-xs text-[#878277]">
                Válassz egy tárgyat a rácsból a részletekhez, eladáshoz vagy forgatáshoz.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
