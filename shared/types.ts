export type PriceLevel =
  | 'PRICE_LEVEL_FREE'
  | 'PRICE_LEVEL_INEXPENSIVE'
  | 'PRICE_LEVEL_MODERATE'
  | 'PRICE_LEVEL_EXPENSIVE'
  | 'PRICE_LEVEL_VERY_EXPENSIVE'
  | 'UNKNOWN';

export type CacheDecision =
  | 'HIT'
  | 'REFRESH_HOURS'
  | 'LIVE_FETCH'
  | 'GROUNDED'
  | 'LOCAL_SEED'
  | 'COMPUTED';

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface GroundingInfo {
  sources: GroundingSource[];
  searchQueries: string[];
  renderedContent?: string;
}

export interface PlaceRecord {
  id: string;
  name: string;
  neighborhood: string;
  address: string;
  lat: number;
  lng: number;
  rating: number | null;
  userRatingCount: number | null;
  priceLevel: PriceLevel;
  estimatedCostNpr: number;
  openNow: boolean | null;
  openingHoursSummary: string;
  weekdayDescriptions: string[];
  categories: string[];
  mustOrder: string[];
  parking: string;
  seating: string;
  localTip: string;
  googleMapsUri: string;
  source: 'google_live' | 'gemini_grounded' | 'sqlite_cache' | 'local_seed';
  hoursFetchedAt: number;
  metadataFetchedAt: number;
  cacheStatus?: CacheDecision;
  geocodeProvider?: 'nominatim' | 'seed' | 'centroid' | 'places';
  groundingSourceUrl?: string;
}

export interface RouteLeg {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  distanceKm: number;
  estimatedMinutes: number;
  trafficNote: string;
  mapsDirectionsUrl: string;
  provider?: 'osrm' | 'haversine';
  trafficMultiplier?: number;
  geometry?: Array<[number, number]>;
}

export interface ItineraryStop {
  order: number;
  timeWindow: string;
  role: string;
  place: PlaceRecord;
  whyThisSpot: string;
  legFromPrev?: RouteLeg;
}

export interface BackupOption {
  condition: string;
  name: string;
  neighborhood: string;
  reason: string;
  placeId?: string;
}

export interface OutingPlan {
  id: string;
  title: string;
  summary: string;
  commandUsed: string;
  neighborhood: string;
  totalEstimatedNpr: number;
  totalCommuteMinutes: number;
  stops: ItineraryStop[];
  backupOptions: BackupOption[];
  fullRouteMapsUrl: string;
  createdAt: number;
}

export interface ToolTraceEntry {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  cacheDecision: CacheDecision;
  durationMs: number;
  compactResult: unknown;
  tokenEstimate: number;
  timestamp: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  command?: string;
  plan?: OutingPlan;
  spots?: PlaceRecord[];
  trace?: ToolTraceEntry[];
  mode?: 'gemini_live' | 'local_planner';
  grounding?: GroundingInfo;
  createdAt: number;
}

export interface CustomSkill {
  id: string;
  slug: string;
  name: string;
  description: string;
  neighborhoods: string[];
  vibe: string;
  budgetNpr: number | null;
  categories: string[];
  constraints: string[];
  promptTemplate: string;
  isBuiltin?: boolean;
  updatedAt: number;
}

export interface UserPreferences {
  homeNeighborhood: string;
  defaultBudgetNpr: number;
  transportMode: 'scooter' | 'car' | 'ride_share' | 'walk';
  dietaryNotes: string;
  avoidRushHourCorridors: boolean;
  preferredVibes: string[];
}

export interface SystemPromptsConfig {
  mainGuidePrompt: string;
  routePlannerPrompt: string;
  foodDiscoveryPrompt: string;
  updatedAt: number;
}

export interface FavoriteSpot {
  placeId: string;
  place: PlaceRecord;
  note: string;
  savedAt: number;
}

export type LiveMode = 'places' | 'grounding' | 'local';

export interface AppConfigStatus {
  hasGeminiKey: boolean;
  hasGoogleMapsKey: boolean;
  geminiModel: string;
  placesCacheCount: number;
  hoursTtlHours: number;
  metadataTtlDays: number;
  liveMode: LiveMode;
}

export interface ChatApiRequest {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  activeNeighborhood?: string;
  activeBudgetNpr?: number;
  activeTimeContext?: string;
}

export interface ChatApiResponse {
  reply: string;
  command: string;
  mode: 'gemini_live' | 'local_planner';
  plan?: OutingPlan;
  spots?: PlaceRecord[];
  trace: ToolTraceEntry[];
  grounding?: GroundingInfo;
}
