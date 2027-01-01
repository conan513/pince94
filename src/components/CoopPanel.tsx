import { ArrowLeft, Copy, Crown, LogOut, Play, Users, X } from 'lucide-react';
import { useState } from 'react';
import { CoopRoomSnapshot } from '../game/coopClient';
import { MapId } from '../game/types';

interface CoopPanelProps {
  status: 'disconnected' | 'connecting' | 'connected';
  room: CoopRoomSnapshot | null;
  selfId: string | null;
  activeMap: MapId;
  onCreateRoom: (name: string) => void;
  onJoinRoom: (code: string, name: string) => void;
  onLeaveRoom: () => void;
  onDeployMap: (mapId: MapId) => void;
  onSoloUnrecord: () => void;
  onCopyCode: (code: string) => void;
  onClose: () => void;
}

const MAP_LABELS: Record<MapId, string> = {
  hideout: 'Pince-94',
  factory: 'Factory',
  unrecord: 'Unrecord: Bejárat',
};

export function CoopPanel({
  status,
  room,
  selfId,
  activeMap,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onDeployMap,
  onSoloUnrecord,
  onCopyCode,
  onClose,
}: CoopPanelProps) {
  const [name, setName] = useState('Operátor');
  const [joinCode, setJoinCode] = useState('');

  const statusColor =
    status === 'connected'
      ? 'text-[#8fc77f]'
      : status === 'connecting'
        ? 'text-[#e0b25c]'
        : 'text-[#9c988d]';
  const statusLabel =
    status === 'connected'
      ? 'Kapcsolódva'
      : status === 'connecting'
        ? 'Csatlakozás...'
        : 'Készenlétben';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-md border border-[#524e45] bg-[#131516]/96 p-5 text-[#ece7dc]">
        <div className="flex items-start justify-between gap-3 border-b border-[#343734] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#c89d54]" />
              <h2 className="font-display text-xl font-semibold tracking-wide">Online Co-op</h2>
            </div>
            <div className={`mt-0.5 text-xs ${statusColor}`}>
              {statusLabel} · valós WebSocket szoba
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-[#3d3f3a] bg-[#1c1f20] p-1.5 text-[#b5b0a4] hover:border-[#c89d54] hover:text-[#f0ebdf] cursor-pointer"
            aria-label="Bezárás"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!room ? (
          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-[#9c988d]">
                Hívójel
              </label>
              <input
                type="text"
                maxLength={16}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Operátor"
                className="mt-1 w-full border border-[#424540] bg-[#1b1e1f] px-3 py-2 text-sm text-[#f0ebdf] outline-none focus:border-[#c89d54]"
              />
            </div>

            <button
              type="button"
              onClick={() => onCreateRoom(name.trim() || 'Operátor')}
              className="flex w-full items-center justify-center gap-2 bg-[#c89d54] px-4 py-2.5 text-sm font-semibold text-[#111210] hover:bg-[#d8ad62] transition-colors cursor-pointer"
            >
              <Users className="h-4 w-4" />
              Új Co-op szoba létrehozása
            </button>

            <div className="border-t border-[#2d302e] pt-3">
              <label className="block text-[11px] uppercase tracking-wider text-[#9c988d]">
                Csatlakozás szobakóddal
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="pl. A7K2"
                  className="flex-1 border border-[#424540] bg-[#1b1e1f] px-3 py-2 font-mono-tabular text-sm uppercase tracking-widest text-[#f0ebdf] outline-none focus:border-[#c89d54]"
                />
                <button
                  type="button"
                  disabled={joinCode.trim().length < 3}
                  onClick={() => onJoinRoom(joinCode.trim(), name.trim() || 'Operátor')}
                  className="border border-[#c89d54]/70 bg-[#252117] px-4 py-2 text-xs font-semibold text-[#f2d38a] hover:border-[#f0cf80] disabled:opacity-40 cursor-pointer"
                >
                  Belépés
                </button>
              </div>
            </div>

            <div className="border-t border-[#2d302e] pt-3">
              <button
                type="button"
                onClick={onSoloUnrecord}
                className="flex w-full items-center justify-center gap-2 border border-[#4a4d46] bg-[#1b1e1f] px-4 py-2 text-xs font-medium text-[#e5e0d4] hover:border-[#c89d54] transition-colors cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 text-[#d6b26f]" />
                {activeMap === 'unrecord'
                  ? 'Unrecord: Bejárat újraindítása (egyedül)'
                  : 'Unrecord: Bejárat megtekintése (egyedül)'}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between border border-[#4b483d] bg-[#191b1c] px-3.5 py-2.5">
              <div>
                <div className="text-[10px] uppercase tracking-widest text-[#9c988d]">Szobakód</div>
                <div className="font-mono-tabular text-2xl font-bold tracking-[0.22em] text-[#f2d38a]">
                  {room.code}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCopyCode(room.code)}
                className="flex items-center gap-1.5 border border-[#4a4b45] bg-[#222526] px-3 py-1.5 text-xs text-[#e6e0d4] hover:border-[#c89d54] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5 text-[#c89d54]" />
                Másolás
              </button>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#9c988d]">
                <span className="uppercase tracking-wider">Csapattagok</span>
                <span className="font-mono-tabular">{room.players.length}/4</span>
              </div>
              <div className="space-y-1.5">
                {room.players.map((p) => {
                  const isSelf = p.id === selfId;
                  const isHost = p.id === room.hostId;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between border border-[#2f3230] bg-[#1a1c1d] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="font-medium text-[#f0ebdf]">
                          {p.name}
                          {isSelf ? ' (te)' : ''}
                        </span>
                        {isHost && <Crown className="h-3.5 w-3.5 text-[#d6b26f]" />}
                      </div>
                      <span className="font-mono-tabular text-[11px] text-[#9c988d]">
                        {MAP_LABELS[p.mapId] ?? p.mapId}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 border-t border-[#2d302e] pt-3">
              <button
                type="button"
                onClick={() => onDeployMap('unrecord')}
                className="flex w-full items-center justify-center gap-2 bg-[#c89d54] px-4 py-2.5 text-sm font-semibold text-[#111210] hover:bg-[#d8ad62] transition-colors cursor-pointer"
              >
                <Play className="h-4 w-4" />
                Unrecord: Bejárat indítása (csapat)
              </button>
              <button
                type="button"
                onClick={() => onDeployMap('hideout')}
                className="flex w-full items-center justify-center gap-2 border border-[#4a4d46] bg-[#1b1e1f] px-4 py-2 text-xs font-medium text-[#e5e0d4] hover:border-[#8fc77f] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-[#8fc77f]" />
                Vissza a Pince-94 búvóhelyre (csapat)
              </button>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="flex w-full items-center justify-center gap-2 border border-[#5a3b35] bg-[#211817] px-4 py-2 text-xs font-medium text-[#e6aba0] hover:border-[#d96d5f] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Kilépés a szobából
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
