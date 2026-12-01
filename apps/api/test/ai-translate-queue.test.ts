import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { Logger } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { schema } from "@userhq/db";
import { SEEDED_STATUSES } from "@userhq/types";
import { createTestApp, signedInCookie } from "./support/test-app.js";
import { receiverNetwork } from "./support/webhook-receiver.js";
import { startFakeAiProvider, defaultTranslation } from "./support/fake-ai-provider.js";
import { AiQueueService, MAX_RATE_LIMITED_RESENDS } from "../src/ai/queue.service.js";
import { encryptSecret, secretsKeyFromEnv } from "../src/ai/secrets.js";

const PROVIDER_KEY = "sk-test-CANARY-key-0123456789";

async function waitFor<T>(fn: () => Promise<T | null | undefined | false>, ms = 15_000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise(r => setTimeout(r, 100));
  }
}

describe("AI translation queue (Plan 10-07)", () => {
  let testApp: Awaited<ReturnType<typeof createTestApp>>;
  let fake: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let fake2: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let queue: AiQueueService;
  let author: { cookie: string; userId: string };
  let n = 1;

  interface Ws {
    slug: string;
    wsId: string;
    productId: string;
    statusId: string;
    postId: string;
  }

  /** A workspace with one post whose translation is already current. */
  async function seed(slug: string, opts: { provider?: boolean; enabled?: boolean } = {}): Promise<Ws> {
    const { db } = testApp;
    const [ws] = await db.insert(schema.workspaces).values({ slug, name: slug }).returning();
    await db.insert(schema.workspaceMembers).values({ workspaceId: ws!.id, userId: author.userId, role: "owner" });
    const [prod] = await db
      .insert(schema.products)
      .values({
        workspaceId: ws!.id,
        slug: "board",
        name: "Board",
        accentColor: "#2563EB",
        nextPostNumber: 2,
        aiTranslationEnabled: opts.enabled ?? true,
      })
      .returning();
    const seeded = await db
      .insert(schema.statuses)
      .values(
        SEEDED_STATUSES.map((s, idx) => ({
          productId: prod!.id,
          name: s.name,
          type: s.type,
          color: s.color,
          position: idx,
          isDefault: s.type === "review",
        }))
      )
      .returning();
    const statusId = seeded.find(s => s.isDefault)!.id;
    const out: Ws = { slug, wsId: ws!.id, productId: prod!.id, statusId, postId: "" };
    out.postId = await insertPost(out, "Export problems", 1, { current: true });
    if (opts.provider ?? true) {
      await db.insert(schema.workspaceAiProviders).values({
        workspaceId: ws!.id,
        baseUrl: fake.baseUrl,
        model: "fake-model",
        apiKeyCiphertext: encryptSecret(secretsKeyFromEnv(testApp.env)!, PROVIDER_KEY, ws!.id),
        apiKeyLast4: PROVIDER_KEY.slice(-4),
      });
    }
    return out;
  }

  async function insertPost(
    w: Ws,
    title: string,
    number: number,
    o: { current?: boolean; createdAt?: Date; deleted?: boolean; mergedInto?: string } = {}
  ) {
    const [p] = await testApp.db
      .insert(schema.posts)
      .values({
        productId: w.productId,
        number,
        title,
        description: "d",
        statusId: w.statusId,
        authorId: author.userId,
        authorIsAdmin: true,
        createdAt: o.createdAt,
        deletedAt: o.deleted ? new Date() : null,
        mergedIntoId: o.mergedInto ?? null,
      })
      .returning();
    if (o.current) await testApp.db.execute(sql`update posts set translated_hash = content_hash where id = ${p!.id}`);
    return p!.id;
  }

  async function insertComment(
    w: Ws,
    o: { postId?: string; hash?: "null" | "stale" | "current"; createdAt?: Date; deleted?: boolean } = {}
  ) {
    const [c] = await testApp.db
      .insert(schema.comments)
      .values({
        postId: o.postId ?? w.postId,
        authorId: author.userId,
        body: `Kommentar Nummer ${n++} zum Export`,
        createdAt: o.createdAt,
        deletedAt: o.deleted ? new Date() : null,
      })
      .returning();
    if (o.hash === "current") await testApp.db.execute(sql`update comments set translated_hash = content_hash where id = ${c!.id}`);
    if (o.hash === "stale") await testApp.db.execute(sql`update comments set translated_hash = 'stale' where id = ${c!.id}`);
    return c!.id;
  }

  /** A second provider (position 1) on the second fake. */
  async function addBackup(w: Ws, o: { badKey?: boolean } = {}) {
    await testApp.db.insert(schema.workspaceAiProviders).values({
      workspaceId: w.wsId,
      position: 1,
      baseUrl: fake2.baseUrl,
      model: "backup-model",
      apiKeyCiphertext: o.badKey ? "v1:AAAA:BBBB:CCCC" : encryptSecret(secretsKeyFromEnv(testApp.env)!, PROVIDER_KEY, w.wsId),
      apiKeyLast4: PROVIDER_KEY.slice(-4),
    });
  }
  const usageOf = (w: Ws) =>
    testApp.db.select().from(schema.aiUsageEvents).where(eq(schema.aiUsageEvents.workspaceId, w.wsId));
  const host = (f: { baseUrl: string }) => new URL(f.baseUrl).host;

  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
  const jobs = async (id: string) =>
    (
      await testApp.db.execute<{ state: string; retry_count: number; data: any; ahead: number }>(
        sql`select state, retry_count, data, extract(epoch from (start_after - now())) as ahead
            from pgboss.job where name = 'ai-translate' and data->>'id' = ${id}`
      )
    ).rows;
  const comment = (w: Ws, body: string) =>
    request(testApp.http)
      .post(`/api/v1/portal/${w.slug}/board/posts/1/comments`)
      .set("Cookie", author.cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send({ body });

  beforeAll(async () => {
    fake = await startFakeAiProvider();
    fake2 = await startFakeAiProvider();
    testApp = await createTestApp({ outboundNetwork: receiverNetwork({ deadlineMs: 5_000 }) });
    author = await signedInCookie(testApp.test, { name: "Author", email: "author@ai-queue.test", emailVerified: true });
    queue = testApp.app.get(AiQueueService);
    await queue.start();
  });

  beforeEach(() => {
    fake.setHandler(req => ({ content: defaultTranslation(req) }));
    fake2.setHandler(req => ({ content: defaultTranslation(req) }));
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await testApp?.close();
    await fake?.close();
    await fake2?.close();
  });

  it("creates the ai-translate queue with retries and backoff, and schedules the 12-hour sweep", async () => {
    const q = (
      await testApp.db.execute<any>(
        sql`select policy, retry_limit, retry_delay, retry_backoff, retry_delay_max from pgboss.queue where name = 'ai-translate'`
      )
    ).rows[0];
    expect(q).toMatchObject({ policy: "stately", retry_limit: 8, retry_delay: 30, retry_backoff: true, retry_delay_max: 3600 });
    const sweepQ = (await testApp.db.execute<any>(sql`select policy from pgboss.queue where name = 'ai-translate-sweep'`)).rows[0];
    expect(sweepQ.policy).toBe("singleton");
    const sched = (
      await testApp.db.execute<any>(sql`select cron, timezone from pgboss.schedule where name = 'ai-translate-sweep'`)
    ).rows[0];
    expect(sched).toMatchObject({ cron: "0 */12 * * *", timezone: "UTC" });
  });

  it("a 429 completes the job and re-sends it after max(Retry-After, 30 s), at most 10 times", async () => {
    const a = await seed("ws-q-429");
    const id = await insertComment(a);
    fake.setHandler(() => ({ status: 429, headers: { "Retry-After": "42" }, json: { error: "slow down" } }));
    await expect(queue.handle({ kind: "comment", id })).resolves.toBeUndefined();
    const [resent] = await jobs(id);
    expect(resent!.state).toBe("created");
    expect(Number(resent!.ahead)).toBeGreaterThan(40);
    expect(resent!.data).toEqual({ kind: "comment", id, rateLimitedCount: 1 });

    // No Retry-After: the 30 s floor applies.
    const a2 = await seed("ws-q-429b");
    const id2 = await insertComment(a2);
    fake.setHandler(() => ({ status: 429, json: { error: "slow down" } }));
    await queue.handle({ kind: "comment", id: id2 });
    expect(Number((await jobs(id2))[0]!.ahead)).toBeGreaterThan(28);

    // At the cap the error is rethrown for pg-boss's own retry, and nothing new is queued.
    const a3 = await seed("ws-q-429c");
    const id3 = await insertComment(a3);
    await expect(
      queue.handle({ kind: "comment", id: id3, rateLimitedCount: MAX_RATE_LIMITED_RESENDS })
    ).rejects.toMatchObject({ code: "provider_rate_limited" });
    expect(await jobs(id3)).toHaveLength(0);
  });

  it("a 429 pauses the whole workspace: its other jobs are deferred without a provider call, other workspaces are untouched", async () => {
    const a = await seed("ws-q-pause");
    const first = await insertComment(a);
    const second = await insertComment(a);
    fake.setHandler(() => ({ status: 429, headers: { "Retry-After": "120" }, json: { error: "slow down" } }));
    await queue.handle({ kind: "comment", id: first });

    const before = fake.requests.length;
    await expect(queue.handle({ kind: "comment", id: second })).resolves.toBeUndefined();
    expect(fake.requests.length).toBe(before);
    const [deferred] = await jobs(second);
    expect(deferred!.state).toBe("created");
    expect(Number(deferred!.ahead)).toBeGreaterThan(100);
    expect(deferred!.data).toEqual({ kind: "comment", id: second }); // not counted as a rate-limit retry

    const other = await seed("ws-q-pause-other");
    const otherId = await insertComment(other);
    fake.setHandler(req => ({ content: defaultTranslation(req) }));
    await queue.handle({ kind: "comment", id: otherId });
    expect(fake.requests.length).toBe(before + 1);
  });

  it("another provider failure puts the job in retry with a backoff delay (pg-boss counts the retry when it re-fetches)", async () => {
    const a = await seed("ws-q-500");
    fake.setHandler(() => ({ status: 500, json: { error: "boom" } }));
    const res = await comment(a, "Ein Kommentar, den der Anbieter nicht übersetzt.");
    expect(res.status).toBe(201);
    const j = await waitFor(async () => (await jobs(res.body.id)).find(x => x.state === "retry"));
    expect(j.retry_count).toBe(0);
    expect(Number(j.ahead)).toBeGreaterThan(25);
  });

  it("a rejected key completes the job without retrying and logs only the code", async () => {
    const a = await seed("ws-q-401");
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
    fake.setHandler(() => ({ status: 401, json: { error: "bad key" } }));
    const id = await insertComment(a);
    await expect(queue.handle({ kind: "comment", id })).resolves.toBeUndefined();
    const line = warn.mock.calls.map(c => String(c[0])).find(l => l.includes("provider_auth_failed"));
    expect(line).toBeDefined();
    expect(line).not.toContain(PROVIDER_KEY);
    expect(await jobs(id)).toHaveLength(0);

    const res = await comment(a, "Noch ein Kommentar für den Schlüsseltest.");
    const done = await waitFor(async () => (await jobs(res.body.id)).find(x => x.state === "completed"));
    expect(done.retry_count).toBe(0);
  });

  it("a stored key that no longer decrypts completes the job without retrying and logs only the code", async () => {
    const a = await seed("ws-q-badkey");
    await testApp.db
      .update(schema.workspaceAiProviders)
      .set({ apiKeyCiphertext: "v1:AAAA:BBBB:CCCC" })
      .where(eq(schema.workspaceAiProviders.workspaceId, a.wsId));
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
    const before = fake.requests.length;
    const id = await insertComment(a);
    await expect(queue.handle({ kind: "comment", id })).resolves.toBeUndefined();
    expect(warn.mock.calls.map(c => String(c[0])).some(l => l.includes("ai_secrets_key_invalid"))).toBe(true);
    expect(fake.requests.length).toBe(before);
    expect(await jobs(id)).toHaveLength(0);
  });

  it("a product with AI translation off, or a workspace without a provider, gets no jobs and no provider calls (D-12)", async () => {
    const off = await seed("ws-q-off", { enabled: false });
    const none = await seed("ws-q-none", { provider: false });
    const before = fake.requests.length;
    for (const w of [off, none]) {
      const res = await comment(w, "Ein Kommentar, der nicht übersetzt werden darf.");
      expect(res.status).toBe(201);
      expect(await jobs(res.body.id)).toHaveLength(0);
    }
    // A job queued before the switch was turned off completes without a request.
    const on = await seed("ws-q-late");
    const id = await insertComment(on);
    await testApp.db.update(schema.products).set({ aiTranslationEnabled: false }).where(eq(schema.products.id, on.productId));
    await expect(queue.handle({ kind: "comment", id })).resolves.toBeUndefined();
    expect(fake.requests.length).toBe(before);
  });

  it("sweep re-queues missing and stale translations, newest first, per workspace, and skips the rest", async () => {
    fake.setHandler(() => ({ status: 500, json: { error: "keep rows stale" } }));
    const s = await seed("ws-q-sweep");
    const other = await seed("ws-q-sweep-noprov", { provider: false });
    const n1 = await insertComment(s, { createdAt: minutesAgo(40) });
    const n2 = await insertComment(s, { createdAt: minutesAgo(30) });
    const n3 = await insertComment(s, { createdAt: minutesAgo(20) });
    const stale = await insertComment(s, { hash: "stale", createdAt: minutesAgo(10) });
    await insertComment(s, { hash: "current", createdAt: minutesAgo(5) });
    const deleted = await insertComment(s, { deleted: true });
    const mergedPost = await insertPost(s, "Merged away", 50, { mergedInto: s.postId });
    const onMerged = await insertComment(s, { postId: mergedPost });
    const foreign = await insertComment(other);
    const mine = new Set([n1, n2, n3, stale, deleted, onMerged, foreign]);
    const p1 = await insertPost(s, "Beitrag eins", 51, { createdAt: minutesAgo(20) });
    const p2 = await insertPost(s, "Beitrag zwei", 52, { createdAt: minutesAgo(10) });
    const pDeleted = await insertPost(s, "Gelöscht", 53, { deleted: true });
    const pForeign = await insertPost(other, "Fremder Beitrag", 54);

    const capped = await queue.sweep(2);
    expect(capped.comment.filter(c => mine.has(c))).toEqual([stale, n3]);
    expect(capped.post.filter(p => [p1, p2, pDeleted, pForeign, mergedPost].includes(p))).toEqual([p2, p1]);
    expect(await jobs(stale)).toHaveLength(1);
    expect(await jobs(n3)).toHaveLength(1);
    expect(await jobs(n1)).toHaveLength(0);

    const all = await queue.sweep();
    expect(all.comment.filter(c => mine.has(c))).toEqual([stale, n3, n2, n1]);
    expect(await jobs(n1)).toHaveLength(1);
    for (const id of [deleted, onMerged, foreign]) expect(await jobs(id)).toHaveLength(0);
    expect(all.post).not.toContain(pForeign);
    expect(all.post).not.toContain(pDeleted);
    expect(all.post).not.toContain(mergedPost);
  });

  it("manual sweep for one workspace queues only that workspace's rows", async () => {
    fake.setHandler(() => ({ status: 500, json: { error: "keep rows stale" } }));
    const a = await seed("ws-q-manual-a");
    const b = await seed("ws-q-manual-b");
    const none = await seed("ws-q-manual-none", { provider: false });
    const aComments = [await insertComment(a), await insertComment(a)];
    const aPost = await insertPost(a, "Neu", 60);
    const bComment = await insertComment(b);
    const bPost = await insertPost(b, "Fremd", 61);

    const found = await queue.sweep(undefined, a.wsId);
    expect(new Set(found.comment)).toEqual(new Set(aComments));
    expect(found.post).toEqual([aPost]);
    for (const id of [...aComments, aPost]) expect(await jobs(id)).toHaveLength(1);
    for (const id of [bComment, bPost]) expect(await jobs(id)).toHaveLength(0);

    const post = (slug: string) =>
      request(testApp.http)
        .post(`/api/v1/workspaces/${slug}/ai/sweep`)
        .set("Cookie", author.cookie)
        .set("Origin", testApp.env.PUBLIC_URL)
        .send({});
    const ok = await post(a.slug);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ comments: 2, posts: 1 });
    for (const id of [bComment, bPost]) expect(await jobs(id)).toHaveLength(0);

    const res = await post(none.slug);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("ai_not_configured");
  });
  it("a primary 503 is rescued by the backup: one usage row per attempt, naming each provider", async () => {
    const w = await seed("ws-q-failover");
    await addBackup(w);
    const id = await insertComment(w);
    fake.setHandler(() => ({ status: 503, json: { error: "overloaded" } }));
    await expect(queue.handle({ kind: "comment", id })).resolves.toBeUndefined();
    expect(fake2.requests.length).toBeGreaterThan(0);
    const [c] = await testApp.db.select().from(schema.comments).where(eq(schema.comments.id, id));
    expect(c!.translatedHash).toBe(c!.contentHash);
    const rows = (await usageOf(w)).filter(r => r.feature === "translate_comment");
    expect(rows.map(r => `${r.outcome}@${r.provider}`).sort()).toEqual(
      [`provider_rate_limited@${host(fake)}`, `ok@${host(fake2)}`].sort(),
    );
    expect(await jobs(id)).toHaveLength(0);
  });

  it("a primary 429 rescued by a backup sets no pause; only an all-providers 429 pauses and re-sends", async () => {
    const w = await seed("ws-q-429-rescued");
    await addBackup(w);
    const first = await insertComment(w);
    const second = await insertComment(w);
    fake.setHandler(() => ({ status: 429, headers: { "Retry-After": "120" }, json: { error: "slow down" } }));
    await expect(queue.handle({ kind: "comment", id: first })).resolves.toBeUndefined();
    expect(await jobs(first)).toHaveLength(0); // completed, no delayed copy
    const before = fake.requests.length;
    await queue.handle({ kind: "comment", id: second });
    expect(fake.requests.length).toBeGreaterThan(before); // no pause: the primary is tried right away
    expect(await jobs(second)).toHaveLength(0);

    const all = await seed("ws-q-429-all");
    await addBackup(all);
    const id = await insertComment(all);
    fake2.setHandler(() => ({ status: 429, headers: { "Retry-After": "42" }, json: { error: "slow down" } }));
    await expect(queue.handle({ kind: "comment", id })).resolves.toBeUndefined();
    const [resent] = await jobs(id);
    expect(resent!.data).toEqual({ kind: "comment", id, rateLimitedCount: 1 });
    const other = await insertComment(all);
    const calls = fake.requests.length + fake2.requests.length;
    await queue.handle({ kind: "comment", id: other });
    expect(fake.requests.length + fake2.requests.length).toBe(calls); // the workspace is paused
    expect((await jobs(other))[0]!.state).toBe("created");
  });

  it("when every saved key is unreadable the job completes without retrying and makes no provider call", async () => {
    const w = await seed("ws-q-allbad");
    await testApp.db
      .update(schema.workspaceAiProviders)
      .set({ apiKeyCiphertext: "v1:AAAA:BBBB:CCCC" })
      .where(eq(schema.workspaceAiProviders.workspaceId, w.wsId));
    await addBackup(w, { badKey: true });
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
    const before = fake.requests.length + fake2.requests.length;
    const id = await insertComment(w);
    await expect(queue.handle({ kind: "comment", id })).resolves.toBeUndefined();
    expect(warn.mock.calls.map(c => String(c[0])).some(l => l.includes("ai_secrets_key_invalid"))).toBe(true);
    expect(fake.requests.length + fake2.requests.length).toBe(before);
    expect(await jobs(id)).toHaveLength(0);
    expect(await usageOf(w)).toHaveLength(0);
  });

  it("sweep never multiplies rows by the provider count", async () => {
    fake.setHandler(() => ({ status: 500, json: { error: "keep rows stale" } }));
    const w = await seed("ws-q-sweep-multi");
    await addBackup(w);
    const ids = [await insertComment(w), await insertComment(w), await insertComment(w)];
    const found = await queue.sweep(2, w.wsId);
    expect(found.comment).toHaveLength(2);
    expect(new Set(found.comment).size).toBe(2);
    for (const id of found.comment) expect(ids).toContain(id);
  });
});
