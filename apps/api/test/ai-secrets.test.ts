import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, secretsKeyFromEnv } from "../src/ai/secrets.js";

const key = randomBytes(32);
const plain = "sk-super-secret-value-1234";
const ws = "11111111-1111-1111-1111-111111111111";

describe("ai secrets", () => {
  it("round trips with a v1 four-part envelope and a random IV", () => {
    const a = encryptSecret(key, plain, ws);
    expect(a.startsWith("v1:")).toBe(true);
    expect(a.split(":")).toHaveLength(4);
    expect(decryptSecret(key, a, ws)).toBe(plain);
    expect(encryptSecret(key, plain, ws)).not.toBe(a);
  });

  it("fails on wrong AAD or a tampered tag, without leaking plaintext or envelope", () => {
    const env = encryptSecret(key, plain, ws);
    const [v, iv, tag, ct] = env.split(":") as [string, string, string, string];
    const t = Buffer.from(tag, "base64");
    t[0] = t[0]! ^ 0xff;
    const tampered = [v, iv, t.toString("base64"), ct].join(":");
    const bad: Array<() => unknown> = [
      () => decryptSecret(key, env, "22222222-2222-2222-2222-222222222222"),
      () => decryptSecret(key, tampered, ws),
      () => decryptSecret(key, "garbage", ws),
      () => decryptSecret(randomBytes(32), env, ws),
    ];
    for (const fn of bad) {
      let msg = "";
      try {
        fn();
      } catch (e) {
        msg = (e as Error).message;
      }
      expect(msg).toBe("secret decryption failed");
      expect(msg).not.toContain(plain);
      expect(msg).not.toContain(env);
    }
  });

  it("secretsKeyFromEnv decodes a valid key and returns null when absent", () => {
    const k = secretsKeyFromEnv({ AI_SECRETS_KEY: key.toString("base64") });
    expect(k).toHaveLength(32);
    expect(k!.equals(key)).toBe(true);
    expect(secretsKeyFromEnv({ AI_SECRETS_KEY: undefined })).toBeNull();
  });
});
