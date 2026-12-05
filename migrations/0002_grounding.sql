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
