import type { AgentConfig, ExecutionPlan } from '@shared/types';
import { modelPlanSchema } from '@shared/schemas';
import type { ProviderService } from '../providers/providerService';
import { validatePlan } from './router';

/** Extracts the first JSON object from a model reply (models sometimes wrap JSON in prose or fences). */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidate = fenced ? fenced[1]! : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON object in model output');
  return JSON.parse(candidate.slice(start, end + 1));
}

/**
 * Asks a lightweight model for a structured plan, then validates it against the schema, the registered
 * capabilities and the user's restrictions. Invalid steps are dropped; an invalid plan returns null.
 */
export async function planWithModel(
  providers: ProviderService, providerId: string, modelId: string | null, request: string, agents: AgentConfig[], maxSteps: number,
  meta: { workspaceId: string; executionId: string }, signal: AbortSignal,
): Promise<{ plan: ExecutionPlan | null; error: string | null; tokens: number }> {
  const roster = agents.map((a) => `- id: ${a.id} | capabilities: ${a.capabilities.join(', ')} | ${a.description}`).join('\n');
  const system = `You plan work for a team of agents. Reply with JSON only, matching:
{"rationale": string, "steps": [{"id": "s1", "agentId": string, "task": string, "dependsOn": string[]}]}
Rules: use only agent ids from the roster; use as FEW agents as the request needs (1-3 is typical); evidence-gathering agents go first; steps without dependencies run in parallel; at most ${maxSteps} steps; no cycles.`;
  try {
    const res = await providers.complete(providerId, {
      model: modelId, jsonMode: true, temperature: 0, maxTokens: 500, signal,
      messages: [{ role: 'system', content: system }, { role: 'user', content: `Roster:\n${roster}\n\nRequest: ${request.slice(0, 2000)}` }],
    }, { agentId: 'medium', workspaceId: meta.workspaceId, executionId: meta.executionId, files: [], purpose: 'Routing plan (request text only)', explicit: true });
    const parsed = modelPlanSchema.safeParse(extractJson(res.text));
    if (!parsed.success) return { plan: null, error: 'Planner output failed schema validation', tokens: res.usage.input + res.usage.output };
    const allowed = new Set(agents.map((a) => a.id));
    const steps = parsed.data.steps.filter((s) => allowed.has(s.agentId)).slice(0, maxSteps);
    const ids = new Set(steps.map((s) => s.id));
    for (const s of steps) s.dependsOn = s.dependsOn.filter((d) => ids.has(d) && d !== s.id);
    const plan: ExecutionPlan = { steps, source: 'model', rationale: parsed.data.rationale };
    const problem = steps.length ? validatePlan(plan) : 'Planner chose no permitted agents';
    return problem ? { plan: null, error: problem, tokens: res.usage.input + res.usage.output } : { plan, error: null, tokens: res.usage.input + res.usage.output };
  } catch (e) {
    return { plan: null, error: (e as Error).message, tokens: 0 };
  }
}
