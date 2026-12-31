import { ItemDefId } from '../game/types';

export function ItemIcon({ defId, className = 'w-full h-full' }: { defId: ItemDefId; className?: string }) {
  switch (defId) {
    case 'ak74m':
      return (
        <svg viewBox="0 0 120 48" className={className} aria-hidden="true">
          <rect x="34" y="16" width="38" height="10" rx="1" fill="#323538" stroke="#646a6f" strokeWidth="1" />
          <path d="M6 19 L34 17 L34 25 L6 31 Z" fill="#8b5a34" stroke="#472d19" strokeWidth="1" />
          <rect x="72" y="18" width="42" height="3.5" fill="#25282a" />
          <rect x="72" y="14" width="24" height="3" fill="#2f3235" />
          <rect x="72" y="15" width="20" height="8" rx="1" fill="#8b5a34" stroke="#472d19" strokeWidth="1" />
          <path d="M52 26 L58 26 L62 42 L56 44 Z" fill="#9a4323" stroke="#4a2011" strokeWidth="1" />
          <path d="M36 26 L42 26 L38 38 L33 37 Z" fill="#7c361d" />
          <rect x="104" y="14" width="3" height="6" fill="#25282a" />
        </svg>
      );
    case 'makarov':
      return (
        <svg viewBox="0 0 64 40" className={className} aria-hidden="true">
          <rect x="14" y="10" width="38" height="10" rx="1" fill="#3c4044" stroke="#757b80" strokeWidth="1" />
          <path d="M16 20 L28 20 L24 35 L13 33 Z" fill="#7d3b23" stroke="#401e12" strokeWidth="1" />
          <rect x="28" y="20" width="12" height="6" rx="1" fill="none" stroke="#5d6368" strokeWidth="1.5" />
          <rect x="46" y="8" width="4" height="3" fill="#2a2d30" />
        </svg>
      );
    case 'ammo_545':
    case 'ammo_9x18':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="8" y="14" width="32" height="24" rx="1" fill={defId === 'ammo_545' ? '#516044' : '#6b6d52'} stroke="#2d3328" strokeWidth="1.5" />
          <rect x="8" y="14" width="32" height="6" fill="#7e8268" />
          <rect x="14" y="25" width="20" height="7" fill="#d4ccb8" opacity="0.85" />
          <line x1="17" y1="28.5" x2="31" y2="28.5" stroke="#2d2c28" strokeWidth="1.5" />
        </svg>
      );
    case 'tushonka':
    case 'condensed_milk':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <ellipse cx="24" cy="14" rx="12" ry="4" fill="#a8adb0" />
          <rect x="12" y="14" width="24" height="22" fill={defId === 'tushonka' ? '#9e5c34' : '#3f6a8c'} />
          <rect x="12" y="20" width="24" height="10" fill={defId === 'tushonka' ? '#d8c9a8' : '#e6edf2'} />
          <ellipse cx="24" cy="36" rx="12" ry="4" fill="#7a7e80" />
          <ellipse cx="24" cy="14" rx="9" ry="2.6" fill="#c7cccf" />
        </svg>
      );
    case 'vodka':
      return (
        <svg viewBox="0 0 36 64" className={className} aria-hidden="true">
          <rect x="14" y="6" width="8" height="14" rx="1" fill="#c4d3cc" opacity="0.8" />
          <rect x="13" y="4" width="10" height="4" fill="#a8322a" />
          <path d="M14 20 L8 28 L8 56 Q18 59 28 56 L28 28 L22 20 Z" fill="#c9dad3" opacity="0.72" stroke="#7c8f87" strokeWidth="1" />
          <rect x="9" y="34" width="18" height="13" fill="#ebe6da" />
          <line x1="12" y1="39" x2="24" y2="39" stroke="#a8322a" strokeWidth="2" />
        </svg>
      );
    case 'ai2_medkit':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="9" y="11" width="30" height="26" rx="3" fill="#c96b2e" stroke="#6b3716" strokeWidth="1.5" />
          <rect x="21" y="17" width="6" height="14" fill="#f0ece1" />
          <rect x="17" y="21" width="14" height="6" fill="#f0ece1" />
        </svg>
      );
    case 'salewa':
      return (
        <svg viewBox="0 0 40 60" className={className} aria-hidden="true">
          <rect x="6" y="12" width="28" height="38" rx="4" fill="#9c3834" stroke="#4d1c1a" strokeWidth="1.5" />
          <rect x="13" y="7" width="14" height="6" rx="1" fill="#4f5254" />
          <rect x="17" y="23" width="6" height="16" fill="#f0ece1" />
          <rect x="12" y="28" width="16" height="6" fill="#f0ece1" />
        </svg>
      );
    case 'car_battery':
      return (
        <svg viewBox="0 0 64 56" className={className} aria-hidden="true">
          <rect x="8" y="16" width="48" height="32" rx="2" fill="#2c3033" stroke="#5e6469" strokeWidth="1.5" />
          <rect x="14" y="10" width="8" height="6" fill="#b43c32" />
          <rect x="42" y="10" width="8" height="6" fill="#98a0a6" />
          <rect x="14" y="24" width="36" height="16" fill="#c9a84c" opacity="0.9" />
          <text x="32" y="36" textAnchor="middle" fill="#1e2021" fontSize="11" fontWeight="bold" fontFamily="monospace">12V</text>
        </svg>
      );
    case 'radio_r105':
      return (
        <svg viewBox="0 0 60 60" className={className} aria-hidden="true">
          <line x1="46" y1="6" x2="46" y2="24" stroke="#9ea4a6" strokeWidth="2.5" />
          <rect x="10" y="20" width="40" height="32" rx="2" fill="#525d47" stroke="#2d3326" strokeWidth="1.5" />
          <circle cx="24" cy="34" r="7" fill="#d4ccb8" stroke="#222" strokeWidth="1.5" />
          <line x1="24" y1="34" x2="28" y2="30" stroke="#9c3228" strokeWidth="2" />
          <rect x="35" y="27" width="10" height="14" fill="#2c3029" />
          <circle cx="40" cy="46" r="2.2" fill="#d99434" />
        </svg>
      );
    case 'toolbox':
      return (
        <svg viewBox="0 0 64 52" className={className} aria-hidden="true">
          <rect x="22" y="8" width="20" height="7" rx="2" fill="none" stroke="#9ea6ad" strokeWidth="3" />
          <rect x="8" y="16" width="48" height="28" rx="2" fill="#3a5a73" stroke="#1e2f3d" strokeWidth="1.5" />
          <line x1="8" y1="27" x2="56" y2="27" stroke="#1e2f3d" strokeWidth="2" />
          <rect x="16" y="24" width="6" height="6" fill="#bfc5c9" />
          <rect x="42" y="24" width="6" height="6" fill="#bfc5c9" />
        </svg>
      );
    case 'fuel_can':
      return (
        <svg viewBox="0 0 56 56" className={className} aria-hidden="true">
          <rect x="18" y="8" width="16" height="6" rx="1" fill="#465239" />
          <rect x="38" y="7" width="7" height="9" transform="rotate(15 41 11)" fill="#2d302b" />
          <rect x="12" y="14" width="32" height="36" rx="3" fill="#5e6e48" stroke="#313825" strokeWidth="1.5" />
          <path d="M18 22 L38 42 M38 22 L18 42" stroke="#3d472e" strokeWidth="3" />
        </svg>
      );
    case 'gas_mask':
      return (
        <svg viewBox="0 0 56 56" className={className} aria-hidden="true">
          <circle cx="28" cy="24" r="15" fill="#8f9188" stroke="#474843" strokeWidth="1.5" />
          <circle cx="21" cy="21" r="4.5" fill="#2c3336" stroke="#b6bab5" strokeWidth="1.5" />
          <circle cx="35" cy="21" r="4.5" fill="#2c3336" stroke="#b6bab5" strokeWidth="1.5" />
          <rect x="21" y="34" width="14" height="14" rx="2" fill="#566147" stroke="#2d3326" strokeWidth="1.5" />
        </svg>
      );
    case 'watches':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="19" y="5" width="10" height="38" fill="#593a24" />
          <circle cx="24" cy="24" r="11" fill="#c9a34e" stroke="#6b5422" strokeWidth="1.5" />
          <circle cx="24" cy="24" r="8" fill="#ece6d8" />
          <line x1="24" y1="24" x2="24" y2="18" stroke="#222" strokeWidth="1.5" />
          <line x1="24" y1="24" x2="29" y2="26" stroke="#222" strokeWidth="1.5" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="11" y="13" width="26" height="22" rx="2" fill="#3a3d40" stroke="#787c80" strokeWidth="1.5" />
          <circle cx="24" cy="24" r="6" fill={defId === 'copper_coil' ? '#b8763e' : defId === 'wires' ? '#b26b42' : defId === 'syringe' ? '#5c8c89' : '#9c988c'} />
        </svg>
      );
  }
}
