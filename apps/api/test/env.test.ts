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
