import type { ChatApiResponse, CustomSkill, PlaceRecord } from '../../shared/types.js';
import { DEFAULT_API_KEYS, type ApiKeysConfig, type DataStore } from '../db/storeTypes.js';
import { detectNeighborhoodFromText, kathmanduNow } from '../maps/kathmandu.js';
import { ToolsRunner } from './tools.js';

export interface ParsedCommand {
  command: string;
  cleanedText: string;
  matchedSkill?: CustomSkill;
}

export async function parseCommandInput(
  message: string,
  store: DataStore,
): Promise<ParsedCommand> {
  const trimmed = message.trim();
  const slashMatch = trimmed.match(/^\/([a-z0-9-_]+)\b(.*)$/i);
  if (!slashMatch) {
    return { command: 'natural', cleanedText: trimmed };
  }

  const slug = slashMatch[1].toLowerCase();
  const rest = slashMatch[2].trim();
  const builtins = new Set([
    'plan-outing',
    'find-spots',
    'thakali-and-food',
    'check-route',
    'surprise-plan',
  ]);

  if (builtins.has(slug)) {
    return { command: `/${slug}`, cleanedText: rest || trimmed };
  }

  const skill = await store.getSkillBySlug(slug);
  if (skill) {
    return {
      command: `/${skill.slug}`,
      cleanedText: rest ? `${skill.promptTemplate} — Additional notes: ${rest}` : skill.promptTemplate,
      matchedSkill: skill,
    };
  }

  return { command: `/${slug}`, cleanedText: rest || trimmed };
}

function extractBudgetNpr(text: string): number | undefined {
  const match = text.match(/(?:rs\.?|npr)\s*(\d{3,5})|under\s*(\d{3,5})/i);
  if (!match) return undefined;
  return Number(match[1] ?? match[2]);
}

function extractTimeHint(text: string): string | undefined {
  const match = text.match(/(?:after|around|at)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
  if (match) return match[1];
  if (/evening|dusk|dinner/i.test(text)) return '5:30 PM';
  if (/afternoon|saturday|lunch/i.test(text)) return '2:00 PM';
  if (/morning|breakfast/i.test(text)) return '9:00 AM';
  return undefined;
}

/**
 * Deterministic local planner fallback that invokes the exact same ToolsRunner
 * so caching, trace, route ordering, and Google Maps links work without a Gemini key.
 */
export async function runLocalWorkflow(
  message: string,
  store: DataStore,
  overrideNeighborhood?: string,
  overrideBudgetNpr?: number,
  keys: ApiKeysConfig = DEFAULT_API_KEYS,
): Promise<ChatApiResponse> {
  const runner = new ToolsRunner(store, keys);
  const parsed = await parseCommandInput(message, store);
  const effectiveText = parsed.cleanedText;
  const prefs = await store.getPreferences();

  await runner.executeTool('get_user_context', {});

  const neighborhood =
    overrideNeighborhood ||
    detectNeighborhoodFromText(effectiveText) ||
    parsed.matchedSkill?.neighborhoods[0] ||
    (parsed.command === '/surprise-plan' ? 'Patan' : undefined);

  const budgetNpr =
    overrideBudgetNpr ||
    extractBudgetNpr(effectiveText) ||
    parsed.matchedSkill?.budgetNpr ||
    prefs.defaultBudgetNpr;

  const openOnly = /open|right now|still open|tonight/i.test(effectiveText);
  const requireParking = /parking|car|family/i.test(effectiveText);
  const requireGarden = /garden|courtyard|lawn/i.test(effectiveText);

  if (parsed.command === '/find-spots' || /where should we go right now|still open|find a/i.test(effectiveText)) {
    const category = /thakali/i.test(effectiveText)
      ? 'thakali'
      : /newari/i.test(effectiveText)
        ? 'newari'
        : /coffee|cafe/i.test(effectiveText)
          ? 'cafe'
          : requireGarden
            ? 'garden'
            : undefined;

    await runner.executeTool('find_spots', {
      query: effectiveText,
      neighborhood,
      category,
      maxBudgetNpr: budgetNpr,
      openOnly: openOnly || /right now/i.test(effectiveText),
      requireParking,
      requireGarden,
      limit: 5,
    });

    const spots = runner.lastSpots;
    const summaryLines = spots.slice(0, 4).map(
      (s, idx) =>
        `${idx + 1}. ${s.name} (${s.neighborhood}) — ${s.rating ?? 'N/A'}★, ${s.openNow ? 'Open' : 'Check hours'} (${s.openingHoursSummary}), ~Rs. ${s.estimatedCostNpr}/person. ${s.seating}. Parking: ${s.parking}.`,
    );

    return {
      reply:
        spots.length > 0
          ? `Top ${spots.length} grounded matches${neighborhood ? ` around ${neighborhood}` : ''}:\n\n${summaryLines.join('\n')}`
          : `No spots matched every filter${neighborhood ? ` in ${neighborhood}` : ''}. Try widening the neighborhood or relaxing the parking/garden filter.`,
      command: parsed.command,
      mode: 'local_planner',
      spots,
      trace: runner.trace,
      grounding: runner.lastGrounding,
    };
  }

  if (parsed.command === '/thakali-and-food') {
    const foodCat = /newari/i.test(effectiveText)
      ? 'newari'
      : /cafe|coffee/i.test(effectiveText)
        ? 'cafe'
        : 'thakali';
    await runner.executeTool('find_spots', {
      query: `${foodCat} authentic food`,
      neighborhood,
      category: foodCat,
      openOnly: true,
      maxBudgetNpr: budgetNpr,
      limit: 5,
    });
    const spots = runner.lastSpots;
    const lines = spots.slice(0, 4).map(
      (s, i) =>
        `${i + 1}. ${s.name} (${s.neighborhood}) — ${s.rating ?? 'N/A'}★ · ~Rs. ${s.estimatedCostNpr} · Must-order: ${s.mustOrder.join(', ') || 'House thali'}. ${s.localTip}`,
    );
    return {
      reply:
        spots.length > 0
          ? `Authentic ${foodCat} & local food picks (open status verified):\n\n${lines.join('\n')}`
          : `No matching ${foodCat} spots found in ${neighborhood ?? 'the Valley'}.`,
      command: parsed.command,
      mode: 'local_planner',
      spots,
      trace: runner.trace,
      grounding: runner.lastGrounding,
    };
  }

  if (parsed.command === '/check-route') {
    await runner.executeTool('find_spots', {
      query: effectiveText,
      neighborhood,
      limit: 4,
    });
    const ids = runner.lastSpots.slice(0, 3).map((s) => s.id);
    await runner.executeTool('check_route_order', {
      placeIds: ids,
      hour24: kathmanduNow().hour24,
    });
    const plan = runner.lastPlan;
    return {
      reply: plan
        ? `${plan.title}\n\n${plan.summary}\nOpen full navigation in Google Maps from the route panel.`
        : 'Could not evaluate route for those stops.',
      command: parsed.command,
      mode: 'local_planner',
      plan,
      spots: runner.lastSpots,
      trace: runner.trace,
      grounding: runner.lastGrounding,
    };
  }

  // Default: /plan-outing, /surprise-plan, custom skill, or multi-stop natural query
  const wantsCoffeeAndDinner = /coffee|cafe/i.test(effectiveText) && /dinner|food|thakali|hangout|evening/i.test(effectiveText);
  const picked: PlaceRecord[] = [];

  if (wantsCoffeeAndDinner) {
    await runner.executeTool('find_spots', {
      query: 'specialty coffee cafe',
      neighborhood,
      category: 'cafe',
      maxBudgetNpr: Math.round(budgetNpr * 0.45),
      openOnly: true,
      limit: 3,
    });
    if (runner.lastSpots[0]) picked.push(runner.lastSpots[0]);

    await runner.executeTool('find_spots', {
      query: 'dinner thakali momo local food',
      neighborhood,
      maxBudgetNpr: Math.round(budgetNpr * 0.75),
      openOnly: true,
      limit: 4,
    });
    for (const s of runner.lastSpots) {
      if (!picked.some((p) => p.id === s.id) && picked.length < 3) {
        picked.push(s);
      }
    }
  } else {
    await runner.executeTool('find_spots', {
      query: effectiveText,
      neighborhood,
      maxBudgetNpr: budgetNpr,
      openOnly,
      requireParking,
      requireGarden,
      limit: 6,
    });
    for (const s of runner.lastSpots) {
      if (picked.length < 3) picked.push(s);
    }
  }

  // Ensure under total budget if explicitly specified for multi-stop hangout
  if (budgetNpr && picked.length > 2) {
    const sum = picked.reduce((a, b) => a + b.estimatedCostNpr, 0);
    if (sum > budgetNpr * 1.25) {
      picked.pop();
    }
  }

  const startTime = extractTimeHint(effectiveText) ?? '5:15 PM';
  await runner.executeTool('plan_outing_route', {
    title: parsed.matchedSkill?.name ?? `${neighborhood ?? 'Kathmandu'} Local Plan`,
    placeIds: picked.map((p) => p.id),
    startTimeLabel: startTime,
    startNeighborhood: neighborhood ?? prefs.homeNeighborhood,
    commandUsed: parsed.command,
  });

  const plan = runner.lastPlan!;
  const stopLines = plan.stops.map(
    (s) =>
      `${s.order}. ${s.place.name} (${s.timeWindow}) — ${s.role}, ~Rs. ${s.place.estimatedCostNpr}/person${s.legFromPrev ? ` · ${s.legFromPrev.estimatedMinutes} min from prev` : ''}`,
  );

  return {
    reply: `${plan.title}\n${plan.summary}\n\n${stopLines.join('\n')}\n\nCheck the right panel for parking notes, must-order dishes, indoor/outdoor backups, and Google Maps navigation links.`,
    command: parsed.command,
    mode: 'local_planner',
    plan,
    spots: runner.lastSpots,
    trace: runner.trace,
  };
}
