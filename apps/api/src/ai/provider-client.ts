import { Inject, Injectable } from "@nestjs/common";
import { OutboundHttp, type OutboundResponse } from "../common/outbound-http.js";
import { ENV, type Env } from "../env.js";

// A 13-locale reply for a 5000-char comment is far past the webhook defaults (8 KB, 10 s).
const MAX_RESPONSE_BYTES = 262_144;
const DEFAULT_DEADLINE_MS = 60_000;
/**
 * Reasoning models (DeepSeek, o-series, Qwen thinking) count hidden reasoning tokens against max_tokens, so a budget
 * sized for the visible answer comes back empty or cut off. Adds max(visible, 1024), never past 16k total. It is a
 * cap, not a spend: other models stop when done. Kept modest on purpose: some free tiers 529 a large max_tokens
 * (runcrate rejects ~3.3k+).
 */
export const withReasoningHeadroom = (visible: number): number =>
  visible + Math.min(Math.max(visible, 1024), Math.max(0, 16_000 - visible));

export type AiProviderErrorCode =
  | "provider_auth_failed"
  | "provider_rate_limited"
  | "provider_unreachable"
  /** 404: the configured model (or path) does not exist on this provider. Not retryable. */
  | "provider_model_not_found"
  | "provider_bad_output"
  /** The stored key no longer decrypts (AI_SECRETS_KEY rotated, or the row is corrupt). Not retryable. */
  | "ai_secrets_key_invalid";

/** The message is the code: never the key, the response body or the URL query. */
export class AiProviderError extends Error {
  constructor(
    readonly code: AiProviderErrorCode,
    /** Seconds from a 429 Retry-After header, when the provider sent one. */
    readonly retryAfterSeconds?: number,
  ) {
    super(code);
  }
}

/**
 * Codes that mean "this provider cannot serve the request right now", so the next provider is worth a try.
 * ai_secrets_key_invalid is left out on purpose: unreadable keys are filtered out before any attempt.
 */
const FAILOVER_CODES = new Set<AiProviderErrorCode>([
  "provider_unreachable",
  "provider_rate_limited",
  "provider_auth_failed",
  "provider_model_not_found",
  "provider_bad_output",
]);

/**
 * Runs `attempt` on each provider in order and returns the first success. Only the failover codes move on; anything
 * else (a caller or input error, a plain Error) is rethrown at once. When all fail, the last provider's error is thrown.
 */
export async function withFailover<P, T>(providers: readonly P[], attempt: (p: P) => Promise<T>): Promise<T> {
  let last: AiProviderError | undefined;
  for (const p of providers) {
    try {
      return await attempt(p);
    } catch (e) {
      if (!(e instanceof AiProviderError) || !FAILOVER_CODES.has(e.code)) throw e;
      last = e;
    }
  }
  throw last ?? new Error("no AI provider");
}

/** Retry-After as delta-seconds or an HTTP-date, clamped to 0..86400; undefined when absent or unparseable. */
export function parseRetryAfter(value: string | string[] | undefined, now = Date.now()): number | undefined {
  const raw = (Array.isArray(value) ? value[0] : value)?.trim();
  if (!raw) return undefined;
  const seconds = /^\d+$/.test(raw) ? Number(raw) : (Date.parse(raw) - now) / 1000;
  return Number.isFinite(seconds) ? Math.min(86_400, Math.max(0, Math.ceil(seconds))) : undefined;
}

export interface AiProvider {
  baseUrl: string;
  apiKey: string;
  model: string;
}
export interface ChatMessage {
  role: "system" | "user";
  content: string;
}
export interface ChatRequest {
  messages: ChatMessage[];
  temperature: number;
  maxTokens: number;
  json?: boolean;
  /** Whole-call deadline; default 60 s. */
  deadlineMs?: number;
}
export interface ChatResult {
  content: string;
  usage: { promptTokens: number; completionTokens: number } | null;
}

/** OpenAI-compatible chat/completions over OutboundHttp, so the SSRF pinning applies to every provider call. */
@Injectable()
export class AiProviderClient {
  constructor(
    private readonly outbound: OutboundHttp,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Same SSRF check the calls themselves apply, for the settings API to reject a bad URL up front. */
  async validateProviderUrl(raw: string): Promise<void> {
    await this.outbound.validateTarget(raw, { allowPrivate: this.env.AI_ALLOW_PRIVATE_PROVIDER_URLS });
  }

  private async send(provider: AiProvider, request: ChatRequest, json: boolean): Promise<OutboundResponse> {
    const body = JSON.stringify({
      model: provider.model,
      messages: request.messages,
      temperature: request.temperature,
      max_tokens: withReasoningHeadroom(request.maxTokens),
      ...(json ? { response_format: { type: "json_object" } } : {}),
    });
    try {
      return await this.outbound.post(
        `${provider.baseUrl.replace(/\/$/, "")}/chat/completions`,
        { Authorization: `Bearer ${provider.apiKey}`, "Content-Type": "application/json" },
        body,
        {
          maxBodyBytes: MAX_RESPONSE_BYTES,
          deadlineMs: request.deadlineMs ?? DEFAULT_DEADLINE_MS,
          allowPrivate: this.env.AI_ALLOW_PRIVATE_PROVIDER_URLS,
        },
      );
    } catch {
      throw new AiProviderError("provider_unreachable");
    }
  }

  async chat(provider: AiProvider, request: ChatRequest): Promise<ChatResult> {
    const startedAt = Date.now();
    let res = await this.send(provider, request, !!request.json);
    // Some OpenAI-compatible servers reject response_format with 400: retry once without it, inside the same
    // overall deadline so one chat() never takes twice as long as its budget.
    if (res.statusCode === 400 && request.json) {
      const left = (request.deadlineMs ?? DEFAULT_DEADLINE_MS) - (Date.now() - startedAt);
      res = await this.send(provider, { ...request, deadlineMs: Math.max(1_000, left) }, false);
    }
    if (res.statusCode === 401 || res.statusCode === 403) throw new AiProviderError("provider_auth_failed");
    if (res.statusCode === 404) throw new AiProviderError("provider_model_not_found");
    // 503/529 "overloaded" is capacity, not a dead host: retry later like a 429.
    if (res.statusCode === 429 || res.statusCode === 503 || res.statusCode === 529) throw new AiProviderError("provider_rate_limited", parseRetryAfter(res.headers?.["retry-after"]));
    if (res.statusCode < 200 || res.statusCode >= 300) throw new AiProviderError("provider_unreachable");

    let parsed: any;
    try {
      parsed = JSON.parse(res.body);
    } catch {
      throw new AiProviderError("provider_bad_output");
    }
    const content = parsed?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content) throw new AiProviderError("provider_bad_output");
    const u = parsed.usage;
    return {
      content,
      usage:
        typeof u?.prompt_tokens === "number" && typeof u?.completion_tokens === "number"
          ? { promptTokens: u.prompt_tokens, completionTokens: u.completion_tokens }
          : null,
    };
  }
}
