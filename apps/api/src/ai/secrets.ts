import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Env } from "../env.js";

// AES-256-GCM envelope "v1:iv:tag:ciphertext" (base64 parts). AAD is the workspaceId at every call site, so a
// ciphertext copied to another workspace's row fails to decrypt. Errors carry a fixed message only: never the
// key, the plaintext or the envelope (library messages are caught and replaced).
const FAILED = "secret decryption failed";

export function encryptSecret(key: Buffer, plaintext: string, aad: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${ct.toString("base64")}`;
}

export function decryptSecret(key: Buffer, envelope: string, aad: string): string {
  try {
    const parts = envelope.split(":");
    if (parts.length !== 4 || parts[0] !== "v1") throw new Error(FAILED);
    const [, iv, tag, ct] = parts as [string, string, string, string];
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"), { authTagLength: 16 });
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
  } catch {
    throw new Error(FAILED);
  }
}

export function secretsKeyFromEnv(env: Pick<Env, "AI_SECRETS_KEY">): Buffer | null {
  return env.AI_SECRETS_KEY ? Buffer.from(env.AI_SECRETS_KEY, "base64") : null;
}
