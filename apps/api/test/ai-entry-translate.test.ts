import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { schema } from "@userhq/db";
import { ChangelogTranslationSchema, FaqTranslationSchema, SEEDED_STATUSES, type RichTextDoc } from "@userhq/types";
import { createTestApp, signedInCookie } from "./support/test-app.js";
import { receiverNetwork } from "./support/webhook-receiver.js";
import { startFakeAiProvider, type FakeAiHandler, type FakeAiRequest } from "./support/fake-ai-provider.js";
import { encryptSecret, secretsKeyFromEnv } from "../src/ai/secrets.js";
import { extractDocTexts, rebuildDocTexts } from "../src/ai/assist-prompts.js";
import { withReasoningHeadroom } from "../src/ai/provider-client.js";

const KEY = "sk-test-CANARY-entry-abcd1234";
const CANARY = "CANARY-INTERNAL-7f3c";

/** The strings the prompt builder sent, parsed from the <content> tags of the user message. */
const sent = (r: FakeAiRequest): string[] => {
  const u: string = r.json.messages.find((m: any) => m.role === "user").content;
  return JSON.parse(/<content>\s*([\s\S]*?)\s*<\/content>/.exec(u)![1]!);
};
const prefixAll: FakeAiHandler = r => ({ content: JSON.stringify({ texts: sent(r).map(t => `[de] ${t}`) }) });

const changelogDoc = (): RichTextDoc => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Export is " },
        { type: "text", text: "much faster", marks: [{ type: "bold" }] },
        { type: "text", text: " now. " },
        { type: "text", text: "Read more", marks: [{ type: "link", attrs: { href: "https://example.com/docs" } }] },
      ],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Run " },
        { type: "text", text: "npm start", marks: [{ type: "code" }] },
      ],
    },
    { type: "codeBlock", content: [{ type: "text", text: "const x = 1;" }] },
  ],
});

describe("Translate with AI entry endpoint (Plan 10-09)", () => {
  let app: Awaited<ReturnType<typeof createTestApp>>;
  let fake: Awaited<ReturnType<typeof startFakeAiProvider>>;
  let admin: { cookie: string; userId: string };
  let productId: string;
  const WS = `ws-entry-${Date.now()}`;
  const PROD = "board";

  const call = (body: unknown) =>
    request(app.http)
      .post(`/api/v1/workspaces/${WS}/products/${PROD}/ai/translate-entry`)
      .set("Cookie", admin.cookie)
      .set("Origin", app.env.PUBLIC_URL)
      .send(body as object);
  const changelog = (over: Record<string, unknown> = {}) => ({
    kind: "changelog",
    sourceLocale: "en",
    targetLocale: "de",
    fields: { title: "Faster exports", summary: "Exports now take seconds", content: changelogDoc() },
    ...over,
  });

  beforeAll(async () => {
    fake = await startFakeAiProvider();
    app = await createTestApp({ outboundNetwork: receiverNetwork({ deadlineMs: 5000 }) });
    admin = await signedInCookie(app.test, { name: "Entry Admin", emailVerified: true });
    const { db } = app;
    const [ws] = await db.insert(schema.workspaces).values({ slug: WS, name: WS }).returning();
    await db.insert(schema.workspaceMembers).values({ workspaceId: ws!.id, userId: admin.userId, role: "owner" });
    const [prod] = await db
      .insert(schema.products)
      .values({
        workspaceId: ws!.id,
        slug: PROD,
        name: "Board",
        accentColor: "#2563EB",
        locales: { defaultLocale: "en", enabledLocales: ["en", "de", "ja"] },
      })
      .returning();
    productId = prod!.id;
    const [status] = await db
      .insert(schema.statuses)
      .values({ productId, name: SEEDED_STATUSES[0]!.name, type: SEEDED_STATUSES[0]!.type, color: SEEDED_STATUSES[0]!.color, position: 0, isDefault: true })
      .returning();
    await db.insert(schema.workspaceAiProviders).values({
      workspaceId: ws!.id,
      baseUrl: fake.baseUrl,
      model: "fake-model",
      apiKeyCiphertext: encryptSecret(secretsKeyFromEnv(app.env)!, KEY, ws!.id),
      apiKeyLast4: KEY.slice(-4),
    });
    // A roadmap item whose internal row holds the canary: the endpoint must never read it.
    const [item] = await db
      .insert(schema.roadmapItems)
      .values({ productId, statusId: status!.id, publicTitle: "Dark mode", publicDescription: "Coming this autumn", isPublic: true, rank: "a0" })
      .returning();
    await db.insert(schema.roadmapItemInternals).values({
      itemId: item!.id,
      productId,
      internalTitle: `${CANARY}-title`,
      internalDescription: `${CANARY}-description`,
      internalNotes: `${CANARY}-notes`,
      deadlineText: `${CANARY}-deadline`,
    });
  });

  beforeEach(() => fake.setHandler(prefixAll));

  afterAll(async () => {
    await app?.close();
    await fake?.close();
  });

  it("changelog: sends only translatable text, keeps the rich-text structure, links and code verbatim", async () => {
    const res = await call(changelog());
    expect(res.status).toBe(200);

    const req = fake.requests.at(-1)!;
    const strings = sent(req);
    expect(strings).toEqual(["Faster exports", "Exports now take seconds", "Export is ", "much faster", " now. ", "Read more", "Run "]);
    expect(strings).not.toContain("npm start");
    expect(strings).not.toContain("const x = 1;");
    expect(req.json.temperature).toBe(0.2);
    const chars = strings.reduce((n, t) => n + t.length, 0);
    expect(req.json.max_tokens).toBe(withReasoningHeadroom(Math.min(16000, Math.ceil((chars * 1.3) / 3) + 256)));
    expect(req.json.messages[0].content).toContain("German");

    expect(res.body.kind).toBe("changelog");
    expect(res.body.locale).toBe("de");
    expect(res.body.fields.title).toBe("[de] Faster exports");
    expect(res.body.fields.summary).toBe("[de] Exports now take seconds");
    const expected = changelogDoc();
    const [p1, p2] = expected.content as any[];
    p1.content[0].text = "[de] Export is ";
    p1.content[1].text = "[de] much faster";
    p1.content[2].text = "[de]  now. ";
    p1.content[3].text = "[de] Read more";
    p2.content[0].text = "[de] Run ";
    expect(res.body.fields.content).toEqual(expected);
    expect(res.body.fields.content.content[0].content[3].marks[0].attrs.href).toBe("https://example.com/docs");
    expect(res.body.fields.content.content[1].content[1].text).toBe("npm start");
    expect(res.body.fields.content.content[2].content[0].text).toBe("const x = 1;");
    expect(ChangelogTranslationSchema.safeParse(res.body.fields).success).toBe(true);
  });

  it("changelog: null summary and content are skipped and stay null", async () => {
    const res = await call(changelog({ fields: { title: "Faster exports", summary: null, content: null } }));
    expect(res.status).toBe(200);
    expect(sent(fake.requests.at(-1)!)).toEqual(["Faster exports"]);
    expect(res.body.fields).toEqual({ title: "[de] Faster exports", summary: null, content: null });
  });

  it("faq: translates question and answer into schema-valid fields", async () => {
    const answer: RichTextDoc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Use the reset link." }] }] };
    const res = await call({ kind: "faq", sourceLocale: "en", targetLocale: "ja", fields: { question: "How do I reset my password?", answer } });
    expect(res.status).toBe(200);
    expect(sent(fake.requests.at(-1)!)).toEqual(["How do I reset my password?", "Use the reset link."]);
    expect(res.body.kind).toBe("faq");
    expect(res.body.locale).toBe("ja");
    expect(res.body.fields.question).toBe("[de] How do I reset my password?");
    expect(res.body.fields.answer.content[0].content[0].text).toBe("[de] Use the reset link.");
    expect(FaqTranslationSchema.safeParse(res.body.fields).success).toBe(true);
  });

  it("roadmap: only public text is accepted and sent, and the internal canary never reaches the provider", async () => {
    const before = fake.requests.length;
    const res = await call({
      kind: "roadmap",
      sourceLocale: "en",
      targetLocale: "de",
      fields: { publicTitle: "Dark mode", publicDescription: "Coming this autumn" },
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      kind: "roadmap",
      locale: "de",
      fields: { publicTitle: "[de] Dark mode", publicDescription: "[de] Coming this autumn" },
    });
    expect(fake.requests.length).toBe(before + 1);

    const base = { kind: "roadmap", sourceLocale: "en", targetLocale: "de" };
    expect((await call({ ...base, fields: { publicTitle: "Dark mode", internalNotes: "x" } })).status).toBe(400);
    expect((await call({ ...base, fields: { publicTitle: "Dark mode" }, internalNotes: "x" })).status).toBe(400);
    expect((await call({ ...base, itemId: crypto.randomUUID(), fields: { publicTitle: "Dark mode" } })).status).toBe(400);
    expect(fake.requests.length).toBe(before + 1);

    // The canary lives in the internal row the whole time; no request in this file may carry it.
    const [internal] = await app.db.select().from(schema.roadmapItemInternals).where(eq(schema.roadmapItemInternals.productId, productId));
    expect(internal!.internalNotes).toContain(CANARY);
    for (const r of fake.requests) expect(r.body).not.toContain(CANARY);
  });

  it("rejects a target outside the product's enabled locales or equal to the source with 400", async () => {
    const calls = fake.requests.length;
    expect((await call(changelog({ targetLocale: "fr" }))).status).toBe(400);
    expect((await call(changelog({ targetLocale: "en" }))).status).toBe(400);
    expect((await call(changelog({ targetLocale: "xx" }))).status).toBe(400);
    expect(fake.requests.length).toBe(calls);
  });

  it("is 502 ai_bad_output for a wrong-length or schema-invalid answer, and 409 with the AI translation switch off", async () => {
    fake.setHandler(r => ({ content: JSON.stringify({ texts: sent(r).slice(1) }) }));
    const short = await call(changelog());
    expect(short.status).toBe(502);
    expect(short.body.code).toBe("ai_bad_output");

    fake.setHandler(r => ({ content: JSON.stringify({ texts: sent(r).map(() => "x".repeat(400)) }) }));
    const tooLong = await call(changelog());
    expect(tooLong.status).toBe(502);
    expect(tooLong.body.code).toBe("ai_bad_output");

    fake.setHandler(() => ({ content: "Here is your translation" }));
    expect((await call(changelog())).body.code).toBe("ai_bad_output");

    fake.setHandler(() => ({ status: 429, json: { error: "slow" } }));
    expect((await call(changelog())).body.code).toBe("ai_rate_limited");

    fake.setHandler(prefixAll);
    await app.db.update(schema.products).set({ aiTranslationEnabled: false }).where(eq(schema.products.id, productId));
    const calls = fake.requests.length;
    const off = await call(changelog());
    await app.db.update(schema.products).set({ aiTranslationEnabled: true }).where(eq(schema.products.id, productId));
    expect(off.status).toBe(409);
    expect(off.body.code).toBe("ai_not_configured");
    expect(fake.requests.length).toBe(calls);

    // the replies switch is a different feature and does not gate entry translation
    await app.db.update(schema.products).set({ aiRepliesEnabled: false }).where(eq(schema.products.id, productId));
    const stillOk = await call(changelog());
    await app.db.update(schema.products).set({ aiRepliesEnabled: true }).where(eq(schema.products.id, productId));
    expect(stillOk.status).toBe(200);
  });

  it("extractDocTexts / rebuildDocTexts round-trip with the identity mapping and reject a wrong count", () => {
    const doc = changelogDoc();
    const snapshot = structuredClone(doc);
    const texts = extractDocTexts(doc);
    expect(texts).toEqual(["Export is ", "much faster", " now. ", "Read more", "Run "]);

    const rebuilt = rebuildDocTexts(doc, texts);
    expect(rebuilt).toEqual(doc);
    expect(rebuilt).not.toBe(doc);
    expect(doc).toEqual(snapshot);

    const changed = rebuildDocTexts(doc, texts.map(t => t.toUpperCase()));
    expect(doc).toEqual(snapshot);
    expect((changed.content[0] as any).content[3].marks[0].attrs.href).toBe("https://example.com/docs");
    expect((changed.content[1] as any).content[1].text).toBe("npm start");

    expect(() => rebuildDocTexts(doc, texts.slice(1))).toThrow();
    expect(() => rebuildDocTexts(doc, [...texts, "extra"])).toThrow();
    expect(extractDocTexts({ type: "doc", content: [] })).toEqual([]);
  });
});
