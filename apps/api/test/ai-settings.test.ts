import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { ConsoleLogger, Logger } from "@nestjs/common";
import { schema } from "@userhq/db";
import { createTestApp, signedInCookie } from "./support/test-app.js";
import { receiverNetwork } from "./support/webhook-receiver.js";
import { startFakeAiProvider } from "./support/fake-ai-provider.js";
import { decryptSecret, secretsKeyFromEnv } from "../src/ai/secrets.js";

const KEY = "sk-test-CANARY-settings-abcd1234";
type TestApp = Awaited<ReturnType<typeof createTestApp>>;

describe("Workspace AI settings API (Plan 10-05)", () => {
  let app: TestApp;
  let fake: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let admin: { cookie: string; userId: string };
  let ws: { id: string; slug: string };
  const seen: string[] = []; // every response body and log line the suite produced
  const logSpies: Array<ReturnType<typeof vi.spyOn>> = [];

  async function workspace(testApp: TestApp, userId: string, slug: string) {
    const [row] = await testApp.db.insert(schema.workspaces).values({ slug, name: slug }).returning();
    await testApp.db.insert(schema.workspaceMembers).values({ workspaceId: row!.id, userId, role: "owner" });
    return { id: row!.id, slug };
  }

  function api(testApp: TestApp, cookie: string, slug: string) {
    const url = `/api/v1/workspaces/${slug}/ai`;
    const run = async (t: request.Test) => {
      const res = await t.set("Cookie", cookie).set("Origin", testApp.env.PUBLIC_URL);
      seen.push(res.text ?? "", JSON.stringify(res.body ?? {}));
      return res;
    };
    return {
      get: () => run(request(testApp.http).get(url)),
      put: (body: unknown) => run(request(testApp.http).put(url).send(body as object)),
      del: () => run(request(testApp.http).delete(url)),
      test: () => run(request(testApp.http).post(`${url}/test`)),
      usage: () => run(request(testApp.http).get(`${url}/usage`)),
    };
  }
  const valid = () => ({ baseUrl: fake.baseUrl, model: "gpt-4o-mini", apiKey: KEY });
  const row = async (id = ws.id) =>
    (await app.db.select().from(schema.workspaceAiProviders).where(eq(schema.workspaceAiProviders.workspaceId, id)))[0];

  beforeAll(async () => {
    const capture = (...args: unknown[]) => void seen.push(args.map(a => (a instanceof Error ? `${a.message}\n${a.stack}` : String(a))).join(" "));
    for (const target of [Logger.prototype, ConsoleLogger.prototype, Logger] as any[]) {
      for (const method of ["log", "error", "warn", "debug", "verbose", "fatal"]) {
        if (typeof target[method] === "function") logSpies.push(vi.spyOn(target, method).mockImplementation(capture as any));
      }
    }
    fake = await startFakeAiProvider();
    app = await createTestApp({ outboundNetwork: receiverNetwork({ deadlineMs: 5000 }) });
    admin = await signedInCookie(app.test, { name: "AI Admin", emailVerified: true });
    ws = await workspace(app, admin.userId, `ws-ai-${Date.now()}`);
  });

  afterAll(async () => {
    logSpies.forEach(s => s.mockRestore());
    await app?.close();
    await fake?.close();
  });

  it("GET before any save reports not configured", async () => {
    const res = await api(app, admin.cookie, ws.slug).get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      configured: false, baseUrl: null, model: null, apiKeyMask: null, lastTestedAt: null, secretsKeyConfigured: true,
    });
  });

  it("PUT stores an encrypted key and GET returns the mask only", async () => {
    const a = api(app, admin.cookie, ws.slug);
    const res = await a.put(valid());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ configured: true, baseUrl: fake.baseUrl, model: "gpt-4o-mini", apiKeyMask: "…1234" });
    const stored = await row();
    expect(stored!.apiKeyCiphertext.startsWith("v1:")).toBe(true);
    expect(stored!.apiKeyCiphertext).not.toContain(KEY);
    expect((await a.get()).body.apiKeyMask).toBe("…1234");
  });

  it("PUT without apiKey keeps the old key; without a row it is a 400", async () => {
    const a = api(app, admin.cookie, ws.slug);
    const before = await row();
    const res = await a.put({ baseUrl: fake.baseUrl, model: "another-model" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ model: "another-model", apiKeyMask: "…1234" });
    const after = await row();
    expect(after!.apiKeyCiphertext).toBe(before!.apiKeyCiphertext);
    expect(decryptSecret(secretsKeyFromEnv(app.env)!, after!.apiKeyCiphertext, ws.id)).toBe(KEY);

    const empty = await workspace(app, admin.userId, `ws-ai-empty-${Date.now()}`);
    const bad = await api(app, admin.cookie, empty.slug).put({ baseUrl: fake.baseUrl, model: "m" });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("validation_failed");
  });

  it("changing the base URL origin without a new key is a 400 and keeps the old row", async () => {
    const a = api(app, admin.cookie, ws.slug);
    const before = await row();
    const res = await a.put({ baseUrl: "https://example.com/v1", model: "m" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("ai_api_key_required");
    const after = await row();
    expect(after!.baseUrl).toBe(before!.baseUrl);
    expect(after!.apiKeyCiphertext).toBe(before!.apiKeyCiphertext);
    // A new key makes the move legitimate.
    const moved = await a.put({ baseUrl: "https://example.com/v1", model: "m", apiKey: KEY });
    expect(moved.status).toBe(200);
    expect((await row())!.baseUrl).toBe("https://example.com/v1");
    expect((await a.put({ ...valid() })).status).toBe(200); // restore for the following tests
  });

  it("trims whitespace around the API key before encrypting and masking it", async () => {
    const a = api(app, admin.cookie, ws.slug);
    const res = await a.put({ ...valid(), apiKey: `  ${KEY}\n` });
    expect(res.status).toBe(200);
    expect(res.body.apiKeyMask).toBe("…1234");
    expect(decryptSecret(secretsKeyFromEnv(app.env)!, (await row())!.apiKeyCiphertext, ws.id)).toBe(KEY);
  });

  it("a stored key that no longer decrypts is reported as ai_secrets_key_invalid, not as unconfigured", async () => {
    const a = api(app, admin.cookie, ws.slug);
    await a.put(valid());
    await app.db.update(schema.workspaceAiProviders).set({ apiKeyCiphertext: "v1:AAAA:BBBB:CCCC" }).where(eq(schema.workspaceAiProviders.workspaceId, ws.id));
    expect((await a.test()).body).toMatchObject({ ok: false, code: "ai_secrets_key_invalid" });
    expect((await a.put(valid())).status).toBe(200); // entering the key again repairs it
    fake.setHandler(() => ({ content: "pong" }));
    expect((await a.test()).body).toMatchObject({ ok: true });
  });

  it("rejects unknown properties (strict schema)", async () => {
    const res = await api(app, admin.cookie, ws.slug).put({ ...valid(), apiKeyCiphertext: "v1:a:b:c" });
    expect(res.status).toBe(400);
  });

  it("Test connection: 200 sets lastTestedAt, 401 maps to provider_auth_failed", async () => {
    const a = api(app, admin.cookie, ws.slug);
    await a.put(valid());
    fake.setHandler(() => ({ content: "pong" }));
    const ok = await a.test();
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ ok: true, code: null });
    expect(new Date(ok.body.lastTestedAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect((await a.get()).body.lastTestedAt).toBe(ok.body.lastTestedAt);
    expect(fake.requests.at(-1)!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(fake.requests.at(-1)!.json.max_tokens).toBe(1040);

    fake.setHandler(() => ({ status: 401, json: { error: `no ${KEY}` } }));
    const bad = await a.test();
    expect(bad.body).toMatchObject({ ok: false, code: "provider_auth_failed" });
  });

  it("usage: each test connection is one event with its outcome and tokens, and no content", async () => {
    const user = await signedInCookie(app.test, { name: "Usage", emailVerified: true });
    const w = await workspace(app, user.userId, `ws-ai-usage-${Date.now()}`);
    const a = api(app, user.cookie, w.slug);
    expect((await a.usage()).body).toMatchObject({ totals: { requests: 0, failed: 0 }, recent: [] });
    await a.put(valid());
    fake.setHandler(() => ({ content: "pong" }));
    await a.test();
    fake.setHandler(() => ({ status: 401, json: {} }));
    await a.test();

    const res = await a.usage();
    expect(res.status).toBe(200);
    expect(res.body.totals).toMatchObject({ requests: 2, failed: 1 });
    expect(res.body.daily).toHaveLength(30);
    expect(res.body.daily.at(-1)).toMatchObject({ requests: 2, failed: 1 });
    expect(res.body.byFeature).toEqual([expect.objectContaining({ feature: "test", requests: 2, failed: 1 })]);
    expect(res.body.recent.map((r: { outcome: string }) => r.outcome)).toEqual(["provider_auth_failed", "ok"]);
    expect(res.body.recent[0]).toMatchObject({ feature: "test", model: "gpt-4o-mini", productName: null });
    expect(JSON.stringify(res.body)).not.toMatch(/pong|sk-test/);
  });

  it("Test connection is throttled to 10 per minute per user", async () => {
    const user = await signedInCookie(app.test, { name: "Throttled", emailVerified: true });
    const w = await workspace(app, user.userId, `ws-ai-throttle-${Date.now()}`);
    const a = api(app, user.cookie, w.slug);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await a.test()).status);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200));
    expect(statuses[10]).toBe(429);
  });

  it("rejects private/http base URLs by default and metadata addresses always", async () => {
    const a = api(app, admin.cookie, ws.slug);
    for (const baseUrl of ["http://127.0.0.1:1/v1", "https://10.0.0.5/v1", "http://169.254.169.254/v1"]) {
      const res = await a.put({ ...valid(), baseUrl });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("invalid_url");
    }

    const lax = await createTestApp({ AI_ALLOW_PRIVATE_PROVIDER_URLS: true });
    try {
      const user = await signedInCookie(lax.test, { name: "Lax Admin", emailVerified: true });
      const w = await workspace(lax, user.userId, `ws-ai-lax-${Date.now()}`);
      const l = api(lax, user.cookie, w.slug);
      for (const baseUrl of ["http://169.254.169.254/v1", "http://[fd00:ec2::254]/v1", "https://169.254.10.10/v1"]) {
        const res = await l.put({ ...valid(), baseUrl });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe("invalid_url");
      }
      expect((await l.put({ ...valid(), baseUrl: "http://127.0.0.1:1/v1" })).status).toBe(200);
    } finally {
      await lax.close();
    }
  });

  it("without AI_SECRETS_KEY, PUT is a 409 and GET reports not configured", async () => {
    const bare = await createTestApp({ AI_SECRETS_KEY: undefined, outboundNetwork: receiverNetwork({ deadlineMs: 5000 }) });
    try {
      const user = await signedInCookie(bare.test, { name: "Bare Admin", emailVerified: true });
      const w = await workspace(bare, user.userId, `ws-ai-bare-${Date.now()}`);
      const b = api(bare, user.cookie, w.slug);
      const put = await b.put(valid());
      expect(put.status).toBe(409);
      expect(put.body.code).toBe("ai_secrets_key_missing");
      const get = await b.get();
      expect(get.body).toMatchObject({ configured: false, secretsKeyConfigured: false });
      expect((await b.test()).body).toMatchObject({ ok: false, code: "ai_secrets_key_missing" });
    } finally {
      await bare.close();
    }
  });

  it("DELETE removes the settings and a new key can be saved again", async () => {
    const a = api(app, admin.cookie, ws.slug);
    expect((await a.del()).status).toBe(204);
    expect((await a.get()).body).toMatchObject({ configured: false, apiKeyMask: null });
    expect((await a.test()).body).toMatchObject({ ok: false, code: "ai_not_configured" });
    const res = await a.put({ ...valid(), apiKey: "sk-test-replaced-wxyz" });
    expect(res.status).toBe(200);
    expect(res.body.apiKeyMask).toBe("…wxyz");
  });

  it("never leaks the plaintext key or the ciphertext in any response or log line", async () => {
    const stored = await row();
    const haystack = seen.join("\n");
    expect(haystack.length).toBeGreaterThan(0);
    expect(haystack).not.toContain(KEY);
    expect(haystack).not.toContain("sk-test-replaced-wxyz");
    expect(haystack).not.toContain(stored!.apiKeyCiphertext);
    expect(haystack).not.toMatch(/v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+/);
  });
});
