import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AiProviderClient, AiProviderError, parseRetryAfter, withFailover, withReasoningHeadroom } from "../src/ai/provider-client.js";
import { OutboundHttp } from "../src/common/outbound-http.js";
import type { Env } from "../src/env.js";
import { receiverNetwork } from "./support/webhook-receiver.js";
import { chatCompletion, startFakeAiProvider } from "./support/fake-ai-provider.js";

const KEY = "sk-test-CANARY-provider-client-9876";
const request = { messages: [{ role: "user" as const, content: "hi" }], temperature: 0, maxTokens: 10, json: true };

describe("AiProviderClient hardening (Plan 10-05)", () => {
  let fake: Awaited<ReturnType<typeof startFakeAiProvider>>;
  const client = new AiProviderClient(
    new OutboundHttp(receiverNetwork({ deadlineMs: 100 })),
    { AI_ALLOW_PRIVATE_PROVIDER_URLS: false } as Env,
  );
  const provider = () => ({ baseUrl: fake.baseUrl, apiKey: KEY, model: "m" });
  const failure = async (run: Promise<unknown>) => run.then(() => null, e => e as AiProviderError);

  beforeAll(async () => {
    fake = await startFakeAiProvider();
  });
  afterAll(() => fake.close());

  it("returns a 100 KB JSON answer intact (past the webhook 8 KB cap and 100 ms deadline)", async () => {
    const content = JSON.stringify({ text: "x".repeat(100_000) });
    fake.setHandler(() => ({ content }));
    const res = await client.chat(provider(), request);
    expect(res.content).toBe(content);
  });

  it("maps 401 to provider_auth_failed", async () => {
    fake.setHandler(() => ({ status: 401, json: { error: { message: `bad key ${KEY}` } } }));
    expect(await failure(client.chat(provider(), request))).toMatchObject({ code: "provider_auth_failed" });
  });

  it("maps 404 to provider_model_not_found and adds reasoning headroom to max_tokens", async () => {
    fake.requests.length = 0;
    fake.setHandler(() => ({ status: 404, json: {} }));
    expect(await failure(client.chat(provider(), request))).toMatchObject({ code: "provider_model_not_found" });
    expect(fake.requests[0]!.json.max_tokens).toBe(request.maxTokens + 1024);
    expect([16, 1500, 10_000, 20_000].map(withReasoningHeadroom)).toEqual([1040, 3000, 16_000, 20_000]);
  });

  it("maps 503 and 529 (overloaded) to provider_rate_limited", async () => {
    for (const status of [503, 529]) {
      fake.setHandler(() => ({ status, json: {} }));
      expect(await failure(client.chat(provider(), request))).toMatchObject({ code: "provider_rate_limited" });
    }
  });

  it("maps 429 with Retry-After seconds, and an HTTP-date converts to seconds", async () => {
    fake.setHandler(() => ({ status: 429, headers: { "Retry-After": "42" }, json: {} }));
    expect(await failure(client.chat(provider(), request))).toMatchObject({ code: "provider_rate_limited", retryAfterSeconds: 42 });

    const now = Date.parse("2026-01-01T00:00:00Z");
    expect(parseRetryAfter(new Date(now + 90_000).toUTCString(), now)).toBe(90);
    expect(parseRetryAfter(new Date(now - 90_000).toUTCString(), now)).toBe(0);
    expect(parseRetryAfter("999999", now)).toBe(86_400);
    expect(parseRetryAfter("soon", now)).toBeUndefined();
    expect(parseRetryAfter(undefined, now)).toBeUndefined();
  });

  it("maps 500, a refused connection and non-JSON content", async () => {
    fake.setHandler(() => ({ status: 500, json: {} }));
    expect(await failure(client.chat(provider(), request))).toMatchObject({ code: "provider_unreachable" });

    const refused = { ...provider(), baseUrl: "https://receiver.example.test:1/v1" };
    expect(await failure(client.chat(refused, request))).toMatchObject({ code: "provider_unreachable" });

    fake.setHandler(() => ({ content: "" }));
    expect(await failure(client.chat(provider(), request))).toMatchObject({ code: "provider_bad_output" });
    fake.setHandler(() => ({ json: "not an object" }));
    expect(await failure(client.chat(provider(), request))).toMatchObject({ code: "provider_bad_output" });
  });

  it("retries once without response_format after a 400, and a second 400 is provider_unreachable", async () => {
    fake.requests.length = 0;
    fake.setHandler(req => (req.json.response_format ? { status: 400, json: {} } : { json: chatCompletion("ok") }));
    expect((await client.chat(provider(), request)).content).toBe("ok");
    expect(fake.requests.map(r => !!r.json.response_format)).toEqual([true, false]);

    fake.requests.length = 0;
    fake.setHandler(() => ({ status: 400, json: {} }));
    expect(await failure(client.chat(provider(), request))).toMatchObject({ code: "provider_unreachable" });
    expect(fake.requests).toHaveLength(2);
  });

  it("never puts the key, the URL or the response body into an error", async () => {
    for (const reply of [
      { status: 401, json: { error: `echo ${KEY}` } },
      { status: 429, headers: { "Retry-After": "3" }, json: { echo: KEY } },
      { status: 500, json: { echo: KEY } },
      { content: `not json ${KEY}`, json: { choices: [{ message: { content: 12 } }], echo: KEY } },
    ]) {
      fake.setHandler(() => reply);
      const error = await failure(client.chat(provider(), request));
      expect(error).toBeInstanceOf(AiProviderError);
      const shown = [error!.message, error!.stack ?? "", JSON.stringify(error), String(error)].join("\n");
      expect(shown).not.toContain(KEY);
      expect(shown).not.toContain("echo");
      expect(shown).not.toContain("receiver.example.test");
    }
  });

  it("rejects a metadata base URL even with the private flag on", async () => {
    const lax = new AiProviderClient(
      new OutboundHttp(receiverNetwork({ deadlineMs: 100 })),
      { AI_ALLOW_PRIVATE_PROVIDER_URLS: true } as Env,
    );
    for (const url of ["http://169.254.169.254/v1", "http://[fd00:ec2::254]/v1"]) {
      await expect(lax.validateProviderUrl(url)).rejects.toMatchObject({ code: "invalid_url" });
      expect(await failure(lax.chat({ ...provider(), baseUrl: url }, request))).toMatchObject({ code: "provider_unreachable" });
    }
    await expect(lax.validateProviderUrl("http://127.0.0.1:1/v1")).resolves.toBeUndefined();
    await expect(client.validateProviderUrl("http://127.0.0.1:1/v1")).rejects.toMatchObject({ code: "invalid_url" });
  });
});

describe("withFailover", () => {
  const FAILOVER = ["provider_unreachable", "provider_rate_limited", "provider_auth_failed", "provider_model_not_found", "provider_bad_output"] as const;

  it("stops at the first success and never calls the next provider", async () => {
    const calls: string[] = [];
    const out = await withFailover(["a", "b"], async p => {
      calls.push(p);
      return p;
    });
    expect(out).toBe("a");
    expect(calls).toEqual(["a"]);
  });

  it.each(FAILOVER)("moves on after %s", async code => {
    const out = await withFailover(["a", "b"], async p => {
      if (p === "a") throw new AiProviderError(code);
      return p;
    });
    expect(out).toBe("b");
  });

  it("rethrows a plain Error and ai_secrets_key_invalid at once", async () => {
    for (const err of [new Error("boom"), new AiProviderError("ai_secrets_key_invalid")]) {
      const calls: string[] = [];
      await expect(
        withFailover(["a", "b"], async p => {
          calls.push(p);
          throw err;
        }),
      ).rejects.toBe(err);
      expect(calls).toEqual(["a"]);
    }
  });

  it("throws the last provider's error when all fail", async () => {
    const last = new AiProviderError("provider_rate_limited", 7);
    await expect(
      withFailover(["a", "b"], async p => {
        throw p === "a" ? new AiProviderError("provider_auth_failed") : last;
      }),
    ).rejects.toBe(last);
  });

  it("throws on an empty list", async () => {
    await expect(withFailover([], async () => 1)).rejects.toThrow("no AI provider");
  });
});
