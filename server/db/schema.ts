import type { DatabaseSync } from 'node:sqlite';

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS places_cache (
      id TEXT PRIMARY KEY,
      neighborhood TEXT NOT NULL,
      data_json TEXT NOT NULL,
      hours_fetched_at INTEGER NOT NULL,
      metadata_fetched_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_places_neighborhood
      ON places_cache (neighborhood);

    CREATE TABLE IF NOT EXISTS query_cache (
      query_key TEXT PRIMARY KEY,
      place_ids_json TEXT NOT NULL,
      fetched_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS custom_skills (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      data_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS preferences (
      key TEXT PRIMARY KEY,
      data_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS favorites (
      place_id TEXT PRIMARY KEY,
      data_json TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      saved_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_prompts (
      key TEXT PRIMARY KEY,
      data_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plan_history (
      id TEXT PRIMARY KEY,
      data_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      data_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS geocode_cache (
      query_key TEXT PRIMARY KEY,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      display_name TEXT NOT NULL,
      provider TEXT NOT NULL,
      fetched_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS route_cache (
      route_key TEXT PRIMARY KEY,
      mode TEXT NOT NULL,
      distance_meters REAL NOT NULL,
      duration_seconds REAL NOT NULL,
      geometry_json TEXT NOT NULL,
      fetched_at INTEGER NOT NULL
    );
  `);
}
