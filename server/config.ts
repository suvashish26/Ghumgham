import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

export interface RuntimeConfig {
  geminiApiKey: string;
  googleMapsApiKey: string;
  geminiModel: string;
  nominatimUserAgent: string;
  osrmBaseUrl: string;
  port: number;
  dataDir: string;
}

const DATA_DIR = process.env.GHUMGHAM_DATA_DIR || path.resolve(process.cwd(), 'data');
const RUNTIME_CONFIG_PATH = path.join(DATA_DIR, 'runtime-config.json');

interface PersistedKeys {
  geminiApiKey?: string;
  googleMapsApiKey?: string;
  geminiModel?: string;
}

function readPersistedKeys(): PersistedKeys {
  try {
    if (fs.existsSync(RUNTIME_CONFIG_PATH)) {
      const raw = fs.readFileSync(RUNTIME_CONFIG_PATH, 'utf8');
      return JSON.parse(raw) as PersistedKeys;
    }
  } catch {
    // Ignore malformed local runtime config and fall back to env
  }
  return {};
}

export function getConfig(): RuntimeConfig {
  const persisted = readPersistedKeys();
  return {
    geminiApiKey: persisted.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '',
    googleMapsApiKey: persisted.googleMapsApiKey ?? process.env.GOOGLE_MAPS_API_KEY ?? '',
    geminiModel: persisted.geminiModel || process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    nominatimUserAgent: process.env.NOMINATIM_USER_AGENT || '',
    osrmBaseUrl: process.env.OSRM_BASE_URL || 'https://routing.openstreetmap.de',
    port: Number(process.env.PORT || 3001),
    dataDir: DATA_DIR,
  };
}

export function updateRuntimeKeys(updates: {
  geminiApiKey?: string;
  googleMapsApiKey?: string;
  geminiModel?: string;
}): RuntimeConfig {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const current = readPersistedKeys();
  const next: PersistedKeys = {
    ...current,
    ...(updates.geminiApiKey !== undefined ? { geminiApiKey: updates.geminiApiKey.trim() } : {}),
    ...(updates.googleMapsApiKey !== undefined ? { googleMapsApiKey: updates.googleMapsApiKey.trim() } : {}),
    ...(updates.geminiModel !== undefined ? { geminiModel: updates.geminiModel.trim() || 'gemini-2.5-flash' } : {}),
  };
  fs.writeFileSync(RUNTIME_CONFIG_PATH, JSON.stringify(next, null, 2), 'utf8');
  return getConfig();
}
