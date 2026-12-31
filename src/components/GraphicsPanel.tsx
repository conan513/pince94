import { RotateCcw, Sliders, X } from 'lucide-react';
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

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090a0b]/82 p-4">
      <div className="flex max-h-[88vh] w-full max-w-[680px] flex-col border border-[#5a564c]/60 bg-[#141617] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#3a3b38] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-4 w-4 text-[#c89d54]" />
            <h2 className="font-display text-2xl font-semibold tracking-wide text-[#ece7dc]">
              Grafika, hang és fizika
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
            <ToggleButton label="Bloom" active={settings.bloomEnabled} onClick={() => patch('bloomEnabled', !settings.bloomEnabled)} />
            <ToggleButton label="Árnyékok" active={settings.shadowsEnabled} onClick={() => patch('shadowsEnabled', !settings.shadowsEnabled)} />
            <ToggleButton label="Porszemcsék" active={settings.dustEnabled} onClick={() => patch('dustEnabled', !settings.dustEnabled)} />
            <ToggleButton label="Hanghatások" active={settings.audioEnabled} onClick={() => patch('audioEnabled', !settings.audioEnabled)} />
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
