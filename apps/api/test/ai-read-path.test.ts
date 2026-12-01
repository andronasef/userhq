import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import { schema } from "@userhq/db";
import { SEEDED_STATUSES } from "@userhq/types";
import { createTestApp, signedInCookie } from "./support/test-app.js";
import { encryptSecret, secretsKeyFromEnv } from "../src/ai/secrets.js";
import { resolveViewerLocale } from "../src/ai/viewer-locale.js";

const WS = "ws-read-path";
const PROD = "board";
const T = {
  en: { title: "Dark mode EN", description: "Please add dark mode EN" },
  ja: { title: "ダークモード JA", description: "ダークモードを追加してください JA" },
  fr: { title: "Mode sombre FR", description: "Ajoutez le mode sombre FR" },
  ko: { title: "다크 모드 KO", description: "다크 모드를 추가해 주세요 KO" },
};

describe("AI read path (Plan 10-10)", () => {
  let testApp: Awaited<ReturnType<typeof createTestApp>>;
  let admin: { cookie: string; userId: string };
  let member: { cookie: string; userId: string };
  let commentId: string;
  let productId: string;
  let workspaceId: string;

  const portalBoard = () => request(testApp.http).get(`/api/v1/portal/${WS}/${PROD}/posts`);
  const portalPost = (n: number) => request(testApp.http).get(`/api/v1/portal/${WS}/${PROD}/posts/${n}`);
  const adminList = () => request(testApp.http).get(`/api/v1/workspaces/${WS}/products/${PROD}/posts`);
  const adminPost = (n: number) => request(testApp.http).get(`/api/v1/workspaces/${WS}/products/${PROD}/posts/${n}`);
  const rowOf = (body: any, n: number) => body.posts.find((p: any) => p.number === n);

  beforeAll(async () => {
    testApp = await createTestApp();
    const { db } = testApp;
    admin = await signedInCookie(testApp.test, { name: "Admin", email: "admin@read-path.test", emailVerified: true });
    member = await signedInCookie(testApp.test, { name: "Member", email: "member@read-path.test", emailVerified: true });

    const [ws] = await db.insert(schema.workspaces).values({ slug: WS, name: WS }).returning();
    workspaceId = ws!.id;
    await db.insert(schema.workspaceMembers).values({ workspaceId, userId: admin.userId, role: "owner" });
    const [prod] = await db
      .insert(schema.products)
      .values({
        workspaceId,
        slug: PROD,
        name: "Board",
        accentColor: "#2563EB",
        nextPostNumber: 4,
        locales: { defaultLocale: "en", enabledLocales: ["en", "fr"] },
      })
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
    const statusId = seeded.find(s => s.isDefault)!.id;

    const base = { productId, statusId, authorId: member.userId, sourceLocale: "de" };
    await db.insert(schema.posts).values([
      { ...base, number: 1, title: "Dunkelmodus", description: "Bitte Dunkelmodus hinzufügen", translations: { en: T.en, ja: T.ja, fr: T.fr, ko: T.ko } },
      { ...base, number: 2, title: "Zweiter Beitrag", description: "x", translations: { ja: T.ja } },
      { ...base, number: 3, sourceLocale: "ja", title: "ダークモード", description: "原文", translations: { ja: T.ja, en: T.en } },
    ]);
    // Mark the translations current: translated_hash = the generated content_hash.
    await db.execute(sql`update posts set translated_hash = content_hash where product_id = ${productId}`);
    // Post 2 is edited afterwards: content_hash moves on, the translation is stale (D-09).
    await db.update(schema.posts).set({ title: "Zweiter Beitrag (bearbeitet)" }).where(sql`product_id = ${productId} and number = 2`);

    const [c] = await db
      .insert(schema.comments)
      .values({
        postId: (await db.select({ id: schema.posts.id }).from(schema.posts).where(sql`product_id = ${productId} and number = 1`))[0]!.id,
        authorId: member.userId,
        body: "Danke!",
        sourceLocale: "de",
        translations: { ja: { body: "ありがとう！" }, en: { body: "Thanks!" } },
      })
      .returning();
    commentId = c!.id;
    await db.execute(sql`update comments set translated_hash = content_hash where id = ${commentId}`);
  });

  afterAll(async () => {
    await testApp?.close();
  });

  it("portal board: viewer-locale translation next to the untouched originals, no other locale leaks", async () => {
    const res = await portalBoard().set("Accept-Language", "ja");
    expect(res.status).toBe(200);
    const row = rowOf(res.body, 1);
    expect(row.translation).toEqual({ locale: "ja", ...T.ja });
    expect(row.title).toBe("Dunkelmodus");
    expect(row.description).toBe("Bitte Dunkelmodus hinzufügen");
    expect(row.sourceLocale).toBe("de");
    expect(res.text).not.toContain('"translations"');
    for (const other of [T.en, T.fr, T.ko]) expect(res.text).not.toContain(other.title);
  });

  it("stale translations and same-locale readers get no translation (D-09)", async () => {
    const ja = await portalBoard().set("Accept-Language", "ja");
    expect(rowOf(ja.body, 2).translation).toBeNull(); // edited after translation
    expect(rowOf(ja.body, 3).translation).toBeNull(); // source language is the viewer language
    const de = await portalBoard().set("Accept-Language", "de");
    expect(rowOf(de.body, 1).translation).toBeNull();
  });

  it("portal post page: anonymous and non-admin viewers get no admin data", async () => {
    const anon = await portalPost(1).set("Accept-Language", "ja");
    expect(anon.status).toBe(200);
    expect(anon.body.post.translation).toEqual({ locale: "ja", ...T.ja });
    expect(anon.body.viewer.aiReplies).toBe(false);
    expect(anon.body.viewer.enabledLocales).toBeNull();
    expect(anon.text).not.toContain('"translations"');

    const signedIn = await portalPost(1).set("Cookie", member.cookie).set("Accept-Language", "ja");
    expect(signedIn.body.viewer.aiReplies).toBe(false);
    expect(signedIn.body.viewer.enabledLocales).toBeNull();
  });

  it("workspace Requests and Comments tabs carry the viewer-locale translation only", async () => {
    const reqs = await request(testApp.http)
      .get(`/api/v1/workspaces/${WS}/requests`)
      .set("Cookie", admin.cookie)
      .set("Accept-Language", "ja");
    expect(reqs.status).toBe(200);
    const byNum = (n: number) => reqs.body.items.find((i: any) => i.number === n);
    expect(byNum(1).translation).toEqual({ locale: "ja", ...T.ja });
    expect(byNum(1).title).toBe("Dunkelmodus");
    expect(byNum(1).sourceLocale).toBe("de");
    expect(byNum(2).translation).toBeNull();
    expect(byNum(3).translation).toBeNull();
    expect(reqs.text).not.toContain('"translations"');
    for (const other of [T.en, T.fr, T.ko]) expect(reqs.text).not.toContain(other.title);

    const comms = await request(testApp.http)
      .get(`/api/v1/workspaces/${WS}/comments`)
      .query({ attention: "all" })
      .set("Cookie", admin.cookie)
      .set("Accept-Language", "ja");
    expect(comms.status).toBe(200);
    const c = comms.body.items.find((i: any) => i.id === commentId);
    expect(c.translation).toEqual({ locale: "ja", body: "ありがとう！" });
    expect(c.body).toBe("Danke!");
    expect(c.post.translation.title).toBe(T.ja.title);
    expect(comms.text).not.toContain("Thanks!");
  });

  it("admin list and detail carry the translation, localized comments and the enabled locales", async () => {
    const list = await adminList().set("Cookie", admin.cookie).set("Accept-Language", "ja");
    expect(list.status).toBe(200);
    expect(rowOf(list.body, 1).translation.locale).toBe("ja");
    expect(rowOf(list.body, 1).translation.title).toBe(T.ja.title);
    expect(rowOf(list.body, 1).sourceLocale).toBe("de");
    expect(list.text).not.toContain('"translations"');

    const detail = await adminPost(1).set("Cookie", admin.cookie).set("Accept-Language", "ja");
    expect(detail.status).toBe(200);
    expect(detail.body.post.translation).toEqual({ locale: "ja", ...T.ja });
    const item = detail.body.timeline.find((t: any) => t.comment?.id === commentId);
    expect(item.comment.translation).toEqual({ locale: "ja", body: "ありがとう！" });
    expect(item.comment.body).toBe("Danke!");
    expect(detail.body.viewer.enabledLocales).toEqual(["en", "fr"]);
    expect(detail.text).not.toContain("Thanks!");
  });

  it("submitter email and location reach signed-in admins on the request page, never API keys or the portal", async () => {
    const email = "member@read-path.test";
    const admin1 = await adminPost(1).set("Cookie", admin.cookie);
    expect(admin1.status).toBe(200);
    expect(admin1.body.post.author.email).toBe(email);
    expect(admin1.body.post.author).toHaveProperty("location");

    const created = await request(testApp.http)
      .post(`/api/v1/workspaces/${WS}/api-keys`)
      .set("Cookie", admin.cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send({ name: "Reader", scopes: ["requests:read"] });
    const viaKey = await adminPost(1).set("Authorization", `Bearer ${created.body.token}`);
    expect(viaKey.status).toBe(200);
    expect(viaKey.text).not.toContain(email);

    expect((await portalPost(1)).text).not.toContain(email);
    expect((await portalPost(1).set("Cookie", member.cookie)).text).not.toContain(email);
  });

  it("aiReplies needs an admin, the product switch and a configured workspace provider", async () => {
    const { db } = testApp;
    await db.insert(schema.workspaceAiProviders).values({
      workspaceId,
      baseUrl: "https://ai.example.test/v1",
      model: "fake-model",
      apiKeyCiphertext: encryptSecret(secretsKeyFromEnv(testApp.env)!, "sk-test-0123456789", workspaceId),
      apiKeyLast4: "6789",
    });
    const both = async () => [
      (await adminPost(1).set("Cookie", admin.cookie)).body.viewer.aiReplies,
      (await portalPost(1).set("Cookie", admin.cookie)).body.viewer.aiReplies,
    ];
    expect(await both()).toEqual([true, true]);

    await db.update(schema.products).set({ aiRepliesEnabled: false }).where(eq(schema.products.id, productId));
    expect(await both()).toEqual([false, false]);

    await db.update(schema.products).set({ aiRepliesEnabled: true }).where(eq(schema.products.id, productId));
    await db.delete(schema.workspaceAiProviders).where(eq(schema.workspaceAiProviders.workspaceId, workspaceId));
    expect(await both()).toEqual([false, false]);
  });

  it("viewer locale order: ?lang, cookie, stored account language, Accept-Language (D-05, D-16)", async () => {
    // cookie beats Accept-Language
    const cookie = await portalBoard().set("Cookie", "userhq_locale=ko").set("Accept-Language", "ja");
    expect(rowOf(cookie.body, 1).translation.locale).toBe("ko");

    // a signed-in user's stored language beats Accept-Language when there is no cookie
    await testApp.db.update(schema.user).set({ locale: "fr" }).where(eq(schema.user.id, member.userId));
    const stored = await portalBoard().set("Cookie", member.cookie).set("Accept-Language", "ja");
    expect(rowOf(stored.body, 1).translation.locale).toBe("fr");
    const storedPage = await portalPost(1).set("Cookie", member.cookie).set("Accept-Language", "ja");
    expect(storedPage.body.post.translation.locale).toBe("fr");

    // the cookie and ?lang still win over the stored value
    const withCookie = await portalBoard().set("Cookie", `${member.cookie}; userhq_locale=ko`).set("Accept-Language", "ja");
    expect(rowOf(withCookie.body, 1).translation.locale).toBe("ko");
    const withQuery = await portalBoard().query({ lang: "en" }).set("Cookie", member.cookie);
    expect(rowOf(withQuery.body, 1).translation.locale).toBe("en");

    // anonymous readers still follow Accept-Language
    const anon = await portalBoard().set("Accept-Language", "ja");
    expect(rowOf(anon.body, 1).translation.locale).toBe("ja");
  });

  it("resolveViewerLocale ignores an unsupported stored language", () => {
    expect(resolveViewerLocale({ user: { locale: "xx" }, headers: { "accept-language": "ja" } })).toBe("ja");
    expect(resolveViewerLocale({ user: { locale: null }, headers: {} })).toBe("en");
    expect(resolveViewerLocale({ user: { locale: "de" }, headers: { "accept-language": "ja" } })).toBe("de");
  });
});
