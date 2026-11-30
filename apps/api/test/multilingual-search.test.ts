import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { schema } from "@userhq/db";
import { SEEDED_STATUSES } from "@userhq/types";
import { createTestApp, signedInCookie } from "./support/test-app.js";

describe("Multilingual post search (10-06, D-18)", () => {
  let testApp: Awaited<ReturnType<typeof createTestApp>>;
  let owner: { cookie: string; userId: string };
  let wsSlug: string;
  const prodP = "ml-prod-p";
  const prodQ = "ml-prod-q";

  const portalTitles = async (slug: string, q: string): Promise<string[]> => {
    const res = await request(testApp.http)
      .get(`/api/v1/portal/${wsSlug}/${slug}/posts?q=${encodeURIComponent(q)}&status=all`)
      .set("Origin", testApp.env.PUBLIC_URL);
    expect(res.status).toBe(200);
    return res.body.posts.map((p: { title: string }) => p.title);
  };
  const adminTitles = async (slug: string, q: string): Promise<string[]> => {
    const res = await request(testApp.http)
      .get(`/api/v1/workspaces/${wsSlug}/products/${slug}/posts?q=${encodeURIComponent(q)}`)
      .set("Cookie", owner.cookie);
    expect(res.status).toBe(200);
    return res.body.posts.map((p: { title: string }) => p.title);
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    owner = await signedInCookie(testApp.test, {
      name: "ML Owner",
      email: "owner@ml-search.test",
      emailVerified: true,
    });
    wsSlug = `ws-ml-${Date.now()}`;
    const [ws] = await testApp.db
      .insert(schema.workspaces)
      .values({ slug: wsSlug, name: "ML Workspace" })
      .returning();
    await testApp.db
      .insert(schema.workspaceMembers)
      .values({ workspaceId: ws.id, userId: owner.userId, role: "owner" });

    const seedProduct = async (slug: string) => {
      const [prod] = await testApp.db
        .insert(schema.products)
        .values({ workspaceId: ws.id, slug, name: slug, accentColor: "#2563EB" })
        .returning();
      const sts = await testApp.db
        .insert(schema.statuses)
        .values(
          SEEDED_STATUSES.map((s, idx) => ({
            productId: prod.id,
            name: s.name,
            type: s.type,
            color: s.color,
            position: idx,
            isDefault: s.type === "review",
          })),
        )
        .returning();
      const [cat] = await testApp.db
        .insert(schema.categories)
        .values({ productId: prod.id, name: "Feature" })
        .returning();
      return { prod, statusId: sts.find((s) => s.type === "review")!.id, catId: cat.id };
    };
    const P = await seedProduct(prodP);
    const Q = await seedProduct(prodQ);

    let n = 0;
    const add = (
      seed: typeof P,
      title: string,
      description: string | null,
      translations: Record<string, { title: string; description: string | null }> = {},
    ) =>
      testApp.db.insert(schema.posts).values({
        productId: seed.prod.id,
        number: ++n,
        title,
        description,
        categoryId: seed.catId,
        statusId: seed.statusId,
        authorId: owner.userId,
        translations,
      });

    await add(P, "Dunkelmodus hinzufügen", null, {
      en: { title: "Add dark mode", description: null },
    });
    await add(P, "Export to CSV", null, {
      de: { title: "Nach CSV exportieren", description: null },
    });
    await add(P, "ダークモードを追加", null);
    await add(P, "添加深色模式", null);
    await add(P, "Export feature", null, {
      ja: { title: "エクスポート機能", description: null },
    });
    await add(P, "Widget one", "Use the widget tool");
    await add(P, "Widget two", "Enable dark theme");
    await add(Q, "Dunkelmodus Export", null);
  });

  afterAll(async () => {
    await testApp.close();
  });

  it("finds a post by its original text or any stored translation; title stays original", async () => {
    expect(await portalTitles(prodP, "Dunkel")).toEqual(["Dunkelmodus hinzufügen"]);
    const dark = await portalTitles(prodP, "dark mode");
    expect(dark).toContain("Dunkelmodus hinzufügen");
  });

  it("matches translations on portal and admin lists", async () => {
    expect(await portalTitles(prodP, "exportieren")).toEqual(["Export to CSV"]);
    expect(await adminTitles(prodP, "exportieren")).toEqual(["Export to CSV"]);
  });

  it("matches CJK in the original or a translation", async () => {
    expect(await portalTitles(prodP, "モード")).toEqual(["ダークモードを追加"]);
    expect(await portalTitles(prodP, "深色")).toEqual(["添加深色模式"]);
    expect(await portalTitles(prodP, "エクスポート")).toEqual(["Export feature"]);
    expect(await adminTitles(prodP, "深色")).toEqual(["添加深色模式"]);
  });

  it("treats LIKE wildcards in a CJK query as literals", async () => {
    expect(await portalTitles(prodP, "モ_ド")).toEqual([]);
    // "%" must not act as a wildcard: no title contains a literal "深%".
    expect(await portalTitles(prodP, "深%")).toEqual([]);
  });

  it("never returns posts from another product", async () => {
    expect(await portalTitles(prodP, "Dunkel")).not.toContain("Dunkelmodus Export");
    expect(await adminTitles(prodP, "Dunkel")).not.toContain("Dunkelmodus Export");
    expect(await portalTitles(prodQ, "Dunkel")).toEqual(["Dunkelmodus Export"]);
  });

  it("keeps stop-word-only queries empty", async () => {
    expect(await portalTitles(prodP, "the")).toEqual([]);
    expect(await adminTitles(prodP, "the")).toEqual([]);
  });
});
