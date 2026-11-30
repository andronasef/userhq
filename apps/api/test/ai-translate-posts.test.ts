import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { schema } from "@userhq/db";
import { SEEDED_STATUSES, SUPPORTED_LOCALES } from "@userhq/types";
import { createTestApp, signedInCookie } from "./support/test-app.js";
import { receiverNetwork } from "./support/webhook-receiver.js";
import { startFakeAiProvider, fieldsOf, targetsOf, defaultTranslation } from "./support/fake-ai-provider.js";
import { AiQueueService } from "../src/ai/queue.service.js";
import { AiTranslationService, normalizeSourceLocale } from "../src/ai/translation.service.js";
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

describe("AI translation of posts and edits (Plan 10-07)", () => {
  let testApp: Awaited<ReturnType<typeof createTestApp>>;
  let fake: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let author: { cookie: string; userId: string };
  let productId: string;
  let statusId: string;
  let seq = 100;
  const WS = "ws-ai-posts";
  const PROD = "board";

  const postRow = async (id: string) => (await testApp.db.select().from(schema.posts).where(eq(schema.posts.id, id)))[0]!;
  const commentRow = async (id: string) =>
    (await testApp.db.select().from(schema.comments).where(eq(schema.comments.id, id)))[0]!;
  const current = (id: string) =>
    waitFor(async () => {
      const r = await postRow(id);
      return r.translatedHash === r.contentHash ? r : null;
    });
  const calls = (needle: string) => fake.requests.filter(q => (fieldsOf(q).title ?? "").includes(needle));

  /** Insert directly (no HTTP, so nothing is enqueued) for tests that call the service. */
  async function insertPost(title: string, description: string | null) {
    const [p] = await testApp.db
      .insert(schema.posts)
      .values({ productId, number: seq++, title, description, statusId, authorId: author.userId, authorIsAdmin: true })
      .returning();
    return p!.id;
  }

  const createViaHttp = (title: string, description?: string) =>
    request(testApp.http)
      .post(`/api/v1/portal/${WS}/${PROD}/posts`)
      .set("Cookie", author.cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send({ title, ...(description ? { description } : {}) });

  const idByNumber = async (n: number) =>
    (await testApp.db.select().from(schema.posts).where(eq(schema.posts.number, n)))[0]!.id;

  beforeAll(async () => {
    fake = await startFakeAiProvider();
    testApp = await createTestApp({ outboundNetwork: receiverNetwork({ deadlineMs: 5_000 }) });
    author = await signedInCookie(testApp.test, { name: "Author", email: "author@ai-posts.test", emailVerified: true });
    const { db } = testApp;
    const [ws] = await db.insert(schema.workspaces).values({ slug: WS, name: WS }).returning();
    await db.insert(schema.workspaceMembers).values({ workspaceId: ws!.id, userId: author.userId, role: "owner" });
    const [prod] = await db
      .insert(schema.products)
      .values({ workspaceId: ws!.id, slug: PROD, name: "Board", accentColor: "#2563EB", nextPostNumber: 1 })
      .returning();
    productId = prod!.id;
    const seeded = await db
      .insert(schema.statuses)
      .values(
        SEEDED_STATUSES.map((s, idx) => ({
          productId,
          name: s.name,
          type: s.type,
          color: s.color,
          position: idx,
          isDefault: s.type === "review",
        }))
      )
      .returning();
    statusId = seeded.find(s => s.isDefault)!.id;
    await db.insert(schema.workspaceAiProviders).values({
      workspaceId: ws!.id,
      baseUrl: fake.baseUrl,
      model: "fake-model",
      apiKeyCiphertext: encryptSecret(secretsKeyFromEnv(testApp.env)!, PROVIDER_KEY, ws!.id),
      apiKeyLast4: PROVIDER_KEY.slice(-4),
    });
    await testApp.app.get(AiQueueService).start();
  });

  beforeEach(() => fake.setHandler(req => ({ content: defaultTranslation(req) })));

  afterAll(async () => {
    await testApp?.close();
    await fake?.close();
  });

  it("a Spanish post is queued after create and translated into the other 12 locales; a null description stays null", async () => {
    fake.setHandler(req => ({ content: defaultTranslation(req, "es") }));
    const res = await createViaHttp("La exportación falla con muchas filas", "Se cierra al seleccionar más de 500 filas.");
    expect(res.status).toBe(201);
    const id = await idByNumber(res.body.number);
    const r = await current(id);
    expect(r.sourceLocale).toBe("es");
    expect(Object.keys(r.translations).sort()).toEqual(SUPPORTED_LOCALES.filter(l => l !== "es").sort());
    expect(r.translations.en).toEqual({
      title: "[en] La exportación falla con muchas filas",
      description: "[en] Se cierra al seleccionar más de 500 filas.",
    });

    const bare = await createViaHttp("Der Export bricht ab");
    const bareRow = await current(await idByNumber(bare.body.number));
    expect(Object.keys(bareRow.translations)).toHaveLength(12);
    for (const t of Object.values(bareRow.translations)) {
      expect(t.title).toMatch(/^\[\w+\] /);
      expect(t.description).toBeNull();
    }
  });

  it("long content is split into 3 calls of 4 or 5 locales and all 12 are stored", async () => {
    const id = await insertPost("Langer Beitrag zum Export", "Ein langer Satz über Exporte. ".repeat(60));
    await testApp.app.get(AiTranslationService).translatePost(id);
    const mine = calls("Langer Beitrag");
    expect(mine).toHaveLength(3);
    for (const q of mine) expect([4, 5]).toContain(targetsOf(q).length);
    expect(mine.flatMap(targetsOf).sort()).toEqual([...SUPPORTED_LOCALES].sort());
    const r = await postRow(id);
    expect(Object.keys(r.translations)).toHaveLength(12);
    expect(r.translatedHash).toBe(r.contentHash);
  });

  it("long content: detection is offered every supported locale, a garbage code is stored as unknown, never as a self-translation", async () => {
    const long = "Ein langer Satz über Exporte. ".repeat(60);
    const first = await insertPost("Erkennung Beitrag eins", long);
    fake.setHandler(req => ({ content: defaultTranslation(req, "pt-BR") }));
    await testApp.app.get(AiTranslationService).translatePost(first);
    const mine = calls("Erkennung Beitrag eins");
    expect(mine).toHaveLength(3);
    const system = mine[0]!.json.messages.find((m: any) => m.role === "system").content as string;
    // The first call only translates into 5 locales, but detection lists all of them.
    for (const l of SUPPORTED_LOCALES) expect(system).toContain(l);
    const r1 = await postRow(first);
    expect(r1.sourceLocale).toBe("pt"); // pt-BR is normalised to its base and is in a later group
    expect(Object.keys(r1.translations)).not.toContain("pt");
    expect(Object.keys(r1.translations)).toHaveLength(12);

    const second = await insertPost("Erkennung Beitrag zwei", long);
    fake.setHandler(req => ({ content: defaultTranslation(req, "123") }));
    await testApp.app.get(AiTranslationService).translatePost(second);
    const r2 = await postRow(second);
    expect(r2.sourceLocale).toBeNull();
    expect(r2.translatedHash).toBe(r2.contentHash);
    expect(Object.keys(r2.translations)).toHaveLength(13);
  });

  it("normalizeSourceLocale keeps any well-formed base language and drops garbage", () => {
    expect(normalizeSourceLocale("it")).toBe("it");
    expect(normalizeSourceLocale(" PT_br ")).toBe("pt");
    expect(normalizeSourceLocale("zh-Hans-CN")).toBe("zh");
    expect(normalizeSourceLocale("fil")).toBe("fil");
    for (const bad of ["und", "123", "xx-YY-zz", "", "english", "i", "mul", "it it"]) expect(normalizeSourceLocale(bad)).toBeNull();
  });

  it("an Italian post and comment keep sourceLocale \"it\", get all 13 translations, and the admin view carries it", async () => {
    fake.setHandler(req => ({ content: defaultTranslation(req, "it") }));
    const res = await createViaHttp("L'esportazione si blocca", "Si chiude con più di 500 righe.");
    expect(res.status).toBe(201);
    const id = await idByNumber(res.body.number);
    const r = await current(id);
    expect(r.sourceLocale).toBe("it");
    expect(Object.keys(r.translations).sort()).toEqual([...SUPPORTED_LOCALES].sort());

    const c = await request(testApp.http)
      .post(`/api/v1/portal/${WS}/${PROD}/posts/${res.body.number}/comments`)
      .set("Cookie", author.cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send({ body: "Confermo, succede anche a me." });
    expect(c.status).toBe(201);
    const cr = await waitFor(async () => {
      const x = await commentRow(c.body.id);
      return x.translatedHash === x.contentHash ? x : null;
    });
    expect(cr.sourceLocale).toBe("it");
    expect(Object.keys(cr.translations).sort()).toEqual([...SUPPORTED_LOCALES].sort());

    const detail = await request(testApp.http)
      .get(`/api/v1/workspaces/${WS}/products/${PROD}/posts/${res.body.number}`)
      .set("Cookie", author.cookie)
      .set("Accept-Language", "en");
    expect(detail.status).toBe(200);
    expect(detail.body.post.sourceLocale).toBe("it");
    expect(detail.body.post.translation.locale).toBe("en");
    expect(detail.body.timeline.find((t: any) => t.comment?.id === c.body.id).comment.sourceLocale).toBe("it");
  });

  it("a locale the provider omits is asked for once more; still missing means the job throws and nothing is stored", async () => {
    const id = await insertPost("Fehlende Sprache Beitrag", "Kurz.");
    fake.setHandler(req => {
      const only = targetsOf(req);
      const reply = JSON.parse(defaultTranslation(req));
      if (only.length > 1) delete reply.translations.fr;
      return { content: JSON.stringify(reply) };
    });
    await testApp.app.get(AiTranslationService).translatePost(id);
    const mine = calls("Fehlende Sprache");
    expect(mine).toHaveLength(2);
    expect(targetsOf(mine[1]!)).toEqual(["fr"]);
    expect((await postRow(id)).translations.fr).toBeDefined();

    const id2 = await insertPost("Dauerhaft fehlende Sprache", "Kurz.");
    fake.setHandler(req => {
      const reply = JSON.parse(defaultTranslation(req));
      delete reply.translations.fr;
      return { content: JSON.stringify(reply) };
    });
    await expect(testApp.app.get(AiTranslationService).translatePost(id2)).rejects.toMatchObject({
      code: "provider_bad_output",
    });
    const r = await postRow(id2);
    expect(r.translations).toEqual({});
    expect(r.translatedHash).toBeNull();
  });

  it("editing a post title or a comment body queues a new job and the new translation replaces the old", async () => {
    const created = await createViaHttp("Erster Titel des Beitrags", "Beschreibung.");
    const id = await idByNumber(created.body.number);
    await current(id);

    const patch = await request(testApp.http)
      .patch(`/api/v1/portal/${WS}/${PROD}/posts/${created.body.number}`)
      .set("Cookie", author.cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send({ title: "Zweiter Titel des Beitrags", description: "Beschreibung.", version: 1 });
    expect(patch.status).toBe(200);
    const after = await waitFor(async () => {
      const r = await postRow(id);
      return r.translatedHash === r.contentHash && r.translations.en?.title.includes("Zweiter") ? r : null;
    });
    expect(after.translations.en!.title).toBe("[en] Zweiter Titel des Beitrags");

    const c = await request(testApp.http)
      .post(`/api/v1/portal/${WS}/${PROD}/posts/${created.body.number}/comments`)
      .set("Cookie", author.cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send({ body: "Alter Kommentartext hier." });
    expect(c.status).toBe(201);
    await waitFor(async () => {
      const r = await commentRow(c.body.id);
      return r.translatedHash === r.contentHash;
    });
    const edit = await request(testApp.http)
      .patch(`/api/v1/portal/${WS}/${PROD}/comments/${c.body.id}`)
      .set("Cookie", author.cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send({ body: "Neuer Kommentartext hier.", version: c.body.version });
    expect(edit.status).toBe(200);
    const edited = await waitFor(async () => {
      const r = await commentRow(c.body.id);
      return r.translatedHash === r.contentHash && r.translations.en?.body.includes("Neuer") ? r : null;
    });
    expect(edited.translations.en!.body).toBe("[en] Neuer Kommentartext hier.");
  });

  it("a row whose translated_hash already equals content_hash makes no provider call", async () => {
    const id = await insertPost("Bereits aktueller Beitrag", "Text.");
    const svc = testApp.app.get(AiTranslationService);
    await svc.translatePost(id);
    const before = fake.requests.length;
    await svc.translatePost(id);
    expect(fake.requests.length).toBe(before);
  });

  it("a failing provider never fails the post create or edit request", async () => {
    fake.setHandler(() => ({ status: 500, json: { error: "boom" } }));
    const res = await createViaHttp("Beitrag trotz Anbieterfehler", "Text.");
    expect(res.status).toBe(201);
    const edit = await request(testApp.http)
      .patch(`/api/v1/portal/${WS}/${PROD}/posts/${res.body.number}`)
      .set("Cookie", author.cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send({ title: "Beitrag trotz Anbieterfehler 2", description: "Text.", version: 1 });
    expect(edit.status).toBe(200);
    // Enqueue is a no-op that never throws once the queue is gone.
    const queue = testApp.app.get(AiQueueService);
    const realDb = (queue as any).db;
    (queue as any).db = { select: () => { throw new Error("db down"); } };
    try {
      await expect(queue.enqueue("post", "00000000-0000-0000-0000-000000000000")).resolves.toBeUndefined();
    } finally {
      (queue as any).db = realDb;
    }
  });

  it("a title edit made while the provider call is in flight is never stored as current (D-09)", async () => {
    const id = await insertPost("Alter Titel im Flug", "Text.");
    let release!: () => void;
    const gate = new Promise<void>(r => (release = r));
    fake.setHandler(req => ({ content: defaultTranslation(req), gate }));
    try {
      const running = testApp.app.get(AiTranslationService).translatePost(id);
      await waitFor(async () => calls("Alter Titel im Flug").length > 0);
      await testApp.db.update(schema.posts).set({ title: "Neuer Titel im Flug" }).where(eq(schema.posts.id, id));
      release();
      await running;
      const r = await postRow(id);
      expect(r.translations).toEqual({});
      expect(r.translatedHash).not.toBe(r.contentHash);
    } finally {
      release();
    }
  });
});
