import { ArrowLeft, Compass, Layers, MapPin, Navigation, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FACTORY_EXTRACTS, FACTORY_LEVELS, FACTORY_SPAWNS, FACTORY_WORLD } from '../game/factoryData';
import { FactoryFloorId, FactorySpawnId, MapId } from '../game/types';

interface FactoryMapPanelProps {
  activeMap: MapId;
  playerMapPos?: { x: number; y: number; z: number; yaw: number };
  onDeploy: (spawnId: FactorySpawnId) => void;
  onReturnHideout: () => void;
  onClose: () => void;
}

const toSvgX = (x: number) => (x - FACTORY_WORLD.minX) * 10;
const toSvgY = (z: number) => (z - FACTORY_WORLD.minZ) * 10;

const FLOORS: { id: FactoryFloorId; label: string }[] = [
  { id: 'tunnel', label: 'Alagút (T)' },
  { id: 'ground', label: 'Földszint (1F)' },
  { id: 'upper', label: 'Irodák / Hidak (2–3F)' },
];

export function FactoryMapPanel({
  activeMap,
  playerMapPos,
  onDeploy,
  onReturnHideout,
  onClose,
}: FactoryMapPanelProps) {
  const autoFloor: FactoryFloorId =
    activeMap === 'factory' && playerMapPos
      ? playerMapPos.y < FACTORY_LEVELS.ground - 0.5
        ? 'tunnel'
        : playerMapPos.y >= FACTORY_LEVELS.f2 - 0.6
          ? 'upper'
          : 'ground'
      : 'ground';

  const [floor, setFloor] = useState<FactoryFloorId>(autoFloor);
  const [selectedSpawn, setSelectedSpawn] = useState<FactorySpawnId>('forklifts');

  useEffect(() => {
    setFloor(autoFloor);
  }, [autoFloor]);

  const inFactory = activeMap === 'factory';
  const playerSvgX = playerMapPos ? toSvgX(playerMapPos.x) : 0;
  const playerSvgY = playerMapPos ? toSvgY(playerMapPos.z) : 0;
  const facingDeg = playerMapPos ? (-playerMapPos.yaw * 180) / Math.PI : 0;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#090a0b]/84 p-4">
      <div className="flex max-h-[92vh] w-full max-w-[1000px] flex-col border border-[#5a564c]/75 bg-[#131516] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#343632] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Compass className="h-4 w-4 text-[#c89d54]" />
            <div>
              <h2 className="font-display text-2xl font-semibold leading-none tracking-wide text-[#ece7dc]">
                Factory · Цех № 16 (Chemical Plant)
              </h2>
              <div className="mt-1 text-[11px] font-mono-tabular text-[#9b968a]">
                {inFactory
                  ? 'Élő 1:1 taktikai alaprajz · M: bezárás · Zöld kapuk: kivonulás (E)'
                  : 'Válassz belépési pontot a térképen, majd indítsd az utazást'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {inFactory && (
              <button
                onClick={onReturnHideout}
                className="flex items-center gap-1.5 border border-[#6e8a62] bg-[#1a2417] px-3 py-1.5 text-xs font-semibold text-[#cbe5bf] hover:border-[#8fc77f] transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Vissza: Pince-94
              </button>
            )}
            <button
              onClick={onClose}
              className="flex items-center gap-1 border border-[#4a4b45] bg-[#1e2122] px-3 py-1.5 text-xs font-medium text-[#ddd8cd] hover:border-[#c89d54] transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Bezárás
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-[1fr_275px]">
          {/* Exact 1:1 Blueprint SVG (84m × 68m => 840 × 680) */}
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <Layers className="mr-1 h-3.5 w-3.5 text-[#a09b8f]" />
                {FLOORS.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setFloor(f.id)}
                    className={`border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      floor === f.id
                        ? 'border-[#c89d54] bg-[#c89d54] text-[#111210]'
                        : 'border-[#383a36] bg-[#191b1c] text-[#b8b3a6] hover:border-[#6e6a60]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono-tabular text-[#9c978d]">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 bg-[#5ce089]" /> Kijárat
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 bg-[#e6b355]" /> Spawn
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 bg-[#ff4c38]" /> Red Blinker
                </span>
              </div>
            </div>

            <div className="relative border border-[#3e403b] bg-[#0e1011]">
              <svg viewBox="0 0 840 680" className="h-auto w-full select-none">
                <defs>
                  <pattern id="facGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1b1f20" strokeWidth="1" />
                  </pattern>
                </defs>
                <rect x="0" y="0" width="840" height="680" fill="url(#facGrid)" />
                <rect x="2" y="2" width="836" height="676" fill="none" stroke="#615d52" strokeWidth="3" />
                <text x="802" y="28" fill="#c89d54" fontSize="14" fontFamily="monospace" fontWeight="bold" textAnchor="middle">
                  É ↑
                </text>

                {/* FLOOR: TUNNELS */}
                {floor === 'tunnel' && (
                  <g>
                    <rect x={toSvgX(-28)} y={toSvgY(-20)} width="480" height="460" fill="#171c1d" stroke="#535c5e" strokeWidth="3" />
                    {/* Drainage trench */}
                    <rect x={toSvgX(-5.05)} y={toSvgY(-15.5)} width="11" height="360" fill="#232a2c" />
                    {/* Enclosed Tunnel Rooms */}
                    <rect x={toSvgX(-27.8)} y={toSvgY(-6.8)} width="83" height="76" fill="#212622" stroke="#85917a" strokeWidth="2" />
                    <text x={toSvgX(-23.6)} y={toSvgY(-2.8)} fill="#ffb48a" fontSize="8.5" fontWeight="bold" textAnchor="middle">
                      CAMERA
                    </text>
                    <text x={toSvgX(-23.6)} y={toSvgY(-1.2)} fill="#d9a88a" fontSize="7.5" textAnchor="middle">
                      VEZÉRLŐ
                    </text>
                    <rect x={toSvgX(-15.5)} y={toSvgY(-19.8)} width="100" height="113" fill="#222726" stroke="#7c877c" strokeWidth="2" />
                    <text x={toSvgX(-10.5)} y={toSvgY(-14.0)} fill="#cbd4c8" fontSize="9.5" fontWeight="bold" textAnchor="middle">
                      SZELEPSZOBA
                    </text>
                    <rect x={toSvgX(-3.5)} y={toSvgY(14.0)} width="130" height="118" fill="#212420" stroke="#7d8470" strokeWidth="2" />
                    <text x={toSvgX(3.0)} y={toSvgY(20.0)} fill="#c8d0be" fontSize="9.5" fontWeight="bold" textAnchor="middle">
                      CELLARS RAKTÁR
                    </text>
                    {/* East-central divider wall */}
                    <rect x={toSvgX(4.8)} y={toSvgY(-8.0)} width="5" height="140" fill="#525a5c" />
                    {/* 3 exact stairwell ramps */}
                    <rect x={toSvgX(-22)} y={toSvgY(-18)} width="38" height="66" fill="#2d3328" stroke="#c89d54" strokeDasharray="4 3" strokeWidth="1.6" />
                    <rect x={toSvgX(-22)} y={toSvgY(11.4)} width="38" height="66" fill="#2d3328" stroke="#c89d54" strokeDasharray="4 3" strokeWidth="1.6" />
                    <rect x={toSvgX(12.6)} y={toSvgY(7.0)} width="38" height="66" fill="#2d3328" stroke="#c89d54" strokeDasharray="4 3" strokeWidth="1.6" />
                    {/* Camera Bunker Door */}
                    <rect x={toSvgX(-28)} y={toSvgY(-4.0)} width="12" height="30" fill="#5e7054" stroke="#ff9b62" strokeWidth="2" />
                    <text x={toSvgX(-6)} y={toSvgY(4.5)} fill="#a7aeaa" fontSize="14" fontWeight="bold" textAnchor="middle">
                      ALAGÚT FŐFOLYOSÓ
                    </text>
                    <text x={toSvgX(-20.1)} y={toSvgY(-14.6)} fill="#e6b355" fontSize="9" textAnchor="middle">LÉPCSŐ</text>
                    <text x={toSvgX(-20.1)} y={toSvgY(14.8)} fill="#e6b355" fontSize="9" textAnchor="middle">LÉPCSŐ</text>
                    <text x={toSvgX(14.5)} y={toSvgY(10.3)} fill="#e6b355" fontSize="9" textAnchor="middle">LÉPCSŐ</text>
                  </g>
                )}

                {/* FLOOR: GROUND (1F) */}
                {floor === 'ground' && (
                  <g>
                    {/* Main Hall */}
                    <rect x="4" y="4" width="616" height="672" fill="#18191a" stroke="#45443e" strokeWidth="1.5" />
                    {/* Office 1F Multi-Room Block */}
                    <rect x={toSvgX(20)} y={toSvgY(-24)} width="215" height="480" fill="#212220" stroke="#7c7060" strokeWidth="2.5" />
                    <rect x={toSvgX(25.5)} y={toSvgY(-24)} width="90" height="92" fill="#242722" stroke="#6f7062" strokeWidth="1.5" />
                    <rect x={toSvgX(34.5)} y={toSvgY(-24)} width="70" height="92" fill="#242722" stroke="#6f7062" strokeWidth="1.5" />
                    <text x={toSvgX(33.5)} y={toSvgY(-19.2)} fill="#c2beaa" fontSize="8.5" fontWeight="bold" textAnchor="middle">
                      ÉSZAKI RAKTÁR
                    </text>
                    <rect x={toSvgX(25.5)} y={toSvgY(-11.5)} width="90" height="125" fill="#252923" stroke="#78806c" strokeWidth="1.5" />
                    <text x={toSvgX(30.0)} y={toSvgY(-5.0)} fill="#cbd1ba" fontSize="8.5" fontWeight="bold" textAnchor="middle">
                      GÉPÉSZET
                    </text>
                    <rect x={toSvgX(34.5)} y={toSvgY(-11.5)} width="70" height="125" fill="#27241e" stroke="#857860" strokeWidth="1.5" />
                    <text x={toSvgX(38.0)} y={toSvgY(-5.0)} fill="#d6c6a2" fontSize="8" fontWeight="bold" textAnchor="middle">
                      IRODA
                    </text>
                    <rect x={toSvgX(25.5)} y={toSvgY(1.0)} width="160" height="120" fill="#1c2c27" stroke="#5c7d70" strokeWidth="1.8" />
                    <text x={toSvgX(33.5)} y={toSvgY(6.8)} fill="#a4cfc0" fontSize="10" fontWeight="bold" textAnchor="middle">
                      ZUHANYZÓ & ÖLTÖZŐ
                    </text>
                    <rect x={toSvgX(25.5)} y={toSvgY(13.0)} width="160" height="110" fill="#222a24" stroke="#6e8270" strokeWidth="1.5" />
                    <text x={toSvgX(33.5)} y={toSvgY(18.8)} fill="#bfd4c2" fontSize="8.5" fontWeight="bold" textAnchor="middle">
                      ELSŐSEGÉLY / RUHATÁR
                    </text>
                    {/* U-turn enclosed Office Stairwells */}
                    <rect x={toSvgX(20.2)} y={toSvgY(-21.2)} width="52" height="92" fill="#2d3328" stroke="#c89d54" strokeWidth="1.6" />
                    <rect x={toSvgX(20.2)} y={toSvgY(12.0)} width="52" height="92" fill="#2d3328" stroke="#c89d54" strokeWidth="1.6" />
                    <text x={toSvgX(22.8)} y={toSvgY(-16.5)} fill="#e6c47a" fontSize="8" textAnchor="middle">LÉPCSŐ</text>
                    <text x={toSvgX(22.8)} y={toSvgY(16.8)} fill="#e6c47a" fontSize="8" textAnchor="middle">LÉPCSŐ</text>
                    {/* Glass Hallway */}
                    <rect x={toSvgX(-18)} y={toSvgY(-27.8)} width="380" height="66" fill="#1f2932" stroke="#6f96b3" strokeWidth="2.2" />
                    <text x={toSvgX(1)} y={toSvgY(-24.2)} fill="#acd2ed" fontSize="13" fontWeight="bold" textAnchor="middle">
                      ÜVEGFOLYOSÓ (GLASS HALL)
                    </text>
                    {/* Pumping Station + inner Operator Booth */}
                    <rect x={toSvgX(1.1)} y={toSvgY(-16.2)} width="114" height="86" fill="#272e24" stroke="#85916e" strokeWidth="2.2" />
                    <rect x={toSvgX(8.6)} y={toSvgY(-16.0)} width="37" height="46" fill="#1f261c" stroke="#99a882" strokeWidth="1.5" />
                    <text x={toSvgX(4.8)} y={toSvgY(-11.2)} fill="#c8d4ac" fontSize="9.5" fontWeight="bold" textAnchor="middle">
                      SZIVATTYÚHÁZ
                    </text>
                    {/* Silos & Horizontal Boiler */}
                    <circle cx={toSvgX(-13.0)} cy={toSvgY(-3.5)} r="28.5" fill="#4f3528" stroke="#a67256" strokeWidth="2.2" />
                    <circle cx={toSvgX(-13.0)} cy={toSvgY(5.8)} r="28.5" fill="#4f3528" stroke="#a67256" strokeWidth="2.2" />
                    <rect x={toSvgX(-27.2)} y={toSvgY(3.3)} width="24" height="54" fill="#3a4536" stroke="#7d8f72" strokeWidth="1.5" />
                    <text x={toSvgX(-13.0)} y={toSvgY(1.3)} fill="#edbfa0" fontSize="11" fontWeight="bold" textAnchor="middle">
                      SILÓK
                    </text>
                    {/* Gate 3 Two-Chamber Red Airlock */}
                    <rect x={toSvgX(-41.6)} y={toSvgY(-33.5)} width="136" height="126" fill="#2a1d1a" stroke="#9e6d64" strokeWidth="2.2" />
                    <rect x={toSvgX(-41.6)} y={toSvgY(-33.5)} width="94" height="126" fill="#3d1e19" stroke="#cc5340" strokeWidth="2.2" />
                    {/* SW Gate 0 Guardhouse */}
                    <rect x={toSvgX(-41.6)} y={toSvgY(15.5)} width="94" height="63" fill="#25241f" stroke="#857f6a" strokeWidth="2" />
                    <text x={toSvgX(-36.9)} y={toSvgY(19.0)} fill="#d8cca8" fontSize="9" fontWeight="bold" textAnchor="middle">
                      ŐRHÁZ 0
                    </text>
                    {/* SE Chemical Lab / Storage */}
                    <rect x={toSvgX(9.6)} y={toSvgY(16.5)} width="100" height="120" fill="#1e2926" stroke="#6d9486" strokeWidth="2" />
                    <text x={toSvgX(14.6)} y={toSvgY(22.6)} fill="#a8d6c6" fontSize="9" fontWeight="bold" textAnchor="middle">
                      VEGYSZERLABOR
                    </text>
                    {/* Forklifts & Red Blinker */}
                    <rect x={toSvgX(-28.3)} y={toSvgY(-13.2)} width="16" height="24" fill="#cf8c1f" />
                    <rect x={toSvgX(-35.7)} y={toSvgY(-7.6)} width="24" height="16" fill="#a23326" />
                    <circle cx={toSvgX(-40.8)} cy={toSvgY(-13.5)} r="7" fill="#ff3b28" />
                    <text x={toSvgX(-29)} y={toSvgY(-16.5)} fill="#edd087" fontSize="11" fontWeight="bold" textAnchor="middle">
                      TARGONCÁK
                    </text>
                    {/* Blue Corrugated Shipping Containers */}
                    <rect x={toSvgX(0.4)} y={toSvgY(3.95)} width="62" height="25" fill="#234f6e" stroke="#6298c2" strokeWidth="1.6" />
                    <rect x={toSvgX(-25.75)} y={toSvgY(13.4)} width="25" height="62" fill="#234f6e" stroke="#6298c2" strokeWidth="1.6" />
                    <rect x={toSvgX(-17.1)} y={toSvgY(24.95)} width="62" height="25" fill="#234f6e" stroke="#6298c2" strokeWidth="1.6" />
                    {/* Med Tent */}
                    <rect x={toSvgX(-6.6)} y={toSvgY(23.0)} width="72" height="60" fill="#243020" stroke="#85a172" strokeWidth="2" />
                    <text x={toSvgX(-3.0)} y={toSvgY(26.3)} fill="#c6deb8" fontSize="11" fontWeight="bold" textAnchor="middle">
                      MED TENT
                    </text>
                    {/* Tunnel Cutouts */}
                    <rect x={toSvgX(-22)} y={toSvgY(-18)} width="38" height="66" fill="#0f1112" stroke="#c89d54" strokeDasharray="4 3" strokeWidth="1.4" />
                    <rect x={toSvgX(-22)} y={toSvgY(11.4)} width="38" height="66" fill="#0f1112" stroke="#c89d54" strokeDasharray="4 3" strokeWidth="1.4" />
                    <rect x={toSvgX(12.6)} y={toSvgY(7.0)} width="38" height="66" fill="#0f1112" stroke="#c89d54" strokeDasharray="4 3" strokeWidth="1.4" />
                  </g>
                )}

                {/* FLOOR: UPPER (2F / 3F / RED SHACK / SKYBRIDGE) */}
                {floor === 'upper' && (
                  <g>
                    {/* Office 2F/3F Multi-Room Block */}
                    <rect x={toSvgX(20)} y={toSvgY(-24)} width="215" height="480" fill="#24211b" stroke="#ad946a" strokeWidth="2.5" />
                    {/* 3F North Meeting / Briefing Room */}
                    <rect x={toSvgX(26.8)} y={toSvgY(-24)} width="84" height="175" fill="#252822" stroke="#8f8c73" strokeWidth="1.8" />
                    <text x={toSvgX(31.0)} y={toSvgY(-15.0)} fill="#dcd8c0" fontSize="9.5" fontWeight="bold" textAnchor="middle">
                      TÁRGYALÓ (3F)
                    </text>
                    <text x={toSvgX(31.0)} y={toSvgY(-13.2)} fill="#9b9882" fontSize="7.5" textAnchor="middle">
                      2F: Archívum / Breach
                    </text>
                    {/* 3F Safe Office */}
                    <rect x={toSvgX(26.8)} y={toSvgY(-6.5)} width="84" height="130" fill="#30291e" stroke="#e6c26e" strokeWidth="1.8" />
                    <text x={toSvgX(31.0)} y={toSvgY(-0.2)} fill="#f2d692" fontSize="10.5" fontWeight="bold" textAnchor="middle">
                      SAFE IRODA
                    </text>
                    <text x={toSvgX(31.0)} y={toSvgY(1.8)} fill="#bfa878" fontSize="8.5" textAnchor="middle">
                      3F · PIROS AJTÓ
                    </text>
                    {/* 3F East Radio / Server Room */}
                    <rect x={toSvgX(35.2)} y={toSvgY(-5.0)} width="63" height="100" fill="#1d2824" stroke="#6aa68c" strokeWidth="1.6" />
                    <text x={toSvgX(38.3)} y={toSvgY(0.2)} fill="#9ed8bc" fontSize="7.5" fontWeight="bold" textAnchor="middle">
                      SZERVER
                    </text>
                    {/* 3F South File Room */}
                    <rect x={toSvgX(26.8)} y={toSvgY(6.5)} width="84" height="100" fill="#29251e" stroke="#8c8068" strokeWidth="1.8" />
                    <text x={toSvgX(31.0)} y={toSvgY(11.6)} fill="#d6c8a8" fontSize="9.5" fontWeight="bold" textAnchor="middle">
                      IRATTÁR (3F)
                    </text>
                    <text x={toSvgX(31.0)} y={toSvgY(13.4)} fill="#9e9278" fontSize="7.5" textAnchor="middle">
                      2F: Műhely / Vezetői
                    </text>
                    {/* 2F->3F stairs */}
                    <rect x={toSvgX(35.6)} y={toSvgY(-12)} width="39" height="70" fill="#2d3328" stroke="#c89d54" strokeWidth="1.5" />
                    <rect x={toSvgX(35.6)} y={toSvgY(5)} width="39" height="70" fill="#2d3328" stroke="#c89d54" strokeWidth="1.5" />
                    {/* Central Skybridge & NS Catwalk */}
                    <rect x={toSvgX(-11)} y={toSvgY(-2.3)} width="310" height="46" fill="#292f32" stroke="#c89d54" strokeWidth="2.2" />
                    <rect x={toSvgX(-7.5)} y={toSvgY(-20)} width="40" height="400" fill="#292f32" stroke="#c89d54" strokeWidth="2.2" />
                    <text x={toSvgX(6.5)} y={toSvgY(0.5)} fill="#edd395" fontSize="12" fontWeight="bold" textAnchor="middle">
                      SKYBRIDGE (10,8 m)
                    </text>
                    {/* Delivery-from-the-Past Elevated RED SHACK + landing + bridge stairs */}
                    <rect x={toSvgX(-29.1)} y={toSvgY(-4.2)} width="62" height="54" fill="#4f221b" stroke="#e0614c" strokeWidth="2.2" />
                    <rect x={toSvgX(-23.0)} y={toSvgY(-3.8)} width="36" height="62" fill="#2d3328" stroke="#c89d54" strokeWidth="1.5" />
                    <rect x={toSvgX(-22.2)} y={toSvgY(2.4)} width="20" height="60" fill="#2d3328" stroke="#c89d54" strokeDasharray="4 3" strokeWidth="1.4" />
                    <rect x={toSvgX(-19.4)} y={toSvgY(0.15)} width="84" height="20" fill="#2d3328" stroke="#c89d54" strokeDasharray="4 3" strokeWidth="1.5" />
                    <text x={toSvgX(-26.0)} y={toSvgY(-1.2)} fill="#ffbaad" fontSize="9.5" fontWeight="bold" textAnchor="middle">
                      VÖRÖS FÜLKE
                    </text>
                    <text x={toSvgX(-26.0)} y={toSvgY(0.6)} fill="#d99c92" fontSize="8" textAnchor="middle">
                      (2F)
                    </text>
                    {/* Silo access stairs */}
                    <rect x={toSvgX(-14.8)} y={toSvgY(12.7)} width="46" height="101" fill="#2d3328" stroke="#c89d54" strokeDasharray="4 3" strokeWidth="1.5" />
                    <circle cx={toSvgX(-13.0)} cy={toSvgY(-3.5)} r="28.5" fill="none" stroke="#6e5140" strokeDasharray="5 4" strokeWidth="1.5" />
                    <circle cx={toSvgX(-13.0)} cy={toSvgY(5.8)} r="28.5" fill="none" stroke="#6e5140" strokeDasharray="5 4" strokeWidth="1.5" />
                  </g>
                )}

                {/* Extracts on current floor */}
                {FACTORY_EXTRACTS.filter((e) => e.floor === floor).map((ex) => {
                  const exX = toSvgX(ex.pos[0]);
                  const exY = toSvgY(ex.pos[2]);
                  return (
                    <g key={ex.id}>
                      <circle cx={exX} cy={exY} r="11" fill="#1b3a25" stroke="#5ce089" strokeWidth="2.5" />
                      <text
                        x={exX}
                        y={exY - 15}
                        fill="#8cffb0"
                        fontSize="10"
                        fontFamily="monospace"
                        fontWeight="bold"
                        textAnchor="middle"
                      >
                        {ex.label.replace(' kijárat', '')}
                      </text>
                    </g>
                  );
                })}

                {/* Spawn markers in deployment mode */}
                {!inFactory &&
                  FACTORY_SPAWNS.filter((s) => s.floor === floor).map((sp) => {
                    const sx = toSvgX(sp.pos[0]);
                    const sy = toSvgY(sp.pos[2]);
                    const isSel = selectedSpawn === sp.id;
                    return (
                      <g key={sp.id} className="cursor-pointer" onClick={() => setSelectedSpawn(sp.id)}>
                        <circle
                          cx={sx}
                          cy={sy}
                          r={isSel ? 13 : 9.5}
                          fill={isSel ? '#c89d54' : '#2e2618'}
                          stroke="#f0d08a"
                          strokeWidth="2.2"
                        />
                        <text
                          x={sx}
                          y={sy + 23}
                          fill={isSel ? '#ffe29c' : '#cfc5ad'}
                          fontSize="10"
                          fontWeight="bold"
                          textAnchor="middle"
                        >
                          {sp.label.split(' ')[0]}
                        </text>
                      </g>
                    );
                  })}

                {/* Live player position & facing arrow */}
                {inFactory && playerMapPos && (
                  <g transform={`translate(${playerSvgX}, ${playerSvgY}) rotate(${facingDeg})`}>
                    <polygon points="0,-28 -13,5 13,5" fill="rgba(232,188,88,0.3)" />
                    <circle cx="0" cy="0" r="8" fill="#f0c05a" stroke="#111210" strokeWidth="2" />
                    <polygon points="0,-15 -5,-4 5,-4" fill="#fff4d1" />
                  </g>
                )}
              </svg>
            </div>
          </div>

          {/* Right sidebar */}
          <div className="flex flex-col gap-3">
            {!inFactory ? (
              <>
                <div className="text-xs font-semibold uppercase tracking-wide text-[#c89d54]">
                  Belépési pontok (Spawn)
                </div>
                <div className="flex flex-col gap-1.5">
                  {FACTORY_SPAWNS.map((sp) => {
                    const active = selectedSpawn === sp.id;
                    return (
                      <button
                        key={sp.id}
                        onClick={() => {
                          setSelectedSpawn(sp.id);
                          setFloor(sp.floor);
                        }}
                        className={`border px-3 py-2 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#c89d54] bg-[#262115] text-[#f5ecd6]'
                            : 'border-[#333632] bg-[#181a1b] text-[#bab5a8] hover:border-[#6e6a60]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <MapPin className={`h-3.5 w-3.5 ${active ? 'text-[#f0c05a]' : 'text-[#7c786e]'}`} />
                          {sp.label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#969186]">{sp.subtitle}</div>
                      </button>
                    );
                  })}
                </div>
                <button
                  onClick={() => onDeploy(selectedSpawn)}
                  className="mt-auto flex items-center justify-center gap-2 bg-[#c89d54] px-4 py-3 text-sm font-semibold text-[#111210] hover:bg-[#d8ad62] transition-colors cursor-pointer"
                >
                  <Navigation className="h-4 w-4" />
                  Utazás: Factory
                </button>
              </>
            ) : (
              <>
                <div className="text-xs font-semibold uppercase tracking-wide text-[#8fc77f]">
                  Aktív kivonulási pontok (E)
                </div>
                <div className="flex flex-col gap-1.5">
                  {FACTORY_EXTRACTS.map((ex) => (
                    <button
                      key={ex.id}
                      onClick={() => setFloor(ex.floor)}
                      className="border border-[#2f452d] bg-[#151e15] px-3 py-2 text-left hover:border-[#5ce089] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-[#b8f0c8]">
                        <span>{ex.label}</span>
                        <span className="font-mono-tabular text-[10px] text-[#7ea888]">
                          {ex.floor === 'tunnel' ? 'T' : ex.floor === 'upper' ? '3F' : '1F'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#8ba190]">{ex.sublabel}</div>
                    </button>
                  ))}
                </div>
                <button
                  onClick={onReturnHideout}
                  className="mt-auto flex items-center justify-center gap-2 border border-[#6e8a62] bg-[#1c2818] px-4 py-2.5 text-xs font-semibold text-[#d2ebd0] hover:border-[#8fc77f] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Gyors visszatérés: Pince-94
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
