import { RotateCcw, Sliders, Sun, X } from 'lucide-react';
import { DEFAULT_GRAPHICS } from '../game/hideoutData';
import { formatHourClock, TIME_OF_DAY_PRESETS } from '../game/timeOfDay';
import { EngineTelemetry, GraphicsSettings } from '../game/types';

interface GraphicsPanelProps {
  settings: GraphicsSettings;
  telemetry: EngineTelemetry;
  onChange: (next: GraphicsSettings) => void;
  onResetProps: () => void;
  onClose: () => void;
}

const UPSCALE_MODES: { id: GraphicsSettings['upscaleMode']; label: string }[] = [
  { id: 'ultra', label: 'Ultra (100%)' },
  { id: 'quality', label: 'Minőség (92%)' },
  { id: 'balanced', label: 'Kiegyensúlyozott' },
  { id: 'performance', label: 'Teljesítmény' },
];

const AA_MODES: { id: NonNullable<GraphicsSettings['antiAliasing']>; label: string }[] = [
  { id: 'smaa_msaa', label: 'MSAA 4× + SMAA' },
  { id: 'smaa', label: 'SMAA' },
  { id: 'fxaa', label: 'FXAA' },
  { id: 'off', label: 'Ki' },
];

const TOD_MODES: { id: NonNullable<GraphicsSettings['timeOfDayMode']>; label: string }[] = [
  { id: 'realtime', label: 'Valós idő' },
  { id: 'cycle', label: 'Gyors ciklus' },
  { id: 'manual', label: 'Kézi' },
];

export function GraphicsPanel({
  settings,
  telemetry,
  onChange,
  onResetProps,
  onClose,
}: GraphicsPanelProps) {
  const patch = <K extends keyof GraphicsSettings>(k: K, v: GraphicsSettings[K]) => {
    onChange({ ...settings, [k]: v });
  };

  const isDefault = (Object.keys(DEFAULT_GRAPHICS) as (keyof GraphicsSettings)[]).every((k) => {
    const cur = settings[k] ?? DEFAULT_GRAPHICS[k];
    const def = DEFAULT_GRAPHICS[k];
    return typeof cur === 'number' && typeof def === 'number' ? Math.abs(cur - def) < 1e-4 : cur === def;
  });

  const handleResetDefaults = () => {
    onChange({ ...DEFAULT_GRAPHICS });
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090a0b]/82 p-4">
      <div className="flex max-h-[88vh] w-full max-w-[680px] flex-col border border-[#5a564c]/60 bg-[#141617] shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-[#3a3b38] px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sliders className="h-4 w-4 shrink-0 text-[#c89d54]" />
            <h2 className="font-display text-2xl font-semibold tracking-wide text-[#ece7dc] truncate">
              Grafika, hang és fizika
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleResetDefaults}
              disabled={isDefault}
              title="Alapértelmezett grafikai és hangbeállítások visszaállítása"
              className={`flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors ${
                isDefault
                  ? 'border-[#323430] bg-[#181a1b] text-[#6d6a62] cursor-default'
                  : 'border-[#c89d54]/70 bg-[#2a2315] text-[#f0d08a] hover:border-[#e6b862] hover:bg-[#362c1a] cursor-pointer'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Alapbeállítások
            </button>
            <button
              onClick={onClose}
              className="flex items-center gap-1 border border-[#4a4b45] bg-[#1e2122] px-3 py-1.5 text-xs font-medium text-[#ddd8cd] hover:border-[#c89d54] transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Bezárás
            </button>
          </div>
        </div>

        <div className="space-y-5 overflow-y-auto p-6 bunker-scroll">
          {/* Performance summary inside settings */}
          <div className="flex flex-wrap items-center justify-between gap-2 border border-[#2f312d] bg-[#101213] px-4 py-2.5 text-xs font-mono-tabular text-[#b8b3a6]">
            <span>{telemetry.fps} FPS · {telemetry.frameMs.toFixed(1)} ms</span>
            <span className="truncate max-w-[300px] text-[#8f8b81]">{telemetry.rendererLabel}</span>
          </div>

          {/* Upscaling mode */}
          <div>
            <div className="text-xs font-semibold text-[#e6e0d4]">Felskálázás és élesség (Neural Clarity)</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {UPSCALE_MODES.map((m) => (
                <button
                  key={m.id}
                  onClick={() => patch('upscaleMode', m.id)}
                  className={`border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    settings.upscaleMode === m.id
                      ? 'border-[#c89d54] bg-[#c89d54] text-[#111210]'
                      : 'border-[#383a36] bg-[#1a1c1d] text-[#c2bdb1] hover:border-[#6e6a60]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Texture pack selector */}
          <div>
            <div className="text-xs font-semibold text-[#e6e0d4]">Textúracsomag (PBR)</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {[
                { id: 'modernarch' as const, label: 'ModernArch HD (PBR)' },
                { id: 'procedural' as const, label: 'Eredeti eljárási' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => patch('texturePack', m.id)}
                  className={`border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    (settings.texturePack ?? 'modernarch') === m.id
                      ? 'border-[#c89d54] bg-[#c89d54] text-[#111210]'
                      : 'border-[#383a36] bg-[#1a1c1d] text-[#c2bdb1] hover:border-[#6e6a60]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Anti-aliasing mode */}
          <div>
            <div className="text-xs font-semibold text-[#e6e0d4]">Élsimítás (Anti-Aliasing)</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {AA_MODES.map((m) => (
                <button
                  key={m.id}
                  onClick={() => patch('antiAliasing', m.id)}
                  className={`border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    (settings.antiAliasing ?? 'smaa_msaa') === m.id
                      ? 'border-[#c89d54] bg-[#c89d54] text-[#111210]'
                      : 'border-[#383a36] bg-[#1a1c1d] text-[#c2bdb1] hover:border-[#6e6a60]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Time of day & natural sunlight */}
          <div className="border border-[#38362f] bg-[#101213] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sun className="h-3.5 w-3.5 text-[#e6a84c]" />
                <span className="text-xs font-semibold text-[#e6e0d4]">
                  Napszak és természetes fények
                </span>
              </div>
              <span className="font-mono-tabular text-xs text-[#d6b26f]">
                {telemetry.timeOfDayClock ?? formatHourClock(settings.timeOfDayHour ?? 12.5)} ·{' '}
                {telemetry.timeOfDayLabel ?? 'Dél'}
                {typeof telemetry.sunElevationDeg === 'number'
                  ? ` · Nap: ${telemetry.sunElevationDeg}°`
                  : ''}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {TOD_MODES.map((m) => (
                <button
                  key={m.id}
                  onClick={() => patch('timeOfDayMode', m.id)}
                  className={`border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    (settings.timeOfDayMode ?? 'realtime') === m.id
                      ? 'border-[#c89d54] bg-[#c89d54] text-[#111210]'
                      : 'border-[#383a36] bg-[#1a1c1d] text-[#c2bdb1] hover:border-[#6e6a60]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {TIME_OF_DAY_PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() =>
                    onChange({
                      ...settings,
                      timeOfDayMode: 'manual',
                      timeOfDayHour: p.hour,
                    })
                  }
                  className={`border px-1.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    (settings.timeOfDayMode ?? 'realtime') === 'manual' &&
                    Math.abs((settings.timeOfDayHour ?? 12.5) - p.hour) < 0.35
                      ? 'border-[#e6a84c] bg-[#2a2315] text-[#f0d08a]'
                      : 'border-[#343632] bg-[#17191a] text-[#b8b3a6] hover:border-[#6e6a60]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <SliderField
              label="Óra (gyorsgomb: [ / ])"
              valueLabel={formatHourClock(
                (settings.timeOfDayMode ?? 'realtime') === 'manual'
                  ? (settings.timeOfDayHour ?? 12.5)
                  : (telemetry.timeOfDayHour ?? settings.timeOfDayHour ?? 12.5),
              )}
              min={0}
              max={23.95}
              step={0.05}
              value={
                (settings.timeOfDayMode ?? 'realtime') === 'manual'
                  ? (settings.timeOfDayHour ?? 12.5)
                  : (telemetry.timeOfDayHour ?? settings.timeOfDayHour ?? 12.5)
              }
              onChange={(v) =>
                onChange({ ...settings, timeOfDayMode: 'manual', timeOfDayHour: v })
              }
            />

            {(settings.timeOfDayMode ?? 'realtime') === 'cycle' && (
              <SliderField
                label="Ciklus sebessége"
                valueLabel={`${(settings.timeCycleSpeed ?? 0.25).toFixed(2)} óra/mp`}
                min={0.05}
                max={2.0}
                step={0.05}
                value={settings.timeCycleSpeed ?? 0.25}
                onChange={(v) => patch('timeCycleSpeed', v)}
              />
            )}
          </div>

          {/* Sliders */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <SliderField
              label="Élesítés (CAS)"
              valueLabel={`${Math.round(settings.sharpness * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={settings.sharpness}
              onChange={(v) => patch('sharpness', v)}
            />
            <SliderField
              label="Expozíció (ACES)"
              valueLabel={settings.exposure.toFixed(2)}
              min={0.65}
              max={1.65}
              step={0.05}
              value={settings.exposure}
              onChange={(v) => patch('exposure', v)}
            />
            <SliderField
              label="Kontraszt"
              valueLabel={`${Math.round((settings.contrast ?? 1.12) * 100)}%`}
              min={0.85}
              max={1.6}
              step={0.05}
              value={settings.contrast ?? 1.12}
              onChange={(v) => patch('contrast', v)}
            />
            <SliderField
              label="Bodycam optika (halszem + CA)"
              valueLabel={
                (settings.bodycamOptics ?? 0.78) <= 0.01
                  ? 'Ki'
                  : `${Math.round((settings.bodycamOptics ?? 0.78) * 100)}%`
              }
              min={0}
              max={1}
              step={0.02}
              value={settings.bodycamOptics ?? 0.78}
              onChange={(v) => patch('bodycamOptics', v)}
            />
            <SliderField
              label="Lencse kosz (ujjlenyomat + por)"
              valueLabel={
                (settings.lensDirt ?? 0.45) <= 0.01
                  ? 'Ki'
                  : `${Math.round((settings.lensDirt ?? 0.45) * 100)}%`
              }
              min={0}
              max={1}
              step={0.02}
              value={settings.lensDirt ?? 0.45}
              onChange={(v) => patch('lensDirt', v)}
            />
            <SliderField
              label="Lencse becsillanás (flare)"
              valueLabel={
                (settings.lensFlare ?? 0.55) <= 0.01
                  ? 'Ki'
                  : `${Math.round((settings.lensFlare ?? 0.55) * 100)}%`
              }
              min={0}
              max={1}
              step={0.02}
              value={settings.lensFlare ?? 0.55}
              onChange={(v) => patch('lensFlare', v)}
            />
            <SliderField
              label="Filmszemcse"
              valueLabel={settings.filmGrain <= 0.001 ? 'Ki' : `${Math.round(settings.filmGrain * 100)}%`}
              min={0}
              max={0.3}
              step={0.02}
              value={settings.filmGrain}
              onChange={(v) => patch('filmGrain', v)}
            />
            <SliderField
              label="Látószög (FOV)"
              valueLabel={`${settings.fov}°`}
              min={65}
              max={95}
              step={1}
              value={settings.fov}
              onChange={(v) => patch('fov', v)}
            />
            <SliderField
              label="Egér érzékenység"
              valueLabel={settings.sensitivity.toFixed(1)}
              min={0.4}
              max={2.0}
              step={0.1}
              value={settings.sensitivity}
              onChange={(v) => patch('sensitivity', v)}
            />
            <SliderField
              label="Hangerő"
              valueLabel={`${Math.round(settings.masterVolume * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={settings.masterVolume}
              onChange={(v) => patch('masterVolume', v)}
            />
            <SliderField
              label="Adaptív zene"
              valueLabel={`${Math.round((settings.musicVolume ?? 0.65) * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume ?? 0.65}
              onChange={(v) => patch('musicVolume', v)}
            />
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 pt-2 border-t border-[#2a2c29]">
            <ToggleButton
              label="SSAO"
              active={settings.ssaoEnabled ?? true}
              onClick={() => patch('ssaoEnabled', !(settings.ssaoEnabled ?? true))}
            />
            <ToggleButton
              label="Szem alkalmazk."
              active={settings.eyeAdaptation ?? true}
              onClick={() => patch('eyeAdaptation', !(settings.eyeAdaptation ?? true))}
            />
            <ToggleButton
              label="Mozgási elmos."
              active={settings.motionBlur ?? true}
              onClick={() => patch('motionBlur', !(settings.motionBlur ?? true))}
            />
            <ToggleButton
              label="Lencse/ISO/Por"
              active={settings.lensEffects ?? true}
              onClick={() => patch('lensEffects', !(settings.lensEffects ?? true))}
            />
            <ToggleButton label="Bloom" active={settings.bloomEnabled} onClick={() => patch('bloomEnabled', !settings.bloomEnabled)} />
            <ToggleButton label="Árnyékok" active={settings.shadowsEnabled} onClick={() => patch('shadowsEnabled', !settings.shadowsEnabled)} />
            <ToggleButton label="Porszemcsék" active={settings.dustEnabled} onClick={() => patch('dustEnabled', !settings.dustEnabled)} />
            <ToggleButton label="Hanghatások" active={settings.audioEnabled} onClick={() => patch('audioEnabled', !settings.audioEnabled)} />
            <ToggleButton
              label="Adaptív zene"
              active={settings.musicEnabled ?? true}
              onClick={() => patch('musicEnabled', !(settings.musicEnabled ?? true))}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2a2c29] pt-4">
            <span className="text-xs text-[#918d82]">
              {telemetry.propCount} aktív cannon-es merevtest a pincében
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => patch('showColliders', !settings.showColliders)}
                className={`border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  settings.showColliders
                    ? 'border-[#d8a648] bg-[#2a2315] text-[#f0d08a]'
                    : 'border-[#4a4c47] bg-[#1c1f20] text-[#ddd8cd] hover:border-[#c89d54]'
                }`}
              >
                Ütközés váz (K): {settings.showColliders ? 'Be' : 'Ki'}
              </button>
              <button
                onClick={onResetProps}
                className="flex items-center gap-1.5 border border-[#4a4c47] bg-[#1c1f20] px-3 py-1.5 text-xs font-medium text-[#ddd8cd] hover:border-[#c89d54] transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Ládák visszaállítása
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SliderField({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="text-[#c9c4b8]">{label}</span>
        <span className="font-mono-tabular text-[#d6b26f]">{valueLabel}</span>
      </div>
      <input
        type="range"
        className="bunker-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}

function ToggleButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
        active
          ? 'border-[#7aa86f] bg-[#1d281b] text-[#d9e8d3]'
          : 'border-[#383a36] bg-[#181a1b] text-[#8d887e]'
      }`}
    >
      {label}: {active ? 'Be' : 'Ki'}
    </button>
  );
}
