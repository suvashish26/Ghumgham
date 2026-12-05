import type { PlaceRecord, RouteLeg, UserPreferences } from '../../shared/types.js';

export interface NeighborhoodAnchor {
  name: string;
  lat: number;
  lng: number;
  trafficCharacter: string;
}

export const VALLEY_BOUNDS = {
  minLat: 27.664,
  maxLat: 27.743,
  minLng: 85.285,
  maxLng: 85.372,
};

export function isWithinValley(lat: number, lng: number): boolean {
  return (
    lat >= VALLEY_BOUNDS.minLat &&
    lat <= VALLEY_BOUNDS.maxLat &&
    lng >= VALLEY_BOUNDS.minLng &&
    lng <= VALLEY_BOUNDS.maxLng
  );
}

export function kathmanduNow(): { hour24: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kathmandu',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return { hour24: hour % 24, minute };
}

export const KATHMANDU_NEIGHBORHOODS: NeighborhoodAnchor[] = [
  {
    name: 'Jhamsikhel',
    lat: 27.6795,
    lng: 85.3082,
    trafficCharacter: 'Tight two-way lanes; Kupondole bridge backs up 4:30-7:30 PM',
  },
  {
    name: 'Sanepa',
    lat: 27.6841,
    lng: 85.3036,
    trafficCharacter: 'Calm residential lanes; Ring Road Ekantakuna side slows at rush hour',
  },
  {
    name: 'Patan',
    lat: 27.6728,
    lng: 85.3253,
    trafficCharacter: 'Core Durbar alleys are pedestrian/two-wheeler friendly; park outside Mangalbazar',
  },
  {
    name: 'Lazimpat',
    lat: 27.7196,
    lng: 85.3212,
    trafficCharacter: 'Main Lazimpat road slows northbound 5-7 PM; inner side lanes stay smoother',
  },
  {
    name: 'Kamalpokhari',
    lat: 27.7095,
    lng: 85.3257,
    trafficCharacter: 'Central access via Hattisar/Putalisadak; moderate evening signal queues',
  },
  {
    name: 'Boudha',
    lat: 27.7215,
    lng: 85.3620,
    trafficCharacter: 'Chabahil-Jorpati corridor gets heavy 4:30-7:30 PM; stupa inner ring is pedestrian',
  },
  {
    name: 'Balaju',
    lat: 27.7347,
    lng: 85.3025,
    trafficCharacter: 'Balaju Chowk & Ring Road bottleneck during commuter peaks; morning/late evening clear',
  },
  {
    name: 'Swayambhu',
    lat: 27.7149,
    lng: 85.2903,
    trafficCharacter: 'Calm hillside ring access via Kimdol or Bhagwan Pau; easy scooter parking at base',
  },
  {
    name: 'Thamel',
    lat: 27.7154,
    lng: 85.3123,
    trafficCharacter: 'Vehicle-restricted inner lanes; best entered on foot or dropped at Tridevi Marg',
  },
  {
    name: 'Durbar Marg',
    lat: 27.7104,
    lng: 85.3177,
    trafficCharacter: 'Wide boulevard with paid roadside parking; Jamal junction slows at 5-7 PM',
  },
];

export function detectNeighborhoodFromText(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const area of KATHMANDU_NEIGHBORHOODS) {
    if (lower.includes(area.name.toLowerCase())) {
      return area.name;
    }
  }
  if (lower.includes('jhamel')) return 'Jhamsikhel';
  if (lower.includes('lalitpur') || lower.includes('mangalbazar')) return 'Patan';
  if (lower.includes('boudhanath')) return 'Boudha';
  return undefined;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function isRushHour(hour24: number): boolean {
  return hour24 >= 7 && hour24 <= 19;
}

function crossesRiver(a: PlaceRecord, b: PlaceRecord): boolean {
  // Bagmati roughly separates Lalitpur (lat < ~27.688) from Kathmandu (lat >= ~27.688)
  const aSouth = a.lat < 27.688;
  const bSouth = b.lat < 27.688;
  return aSouth !== bSouth;
}

export function estimateCommuteLeg(
  from: PlaceRecord,
  to: PlaceRecord,
  options: {
    hour24?: number;
    transportMode?: UserPreferences['transportMode'];
  } = {},
): RouteLeg {
  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  const roadKm = Math.max(0.2, Number((straightKm * 1.38).toFixed(2)));
  const hour24 = options.hour24 ?? kathmanduNow().hour24;
  const mode = options.transportMode ?? 'scooter';
  const peak = isRushHour(hour24);
  const river = crossesRiver(from, to);

  let speedKmh = 20;
  if (mode === 'walk') {
    speedKmh = 4.3;
  } else if (mode === 'scooter') {
    speedKmh = peak ? 16 : 25;
  } else {
    // car or ride_share
    speedKmh = peak ? 11.5 : 21;
  }

  // Short neighborhood hops (< 0.8 km) take minimum 5-6 mins including parking/walking
  const travelMins = Math.round((roadKm / speedKmh) * 60);
  const parkingBuffer = mode === 'walk' ? 0 : mode === 'car' ? 5 : 2;
  const riverPenalty = river && peak && mode !== 'walk' ? 8 : river ? 3 : 0;
  const estimatedMinutes = Math.max(3, travelMins + parkingBuffer + riverPenalty);

  let trafficNote = 'Smooth local connector';
  if (roadKm <= 0.7) {
    trafficNote = 'Walkable hop within the same pocket (skip vehicle if parked)';
  } else if (river && peak) {
    trafficNote = 'Crosses Bagmati corridor during peak hours (Kupondole/Thapathali bridge queue)';
  } else if (peak) {
    trafficNote =
      mode === 'car'
        ? 'Peak Valley traffic; allow extra parking buffer'
        : 'Peak Valley window; inner lanes faster on two-wheeler';
  } else if (hour24 >= 20) {
    trafficNote = 'Post-8 PM Valley roads are clear';
  }

  const mapsMode = mode === 'walk' ? 'walking' : 'driving';
  const mapsDirectionsUrl = buildDirectionsUrl(from, to, mapsMode);

  return {
    fromId: from.id,
    fromName: from.name,
    toId: to.id,
    toName: to.name,
    distanceKm: roadKm,
    estimatedMinutes,
    trafficNote,
    mapsDirectionsUrl,
  };
}

export function buildDirectionsUrl(
  origin: Pick<PlaceRecord, 'lat' | 'lng' | 'name'>,
  destination: Pick<PlaceRecord, 'lat' | 'lng' | 'name'>,
  travelMode: 'driving' | 'walking' = 'driving',
): string {
  const o = `${origin.lat},${origin.lng}`;
  const d = `${destination.lat},${destination.lng}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(o)}&destination=${encodeURIComponent(d)}&travelmode=${travelMode}`;
}

export function buildMultiStopRouteUrl(
  stops: PlaceRecord[],
  travelMode: 'driving' | 'walking' = 'driving',
): string {
  if (stops.length === 0) return 'https://www.google.com/maps/@27.705,85.320,13z';
  if (stops.length === 1) return stops[0].googleMapsUri;
  const origin = `${stops[0].lat},${stops[0].lng}`;
  const destination = `${stops[stops.length - 1].lat},${stops[stops.length - 1].lng}`;
  const waypoints = stops
    .slice(1, -1)
    .map((s) => `${s.lat},${s.lng}`)
    .join('|');
  const wpParam = waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : '';
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}${wpParam}&travelmode=${travelMode}`;
}

/**
 * Sequences 2-5 stops geographically to minimize backtracking and Bagmati river crossings.
 * Keeps anchor start near startAnchor (or the first stop) and orders remaining stops via nearest-neighbor + 2-opt.
 */
export function optimizeStopSequence(
  places: PlaceRecord[],
  startNeighborhood?: string,
): PlaceRecord[] {
  if (places.length <= 2) return [...places];

  const anchor = startNeighborhood
    ? KATHMANDU_NEIGHBORHOODS.find(
        (n) => n.name.toLowerCase() === startNeighborhood.toLowerCase(),
      )
    : undefined;

  const remaining = [...places];
  let current: PlaceRecord;

  if (anchor) {
    remaining.sort(
      (a, b) =>
        haversineKm(anchor.lat, anchor.lng, a.lat, a.lng) -
        haversineKm(anchor.lat, anchor.lng, b.lat, b.lng),
    );
  }
  current = remaining.shift()!;
  const ordered: PlaceRecord[] = [current];

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const dist = haversineKm(current.lat, current.lng, candidate.lat, candidate.lng);
      const riverPenalty = crossesRiver(current, candidate) ? 1.5 : 0;
      const score = dist + riverPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    current = remaining.splice(bestIdx, 1)[0];
    ordered.push(current);
  }

  const tourCost = (list: PlaceRecord[]): number => {
    let cost = 0;
    for (let i = 1; i < list.length; i++) {
      cost += haversineKm(list[i - 1].lat, list[i - 1].lng, list[i].lat, list[i].lng);
      if (crossesRiver(list[i - 1], list[i])) cost += 1.5;
    }
    return cost;
  };

  let improved = ordered;
  let bestCost = tourCost(improved);
  for (let i = 1; i < improved.length - 1; i++) {
    for (let j = i + 1; j < improved.length; j++) {
      const candidate = [
        ...improved.slice(0, i),
        ...improved.slice(i, j + 1).reverse(),
        ...improved.slice(j + 1),
      ];
      const cost = tourCost(candidate);
      if (cost + 1e-9 < bestCost) {
        improved = candidate;
        bestCost = cost;
      }
    }
  }

  return improved;
}
