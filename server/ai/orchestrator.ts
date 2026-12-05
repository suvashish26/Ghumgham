import { GoogleGenAI, type Content, type Part } from '@google/genai';
import type { ChatApiRequest, ChatApiResponse } from '../../shared/types.js';
import type { ApiKeysConfig, DataStore } from '../db/storeTypes.js';
import { GEMINI_FUNCTION_DECLARATIONS, ToolsRunner } from './tools.js';
import { parseCommandInput, runLocalWorkflow } from './workflows.js';

export async function runChatOrchestrator(
  req: ChatApiRequest,
  store: DataStore,
  keys: ApiKeysConfig,
): Promise<ChatApiResponse> {
  const parsed = await parseCommandInput(req.message, store);

  if (!keys.geminiApiKey) {
    return runLocalWorkflow(
      req.message,
      store,
      req.activeNeighborhood,
      req.activeBudgetNpr,
      keys,
    );
  }

  const prompts = await store.getSystemPrompts();
  const runner = new ToolsRunner(store, keys);

  const workflowHints: Record<string, string> = {
    '/plan-outing':
      'Workflow: /plan-outing. Call get_user_context, search venues via find_spots, then call plan_outing_route with 3-4 geographically close stops to minimize Kathmandu Valley traffic.',
    '/find-spots':
      'Workflow: /find-spots. Call find_spots with tight filters (neighborhood, openOnly, maxBudgetNpr, requireParking, requireGarden) and present the top grounded matches concisely.',
    '/thakali-and-food':
      'Workflow: /thakali-and-food. Call find_spots prioritizing authentic Thakali, Newari, or local cafe venues with openNow and list must-order dishes.',
    '/check-route':
      'Workflow: /check-route. Resolve the venues via find_spots if needed, then call check_route_order to evaluate travel order, Kathmandu peak bottlenecks, and Google Maps links.',
    '/surprise-plan':
      'Workflow: /surprise-plan. Pick an underrated Kathmandu Valley pocket matching the time/vibe via find_spots, then call plan_outing_route so indoor/outdoor backups are included.',
  };

  const systemInstruction = [
    prompts.mainGuidePrompt,
    prompts.routePlannerPrompt,
    prompts.foodDiscoveryPrompt,
    workflowHints[parsed.command] ||
      (parsed.matchedSkill
        ? `Custom skill /${parsed.matchedSkill.slug}: ${parsed.matchedSkill.description}. Neighborhoods: ${parsed.matchedSkill.neighborhoods.join(', ')}. Vibe: ${parsed.matchedSkill.vibe}.`
        : ''),
    req.activeNeighborhood ? `Active UI neighborhood filter: ${req.activeNeighborhood}` : '',
    req.activeBudgetNpr ? `Active UI per-person budget ceiling: Rs. ${req.activeBudgetNpr}` : '',
    'Keep final response sharp, structured, and concise. Do not repeat raw JSON; summarize actionable timings, must-orders, parking, and traffic notes.',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const ai = new GoogleGenAI({ apiKey: keys.geminiApiKey });
    const contents: Content[] = [];

    if (req.history && req.history.length > 0) {
      for (const h of req.history.slice(-6)) {
        contents.push({
          role: h.role === 'user' ? 'user' : 'model',
          parts: [{ text: h.content }],
        });
      }
    }

    contents.push({
      role: 'user',
      parts: [{ text: parsed.cleanedText }],
    });

    let finalReply = '';
    for (let turn = 0; turn < 5; turn++) {
      const response = await ai.models.generateContent({
        model: keys.geminiModel || 'gemini-2.5-flash',
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: GEMINI_FUNCTION_DECLARATIONS }],
          temperature: 0.35,
        },
      });

      const candidate = response.candidates?.[0];
      const modelParts = candidate?.content?.parts ?? [];
      const functionCalls = response.functionCalls ?? [];

      if (functionCalls.length === 0) {
        finalReply = response.text || modelParts.map((p) => p.text ?? '').join('').trim();
        break;
      }

      contents.push({
        role: 'model',
        parts: modelParts,
      });

      const responseParts: Part[] = [];
      for (const call of functionCalls) {
        const name = call.name ?? '';
        const args = (call.args ?? {}) as Record<string, unknown>;
        const output = await runner.executeTool(name, args);
        responseParts.push({
          functionResponse: {
            name,
            response: output as Record<string, unknown>,
          },
        });
      }

      contents.push({
        role: 'user',
        parts: responseParts,
      });
    }

    if (!finalReply) {
      return runLocalWorkflow(
        req.message,
        store,
        req.activeNeighborhood,
        req.activeBudgetNpr,
        keys,
      );
    }

    return {
      reply: finalReply,
      command: parsed.command,
      mode: 'gemini_live',
      plan: runner.lastPlan,
      spots: runner.lastSpots,
      trace: runner.trace,
      grounding: runner.lastGrounding,
    };
  } catch (err) {
    const fallback = await runLocalWorkflow(
      req.message,
      store,
      req.activeNeighborhood,
      req.activeBudgetNpr,
      keys,
    );
    const reason = err instanceof Error ? err.message : 'Gemini call failed';
    fallback.reply = `[Switched to local planner: ${reason}]\n\n${fallback.reply}`;
    return fallback;
  }
}
