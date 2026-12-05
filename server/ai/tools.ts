import { Type, type FunctionDeclaration } from '@google/genai';
import type {
  BackupOption,
  GroundingInfo,
  ItineraryStop,
  OutingPlan,
  PlaceRecord,
  RouteLeg,
  ToolTraceEntry,
} from '../../shared/types.js';
import { DEFAULT_API_KEYS, type ApiKeysConfig, type DataStore } from '../db/storeTypes.js';
import {
  buildMultiStopRouteUrl,
  kathmanduNow,
  optimizeStopSequence,
} from '../maps/kathmandu.js';
import { estimateCommuteLegAsync, planCommuteLegsAsync } from '../maps/osrm.js';
import { PlacesService, toCompactPlaceJson } from '../maps/placesClient.js';

export const GEMINI_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'find_spots',
    description:
      'Search and rank Kathmandu Valley venues (Gemini Google Search grounding + free Nominatim geocoding, with optional Google Places override and 3h/7d SQLite cache). Returns compact venue JSON.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Search intent, e.g. "coffee and dinner", "thakali", "family garden"',
        },
        neighborhood: {
          type: Type.STRING,
          description:
            'Kathmandu Valley area: Jhamsikhel, Patan, Boudha, Lazimpat, Kamalpokhari, Balaju, Sanepa, Thamel, Durbar Marg',
        },
        category: {
          type: Type.STRING,
          description: 'Filter category: cafe, coffee, thakali, newari, dinner, garden, rooftop, family',
        },
        maxBudgetNpr: {
          type: Type.NUMBER,
          description: 'Maximum per-person budget in NPR for a single spot',
        },
        openOnly: {
          type: Type.BOOLEAN,
          description: 'Only include venues currently open',
        },
        requireParking: {
          type: Type.BOOLEAN,
          description: 'Only include venues with reliable parking',
        },
        requireGarden: {
          type: Type.BOOLEAN,
          description: 'Only include venues with garden or courtyard seating',
        },
        limit: {
          type: Type.NUMBER,
          description: 'Number of top ranked results to return (default 6)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'plan_outing_route',
    description:
      'Build a geographically sequenced 3-4 stop Kathmandu outing itinerary from selected place IDs, calculating real OSRM road commute legs with traffic multipliers, total NPR budget, backup options, and navigation links.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short outing title' },
        placeIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '2 to 4 place IDs from find_spots to sequence into a route',
        },
        startTimeLabel: {
          type: Type.STRING,
          description: 'Start time window e.g. "5:00 PM" or "2:00 PM"',
        },
        startNeighborhood: {
          type: Type.STRING,
          description: 'Starting neighborhood anchor',
        },
        commandUsed: { type: Type.STRING },
      },
      required: ['title', 'placeIds'],
    },
  },
  {
    name: 'check_route_order',
    description:
      'Evaluate travel order between specific Kathmandu venues, estimate free OSRM road commute windows with peak traffic multipliers, flag rush-hour bottlenecks, and generate navigation links.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        placeIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Ordered or unordered list of place IDs to evaluate',
        },
        hour24: {
          type: Type.NUMBER,
          description: 'Departure hour in 24-hour format (0-23)',
        },
      },
      required: ['placeIds'],
    },
  },
  {
    name: 'get_user_context',
    description:
      'Just-in-time retrieval of saved user preferences (home neighborhood, default budget, transport mode, dietary notes) and favorite spot IDs.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

function estimateTokens(obj: unknown): number {
  const chars = JSON.stringify(obj).length;
  return Math.max(12, Math.ceil(chars / 4));
}

function formatTimeWindow(startHour: number, startMin: number, durationMin: number): {
  label: string;
  nextHour: number;
  nextMin: number;
} {
  const fmt = (h24: number, m: number) => {
    const wrappedH = ((h24 % 24) + 24) % 24;
    const suffix = wrappedH >= 12 ? 'PM' : 'AM';
    const h12 = wrappedH % 12 === 0 ? 12 : wrappedH % 12;
    return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
  };
  const totalStart = startHour * 60 + startMin;
  const totalEnd = totalStart + durationMin;
  const endH = Math.floor(totalEnd / 60);
  const endM = totalEnd % 60;
  return {
    label: `${fmt(startHour, startMin)} - ${fmt(endH, endM)}`,
    nextHour: endH % 24,
    nextMin: endM,
  };
}

function parseStartTime(label?: string): { hour24: number; minute: number } {
  if (!label) {
    const now = kathmanduNow();
    return { hour24: now.hour24, minute: now.minute < 30 ? 30 : 0 };
  }
  const match = label.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!match) return { hour24: 17, minute: 0 };
  let h = Number(match[1]);
  const m = Number(match[2] ?? 0);
  const ampm = match[3]?.toLowerCase();
  if (ampm === 'pm' && h < 12) h += 12;
  if (ampm === 'am' && h === 12) h = 0;
  return { hour24: h, minute: m };
}

export class ToolsRunner {
  private placesService: PlacesService;
  public trace: ToolTraceEntry[] = [];
  public lastPlan?: OutingPlan;
  public lastSpots: PlaceRecord[] = [];
  public lastGrounding?: GroundingInfo;
  private poolById = new Map<string, PlaceRecord>();

  constructor(
    private store: DataStore,
    private keys: ApiKeysConfig = DEFAULT_API_KEYS,
  ) {
    this.placesService = new PlacesService(store, keys);
  }

  private rememberPlaces(places: PlaceRecord[]): void {
    for (const p of places) {
      this.poolById.set(p.id, p);
    }
  }

  async executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    const t0 = Date.now();
    let result: unknown;
    let decision: ToolTraceEntry['cacheDecision'] = 'COMPUTED';

    if (name === 'find_spots') {
      const searchRes = await this.placesService.searchPlaces({
        query: String(args.query ?? 'hangout'),
        neighborhood: args.neighborhood ? String(args.neighborhood) : undefined,
        category: args.category ? String(args.category) : undefined,
        maxBudgetNpr: typeof args.maxBudgetNpr === 'number' ? args.maxBudgetNpr : undefined,
        openOnly: Boolean(args.openOnly),
        requireParking: Boolean(args.requireParking),
        requireGarden: Boolean(args.requireGarden),
        limit: typeof args.limit === 'number' ? args.limit : 6,
      });
      this.rememberPlaces(searchRes.places);
      this.lastSpots = searchRes.places;
      this.lastGrounding = searchRes.grounding;
      decision = searchRes.cacheDecision;
      result = {
        cacheNote: searchRes.note,
        apiCalls: searchRes.apiCallsMade,
        spots: searchRes.places.map(toCompactPlaceJson),
      };
    } else if (name === 'plan_outing_route') {
      const rawIds = Array.isArray(args.placeIds) ? args.placeIds.map(String) : [];
      const resolved = await this.resolvePlaceIds(rawIds, args.startNeighborhood ? String(args.startNeighborhood) : undefined);
      this.rememberPlaces(resolved);
      const prefs = await this.store.getPreferences();
      const startNeighborhood = args.startNeighborhood
        ? String(args.startNeighborhood)
        : prefs.homeNeighborhood;
      let ordered = optimizeStopSequence(resolved, startNeighborhood);
      const { hour24, minute } = parseStartTime(
        args.startTimeLabel ? String(args.startTimeLabel) : undefined,
      );

      const computeSequentialLegs = async (list: PlaceRecord[]) => {
        let curHour = hour24;
        let curMin = minute;
        const legs: RouteLeg[] = [];
        let totalMinutes = 0;
        for (let i = 1; i < list.length; i++) {
          const leg = await estimateCommuteLegAsync(this.store, list[i - 1], list[i], {
            hour24: curHour,
            minute: curMin,
            transportMode: prefs.transportMode,
          });
          legs.push(leg);
          totalMinutes += leg.estimatedMinutes;
          const total = curHour * 60 + curMin + leg.estimatedMinutes;
          curHour = Math.floor(total / 60) % 24;
          curMin = total % 60;
        }
        return { legs, totalMinutes };
      };

      let sequential = await computeSequentialLegs(ordered);
      if (sequential.totalMinutes > 45 && ordered.length >= 3) {
        let bestOrder = ordered;
        let best = sequential;
        for (let i = 1; i < ordered.length - 1; i++) {
          const candidate = [...ordered];
          [candidate[i], candidate[i + 1]] = [candidate[i + 1], candidate[i]];
          const attempt = await computeSequentialLegs(candidate);
          if (attempt.totalMinutes < best.totalMinutes) {
            best = attempt;
            bestOrder = candidate;
          }
        }
        ordered = bestOrder;
        sequential = best;
      }

      const legsByDestination = new Map<number, (typeof sequential.legs)[number]>();
      sequential.legs.forEach((leg, idx) => legsByDestination.set(idx + 1, leg));
      const totalCommuteMinutes = sequential.totalMinutes;

      let curHour = hour24;
      let curMin = minute;
      const stops: ItineraryStop[] = [];

      for (let i = 0; i < ordered.length; i++) {
        const place = ordered[i];
        const leg = i > 0 ? legsByDestination.get(i) : undefined;
        if (leg) {
          const total = curHour * 60 + curMin + leg.estimatedMinutes;
          curHour = Math.floor(total / 60) % 24;
          curMin = total % 60;
        }

        const duration =
          place.categories.includes('cafe') || place.categories.includes('coffee')
            ? 50
            : place.categories.includes('park')
              ? 45
              : 75;
        const window = formatTimeWindow(curHour, curMin, duration);
        curHour = window.nextHour;
        curMin = window.nextMin;

        const role =
          i === 0
            ? place.categories.includes('cafe')
              ? 'Warmup Coffee'
              : 'Opening Stop'
            : i === ordered.length - 1
              ? 'Wind-down / Late Bite'
              : 'Main Meal / Core Stop';

        stops.push({
          order: i + 1,
          timeWindow: window.label,
          role,
          place,
          whyThisSpot: place.localTip || `${place.seating}; ${place.parking}`,
          legFromPrev: leg,
        });
      }

      const totalEstimatedNpr = ordered.reduce((sum, p) => sum + p.estimatedCostNpr, 0);
      const backups = await this.buildBackups(ordered, startNeighborhood);
      const fullRouteMapsUrl = buildMultiStopRouteUrl(
        ordered,
        prefs.transportMode === 'walk' ? 'walking' : 'driving',
      );

      const plan: OutingPlan = {
        id: `plan-${Date.now()}`,
        title: String(args.title || `${startNeighborhood} Local Route`),
        summary: `${ordered.length} stops sequenced around ${ordered[0]?.neighborhood ?? startNeighborhood} (~Rs. ${totalEstimatedNpr}/person, ${totalCommuteMinutes} min total transit).`,
        commandUsed: String(args.commandUsed || '/plan-outing'),
        neighborhood: ordered[0]?.neighborhood ?? startNeighborhood,
        totalEstimatedNpr,
        totalCommuteMinutes,
        stops,
        backupOptions: backups,
        fullRouteMapsUrl,
        createdAt: Date.now(),
      };

      this.lastPlan = plan;
      this.lastSpots = ordered;
      await this.store.savePlan(plan);

      result = {
        planId: plan.id,
        title: plan.title,
        totalNpr: plan.totalEstimatedNpr,
        commuteMin: plan.totalCommuteMinutes,
        mapsUrl: plan.fullRouteMapsUrl,
        stops: stops.map((s) => ({
          n: s.order,
          win: s.timeWindow,
          name: s.place.name,
          area: s.place.neighborhood,
          npr: s.place.estimatedCostNpr,
          legMin: s.legFromPrev?.estimatedMinutes ?? 0,
        })),
        backups: backups.map((b) => ({ cond: b.condition, name: b.name })),
      };
    } else if (name === 'check_route_order') {
      const rawIds = Array.isArray(args.placeIds) ? args.placeIds.map(String) : [];
      const resolved = await this.resolvePlaceIds(rawIds);
      const prefs = await this.store.getPreferences();
      const hour24 = typeof args.hour24 === 'number' ? args.hour24 : kathmanduNow().hour24;
      const optimized = optimizeStopSequence(resolved, prefs.homeNeighborhood);

      const commute = await planCommuteLegsAsync(this.store, optimized, {
        hour24,
        transportMode: prefs.transportMode,
      });
      const totalMinutes = commute.totalMinutes;
      const totalKm = commute.totalKm;
      const legs = commute.legs.map((leg) => ({
        from: leg.fromName,
        to: leg.toName,
        km: leg.distanceKm,
        min: leg.estimatedMinutes,
        note: leg.trafficNote,
        url: leg.mapsDirectionsUrl,
        provider: leg.provider,
      }));

      const fullRouteUrl = buildMultiStopRouteUrl(
        optimized,
        prefs.transportMode === 'walk' ? 'walking' : 'driving',
      );

      // Also populate lastPlan for visual preview in UI
      if (optimized.length >= 2) {
        const stops: ItineraryStop[] = optimized.map((place, idx) => ({
          order: idx + 1,
          timeWindow: `Leg ${idx + 1}`,
          role: idx === 0 ? 'Origin' : idx === optimized.length - 1 ? 'Destination' : 'Waypoint',
          place,
          whyThisSpot: place.parking,
          legFromPrev: idx > 0 ? commute.legs[idx - 1] : undefined,
        }));
        this.lastPlan = {
          id: `route-${Date.now()}`,
          title: `Route Check (${optimized.map((p) => p.neighborhood).join(' -> ')})`,
          summary: `${optimized.length} stops, ${totalKm.toFixed(1)} km total, ~${totalMinutes} min by ${prefs.transportMode}.`,
          commandUsed: '/check-route',
          neighborhood: optimized[0].neighborhood,
          totalEstimatedNpr: optimized.reduce((s, p) => s + p.estimatedCostNpr, 0),
          totalCommuteMinutes: totalMinutes,
          stops,
          backupOptions: [],
          fullRouteMapsUrl: fullRouteUrl,
          createdAt: Date.now(),
        };
      }

      result = {
        mode: prefs.transportMode,
        hour24,
        totalKm: Number(totalKm.toFixed(2)),
        totalMinutes,
        optimizedOrder: optimized.map((p) => ({ id: p.id, name: p.name, area: p.neighborhood })),
        legs,
        fullRouteUrl,
      };
    } else if (name === 'get_user_context') {
      const prefs = await this.store.getPreferences();
      const favs = await this.store.listFavorites();
      result = {
        home: prefs.homeNeighborhood,
        budgetNpr: prefs.defaultBudgetNpr,
        mode: prefs.transportMode,
        dietary: prefs.dietaryNotes,
        avoidPeak: prefs.avoidRushHourCorridors,
        vibes: prefs.preferredVibes,
        favorites: favs.slice(0, 5).map((f) => ({ id: f.placeId, name: f.place.name })),
      };
    } else {
      result = { error: `Unknown tool: ${name}` };
    }

    const durationMs = Math.max(1, Date.now() - t0);
    this.trace.push({
      id: `tr-${Date.now()}-${this.trace.length + 1}`,
      toolName: name,
      args,
      cacheDecision: decision,
      durationMs,
      compactResult: result,
      tokenEstimate: estimateTokens(result),
      timestamp: Date.now(),
    });

    return result;
  }

  private async resolvePlaceIds(ids: string[], fallbackArea?: string): Promise<PlaceRecord[]> {
    const out: PlaceRecord[] = [];
    for (const id of ids) {
      const fromPool = this.poolById.get(id) ?? (await this.store.getCachedPlace(id));
      if (fromPool) {
        out.push(fromPool);
      }
    }
    if (out.length === 0) {
      const fallback = await this.placesService.searchPlaces({
        query: 'cafe dinner',
        neighborhood: fallbackArea,
        limit: 3,
      });
      this.rememberPlaces(fallback.places);
      return fallback.places;
    }
    return out;
  }

  private async buildBackups(chosen: PlaceRecord[], area: string): Promise<BackupOption[]> {
    const chosenIds = new Set(chosen.map((c) => c.id));
    const inArea = (p: PlaceRecord) =>
      !area || p.neighborhood.toLowerCase() === area.toLowerCase();

    let candidates = Array.from(this.poolById.values())
      .filter((p) => !chosenIds.has(p.id))
      .sort((a, b) => Number(inArea(b)) - Number(inArea(a)));
    if (candidates.length < 2) {
      const pool = await this.placesService.searchPlaces({
        query: 'indoor garden cafe',
        neighborhood: area,
        limit: 8,
      });
      this.rememberPlaces(pool.places);
      candidates = pool.places
        .filter((p) => !chosenIds.has(p.id))
        .sort((a, b) => Number(inArea(b)) - Number(inArea(a)));
    }
    const indoor = candidates.find((p) => /indoor/i.test(p.seating));
    const outdoor = candidates.find((p) => /garden|courtyard|rooftop/i.test(p.seating));

    const backups: BackupOption[] = [];
    if (indoor) {
      backups.push({
        condition: 'Rain / chilly evening indoor backup',
        name: indoor.name,
        neighborhood: indoor.neighborhood,
        reason: `${indoor.seating} · ${indoor.openingHoursSummary}`,
        placeId: indoor.id,
      });
    }
    if (outdoor && outdoor.id !== indoor?.id) {
      backups.push({
        condition: 'Sunny / outdoor courtyard swap',
        name: outdoor.name,
        neighborhood: outdoor.neighborhood,
        reason: `${outdoor.seating} · ${outdoor.parking}`,
        placeId: outdoor.id,
      });
    }
    return backups;
  }
}
