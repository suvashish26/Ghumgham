import type { D1Database } from '@cloudflare/workers-types';
import type {
  ChatMessage,
  CustomSkill,
  FavoriteSpot,
  OutingPlan,
  PlaceRecord,
  SystemPromptsConfig,
  UserPreferences,
} from '../shared/types.js';
import { DEFAULT_SYSTEM_PROMPTS } from '../server/ai/systemPrompts.js';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_SKILLS,
  type ApiKeysConfig,
  type DataStore,
  type GeocodeCacheEntry,
  type RouteCacheEntry,
} from '../server/db/storeTypes.js';

export class D1GhumGhamStore implements DataStore {
  private seeded = false;

  constructor(private db: D1Database) {}

  async ensureSeeded(): Promise<void> {
    if (this.seeded) return;

    const prefRow = await this.db
      .prepare('SELECT COUNT(*) as c FROM preferences')
      .first<{ c: number }>();
    if ((prefRow?.c ?? 0) === 0) {
      await this.savePreferences(DEFAULT_PREFERENCES);
    }

    const promptRow = await this.db
      .prepare('SELECT COUNT(*) as c FROM system_prompts')
      .first<{ c: number }>();
    if ((promptRow?.c ?? 0) === 0) {
      await this.saveSystemPrompts({ ...DEFAULT_SYSTEM_PROMPTS, updatedAt: Date.now() });
    }

    const skillRow = await this.db
      .prepare('SELECT COUNT(*) as c FROM custom_skills')
      .first<{ c: number }>();
    if ((skillRow?.c ?? 0) === 0) {
      for (const skill of DEFAULT_SKILLS) {
        await this.upsertSkill(skill);
      }
    }

    this.seeded = true;
  }

  // --- Places Cache ---
  async getCachedPlace(id: string): Promise<PlaceRecord | null> {
    const row = await this.db
      .prepare('SELECT data_json FROM places_cache WHERE id = ?')
      .bind(id)
      .first<{ data_json: string }>();
    return row ? (JSON.parse(row.data_json) as PlaceRecord) : null;
  }

  async getCachedPlacesByNeighborhood(neighborhood?: string): Promise<PlaceRecord[]> {
    const res = neighborhood
      ? await this.db
          .prepare('SELECT data_json FROM places_cache WHERE lower(neighborhood) = lower(?)')
          .bind(neighborhood)
          .all<{ data_json: string }>()
      : await this.db
          .prepare('SELECT data_json FROM places_cache')
          .all<{ data_json: string }>();
    return (res.results ?? []).map((r) => JSON.parse(r.data_json) as PlaceRecord);
  }

  async upsertPlace(place: PlaceRecord): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO places_cache (id, neighborhood, data_json, hours_fetched_at, metadata_fetched_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           neighborhood = excluded.neighborhood,
           data_json = excluded.data_json,
           hours_fetched_at = excluded.hours_fetched_at,
           metadata_fetched_at = excluded.metadata_fetched_at`,
      )
      .bind(
        place.id,
        place.neighborhood,
        JSON.stringify(place),
        place.hoursFetchedAt,
        place.metadataFetchedAt,
      )
      .run();
  }

  async upsertPlaces(places: PlaceRecord[]): Promise<void> {
    if (places.length === 0) return;
    const stmt = this.db.prepare(
      `INSERT INTO places_cache (id, neighborhood, data_json, hours_fetched_at, metadata_fetched_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         neighborhood = excluded.neighborhood,
         data_json = excluded.data_json,
         hours_fetched_at = excluded.hours_fetched_at,
         metadata_fetched_at = excluded.metadata_fetched_at`,
    );
    await this.db.batch(
      places.map((p) =>
        stmt.bind(p.id, p.neighborhood, JSON.stringify(p), p.hoursFetchedAt, p.metadataFetchedAt),
      ),
    );
  }

  async getQueryCache(
    queryKey: string,
  ): Promise<{ placeIds: string[]; fetchedAt: number } | null> {
    const row = await this.db
      .prepare('SELECT place_ids_json, fetched_at FROM query_cache WHERE query_key = ?')
      .bind(queryKey)
      .first<{ place_ids_json: string; fetched_at: number }>();
    if (!row) return null;
    return {
      placeIds: JSON.parse(row.place_ids_json) as string[],
      fetchedAt: row.fetched_at,
    };
  }

  async saveQueryCache(
    queryKey: string,
    placeIds: string[],
    fetchedAt: number = Date.now(),
  ): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO query_cache (query_key, place_ids_json, fetched_at)
         VALUES (?, ?, ?)
         ON CONFLICT(query_key) DO UPDATE SET
           place_ids_json = excluded.place_ids_json,
           fetched_at = excluded.fetched_at`,
      )
      .bind(queryKey, JSON.stringify(placeIds), fetchedAt)
      .run();
  }

  async getPlacesCacheCount(): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) as c FROM places_cache')
      .first<{ c: number }>();
    return row?.c ?? 0;
  }

  async clearPlacesCache(): Promise<void> {
    await this.db.batch([
      this.db.prepare('DELETE FROM places_cache'),
      this.db.prepare('DELETE FROM query_cache'),
    ]);
  }

  // --- Geocode & Route Cache ---
  async getGeocodeCache(queryKey: string): Promise<GeocodeCacheEntry | null> {
    const row = await this.db
      .prepare(
        'SELECT query_key, lat, lng, display_name, provider, fetched_at FROM geocode_cache WHERE query_key = ?',
      )
      .bind(queryKey)
      .first<{
        query_key: string;
        lat: number;
        lng: number;
        display_name: string;
        provider: string;
        fetched_at: number;
      }>();
    if (!row) return null;
    return {
      queryKey: row.query_key,
      lat: row.lat,
      lng: row.lng,
      displayName: row.display_name,
      provider: row.provider,
      fetchedAt: row.fetched_at,
    };
  }

  async saveGeocodeCache(entry: GeocodeCacheEntry): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO geocode_cache (query_key, lat, lng, display_name, provider, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(query_key) DO UPDATE SET
           lat = excluded.lat,
           lng = excluded.lng,
           display_name = excluded.display_name,
           provider = excluded.provider,
           fetched_at = excluded.fetched_at`,
      )
      .bind(
        entry.queryKey,
        entry.lat,
        entry.lng,
        entry.displayName,
        entry.provider,
        entry.fetchedAt,
      )
      .run();
  }

  async getRouteCache(routeKey: string): Promise<RouteCacheEntry | null> {
    const row = await this.db
      .prepare(
        'SELECT route_key, mode, distance_meters, duration_seconds, geometry_json, fetched_at FROM route_cache WHERE route_key = ?',
      )
      .bind(routeKey)
      .first<{
        route_key: string;
        mode: string;
        distance_meters: number;
        duration_seconds: number;
        geometry_json: string;
        fetched_at: number;
      }>();
    if (!row) return null;
    return {
      routeKey: row.route_key,
      mode: row.mode,
      distanceMeters: row.distance_meters,
      durationSeconds: row.duration_seconds,
      geometryJson: row.geometry_json,
      fetchedAt: row.fetched_at,
    };
  }

  async saveRouteCache(entry: RouteCacheEntry): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO route_cache (route_key, mode, distance_meters, duration_seconds, geometry_json, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(route_key) DO UPDATE SET
           mode = excluded.mode,
           distance_meters = excluded.distance_meters,
           duration_seconds = excluded.duration_seconds,
           geometry_json = excluded.geometry_json,
           fetched_at = excluded.fetched_at`,
      )
      .bind(
        entry.routeKey,
        entry.mode,
        entry.distanceMeters,
        entry.durationSeconds,
        entry.geometryJson,
        entry.fetchedAt,
      )
      .run();
  }

  // --- Custom Skills ---
  async listSkills(): Promise<CustomSkill[]> {
    const res = await this.db
      .prepare('SELECT data_json FROM custom_skills ORDER BY updated_at DESC')
      .all<{ data_json: string }>();
    return (res.results ?? []).map((r) => JSON.parse(r.data_json) as CustomSkill);
  }

  async getSkillBySlug(slug: string): Promise<CustomSkill | null> {
    const clean = slug.replace(/^\//, '').trim().toLowerCase();
    const row = await this.db
      .prepare('SELECT data_json FROM custom_skills WHERE lower(slug) = ?')
      .bind(clean)
      .first<{ data_json: string }>();
    return row ? (JSON.parse(row.data_json) as CustomSkill) : null;
  }

  async upsertSkill(skill: CustomSkill): Promise<CustomSkill> {
    const normalized: CustomSkill = {
      ...skill,
      slug: skill.slug.replace(/^\//, '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
      updatedAt: Date.now(),
    };
    await this.db
      .prepare(
        `INSERT INTO custom_skills (id, slug, data_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           slug = excluded.slug,
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
      )
      .bind(normalized.id, normalized.slug, JSON.stringify(normalized), normalized.updatedAt)
      .run();
    return normalized;
  }

  async deleteSkill(id: string): Promise<boolean> {
    const res = await this.db.prepare('DELETE FROM custom_skills WHERE id = ?').bind(id).run();
    return (res.meta?.changes ?? 0) > 0;
  }

  // --- Preferences ---
  async getPreferences(): Promise<UserPreferences> {
    const row = await this.db
      .prepare('SELECT data_json FROM preferences WHERE key = ?')
      .bind('user_prefs')
      .first<{ data_json: string }>();
    return row ? (JSON.parse(row.data_json) as UserPreferences) : DEFAULT_PREFERENCES;
  }

  async savePreferences(prefs: UserPreferences): Promise<UserPreferences> {
    await this.db
      .prepare(
        `INSERT INTO preferences (key, data_json, updated_at)
         VALUES ('user_prefs', ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
      )
      .bind(JSON.stringify(prefs), Date.now())
      .run();
    return prefs;
  }

  // --- System Prompts ---
  async getSystemPrompts(): Promise<SystemPromptsConfig> {
    const row = await this.db
      .prepare('SELECT data_json FROM system_prompts WHERE key = ?')
      .bind('prompts')
      .first<{ data_json: string }>();
    return row
      ? (JSON.parse(row.data_json) as SystemPromptsConfig)
      : { ...DEFAULT_SYSTEM_PROMPTS, updatedAt: Date.now() };
  }

  async saveSystemPrompts(prompts: SystemPromptsConfig): Promise<SystemPromptsConfig> {
    const next: SystemPromptsConfig = { ...prompts, updatedAt: Date.now() };
    await this.db
      .prepare(
        `INSERT INTO system_prompts (key, data_json, updated_at)
         VALUES ('prompts', ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
      )
      .bind(JSON.stringify(next), next.updatedAt)
      .run();
    return next;
  }

  // --- Favorites ---
  async listFavorites(): Promise<FavoriteSpot[]> {
    const res = await this.db
      .prepare('SELECT data_json, note, saved_at FROM favorites ORDER BY saved_at DESC')
      .all<{ data_json: string; note: string; saved_at: number }>();
    return (res.results ?? []).map((r) => {
      const place = JSON.parse(r.data_json) as PlaceRecord;
      return {
        placeId: place.id,
        place,
        note: r.note,
        savedAt: r.saved_at,
      };
    });
  }

  async addFavorite(place: PlaceRecord, note: string = ''): Promise<FavoriteSpot> {
    const savedAt = Date.now();
    await this.db
      .prepare(
        `INSERT INTO favorites (place_id, data_json, note, saved_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(place_id) DO UPDATE SET
           data_json = excluded.data_json,
           note = excluded.note,
           saved_at = excluded.saved_at`,
      )
      .bind(place.id, JSON.stringify(place), note, savedAt)
      .run();
    return { placeId: place.id, place, note, savedAt };
  }

  async removeFavorite(placeId: string): Promise<boolean> {
    const res = await this.db
      .prepare('DELETE FROM favorites WHERE place_id = ?')
      .bind(placeId)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }

  // --- Plan & Chat History ---
  async savePlan(plan: OutingPlan): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO plan_history (id, data_json, created_at)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           data_json = excluded.data_json,
           created_at = excluded.created_at`,
      )
      .bind(plan.id, JSON.stringify(plan), plan.createdAt)
      .run();
  }

  async listPlans(limit: number = 25): Promise<OutingPlan[]> {
    const res = await this.db
      .prepare('SELECT data_json FROM plan_history ORDER BY created_at DESC LIMIT ?')
      .bind(limit)
      .all<{ data_json: string }>();
    return (res.results ?? []).map((r) => JSON.parse(r.data_json) as OutingPlan);
  }

  async saveChatMessage(msg: ChatMessage): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO chat_messages (id, data_json, created_at)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           data_json = excluded.data_json`,
      )
      .bind(msg.id, JSON.stringify(msg), msg.createdAt)
      .run();
  }

  async listChatMessages(limit: number = 40): Promise<ChatMessage[]> {
    const res = await this.db
      .prepare('SELECT data_json FROM chat_messages ORDER BY created_at ASC LIMIT ?')
      .bind(limit)
      .all<{ data_json: string }>();
    return (res.results ?? []).map((r) => JSON.parse(r.data_json) as ChatMessage);
  }

  async clearChatHistory(): Promise<void> {
    await this.db.prepare('DELETE FROM chat_messages').run();
  }

  // --- Runtime Keys stored in D1 (optional override via UI) ---
  async getStoredKeys(): Promise<Partial<ApiKeysConfig>> {
    try {
      const row = await this.db
        .prepare('SELECT data_json FROM runtime_keys WHERE key = ?')
        .bind('api_keys')
        .first<{ data_json: string }>();
      return row ? (JSON.parse(row.data_json) as Partial<ApiKeysConfig>) : {};
    } catch {
      return {};
    }
  }

  async saveStoredKeys(updates: Partial<ApiKeysConfig>): Promise<void> {
    const current = await this.getStoredKeys();
    const next: Partial<ApiKeysConfig> = {
      ...current,
      ...(updates.geminiApiKey !== undefined ? { geminiApiKey: updates.geminiApiKey.trim() } : {}),
      ...(updates.googleMapsApiKey !== undefined
        ? { googleMapsApiKey: updates.googleMapsApiKey.trim() }
        : {}),
      ...(updates.geminiModel !== undefined
        ? { geminiModel: updates.geminiModel.trim() || 'gemini-2.5-flash' }
        : {}),
    };
    await this.db
      .prepare(
        `INSERT INTO runtime_keys (key, data_json, updated_at)
         VALUES ('api_keys', ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
      )
      .bind(JSON.stringify(next), Date.now())
      .run();
  }
}
