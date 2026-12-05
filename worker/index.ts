import type { D1Database, Fetcher } from '@cloudflare/workers-types';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type {
  AppConfigStatus,
  ChatApiRequest,
  ChatMessage,
  CustomSkill,
  PlaceRecord,
  SystemPromptsConfig,
  UserPreferences,
} from '../shared/types.js';
import { runChatOrchestrator } from '../server/ai/orchestrator.js';
import { DEFAULT_SYSTEM_PROMPTS } from '../server/ai/systemPrompts.js';
import type { ApiKeysConfig } from '../server/db/storeTypes.js';
import { KATHMANDU_NEIGHBORHOODS } from '../server/maps/kathmandu.js';
import { setLiveServicesOverride } from '../server/maps/liveConfig.js';
import { PlacesService } from '../server/maps/placesClient.js';
import { D1GhumGhamStore } from './d1Store.js';

export interface WorkerEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  GEMINI_API_KEY?: string;
  GOOGLE_MAPS_API_KEY?: string;
  GEMINI_MODEL?: string;
  NOMINATIM_USER_AGENT?: string;
  OSRM_BASE_URL?: string;
}

async function resolveKeys(env: WorkerEnv, store: D1GhumGhamStore): Promise<ApiKeysConfig> {
  setLiveServicesOverride({
    ...(env.NOMINATIM_USER_AGENT ? { nominatimUserAgent: env.NOMINATIM_USER_AGENT } : {}),
    ...(env.OSRM_BASE_URL ? { osrmBaseUrl: env.OSRM_BASE_URL } : {}),
    offline: false,
  });
  const stored = await store.getStoredKeys();
  return {
    geminiApiKey: stored.geminiApiKey || env.GEMINI_API_KEY || '',
    googleMapsApiKey: stored.googleMapsApiKey || env.GOOGLE_MAPS_API_KEY || '',
    geminiModel: stored.geminiModel || env.GEMINI_MODEL || 'gemini-2.5-flash',
  };
}

async function buildConfigStatus(
  keys: ApiKeysConfig,
  store: D1GhumGhamStore,
): Promise<AppConfigStatus> {
  const liveMode: AppConfigStatus['liveMode'] = keys.googleMapsApiKey
    ? 'places'
    : keys.geminiApiKey
      ? 'grounding'
      : 'local';
  return {
    hasGeminiKey: Boolean(keys.geminiApiKey),
    hasGoogleMapsKey: Boolean(keys.googleMapsApiKey),
    geminiModel: keys.geminiModel,
    placesCacheCount: await store.getPlacesCacheCount(),
    hoursTtlHours: 3,
    metadataTtlDays: 7,
    liveMode,
  };
}

const app = new Hono<{ Bindings: WorkerEnv }>();

app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type'],
  }),
);

app.get('/api/health', (c) => {
  return c.json({ ok: true, service: 'ghumgham-ktm-worker', time: Date.now() });
});

app.get('/api/bootstrap', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.ensureSeeded();
  const keys = await resolveKeys(c.env, store);

  const [config, preferences, skills, favorites, systemPrompts, chatHistory, planHistory] =
    await Promise.all([
      buildConfigStatus(keys, store),
      store.getPreferences(),
      store.listSkills(),
      store.listFavorites(),
      store.getSystemPrompts(),
      store.listChatMessages(40),
      store.listPlans(20),
    ]);

  return c.json({
    config,
    preferences,
    skills,
    favorites,
    systemPrompts,
    chatHistory,
    planHistory,
    neighborhoods: KATHMANDU_NEIGHBORHOODS,
  });
});

app.post('/api/chat', async (c) => {
  try {
    const store = new D1GhumGhamStore(c.env.DB);
    await store.ensureSeeded();
    const keys = await resolveKeys(c.env, store);

    const body = await c.req.json<ChatApiRequest>();
    if (!body || typeof body.message !== 'string' || !body.message.trim()) {
      return c.json({ error: 'message is required' }, 400);
    }

    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: body.message.trim(),
      createdAt: Date.now(),
    };
    await store.saveChatMessage(userMsg);

    const result = await runChatOrchestrator(body, store, keys);

    const assistantMsg: ChatMessage = {
      id: `msg-a-${Date.now() + 1}`,
      role: 'assistant',
      content: result.reply,
      command: result.command,
      plan: result.plan,
      spots: result.spots,
      trace: result.trace,
      mode: result.mode,
      grounding: result.grounding,
      createdAt: Date.now() + 1,
    };
    await store.saveChatMessage(assistantMsg);

    return c.json({
      ...result,
      config: await buildConfigStatus(keys, store),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected worker error';
    return c.json({ error: msg }, 500);
  }
});

app.delete('/api/chat', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.clearChatHistory();
  return c.json({ ok: true });
});

app.post('/api/places/search', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.ensureSeeded();
  const keys = await resolveKeys(c.env, store);
  const placesService = new PlacesService(store, keys);

  const body = await c.req.json<{
    query?: string;
    neighborhood?: string;
    category?: string;
    maxBudgetNpr?: number;
    openOnly?: boolean;
    requireParking?: boolean;
    requireGarden?: boolean;
    limit?: number;
  }>();

  const result = await placesService.searchPlaces({
    query: body.query || 'cafe restaurant',
    neighborhood: body.neighborhood,
    category: body.category,
    maxBudgetNpr: body.maxBudgetNpr,
    openOnly: body.openOnly,
    requireParking: body.requireParking,
    requireGarden: body.requireGarden,
    limit: body.limit ?? 8,
  });

  return c.json({
    ...result,
    config: await buildConfigStatus(keys, store),
  });
});

app.post('/api/cache/clear', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  const keys = await resolveKeys(c.env, store);
  await store.clearPlacesCache();
  return c.json({ ok: true, config: await buildConfigStatus(keys, store) });
});

app.get('/api/skills', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.ensureSeeded();
  return c.json({ skills: await store.listSkills() });
});

app.post('/api/skills', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.ensureSeeded();
  const body = await c.req.json<Partial<CustomSkill>>();
  if (!body.name || !body.slug || !body.promptTemplate) {
    return c.json({ error: 'name, slug, and promptTemplate are required' }, 400);
  }
  const skill: CustomSkill = {
    id: body.id || `skill-${Date.now()}`,
    slug: body.slug,
    name: body.name.trim(),
    description: body.description?.trim() || '',
    neighborhoods: Array.isArray(body.neighborhoods) ? body.neighborhoods : [],
    vibe: body.vibe?.trim() || 'chill',
    budgetNpr: typeof body.budgetNpr === 'number' ? body.budgetNpr : null,
    categories: Array.isArray(body.categories) ? body.categories : [],
    constraints: Array.isArray(body.constraints) ? body.constraints : [],
    promptTemplate: body.promptTemplate.trim(),
    isBuiltin: false,
    updatedAt: Date.now(),
  };
  const saved = await store.upsertSkill(skill);
  return c.json({ skill: saved, skills: await store.listSkills() }, 201);
});

app.put('/api/skills/:id', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.ensureSeeded();
  const body = await c.req.json<Partial<CustomSkill>>();
  const all = await store.listSkills();
  const existing = all.find((s) => s.id === c.req.param('id'));
  if (!existing) return c.json({ error: 'Skill not found' }, 404);
  const updated: CustomSkill = {
    ...existing,
    ...body,
    id: existing.id,
    updatedAt: Date.now(),
  };
  const saved = await store.upsertSkill(updated);
  return c.json({ skill: saved, skills: await store.listSkills() });
});

app.delete('/api/skills/:id', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  const ok = await store.deleteSkill(c.req.param('id'));
  if (!ok) return c.json({ error: 'Skill not found' }, 404);
  return c.json({ ok: true, skills: await store.listSkills() });
});

app.get('/api/preferences', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.ensureSeeded();
  return c.json({ preferences: await store.getPreferences() });
});

app.put('/api/preferences', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.ensureSeeded();
  const body = await c.req.json<Partial<UserPreferences>>();
  const current = await store.getPreferences();
  const updated = await store.savePreferences({ ...current, ...body });
  return c.json({ preferences: updated });
});

app.get('/api/prompts', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.ensureSeeded();
  return c.json({ systemPrompts: await store.getSystemPrompts() });
});

app.put('/api/prompts', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.ensureSeeded();
  const body = await c.req.json<Partial<SystemPromptsConfig> & { reset?: boolean }>();
  if (body.reset) {
    const resetPrompts = await store.saveSystemPrompts({
      ...DEFAULT_SYSTEM_PROMPTS,
      updatedAt: Date.now(),
    });
    return c.json({ systemPrompts: resetPrompts });
  }
  const current = await store.getSystemPrompts();
  const updated = await store.saveSystemPrompts({
    ...current,
    ...(body.mainGuidePrompt !== undefined ? { mainGuidePrompt: body.mainGuidePrompt } : {}),
    ...(body.routePlannerPrompt !== undefined ? { routePlannerPrompt: body.routePlannerPrompt } : {}),
    ...(body.foodDiscoveryPrompt !== undefined ? { foodDiscoveryPrompt: body.foodDiscoveryPrompt } : {}),
    updatedAt: Date.now(),
  });
  return c.json({ systemPrompts: updated });
});

app.get('/api/favorites', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  return c.json({ favorites: await store.listFavorites() });
});

app.post('/api/favorites', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  const body = await c.req.json<{ place?: PlaceRecord; note?: string }>();
  if (!body.place?.id) return c.json({ error: 'place is required' }, 400);
  const fav = await store.addFavorite(body.place, body.note ?? '');
  return c.json({ favorite: fav, favorites: await store.listFavorites() }, 201);
});

app.delete('/api/favorites/:placeId', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  await store.removeFavorite(c.req.param('placeId'));
  return c.json({ ok: true, favorites: await store.listFavorites() });
});

app.get('/api/history', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  return c.json({ plans: await store.listPlans(25) });
});

app.post('/api/settings/keys', async (c) => {
  const store = new D1GhumGhamStore(c.env.DB);
  const body = await c.req.json<Partial<ApiKeysConfig>>();
  await store.saveStoredKeys(body);
  const keys = await resolveKeys(c.env, store);
  return c.json({ config: await buildConfigStatus(keys, store) });
});

app.all('*', (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
