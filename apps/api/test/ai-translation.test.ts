import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import { schema } from "@userhq/db";
import { SEEDED_STATUSES } from "@userhq/types";
import { createTestApp, signedInCookie } from "./support/test-app.js";
import { receiverNetwork } from "./support/webhook-receiver.js";
import { startFakeAiProvider, fieldsOf, defaultTranslation } from "./support/fake-ai-provider.js";
import { AiQueueService } from "../src/ai/queue.service.js";
import { encryptSecret, secretsKeyFromEnv } from "../src/ai/secrets.js";

const PROVIDER_KEY = "sk-test-CANARY-key-0123456789";
const GERMAN = "Die Exportfunktion stürzt ab, wenn ich mehr als 500 Zeilen auswähle.";

async function waitFor<T>(fn: () => Promise<T | null | undefined | false>, ms = 15_000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise(r => setTimeout(r, 100));
  }
}

describe("AI translation tracer (Plan 10-03)", () => {
  let testApp: Awaited<ReturnType<typeof createTestApp>>;
  let fake: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let author: { cookie: string; userId: string };
  let commenter: { cookie: string; userId: string };
  let a: { ws: string; prod: string; post: number };
  let b: { ws: string; prod: string; post: number };

  async function seedWorkspace(slug: string, withProvider: boolean) {
    const { db } = testApp;
    const [ws] = await db.insert(schema.workspaces).values({ slug, name: slug }).returning();
    await db.insert(schema.workspaceMembers).values({ workspaceId: ws!.id, userId: author.userId, role: "owner" });
    const [prod] = await db
      .insert(schema.products)
      .values({ workspaceId: ws!.id, slug: "board", name: "Board", accentColor: "#2563EB", nextPostNumber: 2 })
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
    await db.insert(schema.posts).values({
      productId: prod!.id,
      number: 1,
      title: "Export problems",
      description: "d",
      statusId: seeded.find(s => s.isDefault)!.id,
      authorId: author.userId,
      authorIsAdmin: true,
    });
    if (withProvider) {
      await db.insert(schema.workspaceAiProviders).values({
        workspaceId: ws!.id,
        baseUrl: fake.baseUrl,
        model: "fake-model",
        apiKeyCiphertext: encryptSecret(secretsKeyFromEnv(testApp.env)!, PROVIDER_KEY, ws!.id),
        apiKeyLast4: PROVIDER_KEY.slice(-4),
      });
    }
    return { ws: slug, prod: "board", post: 1 };
  }

  const comment = (w: { ws: string; prod: string; post: number }, body: string) =>
    request(testApp.http)
      .post(`/api/v1/portal/${w.ws}/${w.prod}/posts/${w.post}/comments`)
      .set("Cookie", commenter.cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send({ body });

  const page = (w: { ws: string; prod: string; post: number }, cookie?: string) =>
    request(testApp.http)
      .get(`/api/v1/portal/${w.ws}/${w.prod}/posts/${w.post}`)
      .set("Cookie", [commenter.cookie, ...(cookie ? [cookie] : [])].join("; "));

  const row = async (id: string) =>
    (await testApp.db.select().from(schema.comments).where(eq(schema.comments.id, id)))[0]!;
  const jobsFor = async (id: string) =>
    (
      await testApp.db.execute<{ data: any; state: string }>(
        sql`select data, state from pgboss.job where name = 'ai-translate' and data->>'id' = ${id}`
      )
    ).rows;
  const translated = (id: string) =>
    waitFor(async () => {
      const r = await row(id);
      return r.translatedHash === r.contentHash ? r : null;
    });

  beforeAll(async () => {
    fake = await startFakeAiProvider();
    testApp = await createTestApp({ outboundNetwork: receiverNetwork({ deadlineMs: 5_000 }) });
    author = await signedInCookie(testApp.test, { name: "Author", email: "author@ai-tr.test", emailVerified: true });
    commenter = await signedInCookie(testApp.test, { name: "Hans", email: "hans@ai-tr.test", emailVerified: true });
    a = await seedWorkspace("ws-ai-a", true);
    b = await seedWorkspace("ws-ai-b", false);
    await testApp.app.get(AiQueueService).start();
  });

  afterAll(async () => {
    await testApp?.close();
    await fake?.close();
  });

  it("tracer: German comment is queued, translated by the provider and served in the viewer's locale", async () => {
    const res = await comment(a, GERMAN);
    expect(res.status).toBe(201);
    const id = res.body.id as string;

    const r = await translated(id);
    expect(r.sourceLocale).toBe("de");
    expect(Object.keys(r.translations)).toContain("en");
    expect(Object.keys(r.translations)).not.toContain("de");

    const en = await page(a, "userhq_locale=en");
    const item = en.body.timeline.find((t: any) => t.comment?.id === id);
    expect(item.comment.body).toBe(GERMAN);
    expect(item.comment.sourceLocale).toBe("de");
    expect(item.comment.translation).toEqual({ locale: "en", body: `[en] ${GERMAN}` });

    // Test 2: source-locale reader gets nothing; a locale the product has not enabled still resolves (D-05)
    const de = await page(a, "userhq_locale=de");
    expect(de.body.timeline.find((t: any) => t.comment?.id === id).comment.translation).toBeNull();
    const ja = await page(a, "userhq_locale=ja");
    expect(ja.body.timeline.find((t: any) => t.comment?.id === id).comment.translation?.locale).toBe("ja");

    // Test 3: key only in the Authorization header; job payload is ids only
    const calls = fake.requests.filter(q => fieldsOf(q).body === GERMAN);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers.authorization).toBe(`Bearer ${PROVIDER_KEY}`);
    const user = calls[0]!.json.messages.find((m: any) => m.role === "user").content as string;
    expect(user.startsWith("<content>")).toBe(true);
    expect(user).toContain(GERMAN);
    expect(calls[0]!.body).not.toContain(PROVIDER_KEY);
    expect(calls[0]!.path).toBe("/v1/chat/completions");
    const jobs = await jobsFor(id);
    expect(jobs).toHaveLength(1);
    expect(Object.keys(jobs[0]!.data).sort()).toEqual(["id", "kind"]);
  });

  it("a workspace without a provider enqueues nothing and serves no translation (D-12)", async () => {
    const before = fake.requests.length;
    const res = await comment(b, "Ein Kommentar ohne Anbieter, bitte nicht übersetzen.");
    expect(res.status).toBe(201);
    expect(await jobsFor(res.body.id)).toHaveLength(0);
    const p = await page(b, "userhq_locale=en");
    expect(p.body.timeline.find((t: any) => t.comment?.id === res.body.id).comment.translation).toBeNull();
    expect(fake.requests.length).toBe(before);
  });

  it("emoji-only content is marked translated without a provider call", async () => {
    const before = fake.requests.length;
    const res = await comment(a, "+1 👍");
    const r = await translated(res.body.id);
    expect(r.translations).toEqual({});
    expect(r.sourceLocale).toBeNull();
    expect(fake.requests.length).toBe(before);
  });

  it("an edit between the provider call and the write is never overwritten by the stale result (D-09)", async () => {
    let release!: () => void;
    const gate = new Promise<void>(r => (release = r));
    fake.setHandler(req => ({ content: defaultTranslation(req), gate }));
    try {
      const res = await comment(a, "Dies ist der alte Text des Kommentars.");
      const id = res.body.id as string;
      await waitFor(async () => fake.requests.some(q => fieldsOf(q).body?.includes("alte Text")));
      await testApp.db.update(schema.comments).set({ body: "Neuer Text, nachträglich geändert." }).where(eq(schema.comments.id, id));
      release();
      await waitFor(async () => {
        const jobs = await jobsFor(id);
        return jobs.length > 0 && jobs.every(j => j.state === "completed");
      });
      const r = await row(id);
      expect(r.translations).toEqual({});
      expect(r.translatedHash).not.toBe(r.contentHash);
    } finally {
      release();
      fake.setHandler(req => ({ content: defaultTranslation(req) }));
    }
  });
});
