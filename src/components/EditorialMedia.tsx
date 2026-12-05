import type { PlaceRecord } from '../../shared/types.js';

interface Palette {
  skyTop: string;
  skyBottom: string;
  hillBack: string;
  hillFront: string;
  accent: string;
  building: string;
}

const NEIGHBORHOOD_PALETTES: Record<string, Palette> = {
  Boudha: {
    skyTop: '#FDE8DA',
    skyBottom: '#F7D5BE',
    hillBack: '#D8B4A0',
    hillFront: '#B6866E',
    accent: '#FF5B19',
    building: '#FFFDF9',
  },
  Jhamsikhel: {
    skyTop: '#E9EFE5',
    skyBottom: '#D6E2CF',
    hillBack: '#9EB394',
    hillFront: '#738C6B',
    accent: '#FF5B19',
    building: '#FAF8F3',
  },
  Lazimpat: {
    skyTop: '#ECEAE4',
    skyBottom: '#DFDDD5',
    hillBack: '#A7A39A',
    hillFront: '#7B766D',
    accent: '#FF5B19',
    building: '#FFFDF9',
  },
  Patan: {
    skyTop: '#F7E3D7',
    skyBottom: '#EBC8B4',
    hillBack: '#C9896C',
    hillFront: '#A45A3D',
    accent: '#FF5B19',
    building: '#8D4930',
  },
  Balaju: {
    skyTop: '#E2ECE9',
    skyBottom: '#C8DCD5',
    hillBack: '#84A99B',
    hillFront: '#537C6D',
    accent: '#FF5B19',
    building: '#F6F4EE',
  },
  Swayambhu: {
    skyTop: '#FCEAD8',
    skyBottom: '#F2CFAF',
    hillBack: '#B89E82',
    hillFront: '#7D6A54',
    accent: '#FF5B19',
    building: '#FFFBF4',
  },
  Sanepa: {
    skyTop: '#EBF0E6',
    skyBottom: '#D9E4CF',
    hillBack: '#97AE8A',
    hillFront: '#6A835F',
    accent: '#FF5B19',
    building: '#FFFFFF',
  },
  Kamalpokhari: {
    skyTop: '#E4ECF2',
    skyBottom: '#CCDCE8',
    hillBack: '#8DA3B5',
    hillFront: '#5D7489',
    accent: '#FF5B19',
    building: '#FAF8F3',
  },
  Thamel: {
    skyTop: '#F3E7DC',
    skyBottom: '#E6D0BC',
    hillBack: '#B5967B',
    hillFront: '#88684F',
    accent: '#FF5B19',
    building: '#F9F6F0',
  },
};

function getPalette(neighborhood: string): Palette {
  return (
    NEIGHBORHOOD_PALETTES[neighborhood] ?? {
      skyTop: '#F5E7DB',
      skyBottom: '#EBD3BE',
      hillBack: '#C3A287',
      hillFront: '#987259',
      accent: '#FF5B19',
      building: '#FFFFFF',
    }
  );
}

export function NeighborhoodAvatarArt({ neighborhood }: { neighborhood: string }) {
  const p = getPalette(neighborhood);
  const isStupa = neighborhood === 'Boudha' || neighborhood === 'Swayambhu';
  const isHeritage = neighborhood === 'Patan';

  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
      <defs>
        <linearGradient id={`av-${neighborhood}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.skyTop} />
          <stop offset="100%" stopColor={p.skyBottom} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" fill={`url(#av-${neighborhood})`} />
      <circle cx="48" cy="16" r="6" fill={p.accent} opacity="0.85" />
      <path d="M0 44 Q18 32 36 42 T64 38 L64 64 L0 64 Z" fill={p.hillBack} />
      <path d="M0 50 Q22 42 42 50 T64 48 L64 64 L0 64 Z" fill={p.hillFront} />
      {isStupa ? (
        <g transform="translate(18, 22)">
          <rect x="4" y="22" width="20" height="6" rx="1" fill={p.building} />
          <path d="M6 22 A8 8 0 0 1 22 22 Z" fill={p.building} />
          <rect x="11" y="10" width="6" height="5" fill="#F2B705" />
          <polygon points="14,3 10,10 18,10" fill={p.accent} />
        </g>
      ) : isHeritage ? (
        <g transform="translate(16, 24)">
          <rect x="4" y="16" width="24" height="14" rx="1.5" fill={p.building} />
          <polygon points="2,16 16,7 30,16" fill="#5A2E1F" />
          <polygon points="6,11 16,4 26,11" fill="#703826" />
        </g>
      ) : (
        <g transform="translate(14, 28)">
          <rect x="5" y="10" width="26" height="14" rx="3" fill={p.building} />
          <circle cx="11" cy="18" r="3" fill={p.hillFront} />
          <rect x="20" y="14" width="7" height="7" rx="1" fill={p.accent} opacity="0.8" />
        </g>
      )}
    </svg>
  );
}

export function VenueEditorialArt({ place }: { place: PlaceRecord }) {
  const p = getPalette(place.neighborhood);
  const isFood =
    place.categories.includes('thakali') || place.categories.includes('newari');
  const isGarden =
    place.categories.includes('garden') || /garden|courtyard|lawn/i.test(place.seating);
  const isStupa = place.neighborhood === 'Boudha' || place.neighborhood === 'Swayambhu';

  return (
    <svg
      viewBox="0 0 320 220"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`bg-${place.id}`} x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor={p.skyTop} />
          <stop offset="100%" stopColor={p.skyBottom} />
        </linearGradient>
      </defs>
      <rect width="320" height="220" fill={`url(#bg-${place.id})`} />
      {/* Himalayan silhouette */}
      <path
        d="M0 116 L46 78 L88 104 L142 64 L196 102 L252 72 L320 110 L320 220 L0 220 Z"
        fill="#FFFFFF"
        opacity="0.48"
      />
      <circle cx="256" cy="52" r="20" fill={p.accent} opacity="0.85" />
      <path
        d="M0 144 Q82 118 164 142 T320 132 L320 220 L0 220 Z"
        fill={p.hillBack}
      />
      <path
        d="M0 168 Q94 146 188 166 T320 158 L320 220 L0 220 Z"
        fill={p.hillFront}
      />

      {isFood ? (
        <g transform="translate(88, 92)">
          <ellipse cx="72" cy="76" rx="64" ry="26" fill="#D8A35D" />
          <ellipse cx="72" cy="74" rx="56" ry="21" fill="#F4EFE4" />
          <circle cx="52" cy="70" r="10" fill="#B8522E" />
          <circle cx="76" cy="66" r="11" fill="#3D3028" />
          <circle cx="96" cy="74" r="9" fill="#5D8458" />
          <circle cx="64" cy="83" r="8" fill="#E3973B" />
        </g>
      ) : isStupa ? (
        <g transform="translate(106, 62)">
          <rect x="16" y="88" width="76" height="18" rx="4" fill={p.building} />
          <path d="M24 88 A30 30 0 0 1 84 88 Z" fill={p.building} />
          <rect x="44" y="42" width="20" height="16" rx="2" fill="#F4B41A" />
          <polygon points="54,18 41,42 67,42" fill={p.accent} />
        </g>
      ) : isGarden ? (
        <g transform="translate(60, 86)">
          <rect x="42" y="42" width="116" height="58" rx="12" fill={p.building} />
          <rect x="58" y="58" width="32" height="24" rx="6" fill="#E5DFD2" />
          <rect x="108" y="58" width="32" height="42" rx="6" fill={p.accent} opacity="0.86" />
          <circle cx="24" cy="76" r="20" fill="#4D7452" />
          <circle cx="176" cy="72" r="22" fill="#5B8560" />
        </g>
      ) : (
        <g transform="translate(74, 84)">
          <rect x="26" y="34" width="120" height="68" rx="14" fill={p.building} />
          <rect x="44" y="52" width="36" height="28" rx="6" fill="#EAE4D8" />
          <rect x="94" y="52" width="36" height="28" rx="6" fill="#EAE4D8" />
          <path d="M18 38 L86 12 L154 38" fill="none" stroke={p.accent} strokeWidth="6" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}
