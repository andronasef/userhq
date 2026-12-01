import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { schema } from "@userhq/db";
import { SEEDED_STATUSES } from "@userhq/types";
import { createTestApp, signedInCookie } from "./support/test-app.js";
import { receiverNetwork } from "./support/webhook-receiver.js";
import { startFakeAiProvider, type FakeAiReply } from "./support/fake-ai-provider.js";

const KEY_A = "sk-test-CANARY-failover-aaaa";
const KEY_B = "sk-test-CANARY-failover-bbbb";
const reply = (body: string, locale = "en"): FakeAiReply => ({ content: JSON.stringify({ body, locale }) });
const texts = (t: string[]): FakeAiReply => ({ content: JSON.stringify({ texts: t }) });

describe("AI provider failover over HTTP (quick 261201-eq1)", () => {
  let app: Awaited<ReturnType<typeof createTestApp>>;
  let a: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let b: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let admin: { cookie: string; userId: string };
  let wsId: string;
  const WS = `ws-failover-${Date.now()}`;
  const PROD = "board";
  const host = (f: { baseUrl: string }) => new URL(f.baseUrl).host;

  const authed = (t: request.Test) => t.set("Cookie", admin.cookie).set("Origin", app.env.PUBLIC_URL);
  const reply$ = (body: unknown = { postNumber: 1, notes: "thanks" }) =>
    authed(request(app.http).post(`/api/v1/workspaces/${WS}/products/${PROD}/ai/reply`)).send(body as object);
  const entry$ = (over: Record<string, unknown> = {}) =>
    authed(request(app.http).post(`/api/v1/workspaces/${WS}/products/${PROD}/ai/translate-entry`)).send({
      kind: "roadmap",
      sourceLocale: "en",
      targetLocale: "de",
      fields: { publicTitle: "Dark mode" },
      ...over,
    });
  const usageRows = () =>
    app.db.select().from(schema.aiUsageEvents).where(eq(schema.aiUsageEvents.workspaceId, wsId));

  beforeAll(async () => {
    a = await startFakeAiProvider();
    b = await startFakeAiProvider();
    app = await createTestApp({ outboundNetwork: receiverNetwork({ deadlineMs: 5000 }) });
    admin = await signedInCookie(app.test, { name: "Failover Admin", emailVerified: true });
    const { db } = app;
    const [ws] = await db.insert(schema.workspaces).values({ slug: WS, name: WS }).returning();
    wsId = ws!.id;
    await db.insert(schema.workspaceMembers).values({ workspaceId: wsId, userId: admin.userId, role: "owner" });
    const [prod] = await db
      .insert(schema.products)
      .values({
        workspaceId: wsId,
        slug: PROD,
        name: "Board",
        accentColor: "#2563EB",
        locales: { defaultLocale: "en", enabledLocales: ["en", "de"] },
      })
      .returning();
    const [status] = await db
      .insert(schema.statuses)
      .values({ productId: prod!.id, name: SEEDED_STATUSES[0]!.name, type: SEEDED_STATUSES[0]!.type, color: SEEDED_STATUSES[0]!.color, position: 0, isDefault: true })
      .returning();
    await db
      .insert(schema.posts)
      .values({ productId: prod!.id, number: 1, title: "Dark mode", description: "Please", statusId: status!.id, authorId: admin.userId, authorIsAdmin: true, sourceLocale: "en" });

    // The whole path runs over HTTP: A is the primary, B the backup.
    const base = `/api/v1/workspaces/${WS}/ai/providers`;
    for (const [f, apiKey] of [[a, KEY_A], [b, KEY_B]] as const) {
      const res = await authed(request(app.http).post(base)).send({ baseUrl: f.baseUrl, model: "fake-model", apiKey });
      expect(res.status).toBe(201);
    }
  });

  beforeEach(() => {
    a.requests.length = 0;
    b.requests.length = 0;
    a.setHandler(() => reply("draft A"));
    b.setHandler(() => reply("draft B"));
  });

  afterAll(async () => {
    await app?.close();
    await a?.close();
    await b?.close();
  });

  it("writes one usage row per attempt naming the provider host", async () => {
    await app.db.delete(schema.aiUsageEvents).where(eq(schema.aiUsageEvents.workspaceId, wsId));
    a.setHandler(() => ({ status: 503, json: {} }));
    const res = await reply$();
    expect(res.status).toBe(200);
    expect(res.body.body).toBe("draft B");

    // Assist records usage fire-and-forget, so wait for both rows.
    await expect
      .poll(async () => (await usageRows()).map(r => `${r.outcome}@${r.provider}`).sort(), { timeout: 5000 })
      .toEqual([`ok@${host(b)}`, `provider_rate_limited@${host(a)}`].sort());

    const usage = await authed(request(app.http).get(`/api/v1/workspaces/${WS}/ai/usage`));
    expect(usage.body.recent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ outcome: "provider_rate_limited", provider: host(a) }),
        expect.objectContaining({ outcome: "ok", provider: host(b) }),
      ]),
    );
  });

  it("the primary answering means the backup is never called", async () => {
    const res = await reply$();
    expect(res.body.body).toBe("draft A");
    expect(a.requests).toHaveLength(1);
    expect(b.requests).toHaveLength(0);
  });

  const failures: Array<[string, FakeAiReply]> = [
    ["503", { status: 503, json: {} }],
    ["401", { status: 401, json: {} }],
    ["404", { status: 404, json: {} }],
    ["500", { status: 500, json: {} }],
    ["an unparseable answer", { content: "not json at all" }],
  ];
  it.each(failures)("reply: a primary %s fails over to the backup", async (_name, failure) => {
    a.setHandler(() => failure);
    const res = await reply$();
    expect(res.status).toBe(200);
    expect(res.body.body).toBe("draft B");
    expect(a.requests).toHaveLength(1);
    expect(b.requests).toHaveLength(1);
  });

  it("when every provider fails, the last provider's error is the one surfaced", async () => {
    a.setHandler(() => ({ status: 401, json: {} }));
    b.setHandler(() => ({ status: 503, json: {} }));
    const limited = await reply$();
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe("ai_rate_limited");

    a.setHandler(() => ({ status: 503, json: {} }));
    b.setHandler(() => ({ status: 401, json: {} }));
    const failed = await reply$();
    expect(failed.status).toBe(502);
    expect(failed.body.code).toBe("ai_provider_error");
  });

  it("translate-entry: a wrong text count from the primary gives the backup's result", async () => {
    a.setHandler(() => texts([]));
    b.setHandler(() => texts(["Dunkelmodus"]));
    const res = await entry$();
    expect(res.status).toBe(200);
    expect(res.body.fields.publicTitle).toBe("Dunkelmodus");
    expect(a.requests).toHaveLength(1);
    expect(b.requests).toHaveLength(1);
  });

  it("caller and input errors make no provider call", async () => {
    const notEnabled = await entry$({ targetLocale: "ja" });
    expect(notEnabled.status).toBe(400);
    const unknownPost = await reply$({ postNumber: 999, notes: "x" });
    expect(unknownPost.status).toBe(404);
    expect(a.requests).toHaveLength(0);
    expect(b.requests).toHaveLength(0);
  });
});
