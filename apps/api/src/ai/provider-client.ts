import { Injectable } from "@nestjs/common";
import { OutboundHttp } from "../common/outbound-http.js";

export type AiProviderErrorCode =
  | "provider_auth_failed"
  | "provider_rate_limited"
  | "provider_unreachable"
  | "provider_bad_output";

/** The message is the code: never the key, the response body or the URL query. */
export class AiProviderError extends Error {
  constructor(readonly code: AiProviderErrorCode) {
    super(code);
  }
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
}
export interface ChatResult {
  content: string;
  usage: { promptTokens: number; completionTokens: number } | null;
}

/** OpenAI-compatible chat/completions over OutboundHttp, so the SSRF pinning applies to every provider call. */
@Injectable()
export class AiProviderClient {
  constructor(private readonly outbound: OutboundHttp) {}

  async chat(provider: AiProvider, request: ChatRequest): Promise<ChatResult> {
    const body = JSON.stringify({
      model: provider.model,
      messages: request.messages,
      temperature: request.temperature,
      max_tokens: request.maxTokens,
      ...(request.json ? { response_format: { type: "json_object" } } : {}),
    });
    let res;
    try {
      res = await this.outbound.post(
        `${provider.baseUrl.replace(/\/$/, "")}/chat/completions`,
        { Authorization: `Bearer ${provider.apiKey}`, "Content-Type": "application/json" },
        body,
      );
    } catch {
      throw new AiProviderError("provider_unreachable");
    }
    if (res.statusCode === 401 || res.statusCode === 403) throw new AiProviderError("provider_auth_failed");
    if (res.statusCode === 429) throw new AiProviderError("provider_rate_limited");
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
