import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { loadEnv, type Env } from "../src/env.js";
import { getVapidKeys } from "../src/push/push.config.js";

const base = {
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  PUBLIC_URL: "http://localhost:3999",
  BETTER_AUTH_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef",
  GOOGLE_CLIENT_ID: "x",
  GOOGLE_CLIENT_SECRET: "x",
  GITHUB_CLIENT_ID: "x",
  GITHUB_CLIENT_SECRET: "x",
  PLATFORM_OWNER_EMAIL: "owner@test.com",
};
const keys = { VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv" };

describe("VAPID configuration", () => {
  it("production without VAPID keys fails naming both", () => {
    expect(() => loadEnv({ ...base, NODE_ENV: "production" })).toThrow(/VAPID_PUBLIC_KEY.*VAPID_PRIVATE_KEY|VAPID_PRIVATE_KEY.*VAPID_PUBLIC_KEY/);
    expect(() => loadEnv({ ...base, NODE_ENV: "production", VAPID_PUBLIC_KEY: "", VAPID_PRIVATE_KEY: "" })).toThrow(/VAPID_PUBLIC_KEY/);
  });

  it("production with only one key still fails", () => {
    expect(() => loadEnv({ ...base, NODE_ENV: "production", VAPID_PUBLIC_KEY: "pub" })).toThrow(/VAPID_PRIVATE_KEY/);
  });

  it("production with both keys, and development without keys, load", () => {
    expect(loadEnv({ ...base, NODE_ENV: "production", ...keys }).VAPID_PUBLIC_KEY).toBe("pub");
    expect(() => loadEnv({ ...base, NODE_ENV: "development" })).not.toThrow();
  });

  it("getVapidKeys throws in production without keys even after keys were cached", () => {
    // Warm the module cache with ephemeral dev keys first.
    expect(getVapidKeys({ NODE_ENV: "test" } as Env).publicKey.length).toBeGreaterThan(10);
    expect(() => getVapidKeys({ NODE_ENV: "production" } as Env)).toThrow(/VAPID_PUBLIC_KEY.*VAPID_PRIVATE_KEY/);
  });
});

describe("AI configuration", () => {
  const key32 = Buffer.alloc(32, 1).toString("base64");

  it("accepts a 32-byte key, an absent key and an empty key", () => {
    expect(loadEnv({ ...base, AI_SECRETS_KEY: key32 }).AI_SECRETS_KEY).toBe(key32);
    expect(loadEnv({ ...base }).AI_SECRETS_KEY).toBeUndefined();
    expect(loadEnv({ ...base, AI_SECRETS_KEY: "" }).AI_SECRETS_KEY).toBeUndefined();
  });

  it("rejects a key that is not 32 bytes without echoing it", () => {
    const short = Buffer.alloc(31, 1).toString("base64");
    expect(() => loadEnv({ ...base, AI_SECRETS_KEY: short })).toThrow(/AI_SECRETS_KEY/);
    try {
      loadEnv({ ...base, AI_SECRETS_KEY: short });
    } catch (e) {
      expect((e as Error).message).not.toContain(short);
    }
    expect(() => loadEnv({ ...base, AI_SECRETS_KEY: "not base64!!" })).toThrow(/AI_SECRETS_KEY/);
  });

  it("AI_ALLOW_PRIVATE_PROVIDER_URLS defaults false and parses true", () => {
    expect(loadEnv({ ...base }).AI_ALLOW_PRIVATE_PROVIDER_URLS).toBe(false);
    expect(loadEnv({ ...base, AI_ALLOW_PRIVATE_PROVIDER_URLS: "true" }).AI_ALLOW_PRIVATE_PROVIDER_URLS).toBe(true);
  });
});

describe("optional sign-in providers", () => {
  it("fails naming the missing half of a Discord pair", () => {
    expect(() => loadEnv({ ...base, DISCORD_CLIENT_ID: "id" })).toThrow(/Failing keys: DISCORD_CLIENT_SECRET$/);
    expect(() => loadEnv({ ...base, DISCORD_CLIENT_SECRET: "s" })).toThrow(/Failing keys: DISCORD_CLIENT_ID$/);
  });

  it("treats empty Discord values as unset", () => {
    const env = loadEnv({ ...base, DISCORD_CLIENT_ID: "", DISCORD_CLIENT_SECRET: "" });
    expect(env.DISCORD_CLIENT_ID).toBeUndefined();
    expect(env.DISCORD_CLIENT_SECRET).toBeUndefined();
  });
});

describe("Apple sign-in configuration", () => {
  const pem = (namedCurve: string) =>
    generateKeyPairSync("ec", { namedCurve })
      .privateKey.export({ type: "pkcs8", format: "pem" })
      .toString();
  const p8 = pem("prime256v1");
  const apple = {
    APPLE_CLIENT_ID: "com.example.web",
    APPLE_TEAM_ID: "TEAM123456",
    APPLE_KEY_ID: "KEY1234567",
    APPLE_PRIVATE_KEY: p8,
  };
  const messageOf = (source: Record<string, string>) => {
    try {
      loadEnv(source);
    } catch (e) {
      return (e as Error).message;
    }
    return "";
  };

  it("names every missing key of a partial group", () => {
    for (const [key, value] of Object.entries(apple)) {
      const missing = Object.keys(apple).filter((k) => k !== key);
      expect(messageOf({ ...base, [key]: value })).toBe(
        `Invalid environment configuration. Failing keys: ${missing.join(", ")}`,
      );
    }
  });

  it("accepts a .p8 with real newlines or literal backslash-n", () => {
    expect(loadEnv({ ...base, ...apple }).APPLE_PRIVATE_KEY).toBe(p8);
    const oneLine = p8.replaceAll("\n", "\\n");
    expect(loadEnv({ ...base, ...apple, APPLE_PRIVATE_KEY: oneLine }).APPLE_PRIVATE_KEY).toBe(p8);
  });

  it("rejects an unusable key without echoing it", () => {
    for (const bad of ["not-a-private-key", pem("secp384r1")]) {
      const message = messageOf({ ...base, ...apple, APPLE_PRIVATE_KEY: bad });
      expect(message).toBe("Invalid environment configuration. Failing keys: APPLE_PRIVATE_KEY");
      expect(message).not.toContain(bad);
    }
  });
});
