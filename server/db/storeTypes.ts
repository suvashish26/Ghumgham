import type {
  ChatMessage,
  CustomSkill,
  FavoriteSpot,
  OutingPlan,
  PlaceRecord,
  SystemPromptsConfig,
  UserPreferences,
} from '../../shared/types.js';

export type MaybePromise<T> = T | Promise<T>;

export interface ApiKeysConfig {
  geminiApiKey: string;
  googleMapsApiKey: string;
  geminiModel: string;
}

export const DEFAULT_API_KEYS: ApiKeysConfig = {
  geminiApiKey: '',
  googleMapsApiKey: '',
  geminiModel: 'gemini-2.5-flash',
};

export interface GeocodeCacheEntry {
  queryKey: string;
  lat: number;
  lng: number;
  displayName: string;
  provider: string;
  fetchedAt: number;
}

export interface RouteCacheEntry {
  routeKey: string;
  mode: string;
  distanceMeters: number;
  durationSeconds: number;
  geometryJson: string;
  fetchedAt: number;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  homeNeighborhood: 'Jhamsikhel',
  defaultBudgetNpr: 1500,
  transportMode: 'scooter',
  dietaryNotes: 'Open to Thakali, Newari, and specialty coffee; prefer clear vegetarian options too',
  avoidRushHourCorridors: true,
  preferredVibes: ['chill', 'authentic-food', 'courtyard'],
};

export const DEFAULT_SKILLS: CustomSkill[] = [
  {
    id: 'skill-jhamsikhel-coffee',
    slug: 'jhamsikhel-coffee',
    name: 'Jhamsikhel Coffee & Dinner',
    description: 'Walkable coffee + quiet dinner loop around Jhamsikhel & Sanepa under Rs. 1500.',
    neighborhoods: ['Jhamsikhel', 'Sanepa'],
    vibe: 'chill',
    budgetNpr: 1500,
    categories: ['cafe', 'dinner'],
    constraints: ['open-now', 'under-budget'],
    promptTemplate:
      '/plan-outing in Jhamsikhel and Sanepa for an evening coffee and dinner hangout under Rs. 1500 per person, walkable or short scooter hop.',
    isBuiltin: true,
    updatedAt: 0,
  },
  {
    id: 'skill-patan-heritage-food',
    slug: 'patan-heritage-food',
    name: 'Patan Courtyard & Newari',
    description: 'Patan alley stroll, rooftop tea, and authentic Newari khaja.',
    neighborhoods: ['Patan'],
    vibe: 'cultural',
    budgetNpr: 1200,
    categories: ['newari', 'cafe', 'heritage'],
    constraints: ['open-now', 'courtyard'],
    promptTemplate:
      '/thakali-and-food in Patan focusing on authentic Newari khaja and a calm courtyard cafe with heritage views.',
    isBuiltin: true,
    updatedAt: 0,
  },
  {
    id: 'skill-family-garden-saturday',
    slug: 'family-garden-saturday',
    name: 'Saturday Family Garden',
    description: 'Car-friendly parking, garden seating, and relaxed afternoon pace.',
    neighborhoods: ['Lazimpat', 'Boudha', 'Sanepa'],
    vibe: 'family',
    budgetNpr: 2200,
    categories: ['family', 'garden', 'thakali', 'cafe'],
    constraints: ['parking', 'garden-seating'],
    promptTemplate:
      'Find a family-friendly Saturday afternoon spot with reliable car parking and spacious garden seating.',
    isBuiltin: true,
    updatedAt: 0,
  },
  {
    id: 'skill-boudha-sunset-thakali',
    slug: 'boudha-sunset-thakali',
    name: 'Boudha Stupa Evening',
    description: 'Kora walk at dusk, rooftop butter tea or espresso, and warm Thakali dinner.',
    neighborhoods: ['Boudha'],
    vibe: 'relaxed',
    budgetNpr: 1600,
    categories: ['cafe', 'thakali', 'rooftop'],
    constraints: ['open-now'],
    promptTemplate:
      '/plan-outing around Boudha for an evening chill after 5 PM with rooftop views and Thakali or Tibetan dinner.',
    isBuiltin: true,
    updatedAt: 0,
  },
];

export interface DataStore {
  getCachedPlace(id: string): MaybePromise<PlaceRecord | null>;
  getCachedPlacesByNeighborhood(neighborhood?: string): MaybePromise<PlaceRecord[]>;
  upsertPlace(place: PlaceRecord): MaybePromise<void>;
  upsertPlaces(places: PlaceRecord[]): MaybePromise<void>;
  getQueryCache(queryKey: string): MaybePromise<{ placeIds: string[]; fetchedAt: number } | null>;
  saveQueryCache(queryKey: string, placeIds: string[], fetchedAt?: number): MaybePromise<void>;
  getPlacesCacheCount(): MaybePromise<number>;
  clearPlacesCache(): MaybePromise<void>;

  getGeocodeCache(queryKey: string): MaybePromise<GeocodeCacheEntry | null>;
  saveGeocodeCache(entry: GeocodeCacheEntry): MaybePromise<void>;
  getRouteCache(routeKey: string): MaybePromise<RouteCacheEntry | null>;
  saveRouteCache(entry: RouteCacheEntry): MaybePromise<void>;

  listSkills(): MaybePromise<CustomSkill[]>;
  getSkillBySlug(slug: string): MaybePromise<CustomSkill | null>;
  upsertSkill(skill: CustomSkill): MaybePromise<CustomSkill>;
  deleteSkill(id: string): MaybePromise<boolean>;

  getPreferences(): MaybePromise<UserPreferences>;
  savePreferences(prefs: UserPreferences): MaybePromise<UserPreferences>;

  getSystemPrompts(): MaybePromise<SystemPromptsConfig>;
  saveSystemPrompts(prompts: SystemPromptsConfig): MaybePromise<SystemPromptsConfig>;

  listFavorites(): MaybePromise<FavoriteSpot[]>;
  addFavorite(place: PlaceRecord, note?: string): MaybePromise<FavoriteSpot>;
  removeFavorite(placeId: string): MaybePromise<boolean>;

  savePlan(plan: OutingPlan): MaybePromise<void>;
  listPlans(limit?: number): MaybePromise<OutingPlan[]>;
  saveChatMessage(msg: ChatMessage): MaybePromise<void>;
  listChatMessages(limit?: number): MaybePromise<ChatMessage[]>;
  clearChatHistory(): MaybePromise<void>;
}
