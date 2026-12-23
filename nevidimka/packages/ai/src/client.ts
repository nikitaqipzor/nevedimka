import { assertAiRateLimit } from "./rateLimit.js";

const DEFAULT_MODEL = "gpt-4.1-mini";
const DEFAULT_BASE_URL = "https://api.openai.com/v1";

export interface CallRoleResult {
  raw: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
}

/**
 * Thrown when a role's response fails JSON parsing or schema validation
 * after the API call already succeeded (and may have been billed). Carries
 * the already-known cost data so a caller can still log the spend to
 * ai_logs instead of losing it silently — see roles.ts.
 */
export class AiResponseParseError extends Error {
  readonly tokensIn: number;
  readonly tokensOut: number;
  readonly costUsd: number;
  readonly raw: string;

  constructor(
    message: string,
    params: { tokensIn: number; tokensOut: number; costUsd: number; raw: string; cause?: unknown }
  ) {
    super(message, params.cause !== undefined ? { cause: params.cause } : undefined);
    this.name = "AiResponseParseError";
    this.tokensIn = params.tokensIn;
    this.tokensOut = params.tokensOut;
    this.costUsd = params.costUsd;
    this.raw = params.raw;
  }
}

// Standard text prices per million tokens for ai_logs, independent of billing.
// https://developers.openai.com/api/docs/models/gpt-4.1-mini
const DEFAULT_PRICING = { input: 0.4, cached: 0.1, output: 1.6 };
const PRICING_PER_MILLION_TOKENS: Record<string, typeof DEFAULT_PRICING> = {
  [DEFAULT_MODEL]: DEFAULT_PRICING,
  "gpt-4.1-mini-2025-04-14": DEFAULT_PRICING,
};

export function estimateCostUsd(model: string, tokensIn: number, tokensOut: number, cachedTokens = 0): number {
  const pricing = PRICING_PER_MILLION_TOKENS[model] ?? DEFAULT_PRICING;
  const cached = Math.max(0, Math.min(cachedTokens, tokensIn));
  return ((tokensIn - cached) * pricing.input + cached * pricing.cached + tokensOut * pricing.output) / 1_000_000;
}

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 500;

class OpenAiRequestError extends Error {
  constructor(message: string, readonly retryable: boolean, cause?: unknown) {
    super(message, { cause });
    this.name = "OpenAiRequestError";
  }
}

interface OpenAiResponse {
  status?: string;
  output?: { type: string; content?: { type: string; text?: string }[] }[];
  usage?: {
    input_tokens: number;
    output_tokens: number;
    input_tokens_details?: { cached_tokens?: number };
  } | null;
}

async function requestRole(url: string, apiKey: string, body: string): Promise<OpenAiResponse> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
  } catch (cause) {
    throw new OpenAiRequestError("OpenAI Responses request failed to connect", true, cause);
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: { code?: string } } | null;
    const code = payload?.error?.code;
    const status = response.status;
    const retryable = status === 408 || status >= 500 || (status === 429 && code !== "insufficient_quota");
    const codeSuffix = code === "insufficient_quota" ? " (insufficient_quota)" : "";
    throw new OpenAiRequestError(`OpenAI Responses API returned HTTP ${status}${codeSuffix}`, retryable);
  }
  try {
    return await response.json() as OpenAiResponse;
  } catch (cause) {
    if (cause instanceof SyntaxError) throw new Error("OpenAI Responses API returned invalid JSON", { cause });
    throw new OpenAiRequestError("OpenAI Responses request failed while reading the response", true, cause);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calls the model with a role's system prompt and a JSON-serializable
 * input payload, expecting a JSON-only response (each prompts/*.md file
 * specifies the exact schema). Does not parse/validate — callers pair this
 * with a zod schema from schemas.ts.
 *
 * Retries transient failures (rate limits, overload, 5xx, network errors)
 * with exponential backoff. Does not retry client errors (bad request,
 * auth, not found) — those fail the same way every time.
 *
 * If `userId` is provided, enforces the AI rate limit (see rateLimit.ts)
 * before making the call — deliberately a separate top-level param, not
 * folded into `input`, so it's never part of the JSON sent to OpenAI.
 */
export async function callRole(params: {
  systemPrompt: string;
  input: unknown;
  maxTokens?: number;
  userId?: string;
}): Promise<CallRoleResult> {
  if (params.userId) {
    await assertAiRateLimit(params.userId);
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
  const baseUrl = process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL;
  const url = new URL(`${baseUrl.replace(/\/+$/, "")}/responses`).toString();
  const configuredModel = process.env.AI_MODEL?.trim();
  const model = configuredModel && !/^claude(?:-|$)/i.test(configuredModel)
    ? configuredModel
    : DEFAULT_MODEL;
  const body = JSON.stringify({
    model,
    instructions: params.systemPrompt,
    input: JSON.stringify(params.input),
    max_output_tokens: params.maxTokens ?? 1024,
    store: false,
  });

  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await requestRole(url, apiKey, body);
      const content = response.output?.flatMap((item) => item.type === "message" ? item.content ?? [] : []) ?? [];
      const raw = content.filter((part) => part.type === "output_text").map((part) => part.text).join("");
      const tokensIn = response.usage?.input_tokens ?? 0;
      const tokensOut = response.usage?.output_tokens ?? 0;
      const result = {
        raw,
        tokensIn,
        tokensOut,
        costUsd: estimateCostUsd(model, tokensIn, tokensOut, response.usage?.input_tokens_details?.cached_tokens),
      };
      if (response.status !== "completed") {
        throw new AiResponseParseError("OpenAI Responses API did not complete the response", result);
      }
      if (content.some((part) => part.type === "refusal") || !raw.trim()) {
        throw new AiResponseParseError("OpenAI Responses API returned no usable text", result);
      }
      return result;
    } catch (err) {
      lastErr = err;
      if (attempt === MAX_RETRIES || !(err instanceof OpenAiRequestError && err.retryable)) throw err;
      const delay = BASE_DELAY_MS * 2 ** attempt;
      console.warn(
        `[ai] role call failed (attempt ${attempt + 1}/${MAX_RETRIES + 1}), retrying in ${delay}ms:`,
        (err as Error).message
      );
      await sleep(delay);
    }
  }
  // Unreachable — the loop above always either returns or throws — but
  // keeps tsc happy about all code paths returning.
  throw lastErr;
}

/**
 * Strips a Markdown code fence (```json, plain ```, or any other language
 * tag) around an LLM response before JSON.parse, tolerating leading/trailing
 * prose around the fence. If no fence is found (or the unfenced text still
 * doesn't parse), falls back to extracting the first balanced {...}/[...]
 * region so a stray leading/trailing sentence doesn't cause a hard failure.
 */
export function parseJsonResponse<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```[a-zA-Z]*\s*([\s\S]*?)\s*```/);
  const candidate = (fenceMatch ? fenceMatch[1] : trimmed).trim();

  try {
    return JSON.parse(candidate) as T;
  } catch {
    const extracted = extractBalancedJson(trimmed);
    if (extracted !== null) {
      return JSON.parse(extracted) as T;
    }
    throw new SyntaxError(`AI role response was not valid JSON: ${raw.slice(0, 200)}`);
  }
}

/** Finds the first balanced {...} or [...] substring, respecting quoted strings. */
function extractBalancedJson(text: string): string | null {
  const startIdx = text.search(/[{[]/);
  if (startIdx === -1) return null;
  const open = text[startIdx];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return text.slice(startIdx, i + 1);
    }
  }
  return null;
}
