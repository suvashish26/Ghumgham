import type { DataStore } from '../db/storeTypes.js';
import { isWithinValley, KATHMANDU_NEIGHBORHOODS, VALLEY_BOUNDS } from './kathmandu.js';
import { resolveLiveConfig, type LiveServicesConfig } from './liveConfig.js';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const GEOCODE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_INTERVAL_MS = 1100;

export interface GeocodeResult {
  lat: number;
  lng: number;
  displayName: string;
  provider: 'nominatim';
}

interface NominatimHit {
  lat: string;
  lon: string;
  display_name?: string;
}

let queue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function schedule<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastRequestAt));
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    return fn();
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function neighborhoodCentroid(name?: string): {
  lat: number;
  lng: number;
  neighborhood: string;
} {
  const match = name
    ? KATHMANDU_NEIGHBORHOODS.find((n) => n.name.toLowerCase() === name.toLowerCase())
    : undefined;
  if (match) return { lat: match.lat, lng: match.lng, neighborhood: match.name };
  return { lat: 27.705, lng: 85.324, neighborhood: name || 'Kathmandu Valley' };
}

export function geocodeQueryKey(name: string, neighborhood?: string): string {
  return `${name.trim().toLowerCase()}|${(neighborhood ?? '').trim().toLowerCase()}`;
}

export async function geocodeVenue(
  store: DataStore,
  params: { name: string; neighborhood?: string },
  live: LiveServicesConfig = resolveLiveConfig(),
): Promise<GeocodeResult | null> {
  const queryKey = geocodeQueryKey(params.name, params.neighborhood);
  const cached = await store.getGeocodeCache(queryKey);
  if (cached && (Date.now() - cached.fetchedAt < GEOCODE_TTL_MS || live.offline)) {
    return {
      lat: cached.lat,
      lng: cached.lng,
      displayName: cached.displayName,
      provider: 'nominatim',
    };
  }
  if (live.offline) return null;

  const q = [params.name, params.neighborhood, 'Kathmandu', 'Nepal']
    .filter(Boolean)
    .join(', ');
  const search = new URLSearchParams({
    q,
    format: 'jsonv2',
    limit: '1',
    countrycodes: 'np',
    bounded: '1',
    viewbox: `${VALLEY_BOUNDS.minLng},${VALLEY_BOUNDS.maxLat},${VALLEY_BOUNDS.maxLng},${VALLEY_BOUNDS.minLat}`,
    addressdetails: '0',
  });

  try {
    const res = await schedule(() =>
      fetch(`${NOMINATIM_BASE}/search?${search.toString()}`, {
        headers: {
          'User-Agent': live.nominatimUserAgent,
          'Accept-Language': 'en',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      }),
    );
    if (!res.ok) return staleGeocode(cached);
    const data = (await res.json()) as NominatimHit[];
    const hit = data[0];
    if (!hit) return staleGeocode(cached);
    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isWithinValley(lat, lng)) {
      return staleGeocode(cached);
    }
    const displayName = hit.display_name ?? q;
    await store.saveGeocodeCache({
      queryKey,
      lat,
      lng,
      displayName,
      provider: 'nominatim',
      fetchedAt: Date.now(),
    });
    return { lat, lng, displayName, provider: 'nominatim' };
  } catch {
    return staleGeocode(cached);
  }
}

function staleGeocode(
  cached: { lat: number; lng: number; displayName: string } | null | undefined,
): GeocodeResult | null {
  if (!cached) return null;
  return {
    lat: cached.lat,
    lng: cached.lng,
    displayName: cached.displayName,
    provider: 'nominatim',
  };
}
