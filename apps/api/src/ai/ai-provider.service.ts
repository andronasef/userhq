import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { DB, type Db, workspaceAiProviders } from "@userhq/db";
import type { AiProviderSettings, AiTestConnectionResult, UpdateAiProviderInput } from "@userhq/types";
import { ApiException } from "../common/api-error.filter.js";
import { ENV, type Env } from "../env.js";
import { decryptSecret, encryptSecret, secretsKeyFromEnv } from "./secrets.js";
import { AiProviderClient, AiProviderError, type AiProvider } from "./provider-client.js";
import { AiUsageService } from "./usage.service.js";

const sameOrigin = (a: string, b: string): boolean => {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
};

/**
 * Workspace AI provider settings. The key is encrypted with AAD = workspaceId and leaves this class only
 * through loadRuntime (in-process callers); every browser-facing method returns the mask built from last4.
 */
@Injectable()
export class AiProviderService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly client: AiProviderClient,
    private readonly usage: AiUsageService,
  ) {}

  async getSettings(workspaceId: string): Promise<AiProviderSettings> {
    const [row] = await this.db
      .select({
        baseUrl: workspaceAiProviders.baseUrl,
        model: workspaceAiProviders.model,
        apiKeyLast4: workspaceAiProviders.apiKeyLast4,
        lastTestedAt: workspaceAiProviders.lastTestedAt,
      })
      .from(workspaceAiProviders)
      .where(eq(workspaceAiProviders.workspaceId, workspaceId))
      .limit(1);
    const secretsKeyConfigured = secretsKeyFromEnv(this.env) !== null;
    if (!row) {
      return { configured: false, baseUrl: null, model: null, apiKeyMask: null, lastTestedAt: null, secretsKeyConfigured };
    }
    return {
      configured: secretsKeyConfigured,
      baseUrl: row.baseUrl,
      model: row.model,
      apiKeyMask: `…${row.apiKeyLast4}`,
      lastTestedAt: row.lastTestedAt?.toISOString() ?? null,
      secretsKeyConfigured,
    };
  }

  async saveSettings(workspaceId: string, input: UpdateAiProviderInput): Promise<AiProviderSettings> {
    const secretsKey = secretsKeyFromEnv(this.env);
    if (!secretsKey) {
      throw new ApiException("ai_secrets_key_missing", 409, "The server has no AI_SECRETS_KEY, so a provider key cannot be stored.");
    }
    await this.client.validateProviderUrl(input.baseUrl);

    let key: { apiKeyCiphertext: string; apiKeyLast4: string };
    if (input.apiKey !== undefined) {
      key = { apiKeyCiphertext: encryptSecret(secretsKey, input.apiKey, workspaceId), apiKeyLast4: input.apiKey.slice(-4) };
    } else {
      const [existing] = await this.db
        .select({
          baseUrl: workspaceAiProviders.baseUrl,
          apiKeyCiphertext: workspaceAiProviders.apiKeyCiphertext,
          apiKeyLast4: workspaceAiProviders.apiKeyLast4,
        })
        .from(workspaceAiProviders)
        .where(eq(workspaceAiProviders.workspaceId, workspaceId))
        .limit(1);
      if (!existing) throw new ApiException("validation_failed", 400, "An API key is required.");
      // The stored key may only go back to the host it was entered for; otherwise an admin could point the URL
      // at their own server and read the key from the next request.
      if (!sameOrigin(existing.baseUrl, input.baseUrl)) {
        throw new ApiException("ai_api_key_required", 400, "Re-enter the API key when changing the provider URL.");
      }
      key = { apiKeyCiphertext: existing.apiKeyCiphertext, apiKeyLast4: existing.apiKeyLast4 };
    }

    const values = { baseUrl: input.baseUrl, model: input.model, ...key, lastTestedAt: null, updatedAt: new Date() };
    await this.db
      .insert(workspaceAiProviders)
      .values({ workspaceId, ...values })
      .onConflictDoUpdate({ target: workspaceAiProviders.workspaceId, set: values });
    return this.getSettings(workspaceId);
  }

  /** Stored translations stay (D-12); only the credentials go. */
  async removeSettings(workspaceId: string): Promise<void> {
    await this.db.delete(workspaceAiProviders).where(eq(workspaceAiProviders.workspaceId, workspaceId));
  }

  async testConnection(workspaceId: string): Promise<AiTestConnectionResult> {
    const provider = await this.loadRuntime(workspaceId);
    if (!provider) {
      if (!secretsKeyFromEnv(this.env)) return { ok: false, code: "ai_secrets_key_missing", lastTestedAt: null };
      // A saved row that will not open is not "not configured": the key has to be entered again.
      const saved = (await this.getSettings(workspaceId)).baseUrl !== null;
      return { ok: false, code: saved ? "ai_secrets_key_invalid" : "ai_not_configured", lastTestedAt: null };
    }
    const startedAt = Date.now();
    const record = (outcome: string, usage?: { promptTokens: number; completionTokens: number } | null) =>
      this.usage.record({ workspaceId, feature: "test", outcome, model: provider.model, usage, startedAt });
    try {
      const res = await this.client.chat(provider, {
        messages: [{ role: "user", content: "ping" }],
        temperature: 0,
        maxTokens: 16,
        json: false,
        deadlineMs: 15_000,
      });
      await record("ok", res.usage);
    } catch (e) {
      if (!(e instanceof AiProviderError)) throw e;
      await record(e.code);
      return { ok: false, code: e.code, lastTestedAt: (await this.getSettings(workspaceId)).lastTestedAt };
    }
    const lastTestedAt = new Date();
    await this.db.update(workspaceAiProviders).set({ lastTestedAt }).where(eq(workspaceAiProviders.workspaceId, workspaceId));
    return { ok: true, code: null, lastTestedAt: lastTestedAt.toISOString() };
  }

  /** In-process only, never serialized. Null when there is no row, no master key, or the ciphertext no longer opens. */
  async loadRuntime(workspaceId: string): Promise<AiProvider | null> {
    const secretsKey = secretsKeyFromEnv(this.env);
    if (!secretsKey) return null;
    const [row] = await this.db
      .select({
        baseUrl: workspaceAiProviders.baseUrl,
        model: workspaceAiProviders.model,
        apiKeyCiphertext: workspaceAiProviders.apiKeyCiphertext,
      })
      .from(workspaceAiProviders)
      .where(eq(workspaceAiProviders.workspaceId, workspaceId))
      .limit(1);
    if (!row) return null;
    try {
      return { baseUrl: row.baseUrl, model: row.model, apiKey: decryptSecret(secretsKey, row.apiKeyCiphertext, workspaceId) };
    } catch {
      return null;
    }
  }
}
