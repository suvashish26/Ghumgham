import { Router } from 'express';
import type {
  AppConfigStatus,
  ChatApiRequest,
  ChatMessage,
  CustomSkill,
  PlaceRecord,
  SystemPromptsConfig,
  UserPreferences,
} from '../../shared/types.js';
import { runChatOrchestrator } from '../ai/orchestrator.js';
import { DEFAULT_SYSTEM_PROMPTS } from '../ai/systemPrompts.js';
import { getConfig, updateRuntimeKeys } from '../config.js';
import type { GhumGhamStore } from '../db/store.js';
import { KATHMANDU_NEIGHBORHOODS } from '../maps/kathmandu.js';
import { PlacesService } from '../maps/placesClient.js';

function buildConfigStatus(store: GhumGhamStore): AppConfigStatus {
  const cfg = getConfig();
  const liveMode: AppConfigStatus['liveMode'] = cfg.googleMapsApiKey
    ? 'places'
    : cfg.geminiApiKey
      ? 'grounding'
      : 'local';
  return {
    hasGeminiKey: Boolean(cfg.geminiApiKey),
    hasGoogleMapsKey: Boolean(cfg.googleMapsApiKey),
    geminiModel: cfg.geminiModel,
    placesCacheCount: store.getPlacesCacheCount(),
    hoursTtlHours: 3,
    metadataTtlDays: 7,
    liveMode,
  };
}

export function createApiRouter(store: GhumGhamStore): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'ghumgham-ktm', time: Date.now() });
  });

  router.get('/bootstrap', (_req, res) => {
    res.json({
      config: buildConfigStatus(store),
      preferences: store.getPreferences(),
      skills: store.listSkills(),
      favorites: store.listFavorites(),
      systemPrompts: store.getSystemPrompts(),
      chatHistory: store.listChatMessages(40),
      planHistory: store.listPlans(20),
      neighborhoods: KATHMANDU_NEIGHBORHOODS,
    });
  });

  router.post('/chat', async (req, res) => {
    try {
      const body = req.body as ChatApiRequest;
      if (!body || typeof body.message !== 'string' || !body.message.trim()) {
        res.status(400).json({ error: 'message is required' });
        return;
      }

      const userMsg: ChatMessage = {
        id: `msg-u-${Date.now()}`,
        role: 'user',
        content: body.message.trim(),
        createdAt: Date.now(),
      };
      store.saveChatMessage(userMsg);

      const result = await runChatOrchestrator(body, store, getConfig());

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
      store.saveChatMessage(assistantMsg);

      res.json({
        ...result,
        config: buildConfigStatus(store),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error';
      res.status(500).json({ error: msg });
    }
  });

  router.delete('/chat', (_req, res) => {
    store.clearChatHistory();
    res.json({ ok: true });
  });

  router.post('/places/search', async (req, res) => {
    try {
      const body = req.body as {
        query?: string;
        neighborhood?: string;
        category?: string;
        maxBudgetNpr?: number;
        openOnly?: boolean;
        requireParking?: boolean;
        requireGarden?: boolean;
        limit?: number;
      };
      const placesService = new PlacesService(store, getConfig());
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
      res.json({ ...result, config: buildConfigStatus(store) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Places search failed';
      res.status(500).json({ error: msg });
    }
  });

  router.post('/cache/clear', (_req, res) => {
    store.clearPlacesCache();
    res.json({ ok: true, config: buildConfigStatus(store) });
  });

  // --- Custom Skills CRUD ---
  router.get('/skills', (_req, res) => {
    res.json({ skills: store.listSkills() });
  });

  router.post('/skills', (req, res) => {
    const body = req.body as Partial<CustomSkill>;
    if (!body.name || !body.slug || !body.promptTemplate) {
      res.status(400).json({ error: 'name, slug, and promptTemplate are required' });
      return;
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
    const saved = store.upsertSkill(skill);
    res.status(201).json({ skill: saved, skills: store.listSkills() });
  });

  router.put('/skills/:id', (req, res) => {
    const body = req.body as Partial<CustomSkill>;
    const existing = store.listSkills().find((s) => s.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Skill not found' });
      return;
    }
    const updated: CustomSkill = {
      ...existing,
      ...body,
      id: existing.id,
      updatedAt: Date.now(),
    };
    const saved = store.upsertSkill(updated);
    res.json({ skill: saved, skills: store.listSkills() });
  });

  router.delete('/skills/:id', (req, res) => {
    const ok = store.deleteSkill(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Skill not found' });
      return;
    }
    res.json({ ok: true, skills: store.listSkills() });
  });

  // --- Preferences ---
  router.get('/preferences', (_req, res) => {
    res.json({ preferences: store.getPreferences() });
  });

  router.put('/preferences', (req, res) => {
    const body = req.body as Partial<UserPreferences>;
    const current = store.getPreferences();
    const updated = store.savePreferences({
      ...current,
      ...body,
    });
    res.json({ preferences: updated });
  });

  // --- System Prompts ---
  router.get('/prompts', (_req, res) => {
    res.json({ systemPrompts: store.getSystemPrompts() });
  });

  router.put('/prompts', (req, res) => {
    const body = req.body as Partial<SystemPromptsConfig> & { reset?: boolean };
    if (body.reset) {
      const resetPrompts = store.saveSystemPrompts({
        ...DEFAULT_SYSTEM_PROMPTS,
        updatedAt: Date.now(),
      });
      res.json({ systemPrompts: resetPrompts });
      return;
    }
    const current = store.getSystemPrompts();
    const updated = store.saveSystemPrompts({
      ...current,
      ...(body.mainGuidePrompt !== undefined ? { mainGuidePrompt: body.mainGuidePrompt } : {}),
      ...(body.routePlannerPrompt !== undefined ? { routePlannerPrompt: body.routePlannerPrompt } : {}),
      ...(body.foodDiscoveryPrompt !== undefined ? { foodDiscoveryPrompt: body.foodDiscoveryPrompt } : {}),
      updatedAt: Date.now(),
    });
    res.json({ systemPrompts: updated });
  });

  // --- Favorites ---
  router.get('/favorites', (_req, res) => {
    res.json({ favorites: store.listFavorites() });
  });

  router.post('/favorites', (req, res) => {
    const body = req.body as { place?: PlaceRecord; note?: string };
    if (!body.place?.id) {
      res.status(400).json({ error: 'place is required' });
      return;
    }
    const fav = store.addFavorite(body.place, body.note ?? '');
    res.status(201).json({ favorite: fav, favorites: store.listFavorites() });
  });

  router.delete('/favorites/:placeId', (req, res) => {
    store.removeFavorite(req.params.placeId);
    res.json({ ok: true, favorites: store.listFavorites() });
  });

  // --- Plan History ---
  router.get('/history', (_req, res) => {
    res.json({ plans: store.listPlans(25) });
  });

  // --- Runtime API Keys Settings ---
  router.post('/settings/keys', (req, res) => {
    const body = req.body as {
      geminiApiKey?: string;
      googleMapsApiKey?: string;
      geminiModel?: string;
    };
    updateRuntimeKeys(body);
    res.json({ config: buildConfigStatus(store) });
  });

  return router;
}
