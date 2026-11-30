import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { and, eq, isNull } from "drizzle-orm";
import { schema } from "@userhq/db";
import { SEEDED_STATUSES } from "@userhq/types";
import { createTestApp, signedInCookie } from "./support/test-app.js";
import { receiverNetwork } from "./support/webhook-receiver.js";
import { startFakeAiProvider, type FakeAiRequest } from "./support/fake-ai-provider.js";
import { encryptSecret, secretsKeyFromEnv } from "../src/ai/secrets.js";

const KEY = "sk-test-CANARY-assist-abcd1234";
type TestApp = Awaited<ReturnType<typeof createTestApp>>;

const system = (r: FakeAiRequest): string => r.json.messages.find((m: any) => m.role === "system").content;
const user = (r: FakeAiRequest): string => r.json.messages.find((m: any) => m.role === "user").content;
const reply = (body: string, locale = "de") => ({ content: JSON.stringify({ body, locale }) });

describe("Write with AI reply endpoint (Plan 10-09)", () => {
  let app: TestApp;
  let fake: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let admin: { cookie: string; userId: string };
  let wsId: string;
  let productId: string;
  const WS = `ws-assist-${Date.now()}`;
  const PROD = "board";
  const OTHER = "other";
  const seen: string[] = [];

  async function seedWorkspace(testApp: TestApp, userId: string, slug: string, withProvider = true) {
    const { db } = testApp;
    const [ws] = await db.insert(schema.workspaces).values({ slug, name: slug }).returning();
    await db.insert(schema.workspaceMembers).values({ workspaceId: ws!.id, userId, role: "owner" });
    const [prod] = await db
      .insert(schema.products)
      .values({ workspaceId: ws!.id, slug: PROD, name: "Board", accentColor: "#2563EB" })
      .returning();
    const [status] = await db
      .insert(schema.statuses)
      .values({ productId: prod!.id, name: SEEDED_STATUSES[0]!.name, type: SEEDED_STATUSES[0]!.type, color: SEEDED_STATUSES[0]!.color, position: 0, isDefault: true })
      .returning();
    if (withProvider) {
      const secretsKey = secretsKeyFromEnv(testApp.env);
      await db.insert(schema.workspaceAiProviders).values({
        workspaceId: ws!.id,
        baseUrl: fake.baseUrl,
        model: "fake-model",
        apiKeyCiphertext: secretsKey ? encryptSecret(secretsKey, KEY, ws!.id) : "v1:AAAA:AAAA:AAAA",
        apiKeyLast4: KEY.slice(-4),
      });
    }
    return { wsId: ws!.id, productId: prod!.id, statusId: status!.id };
  }

  async function post(pid: string, statusId: string, authorId: string, number: number, title: string, description: string | null, sourceLocale: string | null) {
    const [p] = await app.db
      .insert(schema.posts)
      .values({ productId: pid, number, title, description, statusId, authorId, authorIsAdmin: true, sourceLocale })
      .returning();
    return p!;
  }
  async function comment(postId: string, authorId: string, body: string, sourceLocale: string | null) {
    const [c] = await app.db.insert(schema.comments).values({ postId, authorId, isAdmin: true, body, sourceLocale }).returning();
    return c!;
  }
  const commentCount = async (postId: string) =>
    (await app.db.select().from(schema.comments).where(eq(schema.comments.postId, postId))).length;

  const call = async (testApp: TestApp, cookie: string, ws: string, prod: string, body: unknown) => {
    const res = await request(testApp.http)
      .post(`/api/v1/workspaces/${ws}/products/${prod}/ai/reply`)
      .set("Cookie", cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send(body as object);
    seen.push(res.text ?? "");
    return res;
  };
  const go = (body: unknown) => call(app, admin.cookie, WS, PROD, body);

  let germanPost: Awaited<ReturnType<typeof post>>;
  let plainPost: Awaited<ReturnType<typeof post>>;
  let japaneseComment: Awaited<ReturnType<typeof comment>>;
  let plainComment: Awaited<ReturnType<typeof comment>>;
  let otherProductPost: Awaited<ReturnType<typeof post>>;

  beforeAll(async () => {
    fake = await startFakeAiProvider();
    app = await createTestApp({ outboundNetwork: receiverNetwork({ deadlineMs: 5000 }) });
    admin = await signedInCookie(app.test, { name: "Assist Admin", emailVerified: true });
    const s = await seedWorkspace(app, admin.userId, WS);
    wsId = s.wsId;
    productId = s.productId;
    germanPost = await post(productId, s.statusId, admin.userId, 1, "Export bricht ab", "Stürzt bei vielen Zeilen ab", "de");
    plainPost = await post(productId, s.statusId, admin.userId, 2, "Dark mode", "Please add it", null);
    japaneseComment = await comment(germanPost.id, admin.userId, "ありがとう、待っています", "ja");
    plainComment = await comment(plainPost.id, admin.userId, "Any news?", null);

    const [other] = await app.db
      .insert(schema.products)
      .values({ workspaceId: wsId, slug: OTHER, name: "Other", accentColor: "#2563EB" })
      .returning();
    const [otherStatus] = await app.db
      .insert(schema.statuses)
      .values({ productId: other!.id, name: "Review", type: "review", color: "#EA580C", position: 0, isDefault: true })
      .returning();
    otherProductPost = await post(other!.id, otherStatus!.id, admin.userId, 77, "Only in other", null, "en");
  });

  beforeEach(() => fake.setHandler(() => reply("Danke, wir haben es in 2.3 behoben.")));

  afterAll(async () => {
    await app?.close();
    await fake?.close();
  });

  it("drafts a reply in the post's language from the notes and never posts a comment", async () => {
    const before = await commentCount(germanPost.id);
    const res = await go({ postNumber: 1, notes: "thanks, fixed in 2.3, rollout next week" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ body: "Danke, wir haben es in 2.3 behoben.", locale: "de" });

    const req = fake.requests.at(-1)!;
    expect(system(req)).toContain("German");
    expect(req.json.temperature).toBe(0.4);
    expect(req.json.max_tokens).toBe(3000);
    const u = user(req);
    expect(u).toMatch(/<content[^>]*>[^<]*Export bricht ab[^<]*<\/content>/);
    expect(u).toContain("Stürzt bei vielen Zeilen ab");
    expect(u).toMatch(/<content[^>]*>[^<]*thanks, fixed in 2\.3, rollout next week[^<]*<\/content>/);
    expect(await commentCount(germanPost.id)).toBe(before);
  });

  it("uses the parent comment's locale, and falls back to the item's language when both are unknown", async () => {
    fake.setHandler(() => reply("ありがとうございます。", "ja"));
    const ja = await go({ postNumber: 1, parentCommentId: japaneseComment.id, notes: "we are on it" });
    expect(ja.status).toBe(200);
    expect(ja.body).toEqual({ body: "ありがとうございます。", locale: "ja" });
    const req = fake.requests.at(-1)!;
    expect(system(req)).toContain("Japanese");
    expect(user(req)).toContain("ありがとう、待っています");

    fake.setHandler(() => reply("Bientôt disponible.", "fr"));
    const unknown = await go({ postNumber: 2, parentCommentId: plainComment.id, notes: "soon" });
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual({ body: "Bientôt disponible.", locale: "fr" });
    const second = fake.requests.at(-1)!;
    expect(system(second)).toMatch(/language of the (item|post|comment)/i);
    expect(system(second)).not.toContain("German");
  });

  it("is 409 ai_not_configured with the switch off, with no provider, or without AI_SECRETS_KEY, and calls nothing", async () => {
    const calls = fake.requests.length;

    await app.db.update(schema.products).set({ aiRepliesEnabled: false }).where(eq(schema.products.id, productId));
    const off = await go({ postNumber: 1, notes: "hi" });
    await app.db.update(schema.products).set({ aiRepliesEnabled: true }).where(eq(schema.products.id, productId));
    expect(off.status).toBe(409);
    expect(off.body.code).toBe("ai_not_configured");

    const solo = await signedInCookie(app.test, { name: "No Provider", emailVerified: true });
    const noProviderSlug = `ws-assist-np-${Date.now()}`;
    const np = await seedWorkspace(app, solo.userId, noProviderSlug, false);
    await post(np.productId, np.statusId, solo.userId, 1, "T", null, "en");
    const none = await call(app, solo.cookie, noProviderSlug, PROD, { postNumber: 1, notes: "hi" });
    expect(none.status).toBe(409);
    expect(none.body.code).toBe("ai_not_configured");

    const bare = await createTestApp({ AI_SECRETS_KEY: undefined, outboundNetwork: receiverNetwork({ deadlineMs: 5000 }) });
    try {
      const u = await signedInCookie(bare.test, { name: "Bare", emailVerified: true });
      const slug = `ws-assist-bare-${Date.now()}`;
      const b = await seedWorkspace(bare, u.userId, slug);
      await bare.db.insert(schema.posts).values({ productId: b.productId, number: 1, title: "T", statusId: b.statusId, authorId: u.userId, authorIsAdmin: true });
      const res = await call(bare, u.cookie, slug, PROD, { postNumber: 1, notes: "hi" });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("ai_not_configured");
    } finally {
      await bare.close();
    }

    expect(fake.requests.length).toBe(calls);
  });

  it("is 404 for a post of another product, a foreign or unknown parent comment, a deleted post, and another workspace's route", async () => {
    expect(otherProductPost.number).toBe(77);
    expect((await go({ postNumber: 77, notes: "hi" })).status).toBe(404);
    // a comment that belongs to post 2, asked about post 1
    expect((await go({ postNumber: 1, parentCommentId: plainComment.id, notes: "hi" })).status).toBe(404);
    expect((await go({ postNumber: 1, parentCommentId: crypto.randomUUID(), notes: "hi" })).status).toBe(404);

    await app.db.update(schema.comments).set({ deletedAt: new Date() }).where(eq(schema.comments.id, plainComment.id));
    expect((await go({ postNumber: 2, parentCommentId: plainComment.id, notes: "hi" })).status).toBe(404);
    await app.db.update(schema.comments).set({ deletedAt: null }).where(eq(schema.comments.id, plainComment.id));

    await app.db.update(schema.posts).set({ deletedAt: new Date() }).where(eq(schema.posts.id, plainPost.id));
    expect((await go({ postNumber: 2, notes: "hi" })).status).toBe(404);
    await app.db.update(schema.posts).set({ deletedAt: null }).where(eq(schema.posts.id, plainPost.id));

    const outsider = await signedInCookie(app.test, { name: "Outsider", emailVerified: true });
    const res = await call(app, outsider.cookie, WS, PROD, { postNumber: 1, notes: "hi" });
    expect(res.status).toBe(404);
  });

  it("maps provider failures to ai_* codes and never leaks the key", async () => {
    fake.setHandler(() => ({ status: 429, headers: { "Retry-After": "7" }, json: { error: `slow down ${KEY}` } }));
    const limited = await go({ postNumber: 1, notes: "hi" });
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe("ai_rate_limited");

    fake.setHandler(() => ({ status: 401, json: { error: `bad key ${KEY}` } }));
    const auth = await go({ postNumber: 1, notes: "hi" });
    expect(auth.status).toBe(502);
    expect(auth.body.code).toBe("ai_provider_error");

    fake.setHandler(() => ({ content: "Sure! Here you go." }));
    const prose = await go({ postNumber: 1, notes: "hi" });
    expect(prose.status).toBe(502);
    expect(prose.body.code).toBe("ai_bad_output");

    fake.setHandler(() => ({ content: JSON.stringify({ locale: "de" }) }));
    const noBody = await go({ postNumber: 1, notes: "hi" });
    expect(noBody.status).toBe(502);
    expect(noBody.body.code).toBe("ai_bad_output");

    fake.setHandler(() => ({ content: JSON.stringify({ body: "x".repeat(5001), locale: "de" }) }));
    expect((await go({ postNumber: 1, notes: "hi" })).body.code).toBe("ai_bad_output");

    for (const text of seen) expect(text).not.toContain(KEY);
  });

  it("rejects bad input with 400 and throttles to 20 calls per minute per user", async () => {
    const calls = fake.requests.length;
    expect((await go({ postNumber: 1, notes: "x".repeat(4001) })).status).toBe(400);
    expect((await go({ postNumber: 1, notes: "   " })).status).toBe(400);
    expect((await go({ postNumber: 1 })).status).toBe(400);
    expect((await go({ postNumber: 1, notes: "hi", extra: true })).status).toBe(400);
    expect((await go({ postNumber: 0, notes: "hi" })).status).toBe(400);
    expect((await go({ postNumber: 1, parentCommentId: "nope", notes: "hi" })).status).toBe(400);
    expect(fake.requests.length).toBe(calls);

    const solo = await signedInCookie(app.test, { name: "Throttled", emailVerified: true });
    const slug = `ws-assist-thr-${Date.now()}`;
    const s = await seedWorkspace(app, solo.userId, slug);
    await post(s.productId, s.statusId, solo.userId, 1, "T", null, "en");
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await call(app, solo.cookie, slug, PROD, { postNumber: 1, notes: "hi" })).status);
    expect(statuses.slice(0, 20)).toEqual(Array(20).fill(200));
    expect(statuses[20]).toBe(429);
  });

  it("leaves the posts and comments untouched", async () => {
    const live = await app.db
      .select()
      .from(schema.comments)
      .where(and(eq(schema.comments.postId, germanPost.id), isNull(schema.comments.deletedAt)));
    expect(live.map(c => c.id)).toEqual([japaneseComment.id]);
  });
});
