import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { schema } from "@userhq/db";
import { createTestApp } from "./support/test-app.js";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

async function startSignIn(app: TestApp, provider: string) {
  const res = await request(app.http)
    .post("/api/auth/sign-in/social")
    .set("Origin", app.env.PUBLIC_URL)
    .send({ provider, callbackURL: "/after", errorCallbackURL: "/login" });
  const url = res.body?.url ? new URL(res.body.url) : null;
  const setCookies = ([] as string[]).concat(res.headers["set-cookie"] ?? []);
  return {
    status: res.status,
    url: url as URL,
    state: url?.searchParams.get("state") ?? "",
    cookie: setCookies.map((c) => c.split(";")[0]).join("; "),
  };
}

/** Answers the provider's own HTTP calls; anything else is a test bug. */
function stubProvider(routes: Record<string, (init?: RequestInit) => unknown>) {
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const match = Object.keys(routes).find((prefix) =>
        url.startsWith(prefix),
      );
      if (!match) throw new Error(`unexpected fetch ${url}`);
      return Response.json(routes[match](init));
    });
}

const listProviders = (app: TestApp) =>
  request(app.http).get("/api/v1/sign-in-providers");

const usersWithEmail = (app: TestApp, email: string) =>
  app.db.select().from(schema.user).where(eq(schema.user.email, email));

const setCookiesOf = (res: request.Response) =>
  ([] as string[]).concat(res.headers["set-cookie"] ?? []);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sign-in providers without optional keys", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it("lists exactly Google and GitHub", async () => {
    const res = await listProviders(app);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ providers: ["google", "github"] });
  });

  it("does not start a Discord sign-in", async () => {
    expect((await startSignIn(app, "discord")).status).not.toBe(200);
  });
});

describe("Discord sign-in", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp({
      DISCORD_CLIENT_ID: "discord-id",
      DISCORD_CLIENT_SECRET: "discord-secret",
    });
  });
  afterAll(async () => {
    await app.close();
  });

  const callback = async (profile: {
    email: string;
    verified: boolean;
    id: string;
  }) => {
    const start = await startSignIn(app, "discord");
    stubProvider({
      "https://discord.com/api/oauth2/token": () => ({
        access_token: "at",
        token_type: "Bearer",
        expires_in: 3600,
        scope: "identify email",
      }),
      "https://discord.com/api/users/": () => ({
        username: "dee",
        global_name: "Dee Cord",
        discriminator: "0",
        avatar: null,
        ...profile,
      }),
    });
    return request(app.http)
      .get(`/api/auth/callback/discord?code=abc&state=${start.state}`)
      .set("Cookie", start.cookie);
  };

  it("is listed and starts a discord.com authorization", async () => {
    expect((await listProviders(app)).body).toEqual({
      providers: ["google", "github", "discord"],
    });

    const { status, url } = await startSignIn(app, "discord");
    expect(status).toBe(200);
    expect(url.host).toBe("discord.com");
    expect(url.searchParams.get("redirect_uri")).toBe(
      `${app.env.PUBLIC_URL}/api/auth/callback/discord`,
    );
    expect(new Set(url.searchParams.get("scope")?.split(/[ +]/))).toEqual(
      new Set(["identify", "email"]),
    );
  });

  it("signs in a verified account and reports the outcome", async () => {
    const res = await callback({
      id: "1001",
      email: "dee@example.test",
      verified: true,
    });

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/after");
    const cookies = setCookiesOf(res);
    expect(
      cookies.some((c) => c.startsWith("better-auth.session_token=")),
    ).toBe(true);
    expect(cookies.some((c) => c.startsWith("userhq_auth_outcome="))).toBe(
      true,
    );
    const rows = await usersWithEmail(app, "dee@example.test");
    expect(rows).toHaveLength(1);
    expect(rows[0].emailVerified).toBe(true);
  });

  it("refuses an unverified email without creating a user", async () => {
    const res = await callback({
      id: "1002",
      email: "squat@example.test",
      verified: false,
    });

    expect(res.status).toBe(302);
    expect(res.headers.location).toContain("error=email_not_found");
    expect(
      setCookiesOf(res).some((c) => c.startsWith("better-auth.session_token=")),
    ).toBe(false);
    expect(await usersWithEmail(app, "squat@example.test")).toHaveLength(0);
  });
});
