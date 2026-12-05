import type {
  AppConfigStatus,
  ChatApiRequest,
  ChatApiResponse,
  ChatMessage,
  CustomSkill,
  FavoriteSpot,
  OutingPlan,
  PlaceRecord,
  SystemPromptsConfig,
  UserPreferences,
} from '../../shared/types.js';

export interface NeighborhoodItem {
  name: string;
  lat: number;
  lng: number;
  trafficCharacter: string;
}

export interface BootstrapPayload {
  config: AppConfigStatus;
  preferences: UserPreferences;
  skills: CustomSkill[];
  favorites: FavoriteSpot[];
  systemPrompts: SystemPromptsConfig;
  chatHistory: ChatMessage[];
  planHistory: OutingPlan[];
  neighborhoods: NeighborhoodItem[];
}

const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '');

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export const apiClient = {
  bootstrap: () => requestJson<BootstrapPayload>('/api/bootstrap'),

  sendChat: (payload: ChatApiRequest) =>
    requestJson<ChatApiResponse & { config: AppConfigStatus }>('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  clearChat: () => requestJson<{ ok: boolean }>('/api/chat', { method: 'DELETE' }),

  clearCache: () =>
    requestJson<{ ok: boolean; config: AppConfigStatus }>('/api/cache/clear', {
      method: 'POST',
    }),

  createSkill: (skill: Omit<CustomSkill, 'id' | 'updatedAt'>) =>
    requestJson<{ skill: CustomSkill; skills: CustomSkill[] }>('/api/skills', {
      method: 'POST',
      body: JSON.stringify(skill),
    }),

  updateSkill: (id: string, skill: Partial<CustomSkill>) =>
    requestJson<{ skill: CustomSkill; skills: CustomSkill[] }>(`/api/skills/${id}`, {
      method: 'PUT',
      body: JSON.stringify(skill),
    }),

  deleteSkill: (id: string) =>
    requestJson<{ ok: boolean; skills: CustomSkill[] }>(`/api/skills/${id}`, {
      method: 'DELETE',
    }),

  savePreferences: (prefs: UserPreferences) =>
    requestJson<{ preferences: UserPreferences }>('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    }),

  savePrompts: (prompts: Partial<SystemPromptsConfig> & { reset?: boolean }) =>
    requestJson<{ systemPrompts: SystemPromptsConfig }>('/api/prompts', {
      method: 'PUT',
      body: JSON.stringify(prompts),
    }),

  addFavorite: (place: PlaceRecord, note: string = '') =>
    requestJson<{ favorite: FavoriteSpot; favorites: FavoriteSpot[] }>('/api/favorites', {
      method: 'POST',
      body: JSON.stringify({ place, note }),
    }),

  removeFavorite: (placeId: string) =>
    requestJson<{ ok: boolean; favorites: FavoriteSpot[] }>(
      `/api/favorites/${encodeURIComponent(placeId)}`,
      { method: 'DELETE' },
    ),

  saveKeys: (keys: {
    geminiApiKey?: string;
    googleMapsApiKey?: string;
    geminiModel?: string;
  }) =>
    requestJson<{ config: AppConfigStatus }>('/api/settings/keys', {
      method: 'POST',
      body: JSON.stringify(keys),
    }),
};
