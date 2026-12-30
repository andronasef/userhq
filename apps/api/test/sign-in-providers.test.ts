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
import {
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
  type KeyObject,
} from "node:crypto";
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

  it("does not start an Apple sign-in", async () => {
    expect((await startSignIn(app, "apple")).status).not.toBe(200);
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

const APPLE_ORIGIN = "https://appleid.apple.com";
const appleKey = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const idTokenKey = generateKeyPairSync("rsa", { modulusLength: 2048 });

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (part: string) =>
  JSON.parse(Buffer.from(part, "base64url").toString());

/** What Apple's token endpoint returns: an RS256 id_token checked against its JWKS. */
function idToken(claims: Record<string, unknown>, key: KeyObject) {
  const now = Math.floor(Date.now() / 1000);
  const data = `${encode({ alg: "RS256", kid: "apple-kid" })}.${encode({
    iss: APPLE_ORIGIN,
    aud: "com.example.web",
    iat: now,
    exp: now + 600,
    ...claims,
  })}`;
  return `${data}.${sign("sha256", Buffer.from(data), key).toString("base64url")}`;
}

describe("Apple sign-in", () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await createTestApp({
      APPLE_CLIENT_ID: "com.example.web",
      APPLE_TEAM_ID: "TEAM123456",
      APPLE_KEY_ID: "KEY1234567",
      APPLE_PRIVATE_KEY: appleKey.privateKey
        .export({ type: "pkcs8", format: "pem" })
        .toString(),
    });
  });
  afterAll(async () => {
    await app.close();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Apple's cross-site form_post, then the same-site GET that Better Auth bounces it to. */
  const callback = async (
    claims: Record<string, unknown>,
    user?: { name: { firstName: string; lastName: string } },
  ) => {
    const start = await startSignIn(app, "apple");
    const secrets: string[] = [];
    stubProvider({
      "https://appleid.apple.com/auth/token": (init) => {
        secrets.push(
          new URLSearchParams(String(init?.body)).get("client_secret") ?? "",
        );
        return {
          access_token: "at",
          token_type: "Bearer",
          expires_in: 3600,
          id_token: idToken(claims, idTokenKey.privateKey),
        };
      },
      "https://appleid.apple.com/auth/keys": () => ({
        keys: [
          {
            ...idTokenKey.publicKey.export({ format: "jwk" }),
            kid: "apple-kid",
            alg: "RS256",
            use: "sig",
          },
        ],
      }),
    });

    const post = await request(app.http)
      .post("/api/auth/callback/apple")
      .set("Origin", APPLE_ORIGIN)
      // Safari and Firefox attach cookies without SameSite to Apple's POST.
      .set("Cookie", "_ga=GA1.1.1")
      .type("form")
      .send({
        code: "abc",
        state: start.state,
        ...(user ? { user: JSON.stringify(user) } : {}),
      });
    expect(post.status).toBe(302);
    const next = new URL(post.headers.location, app.env.PUBLIC_URL);
    expect(next.pathname).toBe("/api/auth/callback/apple");

    const res = await request(app.http)
      .get(next.pathname + next.search)
      .set("Cookie", start.cookie);
    return { res, secret: secrets[0] };
  };

  it("is listed and starts a form_post authorization at appleid.apple.com", async () => {
    expect((await listProviders(app)).body).toEqual({
      providers: ["google", "github", "apple"],
    });

    const { status, url } = await startSignIn(app, "apple");
    expect(status).toBe(200);
    expect(url.host).toBe("appleid.apple.com");
    expect(url.searchParams.get("response_mode")).toBe("form_post");
    expect(url.searchParams.get("redirect_uri")).toBe(
      `${app.env.PUBLIC_URL}/api/auth/callback/apple`,
    );
  });

  it("signs in a relay email through the cross-site callback with an ES256 secret", async () => {
    const email = "abc@privaterelay.appleid.com";
    const { res, secret } = await callback(
      { sub: "apple-1", email, email_verified: "true" },
      { name: { firstName: "Ada", lastName: "Apple" } },
    );

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/after");
    const cookies = setCookiesOf(res);
    expect(
      cookies.some((c) => c.startsWith("better-auth.session_token=")),
    ).toBe(true);
    const outcome = cookies.find((c) => c.startsWith("userhq_auth_outcome="))!;
    expect(decode(outcome.split("=")[1].split(".")[0]).method).toBe("apple");

    const [row] = await usersWithEmail(app, email);
    expect(row).toMatchObject({ name: "Ada Apple", emailVerified: true });

    const [header, payload, signature] = secret.split(".");
    expect(decode(header)).toMatchObject({ alg: "ES256", kid: "KEY1234567" });
    expect(decode(payload)).toMatchObject({
      iss: "TEAM123456",
      sub: "com.example.web",
      aud: APPLE_ORIGIN,
    });
    expect(decode(payload).exp).toBeGreaterThan(Date.now() / 1000);
    expect(
      verify(
        "sha256",
        Buffer.from(`${header}.${payload}`),
        {
          key: createPublicKey(appleKey.privateKey),
          dsaEncoding: "ieee-p1363",
        },
        Buffer.from(signature, "base64url"),
      ),
    ).toBe(true);
  });

  it("signs a fresh client secret instead of letting the first one expire", async () => {
    const claims = {
      sub: "apple-2",
      email: "two@example.test",
      email_verified: true,
    };
    const first = await callback(claims);
    const firstExp = decode(first.secret.split(".")[1]).exp;

    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime((firstExp + 60) * 1000);
    const second = await callback(claims);

    expect(second.res.headers.location).toBe("/after");
    expect(decode(second.secret.split(".")[1]).exp).toBeGreaterThan(firstExp);
  });

  it("names a first-time user without a name, never blank", async () => {
    await callback({
      sub: "apple-3",
      email: "noname@example.test",
      email_verified: true,
    });
    const [row] = await usersWithEmail(app, "noname@example.test");
    expect(row.name).toBe("Apple user");
  });

  it("refuses an unverified email without creating a user", async () => {
    const { res } = await callback({
      sub: "apple-4",
      email: "squat-apple@example.test",
      email_verified: "false",
    });

    expect(res.headers.location).toContain("error=email_not_found");
    expect(await usersWithEmail(app, "squat-apple@example.test")).toHaveLength(
      0,
    );
  });

  it("does not open CORS to Apple's origin", async () => {
    const res = await request(app.http)
      .get("/api/v1/health")
      .set("Origin", APPLE_ORIGIN);
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
