import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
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
      add: (body: unknown) => run(request(testApp.http).post(`${url}/providers`).send(body as object)),
      put: (id: string, body: unknown) => run(request(testApp.http).put(`${url}/providers/${id}`).send(body as object)),
      del: (id: string) => run(request(testApp.http).delete(`${url}/providers/${id}`)),
      test: (id: string) => run(request(testApp.http).post(`${url}/providers/${id}/test`)),
      move: (id: string, direction: string) => run(request(testApp.http).post(`${url}/providers/${id}/move`).send({ direction })),
      usage: () => run(request(testApp.http).get(`${url}/usage`)),
    };
  }
  const valid = () => ({ baseUrl: fake.baseUrl, model: "gpt-4o-mini", apiKey: KEY });
  const rows = async (id: string) =>
    app.db
      .select()
      .from(schema.workspaceAiProviders)
      .where(eq(schema.workspaceAiProviders.workspaceId, id))
      .orderBy(asc(schema.workspaceAiProviders.position));
  const freshWs = async (label: string, user = admin) => workspace(app, user.userId, `ws-ai-${label}-${Date.now()}`);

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

  it("GET before any provider reports not configured with an empty list", async () => {
    const res = await api(app, admin.cookie, ws.slug).get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ configured: false, secretsKeyConfigured: true, providers: [] });
  });

  it("POST stores an encrypted key and GET returns the mask only", async () => {
    const a = api(app, admin.cookie, ws.slug);
    const res = await a.add(valid());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ configured: true, secretsKeyConfigured: true });
    expect(res.body.providers).toEqual([
      expect.objectContaining({ baseUrl: fake.baseUrl, model: "gpt-4o-mini", apiKeyMask: "…1234", lastTestedAt: null }),
    ]);
    const [stored] = await rows(ws.id);
    expect(stored!.position).toBe(0);
    expect(stored!.apiKeyCiphertext.startsWith("v1:")).toBe(true);
    expect(stored!.apiKeyCiphertext).not.toContain(KEY);
    expect((await a.get()).body.providers[0].apiKeyMask).toBe("…1234");
  });

  it("POST without apiKey is a 400 validation_failed and nothing is stored", async () => {
    const empty = await freshWs("nokey");
    const res = await api(app, admin.cookie, empty.slug).add({ baseUrl: fake.baseUrl, model: "m" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("validation_failed");
    expect(await rows(empty.id)).toHaveLength(0);
  });

  it("PUT without apiKey keeps the old key; another origin without a key is a 400", async () => {
    const a = api(app, admin.cookie, ws.slug);
    const [before] = await rows(ws.id);
    const res = await a.put(before!.id, { baseUrl: fake.baseUrl, model: "another-model" });
    expect(res.status).toBe(200);
    expect(res.body.providers[0]).toMatchObject({ model: "another-model", apiKeyMask: "…1234" });
    const [after] = await rows(ws.id);
    expect(after!.apiKeyCiphertext).toBe(before!.apiKeyCiphertext);
    expect(decryptSecret(secretsKeyFromEnv(app.env)!, after!.apiKeyCiphertext, ws.id)).toBe(KEY);

    const moved = await a.put(before!.id, { baseUrl: "https://example.com/v1", model: "m" });
    expect(moved.status).toBe(400);
    expect(moved.body.code).toBe("ai_api_key_required");
    const [unchanged] = await rows(ws.id);
    expect(unchanged!.baseUrl).toBe(before!.baseUrl);
    expect(unchanged!.apiKeyCiphertext).toBe(before!.apiKeyCiphertext);
    // A new key makes the move legitimate.
    expect((await a.put(before!.id, { baseUrl: "https://example.com/v1", model: "m", apiKey: KEY })).status).toBe(200);
    expect((await rows(ws.id))[0]!.baseUrl).toBe("https://example.com/v1");
    expect((await a.put(before!.id, valid())).status).toBe(200); // restore for the following tests
  });

  it("trims whitespace around the API key before encrypting and masking it", async () => {
    const a = api(app, admin.cookie, ws.slug);
    const [p] = await rows(ws.id);
    const res = await a.put(p!.id, { ...valid(), apiKey: `  ${KEY}\n` });
    expect(res.status).toBe(200);
    expect(res.body.providers[0].apiKeyMask).toBe("…1234");
    expect(decryptSecret(secretsKeyFromEnv(app.env)!, (await rows(ws.id))[0]!.apiKeyCiphertext, ws.id)).toBe(KEY);
  });

  it("a stored key that no longer decrypts tests as ai_secrets_key_invalid and re-entering repairs it", async () => {
    const a = api(app, admin.cookie, ws.slug);
    const [p] = await rows(ws.id);
    await app.db.update(schema.workspaceAiProviders).set({ apiKeyCiphertext: "v1:AAAA:BBBB:CCCC" }).where(eq(schema.workspaceAiProviders.id, p!.id));
    expect((await a.test(p!.id)).body).toMatchObject({ ok: false, code: "ai_secrets_key_invalid" });
    expect((await a.put(p!.id, valid())).status).toBe(200);
    fake.setHandler(() => ({ content: "pong" }));
    expect((await a.test(p!.id)).body).toMatchObject({ ok: true });
  });

  it("rejects unknown properties (strict schema)", async () => {
    const res = await api(app, admin.cookie, ws.slug).add({ ...valid(), apiKeyCiphertext: "v1:a:b:c" });
    expect(res.status).toBe(400);
  });

  it("Test connection: 200 sets that provider's lastTestedAt, 401 maps to provider_auth_failed", async () => {
    const a = api(app, admin.cookie, ws.slug);
    const [p] = await rows(ws.id);
    fake.setHandler(() => ({ content: "pong" }));
    fake.requests.length = 0;
    const ok = await a.test(p!.id);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ ok: true, code: null });
    expect(new Date(ok.body.lastTestedAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect((await a.get()).body.providers[0].lastTestedAt).toBe(ok.body.lastTestedAt);
    expect(fake.requests.at(-1)!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(fake.requests.at(-1)!.json.max_tokens).toBe(1040);

    fake.setHandler(() => ({ status: 401, json: { error: `no ${KEY}` } }));
    expect((await a.test(p!.id)).body).toMatchObject({ ok: false, code: "provider_auth_failed" });
  });

  it("usage: each test is one event naming the provider host, with outcome and tokens and no content", async () => {
    const user = await signedInCookie(app.test, { name: "Usage", emailVerified: true });
    const w = await workspace(app, user.userId, `ws-ai-usage-${Date.now()}`);
    const a = api(app, user.cookie, w.slug);
    expect((await a.usage()).body).toMatchObject({ totals: { requests: 0, failed: 0 }, recent: [] });
    const added = await a.add(valid());
    const id = added.body.providers[0].id as string;
    fake.setHandler(() => ({ content: "pong" }));
    await a.test(id);
    fake.setHandler(() => ({ status: 401, json: {} }));
    await a.test(id);

    const res = await a.usage();
    expect(res.status).toBe(200);
    expect(res.body.totals).toMatchObject({ requests: 2, failed: 1 });
    expect(res.body.daily).toHaveLength(30);
    expect(res.body.daily.at(-1)).toMatchObject({ requests: 2, failed: 1 });
    expect(res.body.byFeature).toEqual([expect.objectContaining({ feature: "test", requests: 2, failed: 1 })]);
    expect(res.body.recent.map((r: { outcome: string }) => r.outcome)).toEqual(["provider_auth_failed", "ok"]);
    expect(res.body.recent[0]).toMatchObject({
      feature: "test",
      model: "gpt-4o-mini",
      productName: null,
      provider: new URL(fake.baseUrl).host,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/pong|sk-test/);
  });

  it("Test connection is throttled to 10 per minute per user", async () => {
    const user = await signedInCookie(app.test, { name: "Throttled", emailVerified: true });
    const w = await workspace(app, user.userId, `ws-ai-throttle-${Date.now()}`);
    const a = api(app, user.cookie, w.slug);
    const id = (await a.add(valid())).body.providers[0].id as string;
    fake.setHandler(() => ({ content: "pong" }));
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await a.test(id)).status);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200));
    expect(statuses[10]).toBe(429);
  });

  it("rejects private/http base URLs by default and metadata addresses always, on POST and PUT", async () => {
    const a = api(app, admin.cookie, ws.slug);
    const [p] = await rows(ws.id);
    for (const baseUrl of ["http://127.0.0.1:1/v1", "https://10.0.0.5/v1", "http://169.254.169.254/v1"]) {
      for (const res of [await a.add({ ...valid(), baseUrl }), await a.put(p!.id, { ...valid(), baseUrl })]) {
        expect(res.status).toBe(400);
        expect(res.body.code).toBe("invalid_url");
      }
    }

    const lax = await createTestApp({ AI_ALLOW_PRIVATE_PROVIDER_URLS: true });
    try {
      const user = await signedInCookie(lax.test, { name: "Lax Admin", emailVerified: true });
      const w = await workspace(lax, user.userId, `ws-ai-lax-${Date.now()}`);
      const l = api(lax, user.cookie, w.slug);
      for (const baseUrl of ["http://169.254.169.254/v1", "http://[fd00:ec2::254]/v1", "https://169.254.10.10/v1"]) {
        const res = await l.add({ ...valid(), baseUrl });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe("invalid_url");
      }
      expect((await l.add({ ...valid(), baseUrl: "http://127.0.0.1:1/v1" })).status).toBe(201);
    } finally {
      await lax.close();
    }
  });

  it("without AI_SECRETS_KEY, POST is a 409 and GET reports not configured", async () => {
    const bare = await createTestApp({ AI_SECRETS_KEY: undefined, outboundNetwork: receiverNetwork({ deadlineMs: 5000 }) });
    try {
      const user = await signedInCookie(bare.test, { name: "Bare Admin", emailVerified: true });
      const w = await workspace(bare, user.userId, `ws-ai-bare-${Date.now()}`);
      const b = api(bare, user.cookie, w.slug);
      const post = await b.add(valid());
      expect(post.status).toBe(409);
      expect(post.body.code).toBe("ai_secrets_key_missing");
      expect((await b.get()).body).toMatchObject({ configured: false, secretsKeyConfigured: false, providers: [] });
      expect((await b.test(randomUUID())).body).toMatchObject({ ok: false, code: "ai_secrets_key_missing" });
    } finally {
      await bare.close();
    }
  });

  it("caps a workspace at 3 providers: the 4th is 409 ai_provider_limit and also under concurrent adds", async () => {
    const w = await freshWs("cap");
    const a = api(app, admin.cookie, w.slug);
    for (let i = 0; i < 3; i++) expect((await a.add({ ...valid(), model: `m${i}` })).status).toBe(201);
    const fourth = await a.add(valid());
    expect(fourth.status).toBe(409);
    expect(fourth.body.code).toBe("ai_provider_limit");
    expect(await rows(w.id)).toHaveLength(3);

    const racing = await freshWs("race");
    const r = api(app, admin.cookie, racing.slug);
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) => r.add({ ...valid(), model: `r${i}` })));
    expect(results.filter(x => x.status === 201)).toHaveLength(3);
    expect(results.filter(x => x.status === 409)).toHaveLength(2);
    expect((await rows(racing.id)).map(x => x.position)).toEqual([0, 1, 2]);
  });

  it("move swaps neighbours, is a no-op at the ends, and delete promotes the backup", async () => {
    const w = await freshWs("order");
    const a = api(app, admin.cookie, w.slug);
    const first = (await a.add({ ...valid(), model: "primary" })).body.providers[0].id as string;
    const second = (await a.add({ ...valid(), model: "backup" })).body.providers[1].id as string;
    const models = (b: { providers: Array<{ model: string }> }) => b.providers.map(p => p.model);

    const up = await a.move(second, "up");
    expect(up.status).toBe(200);
    expect(models(up.body)).toEqual(["backup", "primary"]);
    expect(models((await a.move(second, "up")).body)).toEqual(["backup", "primary"]); // already first
    expect(models((await a.move(first, "down")).body)).toEqual(["backup", "primary"]); // already last
    expect(models((await a.move(second, "down")).body)).toEqual(["primary", "backup"]);
    expect((await a.move(second, "sideways")).status).toBe(400);

    const removed = await a.del(first);
    expect(removed.status).toBe(200);
    expect(models(removed.body)).toEqual(["backup"]);
    expect((await rows(w.id)).map(x => x.position)).toEqual([0]);
  });

  it("an unknown, foreign or non-uuid provider id is 404 on every :id route", async () => {
    const other = await freshWs("foreign");
    const foreign = (await api(app, admin.cookie, other.slug).add(valid())).body.providers[0].id as string;
    const a = api(app, admin.cookie, ws.slug);
    for (const id of [randomUUID(), foreign, "not-a-uuid"]) {
      for (const res of [await a.put(id, valid()), await a.del(id), await a.test(id), await a.move(id, "up")]) {
        expect(res.status).toBe(404);
        expect(res.body.code).toBe("not_found");
      }
    }
    expect(await rows(other.id)).toHaveLength(1);
  });

  it("deleting the only provider leaves the workspace unconfigured and a new key can be saved again", async () => {
    const w = await freshWs("del");
    const a = api(app, admin.cookie, w.slug);
    const id = (await a.add(valid())).body.providers[0].id as string;
    const gone = await a.del(id);
    expect(gone.body).toEqual({ configured: false, secretsKeyConfigured: true, providers: [] });
    const res = await a.add({ ...valid(), apiKey: "sk-test-replaced-wxyz" });
    expect(res.status).toBe(201);
    expect(res.body.providers[0].apiKeyMask).toBe("…wxyz");
  });

  it("never leaks the plaintext key or any ciphertext in any response or log line", async () => {
    const stored = await app.db.select().from(schema.workspaceAiProviders);
    const haystack = seen.join("\n");
    expect(haystack.length).toBeGreaterThan(0);
    expect(haystack).not.toContain(KEY);
    expect(haystack).not.toContain("sk-test-replaced-wxyz");
    for (const r of stored) expect(haystack).not.toContain(r.apiKeyCiphertext);
    expect(haystack).not.toMatch(/v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+/);
  });
});
