import { Clock, Moon, Sun, X } from 'lucide-react';
import { formatHourClock, TIME_OF_DAY_PRESETS } from '../game/timeOfDay';
import { EngineTelemetry, GraphicsSettings } from '../game/types';

interface TimePanelProps {
  settings: GraphicsSettings;
  telemetry: EngineTelemetry;
  onChange: (next: GraphicsSettings) => void;
  onClose: () => void;
}

const TOD_MODES: { id: NonNullable<GraphicsSettings['timeOfDayMode']>; label: string }[] = [
  { id: 'realtime', label: 'Valós idő' },
  { id: 'cycle', label: 'Gyors ciklus' },
  { id: 'manual', label: 'Kézi' },
];

export function TimePanel({ settings, telemetry, onChange, onClose }: TimePanelProps) {
  const mode = settings.timeOfDayMode ?? 'realtime';
  const liveHour =
    mode === 'manual'
      ? (settings.timeOfDayHour ?? telemetry.timeOfDayHour ?? 12.5)
      : (telemetry.timeOfDayHour ?? settings.timeOfDayHour ?? 12.5);
  const clampedHour = Math.min(23.95, Math.max(0, liveHour));
  const isNight = (telemetry.sunElevationDeg ?? (liveHour >= 6 && liveHour <= 19 ? 20 : -20)) < 0;

  const setHour = (nextHour: number) => {
    const wrapped = ((nextHour % 24) + 24) % 24;
    onChange({
      ...settings,
      timeOfDayMode: 'manual',
      timeOfDayHour: wrapped,
    });
  };

  const stepHour = (delta: number) => {
    setHour(liveHour + delta);
  };

  const setMode = (nextMode: NonNullable<GraphicsSettings['timeOfDayMode']>) => {
    if (nextMode === 'manual') {
      onChange({
        ...settings,
        timeOfDayMode: 'manual',
        timeOfDayHour: liveHour,
      });
      return;
    }
    onChange({
      ...settings,
      timeOfDayMode: nextMode,
    });
  };

  return (
    <div className="fixed bottom-4 left-1/2 z-30 w-[min(94vw,560px)] -translate-x-1/2 border border-[#5a564c]/80 bg-[#131516]/94 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#343632] px-4 py-2.5">
        <div className="flex items-center gap-2">
          {isNight ? (
            <Moon className="h-4 w-4 text-[#9cb4d6]" />
          ) : (
            <Sun className="h-4 w-4 text-[#e6a84c]" />
          )}
          <h2 className="font-display text-lg font-semibold tracking-wide text-[#ece7dc]">
            Napszak és időállítás
          </h2>
          <span className="text-[#5c5950]" aria-hidden="true">·</span>
          <span className="font-mono-tabular text-xs text-[#d6b26f]">
            {telemetry.timeOfDayClock ?? formatHourClock(liveHour)}
          </span>
          <span className="text-[11px] text-[#9e9a90]">
            {telemetry.timeOfDayLabel ?? ''}
          </span>
        </div>
        <button
          onClick={onClose}
          className="flex items-center gap-1 border border-[#4a4b45] bg-[#1e2122] px-2.5 py-1 text-xs font-medium text-[#ddd8cd] hover:border-[#c89d54] transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
          Kész
        </button>
      </div>

      <div className="space-y-3 p-4">
        {/* Mode buttons */}
        <div className="grid grid-cols-3 gap-1.5">
          {TOD_MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => setMode(m.id)}
              className={`border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                mode === m.id
                  ? 'border-[#c89d54] bg-[#c89d54] text-[#111210]'
                  : 'border-[#383a36] bg-[#1a1c1d] text-[#c2bdb1] hover:border-[#6e6a60]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Presets */}
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
          {TIME_OF_DAY_PRESETS.map((p) => {
            const active = mode === 'manual' && Math.abs(liveHour - p.hour) < 0.35;
            return (
              <button
                key={p.id}
                onClick={() => setHour(p.hour)}
                className={`border px-1.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-[#e6a84c] bg-[#2a2315] text-[#f0d08a]'
                    : 'border-[#343632] bg-[#17191a] text-[#b8b3a6] hover:border-[#6e6a60]'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Live scrubber with -1h / +1h buttons */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => stepHour(-1)}
            className="border border-[#3d3f3a] bg-[#1d2021] px-2.5 py-1.5 font-mono-tabular text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer shrink-0"
          >
            -1 ó
          </button>
          <div className="flex-1">
            <div className="mb-1 flex items-center justify-between text-[11px] font-mono-tabular text-[#9e9a90]">
              <span>00:00</span>
              <span className="flex items-center gap-1 text-[#d6b26f]">
                <Clock className="h-3 w-3" />
                {formatHourClock(liveHour)}
                {typeof telemetry.sunElevationDeg === 'number'
                  ? ` · Nap: ${telemetry.sunElevationDeg}°`
                  : ''}
              </span>
              <span>24:00</span>
            </div>
            <input
              type="range"
              className="bunker-range"
              min={0}
              max={23.95}
              step={0.05}
              value={clampedHour}
              onChange={(e) => setHour(parseFloat(e.target.value))}
            />
          </div>
          <button
            onClick={() => stepHour(1)}
            className="border border-[#3d3f3a] bg-[#1d2021] px-2.5 py-1.5 font-mono-tabular text-xs font-medium text-[#e6e0d4] hover:border-[#c89d54] transition-colors cursor-pointer shrink-0"
          >
            +1 ó
          </button>
        </div>

        {/* Cycle speed control when in accelerated cycle mode */}
        {mode === 'cycle' && (
          <label className="block border-t border-[#2d2f2b] pt-2.5">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-[#c9c4b8]">Ciklus sebessége</span>
              <span className="font-mono-tabular text-[#d6b26f]">
                {(settings.timeCycleSpeed ?? 0.25).toFixed(2)} óra/mp
              </span>
            </div>
            <input
              type="range"
              className="bunker-range"
              min={0.05}
              max={2.0}
              step={0.05}
              value={settings.timeCycleSpeed ?? 0.25}
              onChange={(e) =>
                onChange({ ...settings, timeCycleSpeed: parseFloat(e.target.value) })
              }
            />
          </label>
        )}

        <div className="flex items-center justify-between text-[10px] text-[#88847a]">
          <span>Az ablakok és a napfény élőben frissülnek</span>
          <span>N: panel · [ / ]: ±1 óra</span>
        </div>
      </div>
    </div>
  );
}
