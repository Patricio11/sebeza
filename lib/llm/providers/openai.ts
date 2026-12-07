/**
 * Phase 13.3  OpenAI Chat Completions adapter.
 *
 * The admin configures an OpenAI API key + a model id (e.g. "gpt-4o",
 * "gpt-4o-mini"). The adapter wraps the syllabus in a system prompt
 * that constrains the model to suggest only skill slugs from the
 * controlled taxonomy passed in `validSkillSlugs`.
 *
 * Cross-border processing: OpenAI is a US processor. The admin
 * configure flow on /admin/llm gates configuration behind an
 * explicit POPIA s.72 acknowledgement (`s72AcknowledgedAt` set on
 * the row) before the credentials land. Self-hosted is the
 * POPIA-clean recommended path.
 *
 * Rough cost model (for the dispatcher's spend accounting): 1 ZAR
 * per 1,000 input + 4 ZAR per 1,000 output tokens for gpt-4o-mini
 * scale. The actual figure should be tuned against OpenAI's
 * monthly invoices  the dispatcher just needs a stable estimator
 * so the budget gate fires before the real spend overshoots.
 */

import "server-only";
import { generationParams } from "../openai-tuning";
import type {
  LlmProviderAdapterOpts,
  LlmProviderCall,
  LlmProviderResponse,
  LlmProviderSuggestion,
} from "../types";
import { assertOutboundUrl } from "@/lib/security/outbound";

const OPENAI_DEFAULT_URL = "https://api.openai.com/v1/chat/completions";
const ZAR_PER_INPUT_TOKEN = 0.001;
const ZAR_PER_OUTPUT_TOKEN = 0.004;

export async function callOpenAi(
  call: LlmProviderCall,
  opts?: LlmProviderAdapterOpts,
): Promise<LlmProviderResponse> {
  const url = call.endpointUrl?.trim() || OPENAI_DEFAULT_URL;
  const body = {
    model: call.modelId,
    // Token frugality (founder rule, 2026-08-24): probes pay for ONE
    // output token; real calls are capped well above the biggest
    // legitimate suggestions payload so a runaway response can't spend.
    // Parameter names per model family: lib/llm/openai-tuning.ts.
    // A probe asks for a handful of plain-text tokens: reasoning families
    // cannot finish a JSON-mode reply inside a 1-token cap and answer 400
    // "output limit reached" on a perfectly good key.
    ...generationParams("openai", call.modelId, {
      maxOutput: opts?.probe ? 8 : 800,
      temperature: 0,
    }),
    messages: [
      { role: "system", content: systemPrompt(call.validSkillSlugs) },
      { role: "user", content: userPrompt(call) },
    ],
    ...(opts?.probe
      ? {}
      : { response_format: { type: "json_object" as const } }),
  };

  if (call.endpointUrl?.trim()) await assertOutboundUrl(url);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${call.apiKey}`,
      ...(call.extraHeaders ?? {}),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`openai ${res.status}: ${await safeText(res)}`);
  }
  if (opts?.probe) {
    return { suggestions: [], tokenCount: 0, estZarCost: 0 };
  }

  const json = (await res.json()) as OpenAiResponseShape;
  const text = json.choices?.[0]?.message?.content ?? "";
  const usage = json.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
  const tokenCount = usage.prompt_tokens + usage.completion_tokens;
  const estZarCost =
    usage.prompt_tokens * ZAR_PER_INPUT_TOKEN +
    usage.completion_tokens * ZAR_PER_OUTPUT_TOKEN;

  const suggestions = parseSuggestions(text, call.moduleLabel);
  return { suggestions, tokenCount, estZarCost };
}

function systemPrompt(validSkillSlugs: string[]): string {
  return [
    "You are an editorial assistant for the South African talent platform Sebenza.",
    "Your task: given a module syllabus, suggest which canonical skill slugs the module teaches.",
    "STRICT CONSTRAINTS:",
    "- You may ONLY use slugs from the provided taxonomy. Inventing a new slug is forbidden.",
    '- Respond ONLY with valid JSON of the shape: { "suggestions": [{ "skillSlug": string, "confidence": 1-5, "rationale": string }] }.',
    "- 'confidence' is your editorial confidence the syllabus genuinely teaches this skill: 5 = central, 1 = touched briefly.",
    "- 'rationale' is one sentence (<= 25 words).",
    '- If no listed slug applies, return { "suggestions": [] }.',
    "",
    "Valid skill slugs:",
    validSkillSlugs.join(", "),
  ].join("\n");
}

function userPrompt(call: LlmProviderCall): string {
  return [
    `Module label: ${call.moduleLabel}`,
    "Syllabus / module description:",
    call.syllabusText,
  ].join("\n\n");
}

function parseSuggestions(
  raw: string,
  moduleLabel: string,
): LlmProviderSuggestion[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== "object") return [];
  const arr = (parsed as { suggestions?: unknown }).suggestions;
  if (!Array.isArray(arr)) return [];
  const moduleSlug = slugify(moduleLabel);
  return arr
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
    .map((s) => ({
      moduleSlug,
      moduleLabel,
      skillSlug: String(s.skillSlug ?? "").trim(),
      confidence: clamp(Math.round(Number(s.confidence ?? 3)), 1, 5),
      rationale: String(s.rationale ?? "")
        .trim()
        .slice(0, 240),
    }))
    .filter((s) => s.skillSlug.length > 0);
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function clamp(n: number, lo: number, hi: number): number {
  if (Number.isNaN(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

async function safeText(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 400);
  } catch {
    return "(no body)";
  }
}

type OpenAiResponseShape = {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens: number; completion_tokens: number };
};
