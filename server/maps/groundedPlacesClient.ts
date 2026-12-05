import { GoogleGenAI, Type } from '@google/genai';
import type {
  GroundingInfo,
  GroundingSource,
  PlaceRecord,
  PriceLevel,
} from '../../shared/types.js';
import type { ApiKeysConfig, DataStore } from '../db/storeTypes.js';
import { detectNeighborhoodFromText, isWithinValley, KATHMANDU_NEIGHBORHOODS } from './kathmandu.js';
import { geocodeVenue, neighborhoodCentroid } from './nominatim.js';
import { SEED_KATHMANDU_PLACES } from './seedPlaces.js';

export interface GroundedSearchOptions {
  query: string;
  neighborhood?: string;
  category?: string;
  maxBudgetNpr?: number;
  openOnly?: boolean;
  limit?: number;
}

export interface GroundedDiscoveryResult {
  places: PlaceRecord[];
  grounding: GroundingInfo;
  apiCallsMade: number;
  note: string;
}

interface GroundedVenue {
  name: string;
  neighborhood?: string;
  categories?: string[];
  estimatedCostNpr?: number;
  openNow?: boolean;
  openingHoursSummary?: string;
  mustOrder?: string[];
  localTip?: string;
  sourceUrl?: string;
}

const VENUE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    venues: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          neighborhood: { type: Type.STRING },
          categories: { type: Type.ARRAY, items: { type: Type.STRING } },
          estimatedCostNpr: { type: Type.NUMBER },
          openNow: { type: Type.BOOLEAN },
          openingHoursSummary: { type: Type.STRING },
          mustOrder: { type: Type.ARRAY, items: { type: Type.STRING } },
          localTip: { type: Type.STRING },
          sourceUrl: { type: Type.STRING },
        },
        required: ['name'],
      },
    },
  },
  required: ['venues'],
};

function stableId(name: string, neighborhood: string): string {
  const base = `${name}|${neighborhood}`.toLowerCase();
  let h = 0;
  for (let i = 0; i < base.length; i++) {
    h = (h * 31 + base.charCodeAt(i)) | 0;
  }
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `grounded-${slug || 'venue'}-${(h >>> 0).toString(36)}`;
}

function costToPriceLevel(cost: number): PriceLevel {
  if (cost <= 150) return 'PRICE_LEVEL_FREE';
  if (cost <= 600) return 'PRICE_LEVEL_INEXPENSIVE';
  if (cost <= 1300) return 'PRICE_LEVEL_MODERATE';
  if (cost <= 2200) return 'PRICE_LEVEL_EXPENSIVE';
  return 'PRICE_LEVEL_VERY_EXPENSIVE';
}

function findSeed(name: string, neighborhood?: string) {
  const lower = name.toLowerCase();
  const exact = SEED_KATHMANDU_PLACES.find((s) => s.name.toLowerCase() === lower);
  if (exact) return exact;
  return SEED_KATHMANDU_PLACES.find(
    (s) =>
      (!neighborhood || s.neighborhood.toLowerCase() === neighborhood.toLowerCase()) &&
      (lower.includes(s.name.toLowerCase()) || s.name.toLowerCase().includes(lower)),
  );
}

function inferNeighborhood(text: string, fallback?: string): string {
  const detected = detectNeighborhoodFromText(text);
  if (detected) return detected;
  if (fallback) {
    const known = KATHMANDU_NEIGHBORHOODS.find(
      (n) => n.name.toLowerCase() === fallback.toLowerCase(),
    );
    if (known) return known.name;
  }
  return fallback || 'Kathmandu Valley';
}

function collectGrounding(
  metadata:
    | {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
          maps?: { uri?: string; title?: string };
        }>;
        webSearchQueries?: string[];
        searchEntryPoint?: { renderedContent?: string };
      }
    | undefined,
): GroundingInfo {
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of metadata?.groundingChunks ?? []) {
    const uri = chunk.web?.uri ?? chunk.maps?.uri;
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({
      title: chunk.web?.title ?? chunk.maps?.title ?? uri,
      uri,
    });
  }
  return {
    sources,
    searchQueries: metadata?.webSearchQueries ?? [],
    renderedContent: metadata?.searchEntryPoint?.renderedContent,
  };
}

function parseVenues(text: string): GroundedVenue[] {
  try {
    const parsed = JSON.parse(text) as { venues?: GroundedVenue[] };
    return Array.isArray(parsed.venues) ? parsed.venues : [];
  } catch {
    return [];
  }
}

function buildPrompt(opts: GroundedSearchOptions): string {
  const parts = [
    `Research real, currently operating venues in the Kathmandu Valley, Nepal for this request: "${opts.query}".`,
    opts.category ? `Category focus: ${opts.category}.` : '',
    opts.neighborhood ? `Neighborhood focus: ${opts.neighborhood}.` : '',
    opts.openOnly ? 'Only include venues that are open at the current local time.' : '',
    opts.maxBudgetNpr
      ? `Keep per-person spend at or below NPR ${Math.round(opts.maxBudgetNpr)}.`
      : '',
    'Include for each venue: exact name, neighborhood, category tags, approximate per-person price in NPR, whether it is open now, opening hours, must-order dishes/drinks, and one practical local tip.',
    'Prefer well-reviewed local favorites over tourist traps. Only include venues that actually exist inside the Kathmandu Valley.',
    `Today is ${new Date().toISOString().slice(0, 10)}. Use current search results and include source URLs.`,
  ];
  return parts.filter(Boolean).join(' ');
}

export async function discoverGroundedVenues(
  store: DataStore,
  keys: ApiKeysConfig,
  opts: GroundedSearchOptions,
): Promise<GroundedDiscoveryResult> {
  const emptyGrounding: GroundingInfo = { sources: [], searchQueries: [] };
  if (!keys.geminiApiKey) {
    return {
      places: [],
      grounding: emptyGrounding,
      apiCallsMade: 0,
      note: 'Gemini key missing; grounding skipped.',
    };
  }

  const ai = new GoogleGenAI({ apiKey: keys.geminiApiKey });
  const model = keys.geminiModel || 'gemini-2.5-flash';
  const desired = Math.min(Math.max(opts.limit ?? 6, 3), 10);

  let researchText = '';
  let grounding: GroundingInfo = emptyGrounding;

  try {
    const research = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts: [{ text: buildPrompt({ ...opts, limit: desired }) }] }],
      config: {
        tools: [{ googleSearch: {} }],
        temperature: 1.0,
      },
    });
    researchText = research.text ?? '';
    grounding = collectGrounding(research.candidates?.[0]?.groundingMetadata);
  } catch {
    return {
      places: [],
      grounding: emptyGrounding,
      apiCallsMade: 1,
      note: 'Grounded search failed; falling back.',
    };
  }

  if (!researchText.trim()) {
    return {
      places: [],
      grounding,
      apiCallsMade: 1,
      note: 'Grounded search returned no text.',
    };
  }

  let structuredText = '';
  try {
    const structured = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: [
                'Convert the venue research notes below into strict JSON matching the schema.',
                'Keep only real Kathmandu Valley venues. Do not invent places or coordinates.',
                `Return at most ${desired} venues.`,
                '',
                researchText,
              ].join('\n'),
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: VENUE_SCHEMA,
        temperature: 0.2,
      },
    });
    structuredText = structured.text ?? '';
  } catch {
    return {
      places: [],
      grounding,
      apiCallsMade: 2,
      note: 'Grounded result structuring failed.',
    };
  }

  const venues = parseVenues(structuredText);
  if (venues.length === 0) {
    return {
      places: [],
      grounding,
      apiCallsMade: 2,
      note: 'Grounded search produced no structured venues.',
    };
  }

  const now = Date.now();
  const places: PlaceRecord[] = [];
  const seen = new Set<string>();

  for (const venue of venues) {
    const name = venue.name?.trim();
    if (!name) continue;
    const dedupeKey = name.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const neighborhood = inferNeighborhood(
      `${name} ${venue.neighborhood ?? ''}`,
      opts.neighborhood,
    );
    const seed = findSeed(name, neighborhood);

    let lat: number;
    let lng: number;
    let geocodeProvider: PlaceRecord['geocodeProvider'];
    let address: string;

    if (seed) {
      lat = seed.lat;
      lng = seed.lng;
      geocodeProvider = 'seed';
      address = seed.address;
    } else {
      const geo = await geocodeVenue(store, { name, neighborhood });
      if (geo) {
        lat = geo.lat;
        lng = geo.lng;
        geocodeProvider = 'nominatim';
        address = geo.displayName;
      } else {
        const centroid = neighborhoodCentroid(neighborhood);
        lat = centroid.lat;
        lng = centroid.lng;
        geocodeProvider = 'centroid';
        address = `${neighborhood}, Kathmandu Valley`;
      }
    }

    if (!isWithinValley(lat, lng)) {
      const centroid = neighborhoodCentroid(neighborhood);
      lat = centroid.lat;
      lng = centroid.lng;
      geocodeProvider = 'centroid';
    }

    const estimatedCostNpr =
      typeof venue.estimatedCostNpr === 'number' && venue.estimatedCostNpr > 0
        ? Math.round(venue.estimatedCostNpr)
        : seed?.estimatedCostNpr ?? 850;

    const categories = Array.from(
      new Set(
        [...(venue.categories ?? []), ...(seed?.categories ?? [])]
          .map((c) => c.trim().toLowerCase())
          .filter(Boolean),
      ),
    );

    const record: PlaceRecord = {
      id: seed?.id ?? stableId(name, neighborhood),
      name,
      neighborhood: seed?.neighborhood ?? neighborhood,
      address,
      lat,
      lng,
      rating: seed?.rating ?? null,
      userRatingCount: seed?.userRatingCount ?? null,
      priceLevel: costToPriceLevel(estimatedCostNpr),
      estimatedCostNpr,
      openNow: typeof venue.openNow === 'boolean' ? venue.openNow : null,
      openingHoursSummary:
        venue.openingHoursSummary?.trim() ||
        seed?.openingHoursSummary ||
        'Hours unverified — confirm before visiting',
      weekdayDescriptions: seed?.weekdayDescriptions ?? [],
      categories,
      mustOrder:
        venue.mustOrder && venue.mustOrder.length > 0 ? venue.mustOrder : (seed?.mustOrder ?? []),
      parking: seed?.parking ?? 'Check two-wheeler bay / nearby street parking',
      seating: seed?.seating ?? 'Indoor dining',
      localTip: venue.localTip?.trim() || seed?.localTip || '',
      googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${name} ${neighborhood} Kathmandu`,
      )}`,
      source: 'gemini_grounded',
      hoursFetchedAt: now,
      metadataFetchedAt: now,
      cacheStatus: 'GROUNDED',
      geocodeProvider,
      groundingSourceUrl: venue.sourceUrl,
    };

    places.push(record);
    if (places.length >= desired) break;
  }

  return {
    places,
    grounding,
    apiCallsMade: 2,
    note: `Grounded ${places.length} live venues via Gemini Google Search + ${geocodeProviderLabel(places)}.`,
  };
}

function geocodeProviderLabel(places: PlaceRecord[]): string {
  const usedNominatim = places.some((p) => p.geocodeProvider === 'nominatim');
  const usedSeed = places.some((p) => p.geocodeProvider === 'seed');
  if (usedNominatim && usedSeed) return 'Nominatim/seed coordinates';
  if (usedNominatim) return 'Nominatim coordinates';
  if (usedSeed) return 'curated coordinates';
  return 'neighborhood centroids';
}
