import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  ChatMessage,
  CustomSkill,
  FavoriteSpot,
  OutingPlan,
  PlaceRecord,
  SystemPromptsConfig,
  UserPreferences,
} from '../../shared/types.js';
import { DEFAULT_SYSTEM_PROMPTS } from '../ai/systemPrompts.js';
import { initializeSchema } from './schema.js';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_SKILLS,
  type DataStore,
  type GeocodeCacheEntry,
  type RouteCacheEntry,
} from './storeTypes.js';

export class GhumGhamStore implements DataStore {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    initializeSchema(this.db);
    this.seedDefaults();
  }

  private seedDefaults(): void {
    const prefCount = this.db
      .prepare('SELECT COUNT(*) as c FROM preferences')
      .get() as { c: number };
    if (prefCount.c === 0) {
      this.savePreferences(DEFAULT_PREFERENCES);
    }

    const promptCount = this.db
      .prepare('SELECT COUNT(*) as c FROM system_prompts')
      .get() as { c: number };
    if (promptCount.c === 0) {
      this.saveSystemPrompts({ ...DEFAULT_SYSTEM_PROMPTS, updatedAt: Date.now() });
    }

    const skillCount = this.db
      .prepare('SELECT COUNT(*) as c FROM custom_skills')
      .get() as { c: number };
    if (skillCount.c === 0) {
      for (const skill of DEFAULT_SKILLS) {
        this.upsertSkill(skill);
      }
    }
  }

  // --- Places Cache ---
  getCachedPlace(id: string): PlaceRecord | null {
    const row = this.db
      .prepare('SELECT data_json FROM places_cache WHERE id = ?')
      .get(id) as { data_json: string } | undefined;
    return row ? (JSON.parse(row.data_json) as PlaceRecord) : null;
  }

  getCachedPlacesByNeighborhood(neighborhood?: string): PlaceRecord[] {
    const rows = neighborhood
      ? (this.db
          .prepare('SELECT data_json FROM places_cache WHERE lower(neighborhood) = lower(?)')
          .all(neighborhood) as Array<{ data_json: string }>)
      : (this.db.prepare('SELECT data_json FROM places_cache').all() as Array<{
          data_json: string;
        }>);
    return rows.map((r) => JSON.parse(r.data_json) as PlaceRecord);
  }

  upsertPlace(place: PlaceRecord): void {
    this.db
      .prepare(
        `INSERT INTO places_cache (id, neighborhood, data_json, hours_fetched_at, metadata_fetched_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           neighborhood = excluded.neighborhood,
           data_json = excluded.data_json,
           hours_fetched_at = excluded.hours_fetched_at,
           metadata_fetched_at = excluded.metadata_fetched_at`,
      )
      .run(
        place.id,
        place.neighborhood,
        JSON.stringify(place),
        place.hoursFetchedAt,
        place.metadataFetchedAt,
      );
  }

  upsertPlaces(places: PlaceRecord[]): void {
    this.db.exec('BEGIN');
    try {
      for (const p of places) {
        this.upsertPlace(p);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getQueryCache(queryKey: string): { placeIds: string[]; fetchedAt: number } | null {
    const row = this.db
      .prepare('SELECT place_ids_json, fetched_at FROM query_cache WHERE query_key = ?')
      .get(queryKey) as { place_ids_json: string; fetched_at: number } | undefined;
    if (!row) return null;
    return {
      placeIds: JSON.parse(row.place_ids_json) as string[],
      fetchedAt: row.fetched_at,
    };
  }

  saveQueryCache(queryKey: string, placeIds: string[], fetchedAt: number = Date.now()): void {
    this.db
      .prepare(
        `INSERT INTO query_cache (query_key, place_ids_json, fetched_at)
         VALUES (?, ?, ?)
         ON CONFLICT(query_key) DO UPDATE SET
           place_ids_json = excluded.place_ids_json,
           fetched_at = excluded.fetched_at`,
      )
      .run(queryKey, JSON.stringify(placeIds), fetchedAt);
  }

  getPlacesCacheCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) as c FROM places_cache').get() as {
      c: number;
    };
    return row.c;
  }

  clearPlacesCache(): void {
    this.db.exec('DELETE FROM places_cache; DELETE FROM query_cache;');
  }

  // --- Geocode & Route Cache ---
  getGeocodeCache(queryKey: string): GeocodeCacheEntry | null {
    const row = this.db
      .prepare(
        'SELECT query_key, lat, lng, display_name, provider, fetched_at FROM geocode_cache WHERE query_key = ?',
      )
      .get(queryKey) as
      | {
          query_key: string;
          lat: number;
          lng: number;
          display_name: string;
          provider: string;
          fetched_at: number;
        }
      | undefined;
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

  saveGeocodeCache(entry: GeocodeCacheEntry): void {
    this.db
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
      .run(
        entry.queryKey,
        entry.lat,
        entry.lng,
        entry.displayName,
        entry.provider,
        entry.fetchedAt,
      );
  }

  getRouteCache(routeKey: string): RouteCacheEntry | null {
    const row = this.db
      .prepare(
        'SELECT route_key, mode, distance_meters, duration_seconds, geometry_json, fetched_at FROM route_cache WHERE route_key = ?',
      )
      .get(routeKey) as
      | {
          route_key: string;
          mode: string;
          distance_meters: number;
          duration_seconds: number;
          geometry_json: string;
          fetched_at: number;
        }
      | undefined;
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

  saveRouteCache(entry: RouteCacheEntry): void {
    this.db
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
      .run(
        entry.routeKey,
        entry.mode,
        entry.distanceMeters,
        entry.durationSeconds,
        entry.geometryJson,
        entry.fetchedAt,
      );
  }

  // --- Custom Skills ---
  listSkills(): CustomSkill[] {
    const rows = this.db
      .prepare('SELECT data_json FROM custom_skills ORDER BY updated_at DESC')
      .all() as Array<{ data_json: string }>;
    return rows.map((r) => JSON.parse(r.data_json) as CustomSkill);
  }

  getSkillBySlug(slug: string): CustomSkill | null {
    const clean = slug.replace(/^\//, '').trim().toLowerCase();
    const row = this.db
      .prepare('SELECT data_json FROM custom_skills WHERE lower(slug) = ?')
      .get(clean) as { data_json: string } | undefined;
    return row ? (JSON.parse(row.data_json) as CustomSkill) : null;
  }

  upsertSkill(skill: CustomSkill): CustomSkill {
    const normalized: CustomSkill = {
      ...skill,
      slug: skill.slug.replace(/^\//, '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
      updatedAt: Date.now(),
    };
    this.db
      .prepare(
        `INSERT INTO custom_skills (id, slug, data_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           slug = excluded.slug,
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
      )
      .run(normalized.id, normalized.slug, JSON.stringify(normalized), normalized.updatedAt);
    return normalized;
  }

  deleteSkill(id: string): boolean {
    const res = this.db.prepare('DELETE FROM custom_skills WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  // --- Preferences ---
  getPreferences(): UserPreferences {
    const row = this.db
      .prepare('SELECT data_json FROM preferences WHERE key = ?')
      .get('user_prefs') as { data_json: string } | undefined;
    return row ? (JSON.parse(row.data_json) as UserPreferences) : DEFAULT_PREFERENCES;
  }

  savePreferences(prefs: UserPreferences): UserPreferences {
    this.db
      .prepare(
        `INSERT INTO preferences (key, data_json, updated_at)
         VALUES ('user_prefs', ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
      )
      .run(JSON.stringify(prefs), Date.now());
    return prefs;
  }

  // --- System Prompts ---
  getSystemPrompts(): SystemPromptsConfig {
    const row = this.db
      .prepare('SELECT data_json FROM system_prompts WHERE key = ?')
      .get('prompts') as { data_json: string } | undefined;
    return row
      ? (JSON.parse(row.data_json) as SystemPromptsConfig)
      : { ...DEFAULT_SYSTEM_PROMPTS, updatedAt: Date.now() };
  }

  saveSystemPrompts(prompts: SystemPromptsConfig): SystemPromptsConfig {
    const next: SystemPromptsConfig = { ...prompts, updatedAt: Date.now() };
    this.db
      .prepare(
        `INSERT INTO system_prompts (key, data_json, updated_at)
         VALUES ('prompts', ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
      )
      .run(JSON.stringify(next), next.updatedAt);
    return next;
  }

  // --- Favorites ---
  listFavorites(): FavoriteSpot[] {
    const rows = this.db
      .prepare('SELECT data_json, note, saved_at FROM favorites ORDER BY saved_at DESC')
      .all() as Array<{ data_json: string; note: string; saved_at: number }>;
    return rows.map((r) => {
      const place = JSON.parse(r.data_json) as PlaceRecord;
      return {
        placeId: place.id,
        place,
        note: r.note,
        savedAt: r.saved_at,
      };
    });
  }

  addFavorite(place: PlaceRecord, note: string = ''): FavoriteSpot {
    const savedAt = Date.now();
    this.db
      .prepare(
        `INSERT INTO favorites (place_id, data_json, note, saved_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(place_id) DO UPDATE SET
           data_json = excluded.data_json,
           note = excluded.note,
           saved_at = excluded.saved_at`,
      )
      .run(place.id, JSON.stringify(place), note, savedAt);
    return { placeId: place.id, place, note, savedAt };
  }

  removeFavorite(placeId: string): boolean {
    const res = this.db.prepare('DELETE FROM favorites WHERE place_id = ?').run(placeId);
    return Number(res.changes) > 0;
  }

  // --- Plan & Chat History ---
  savePlan(plan: OutingPlan): void {
    this.db
      .prepare(
        `INSERT INTO plan_history (id, data_json, created_at)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           data_json = excluded.data_json,
           created_at = excluded.created_at`,
      )
      .run(plan.id, JSON.stringify(plan), plan.createdAt);
  }

  listPlans(limit: number = 25): OutingPlan[] {
    const rows = this.db
      .prepare('SELECT data_json FROM plan_history ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Array<{ data_json: string }>;
    return rows.map((r) => JSON.parse(r.data_json) as OutingPlan);
  }

  saveChatMessage(msg: ChatMessage): void {
    this.db
      .prepare(
        `INSERT INTO chat_messages (id, data_json, created_at)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           data_json = excluded.data_json`,
      )
      .run(msg.id, JSON.stringify(msg), msg.createdAt);
  }

  listChatMessages(limit: number = 40): ChatMessage[] {
    const rows = this.db
      .prepare('SELECT data_json FROM chat_messages ORDER BY created_at ASC LIMIT ?')
      .all(limit) as Array<{ data_json: string }>;
    return rows.map((r) => JSON.parse(r.data_json) as ChatMessage);
  }

  clearChatHistory(): void {
    this.db.exec('DELETE FROM chat_messages;');
  }

  close(): void {
    this.db.close();
  }
}
