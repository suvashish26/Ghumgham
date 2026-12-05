import type { PlaceRecord, RouteLeg, UserPreferences } from '../../shared/types.js';
import type { DataStore, RouteCacheEntry } from '../db/storeTypes.js';
import { buildDirectionsUrl, estimateCommuteLeg, kathmanduNow } from './kathmandu.js';
import { resolveLiveConfig, type LiveServicesConfig } from './liveConfig.js';

const ROUTE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_GEOMETRY_POINTS = 80;

export type RouteProfile = 'car' | 'foot';

export function kathmanduTrafficMultiplier(hour24: number, minute: number = 0): number {
  const mins = hour24 * 60 + minute;
  if (mins >= 16 * 60 + 30 && mins <= 19 * 60 + 30) return 1.7;
  if (mins >= 7 * 60 && mins < 16 * 60 + 30) return 1.4;
  return 1.0;
}

function profileForMode(mode: UserPreferences['transportMode']): RouteProfile {
  return mode === 'walk' ? 'foot' : 'car';
}

function trafficNoteFor(profile: RouteProfile, multiplier: number): string {
  if (profile === 'foot') return 'Walking route (traffic-independent)';
  if (multiplier >= 1.7) return 'Peak 4:30-7:30 PM Valley congestion (driving)';
  if (multiplier >= 1.4) return 'Daytime Valley traffic (driving)';
  return 'Off-peak / clear roads (driving)';
}

function routeKey(profile: RouteProfile, from: PlaceRecord, to: PlaceRecord): string {
  const a = `${from.lat.toFixed(5)},${from.lng.toFixed(5)}`;
  const b = `${to.lat.toFixed(5)},${to.lng.toFixed(5)}`;
  return `${profile}:${a};${b}`;
}

function downsample(coords: Array<[number, number]>): Array<[number, number]> {
  if (coords.length <= MAX_GEOMETRY_POINTS) return coords;
  const step = Math.ceil(coords.length / MAX_GEOMETRY_POINTS);
  const out: Array<[number, number]> = [];
  for (let i = 0; i < coords.length; i += step) out.push(coords[i]);
  if (out[out.length - 1] !== coords[coords.length - 1]) {
    out.push(coords[coords.length - 1]);
  }
  return out;
}

interface OsrmResponse {
  code?: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry?: { coordinates: number[][] };
  }>;
}

async function getBaseRoute(
  store: DataStore,
  from: PlaceRecord,
  to: PlaceRecord,
  profile: RouteProfile,
  live: LiveServicesConfig,
): Promise<RouteCacheEntry | null> {
  const key = routeKey(profile, from, to);
  const cached = await store.getRouteCache(key);
  if (cached && Date.now() - cached.fetchedAt < ROUTE_TTL_MS) {
    return cached;
  }
  if (live.offline || !live.osrmBaseUrl) return cached ?? null;

  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const base = live.osrmBaseUrl.replace(/\/$/, '');
  const url = `${base}/routed-${profile}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': live.nominatimUserAgent,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return cached ?? null;
    const data = (await res.json()) as OsrmResponse;
    const route = data.routes?.[0];
    if (!route || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
      return cached ?? null;
    }
    const entry: RouteCacheEntry = {
      routeKey: key,
      mode: profile,
      distanceMeters: route.distance,
      durationSeconds: route.duration,
      geometryJson: JSON.stringify(route.geometry?.coordinates ?? []),
      fetchedAt: Date.now(),
    };
    await store.saveRouteCache(entry);
    return entry;
  } catch {
    return cached ?? null;
  }
}

function geometryFromCache(entry: RouteCacheEntry): Array<[number, number]> {
  try {
    const raw = JSON.parse(entry.geometryJson) as number[][];
    return downsample(
      raw
        .filter((pair) => Array.isArray(pair) && pair.length >= 2)
        .map(([lng, lat]) => [lat, lng] as [number, number]),
    );
  } catch {
    return [];
  }
}

export async function estimateCommuteLegAsync(
  store: DataStore,
  from: PlaceRecord,
  to: PlaceRecord,
  options: {
    hour24?: number;
    minute?: number;
    transportMode?: UserPreferences['transportMode'];
  } = {},
  live: LiveServicesConfig = resolveLiveConfig(),
): Promise<RouteLeg> {
  const now = kathmanduNow();
  const hour24 = options.hour24 ?? now.hour24;
  const minute = options.minute ?? now.minute;
  const mode = options.transportMode ?? 'scooter';
  const profile = profileForMode(mode);
  const multiplier = profile === 'foot' ? 1.0 : kathmanduTrafficMultiplier(hour24, minute);
  const parkingBuffer = mode === 'walk' ? 0 : mode === 'car' ? 5 : 2;
  const mapsMode = mode === 'walk' ? 'walking' : 'driving';

  const base = await getBaseRoute(store, from, to, profile, live);
  if (base && base.distanceMeters > 0 && base.durationSeconds > 0) {
    const distanceKm = Number((base.distanceMeters / 1000).toFixed(2));
    const estimatedMinutes = Math.max(
      3,
      Math.round((base.durationSeconds / 60) * multiplier + parkingBuffer),
    );
    return {
      fromId: from.id,
      fromName: from.name,
      toId: to.id,
      toName: to.name,
      distanceKm,
      estimatedMinutes,
      trafficNote: trafficNoteFor(profile, multiplier),
      mapsDirectionsUrl: buildDirectionsUrl(from, to, mapsMode),
      provider: 'osrm',
      trafficMultiplier: multiplier,
      geometry: geometryFromCache(base),
    };
  }

  const fallback = estimateCommuteLeg(from, to, { hour24, transportMode: mode });
  return {
    ...fallback,
    trafficNote: profile === 'foot' ? trafficNoteFor(profile, multiplier) : fallback.trafficNote,
    provider: 'haversine',
    trafficMultiplier: multiplier,
  };
}

export async function planCommuteLegsAsync(
  store: DataStore,
  stops: PlaceRecord[],
  options: {
    hour24?: number;
    minute?: number;
    transportMode?: UserPreferences['transportMode'];
  } = {},
  live: LiveServicesConfig = resolveLiveConfig(),
): Promise<{ legs: RouteLeg[]; totalMinutes: number; totalKm: number }> {
  const legs: RouteLeg[] = [];
  let totalMinutes = 0;
  let totalKm = 0;
  for (let i = 1; i < stops.length; i++) {
    const leg = await estimateCommuteLegAsync(store, stops[i - 1], stops[i], options, live);
    legs.push(leg);
    totalMinutes += leg.estimatedMinutes;
    totalKm += leg.distanceKm;
  }
  return { legs, totalMinutes, totalKm: Number(totalKm.toFixed(2)) };
}
