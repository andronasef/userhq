# API Coverage — OpenAI-compatible chat API (workspace-configured provider)

> Full coverage by default. Opt-outs are explicit, reasoned decisions.
> Surface: any OpenAI-compatible `{baseUrl}/chat/completions` endpoint (OpenAI, OpenRouter, Groq, Ollama, LM Studio), called with plain fetch-style requests through `OutboundHttp` (D-01, AI-SPEC).

| capability | decision | reason |
|---|---|---|
| chat-completions | INTEGRATE | Core of AIT-04/05/08/09: translation, Write with AI, Translate with AI, Test connection |
| json-response-format | INTEGRATE | response_format json_object sent, retried once without it on HTTP 400 for providers that reject it |
| bearer-auth | INTEGRATE | Authorization: Bearer with the decrypted workspace key; 401/403 map to provider_auth_failed |
| rate-limit-retry-after | INTEGRATE | 429 + Retry-After honored by re-sending the job with startAfter (D-08) |
| usage-token-counts | INTEGRATE | usage.prompt_tokens/completion_tokens logged as counts only (AI-SPEC observability) |
| models-list | OPT-OUT | Test connection uses a 1-token chat call; GET /models is unsupported or differently shaped on several compatible hosts |
| embeddings | OPT-OUT | Not needed: search uses Postgres tsvector over stored translations (D-18), no vector search in scope |
| streaming | OPT-OUT | Not needed: replies fill the composer after review (D-14); background jobs need whole JSON results |
| tools-function-calling | OPT-OUT | Not needed: output is a Zod-validated JSON object; tool calling is unevenly supported across compatible hosts |
| images | OPT-OUT | Explicitly out of scope: phase translates text only; image generation has no requirement |
| audio | OPT-OUT | Explicitly out of scope: no speech or transcription requirement in AIT-01..12 |
| moderation | OPT-OUT | Not needed: existing moderation flow handles abuse; provider moderation endpoints are OpenAI-only |
| assistants-responses-api | OPT-OUT | Not portable: OpenAI-only surfaces; D-01 requires any OpenAI-compatible /chat/completions host |
| batch | OPT-OUT | Not portable and not needed: pg-boss queue (D-07) handles throughput; batch API is OpenAI-only with 24h latency |
