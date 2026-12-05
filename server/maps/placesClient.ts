import type {
  CacheDecision,
  GroundingInfo,
  PlaceRecord,
  PriceLevel,
} from '../../shared/types.js';
import { DEFAULT_API_KEYS, type ApiKeysConfig, type DataStore } from '../db/storeTypes.js';
import { evaluatePlaceFreshness, normalizeQueryKey } from './cachePolicy.js';
import { discoverGroundedVenues } from './groundedPlacesClient.js';
import { detectNeighborhoodFromText, KATHMANDU_NEIGHBORHOODS } from './kathmandu.js';
import { SEED_KATHMANDU_PLACES } from './seedPlaces.js';

interface GooglePlaceNew {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: PriceLevel;
  currentOpeningHours?: {
    openNow?: boolean;
    weekdayDescriptions?: string[];
  };
  regularOpeningHours?: {
    openNow?: boolean;
    weekdayDescriptions?: string[];
  };
  types?: string[];
  googleMapsUri?: string;
  editorialSummary?: { text?: string };
}

const SEARCH_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.priceLevel',
  'places.currentOpeningHours',
  'places.regularOpeningHours',
  'places.types',
  'places.googleMapsUri',
  'places.editorialSummary',
].join(',');

const HOURS_FIELD_MASK = 'id,currentOpeningHours,regularOpeningHours';

function priceLevelToNpr(priceLevel?: PriceLevel): number {
  switch (priceLevel) {
    case 'PRICE_LEVEL_FREE':
      return 100;
    case 'PRICE_LEVEL_INEXPENSIVE':
      return 550;
    case 'PRICE_LEVEL_MODERATE':
      return 1100;
    case 'PRICE_LEVEL_EXPENSIVE':
      return 1900;
    case 'PRICE_LEVEL_VERY_EXPENSIVE':
      return 3000;
    default:
      return 850;
  }
}

function inferNeighborhood(address: string, lat: number, lng: number, fallback?: string): string {
  const fromAddr = detectNeighborhoodFromText(address);
  if (fromAddr) return fromAddr;
  if (fallback) return fallback;

  let nearest = KATHMANDU_NEIGHBORHOODS[0].name;
  let minD = Infinity;
  for (const n of KATHMANDU_NEIGHBORHOODS) {
    const d = Math.hypot(n.lat - lat, n.lng - lng);
    if (d < minD) {
      minD = d;
      nearest = n.name;
    }
  }
  return nearest;
}

function summarizeHours(hours?: GooglePlaceNew['currentOpeningHours']): string {
  const list = hours?.weekdayDescriptions;
  if (!list || list.length === 0) {
    return hours?.openNow === true
      ? 'Open now'
      : hours?.openNow === false
        ? 'Closed now'
        : 'Hours unverified';
  }
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const today = dayNames[new Date().getDay()];
  const match = list.find((d) => d.startsWith(today)) ?? list[0];
  return match.replace(/^[A-Za-z]+:\s*/, '');
}

function enrichWithLocalKnowledge(place: PlaceRecord): PlaceRecord {
  const lowerName = place.name.toLowerCase();
  const seedMatch = SEED_KATHMANDU_PLACES.find(
    (s) =>
      s.name.toLowerCase() === lowerName ||
      (s.neighborhood.toLowerCase() === place.neighborhood.toLowerCase() &&
        lowerName.includes(s.name.toLowerCase().split(' ')[0])),
  );

  if (seedMatch) {
    return {
      ...place,
      mustOrder: place.mustOrder.length > 0 ? place.mustOrder : seedMatch.mustOrder,
      parking: place.parking || seedMatch.parking,
      seating: place.seating || seedMatch.seating,
      localTip: place.localTip || seedMatch.localTip,
    };
  }

  const tags = place.categories;
  const mustOrder: string[] = [];
  if (tags.includes('thakali')) mustOrder.push('Thakali thali set', 'Mustang aloo');
  else if (tags.includes('newari')) mustOrder.push('Samay baji', 'Bara & choila');
  else if (tags.includes('cafe') || tags.includes('coffee')) mustOrder.push('Pour-over / espresso', 'Bakery pastry');

  return {
    ...place,
    mustOrder,
    parking:
      place.parking ||
      (place.neighborhood === 'Thamel' || place.neighborhood === 'Patan'
        ? 'Outer perimeter parking; walk inner lanes'
        : 'Check two-wheeler bay / nearby street parking'),
    seating: place.seating || 'Indoor dining',
    localTip: place.localTip || `Verified in ${place.neighborhood}; check evening traffic before departure.`,
  };
}

function mapGooglePlace(raw: GooglePlaceNew, fallbackNeighborhood?: string): PlaceRecord {
  const lat = raw.location?.latitude ?? 27.705;
  const lng = raw.location?.longitude ?? 85.32;
  const address = raw.formattedAddress ?? 'Kathmandu Valley';
  const neighborhood = inferNeighborhood(address, lat, lng, fallbackNeighborhood);
  const hours = raw.currentOpeningHours ?? raw.regularOpeningHours;
  const now = Date.now();

  const mappedCategories = (raw.types ?? [])
    .map((t) => t.replace(/_/g, ' '))
    .slice(0, 5);
  const nameLower = (raw.displayName?.text ?? '').toLowerCase();
  if (nameLower.includes('thakali')) mappedCategories.push('thakali');
  if (nameLower.includes('newar') || nameLower.includes('lahana') || nameLower.includes('honacha')) {
    mappedCategories.push('newari');
  }
  if (nameLower.includes('coffee') || nameLower.includes('cafe') || mappedCategories.includes('cafe')) {
    mappedCategories.push('cafe', 'coffee');
  }

  const base: PlaceRecord = {
    id: raw.id,
    name: raw.displayName?.text ?? 'Unknown Place',
    neighborhood,
    address,
    lat,
    lng,
    rating: raw.rating ?? null,
    userRatingCount: raw.userRatingCount ?? null,
    priceLevel: raw.priceLevel ?? 'UNKNOWN',
    estimatedCostNpr: priceLevelToNpr(raw.priceLevel),
    openNow: hours?.openNow ?? null,
    openingHoursSummary: summarizeHours(hours),
    weekdayDescriptions: hours?.weekdayDescriptions ?? [],
    categories: Array.from(new Set(mappedCategories)),
    mustOrder: [],
    parking: '',
    seating: '',
    localTip: raw.editorialSummary?.text ?? '',
    googleMapsUri:
      raw.googleMapsUri ??
      `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
    source: 'google_live',
    hoursFetchedAt: now,
    metadataFetchedAt: now,
    cacheStatus: 'LIVE_FETCH',
  };

  return enrichWithLocalKnowledge(base);
}

export interface PlacesSearchOptions {
  query: string;
  neighborhood?: string;
  category?: string;
  maxBudgetNpr?: number;
  openOnly?: boolean;
  requireParking?: boolean;
  requireGarden?: boolean;
  limit?: number;
}

export interface PlacesSearchResult {
  places: PlaceRecord[];
  cacheDecision: CacheDecision;
  apiCallsMade: number;
  note: string;
  grounding?: GroundingInfo;
}

export class PlacesService {
  constructor(
    private store: DataStore,
    private keys: ApiKeysConfig = DEFAULT_API_KEYS,
  ) {}

  async searchPlaces(opts: PlacesSearchOptions): Promise<PlacesSearchResult> {
    const googleMapsApiKey = this.keys.googleMapsApiKey;
    const hasGrounding = Boolean(this.keys.geminiApiKey);
    const limit = opts.limit ?? 8;
    const queryKey = normalizeQueryKey({
      query: opts.query,
      neighborhood: opts.neighborhood,
      category: opts.category,
    });

    // 1. Check query + place cache when any live provider is configured
    const cachedQuery = await this.store.getQueryCache(queryKey);
    if (cachedQuery && (googleMapsApiKey || hasGrounding)) {
      const maybePlaces = await Promise.all(
        cachedQuery.placeIds.map((id) => this.store.getCachedPlace(id)),
      );
      const cachedPlaces = maybePlaces.filter((p): p is PlaceRecord => Boolean(p));

      if (cachedPlaces.length > 0) {
        const now = Date.now();
        let apiCallsMade = 0;
        let anyNeedsMetadata = false;
        let anyRefreshedHours = false;
        const hydrated: PlaceRecord[] = [];

        for (const place of cachedPlaces) {
          const check = evaluatePlaceFreshness(place, now);
          if (check.needsMetadataRefresh) {
            anyNeedsMetadata = true;
            break;
          }
          if (check.needsHoursRefresh && googleMapsApiKey) {
            const updated = await this.refreshPlaceHours(place, googleMapsApiKey);
            apiCallsMade += 1;
            anyRefreshedHours = true;
            await this.store.upsertPlace(updated);
            hydrated.push(updated);
          } else {
            hydrated.push({ ...place, source: 'sqlite_cache', cacheStatus: 'HIT' });
          }
        }

        if (!anyNeedsMetadata && hydrated.length > 0) {
          const filtered = this.applyLocalFilters(hydrated, opts).slice(0, limit);
          return {
            places: filtered,
            cacheDecision: anyRefreshedHours ? 'REFRESH_HOURS' : 'HIT',
            apiCallsMade,
            note: anyRefreshedHours
              ? 'Static metadata served from SQLite (<7d); open hours refreshed (>3h).'
              : 'Served entirely from SQLite cache (<3h hours TTL, <7d metadata TTL).',
          };
        }
      }
    }

    // 2. If Google Maps API key is configured, query Google Places API (New)
    if (googleMapsApiKey) {
      try {
        const textQuery = [
          opts.query,
          opts.category,
          opts.neighborhood ? `in ${opts.neighborhood}, Kathmandu Valley, Nepal` : 'Kathmandu Valley, Nepal',
        ]
          .filter(Boolean)
          .join(' ');

        const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': googleMapsApiKey,
            'X-Goog-FieldMask': SEARCH_FIELD_MASK,
          },
          body: JSON.stringify({
            textQuery,
            maxResultCount: 10,
            locationBias: {
              circle: {
                center: { latitude: 27.705, longitude: 85.324 },
                radius: 14000,
              },
            },
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as { places?: GooglePlaceNew[] };
          const livePlaces = (data.places ?? []).map((p) =>
            mapGooglePlace(p, opts.neighborhood),
          );
          if (livePlaces.length > 0) {
            await this.store.upsertPlaces(livePlaces);
            await this.store.saveQueryCache(
              queryKey,
              livePlaces.map((p) => p.id),
            );
            const filtered = this.applyLocalFilters(livePlaces, opts).slice(0, limit);
            return {
              places: filtered,
              cacheDecision: 'LIVE_FETCH',
              apiCallsMade: 1,
              note: `Fetched ${livePlaces.length} venues from Google Places API (New) and cached locally.`,
            };
          }
        }
      } catch {
        // Fall through cleanly to grounding / local seed / cached places
      }
    }

    // 2b. Free live path: Gemini Google Search grounding + free geocoding
    if (hasGrounding) {
      const grounded = await discoverGroundedVenues(this.store, this.keys, opts);
      if (grounded.places.length > 0) {
        await this.store.upsertPlaces(grounded.places);
        await this.store.saveQueryCache(
          queryKey,
          grounded.places.map((p) => p.id),
        );
        const filtered = this.filterPreservingOrder(grounded.places, opts).slice(0, limit);
        return {
          places: filtered,
          cacheDecision: 'GROUNDED',
          apiCallsMade: grounded.apiCallsMade,
          note: grounded.note,
          grounding: grounded.grounding,
        };
      }
    }

    // 3. Fallback: local Kathmandu curated dataset + any cached SQLite records
    const allSeedAndCached = await this.getMergedLocalPool(opts.neighborhood);
    const filtered = this.rankAndFilterSeed(allSeedAndCached, opts).slice(0, limit);
    return {
      places: filtered.map((p) => ({
        ...p,
        cacheStatus: p.source === 'local_seed' ? 'LOCAL_SEED' : 'HIT',
      })),
      cacheDecision: 'LOCAL_SEED',
      apiCallsMade: 0,
      note: googleMapsApiKey
        ? 'Places/grounding returned no direct matches; served from curated Kathmandu Valley dataset.'
        : hasGrounding
          ? 'Grounded search returned no matches; served from curated Kathmandu Valley dataset.'
          : 'No live provider configured; served from local Kathmandu Valley dataset.',
    };
  }

  private async refreshPlaceHours(place: PlaceRecord, apiKey: string): Promise<PlaceRecord> {
    try {
      const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(place.id)}`, {
        method: 'GET',
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': HOURS_FIELD_MASK,
        },
      });
      if (!res.ok) {
        return { ...place, source: 'sqlite_cache', cacheStatus: 'HIT' };
      }
      const raw = (await res.json()) as GooglePlaceNew;
      const hours = raw.currentOpeningHours ?? raw.regularOpeningHours;
      return {
        ...place,
        openNow: hours?.openNow ?? place.openNow,
        openingHoursSummary: hours ? summarizeHours(hours) : place.openingHoursSummary,
        weekdayDescriptions: hours?.weekdayDescriptions ?? place.weekdayDescriptions,
        hoursFetchedAt: Date.now(),
        source: 'sqlite_cache',
        cacheStatus: 'REFRESH_HOURS',
      };
    } catch {
      return { ...place, source: 'sqlite_cache', cacheStatus: 'HIT' };
    }
  }

  private async getMergedLocalPool(neighborhood?: string): Promise<PlaceRecord[]> {
    const cached = await this.store.getCachedPlacesByNeighborhood(neighborhood);
    const byId = new Map<string, PlaceRecord>();
    for (const p of cached) byId.set(p.id, p);
    for (const s of SEED_KATHMANDU_PLACES) {
      if (!byId.has(s.id)) byId.set(s.id, s);
    }
    return Array.from(byId.values());
  }

  private applyLocalFilters(places: PlaceRecord[], opts: PlacesSearchOptions): PlaceRecord[] {
    return places
      .filter((p) => {
        if (opts.openOnly && p.openNow === false) return false;
        if (opts.maxBudgetNpr && p.estimatedCostNpr > opts.maxBudgetNpr) return false;
        if (opts.requireParking && !/parking|lot|bay|compound/i.test(p.parking)) return false;
        if (opts.requireGarden && !/garden|courtyard|lawn/i.test(p.seating) && !p.categories.includes('garden')) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  }

  private filterPreservingOrder(places: PlaceRecord[], opts: PlacesSearchOptions): PlaceRecord[] {
    return places.filter((p) => {
      if (opts.openOnly && p.openNow === false) return false;
      if (opts.maxBudgetNpr && p.estimatedCostNpr > opts.maxBudgetNpr * 1.15) return false;
      if (opts.requireParking && !/parking|lot|bay|compound/i.test(p.parking)) return false;
      if (
        opts.requireGarden &&
        !/garden|courtyard|lawn/i.test(p.seating) &&
        !p.categories.includes('garden')
      ) {
        return false;
      }
      return true;
    });
  }

  private rankAndFilterSeed(places: PlaceRecord[], opts: PlacesSearchOptions): PlaceRecord[] {
    const q = opts.query.toLowerCase();
    const cat = opts.category?.toLowerCase();
    const area = opts.neighborhood?.toLowerCase();

    const scored = places
      .map((p) => {
        let score = (p.rating ?? 4.0) * 2;
        if (area && p.neighborhood.toLowerCase() === area) score += 8;
        if (cat && p.categories.some((c) => c.toLowerCase().includes(cat))) score += 6;
        if (opts.openOnly && p.openNow === false) score -= 20;
        if (opts.maxBudgetNpr && p.estimatedCostNpr <= opts.maxBudgetNpr) score += 3;
        if (opts.maxBudgetNpr && p.estimatedCostNpr > opts.maxBudgetNpr) score -= 8;
        if (opts.requireParking && /dedicated|compound|gated|paid car/i.test(p.parking)) score += 5;
        if (opts.requireGarden && (/garden|courtyard|lawn/i.test(p.seating) || p.categories.includes('garden'))) {
          score += 5;
        }

        const tokens = q.split(/\s+/).filter((t) => t.length > 2);
        const hay = `${p.name} ${p.neighborhood} ${p.categories.join(' ')} ${p.mustOrder.join(' ')} ${p.seating} ${p.parking}`.toLowerCase();
        for (const tok of tokens) {
          if (hay.includes(tok)) score += 2.5;
        }
        return { p, score };
      })
      .filter(({ p }) => {
        if (area && p.neighborhood.toLowerCase() !== area) {
          // Allow close neighbors like Sanepa/Jhamsikhel or Patan if few matches
          const closePairs: Record<string, string[]> = {
            jhamsikhel: ['sanepa', 'patan'],
            sanepa: ['jhamsikhel'],
            lazimpat: ['kamalpokhari', 'durbar marg'],
            kamalpokhari: ['lazimpat', 'durbar marg'],
          };
          const neighbors = closePairs[area] ?? [];
          if (!neighbors.includes(p.neighborhood.toLowerCase())) return false;
        }
        if (opts.openOnly && p.openNow === false) return false;
        if (opts.requireGarden && !(/garden|courtyard|lawn/i.test(p.seating) || p.categories.includes('garden'))) {
          return false;
        }
        if (opts.requireParking && !/dedicated|compound|gated|paid car|parking/i.test(p.parking)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.score - a.score);

    return scored.map((s) => s.p);
  }
}

/**
 * Compact JSON representation for LLM context efficiency (minimizes token usage).
 */
export function toCompactPlaceJson(p: PlaceRecord) {
  return {
    id: p.id,
    name: p.name,
    area: p.neighborhood,
    lat: Number(p.lat.toFixed(4)),
    lng: Number(p.lng.toFixed(4)),
    rating: p.rating,
    open: p.openNow,
    hrs: p.openingHoursSummary,
    npr: p.estimatedCostNpr,
    tags: p.categories.slice(0, 4),
    order: p.mustOrder.slice(0, 2),
    park: p.parking,
    seat: p.seating,
    cache: p.cacheStatus ?? p.source,
  };
}
