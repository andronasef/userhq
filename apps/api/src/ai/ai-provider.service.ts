import { Inject, Injectable } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import { DB, type Db, workspaceAiProviders, workspaces } from "@userhq/db";
import {
  AI_MAX_PROVIDERS,
  type AiProviderSettings,
  type AiTestConnectionResult,
  type UpdateAiProviderInput,
} from "@userhq/types";
import { ApiException } from "../common/api-error.filter.js";
import { ENV, type Env } from "../env.js";
import { decryptSecret, encryptSecret, secretsKeyFromEnv } from "./secrets.js";
import { AiProviderClient, AiProviderError, type AiProvider } from "./provider-client.js";
import { AiUsageService } from "./usage.service.js";

/** A provider as in-process callers use it: decrypted, with the host as the usage label. Never serialized. */
export type RuntimeProvider = AiProvider & { id: string; label: string };

const sameOrigin = (a: string, b: string): boolean => {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
};

/** The URL's host (no path, query or key): what usage rows and the dashboard show as the provider. */
export const providerLabel = (baseUrl: string): string => {
  try {
    return new URL(baseUrl).host;
  } catch {
    return "unknown";
  }
};

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const notFound = () => new ApiException("not_found", 404, "Not found.");

/**
 * Workspace AI providers: an ordered list, position 0 is the primary. Keys are encrypted with AAD = workspaceId and
 * leave this class only through loadProviders (in-process callers); every browser-facing method returns the mask
 * built from last4. Mutations that depend on the row count or order lock the workspace row first.
 */
@Injectable()
export class AiProviderService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly client: AiProviderClient,
    private readonly usage: AiUsageService,
  ) {}

  private ordered(workspaceId: string) {
    return this.db
      .select()
      .from(workspaceAiProviders)
      .where(eq(workspaceAiProviders.workspaceId, workspaceId))
      .orderBy(asc(workspaceAiProviders.position), asc(workspaceAiProviders.id));
  }

  async getSettings(workspaceId: string): Promise<AiProviderSettings> {
    const rows = await this.ordered(workspaceId);
    const secretsKeyConfigured = secretsKeyFromEnv(this.env) !== null;
    return {
      configured: secretsKeyConfigured && rows.length > 0,
      secretsKeyConfigured,
      providers: rows.map(r => ({
        id: r.id,
        baseUrl: r.baseUrl,
        model: r.model,
        apiKeyMask: `…${r.apiKeyLast4}`,
        lastTestedAt: r.lastTestedAt?.toISOString() ?? null,
      })),
    };
  }

  private requireSecretsKey(): Buffer {
    const secretsKey = secretsKeyFromEnv(this.env);
    if (!secretsKey) {
      throw new ApiException("ai_secrets_key_missing", 409, "The server has no AI_SECRETS_KEY, so a provider key cannot be stored.");
    }
    return secretsKey;
  }

  /** Serializes add/remove/move per workspace so the cap and the dense positions hold under concurrency. */
  private lockWorkspace(tx: Tx, workspaceId: string) {
    return tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId)).for("update");
  }

  async addProvider(workspaceId: string, input: UpdateAiProviderInput): Promise<AiProviderSettings> {
    const secretsKey = this.requireSecretsKey();
    if (input.apiKey === undefined) throw new ApiException("validation_failed", 400, "An API key is required.");
    await this.client.validateProviderUrl(input.baseUrl);
    const apiKey = input.apiKey;
    await this.db.transaction(async tx => {
      await this.lockWorkspace(tx, workspaceId);
      const existing = await tx
        .select({ id: workspaceAiProviders.id })
        .from(workspaceAiProviders)
        .where(eq(workspaceAiProviders.workspaceId, workspaceId));
      if (existing.length >= AI_MAX_PROVIDERS) {
        throw new ApiException("ai_provider_limit", 409, `A workspace can have at most ${AI_MAX_PROVIDERS} AI providers.`);
      }
      await tx.insert(workspaceAiProviders).values({
        workspaceId,
        position: existing.length,
        baseUrl: input.baseUrl,
        model: input.model,
        apiKeyCiphertext: encryptSecret(secretsKey, apiKey, workspaceId),
        apiKeyLast4: apiKey.slice(-4),
      });
    });
    return this.getSettings(workspaceId);
  }

  async updateProvider(workspaceId: string, id: string, input: UpdateAiProviderInput): Promise<AiProviderSettings> {
    const secretsKey = this.requireSecretsKey();
    const [row] = await this.db
      .select()
      .from(workspaceAiProviders)
      .where(and(eq(workspaceAiProviders.id, id), eq(workspaceAiProviders.workspaceId, workspaceId)))
      .limit(1);
    if (!row) throw notFound();
    await this.client.validateProviderUrl(input.baseUrl);

    let key: { apiKeyCiphertext: string; apiKeyLast4: string };
    if (input.apiKey !== undefined) {
      key = { apiKeyCiphertext: encryptSecret(secretsKey, input.apiKey, workspaceId), apiKeyLast4: input.apiKey.slice(-4) };
    } else {
      // The stored key may only go back to the host it was entered for; otherwise an admin could point the URL
      // at their own server and read the key from the next request.
      if (!sameOrigin(row.baseUrl, input.baseUrl)) {
        throw new ApiException("ai_api_key_required", 400, "Re-enter the API key when changing the provider URL.");
      }
      key = { apiKeyCiphertext: row.apiKeyCiphertext, apiKeyLast4: row.apiKeyLast4 };
    }
    await this.db
      .update(workspaceAiProviders)
      .set({ baseUrl: input.baseUrl, model: input.model, ...key, lastTestedAt: null, updatedAt: new Date() })
      .where(and(eq(workspaceAiProviders.id, id), eq(workspaceAiProviders.workspaceId, workspaceId)));
    return this.getSettings(workspaceId);
  }

  /** Stored translations stay (D-12); only the credentials go. Remaining providers renumber, so a backup is promoted. */
  async removeProvider(workspaceId: string, id: string): Promise<AiProviderSettings> {
    await this.db.transaction(async tx => {
      await this.lockWorkspace(tx, workspaceId);
      const deleted = await tx
        .delete(workspaceAiProviders)
        .where(and(eq(workspaceAiProviders.id, id), eq(workspaceAiProviders.workspaceId, workspaceId)))
        .returning({ id: workspaceAiProviders.id });
      if (deleted.length === 0) throw notFound();
      await this.renumber(tx, workspaceId);
    });
    return this.getSettings(workspaceId);
  }

  async moveProvider(workspaceId: string, id: string, direction: "up" | "down"): Promise<AiProviderSettings> {
    await this.db.transaction(async tx => {
      await this.lockWorkspace(tx, workspaceId);
      const rows = await tx
        .select({ id: workspaceAiProviders.id })
        .from(workspaceAiProviders)
        .where(eq(workspaceAiProviders.workspaceId, workspaceId))
        .orderBy(asc(workspaceAiProviders.position), asc(workspaceAiProviders.id));
      const at = rows.findIndex(r => r.id === id);
      if (at < 0) throw notFound();
      const to = direction === "up" ? at - 1 : at + 1;
      if (to < 0 || to >= rows.length) return; // already at the end: a no-op
      const ids = rows.map(r => r.id);
      [ids[at], ids[to]] = [ids[to]!, ids[at]!];
      await this.writePositions(tx, ids);
    });
    return this.getSettings(workspaceId);
  }

  private async renumber(tx: Tx, workspaceId: string): Promise<void> {
    const rows = await tx
      .select({ id: workspaceAiProviders.id })
      .from(workspaceAiProviders)
      .where(eq(workspaceAiProviders.workspaceId, workspaceId))
      .orderBy(asc(workspaceAiProviders.position), asc(workspaceAiProviders.id));
    await this.writePositions(tx, rows.map(r => r.id));
  }

  private async writePositions(tx: Tx, ids: string[]): Promise<void> {
    for (const [position, id] of ids.entries()) {
      await tx.update(workspaceAiProviders).set({ position }).where(eq(workspaceAiProviders.id, id));
    }
  }

  async testConnection(workspaceId: string, id: string): Promise<AiTestConnectionResult> {
    const secretsKey = secretsKeyFromEnv(this.env);
    if (!secretsKey) return { ok: false, code: "ai_secrets_key_missing", lastTestedAt: null };
    const [row] = await this.db
      .select()
      .from(workspaceAiProviders)
      .where(and(eq(workspaceAiProviders.id, id), eq(workspaceAiProviders.workspaceId, workspaceId)))
      .limit(1);
    if (!row) throw notFound();
    const lastTestedAt = row.lastTestedAt?.toISOString() ?? null;

    let apiKey: string;
    try {
      apiKey = decryptSecret(secretsKey, row.apiKeyCiphertext, workspaceId);
    } catch {
      // A saved row that will not open is not "not configured": the key has to be entered again.
      return { ok: false, code: "ai_secrets_key_invalid", lastTestedAt };
    }
    const provider: AiProvider = { baseUrl: row.baseUrl, model: row.model, apiKey };
    const label = providerLabel(row.baseUrl);
    const startedAt = Date.now();
    const record = (outcome: string, usage?: { promptTokens: number; completionTokens: number } | null) =>
      this.usage.record({ workspaceId, feature: "test", outcome, model: row.model, provider: label, usage, startedAt });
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
      return { ok: false, code: e.code, lastTestedAt };
    }
    const testedAt = new Date();
    await this.db
      .update(workspaceAiProviders)
      .set({ lastTestedAt: testedAt })
      .where(and(eq(workspaceAiProviders.id, id), eq(workspaceAiProviders.workspaceId, workspaceId)));
    return { ok: true, code: null, lastTestedAt: testedAt.toISOString() };
  }

  /**
   * In-process only, never serialized. `usable` is the providers whose key opens, in failover order; `saved` is how
   * many rows exist (0 without AI_SECRETS_KEY), so callers can tell "not configured" from "keys unreadable".
   */
  async loadProviders(workspaceId: string): Promise<{ usable: RuntimeProvider[]; saved: number }> {
    const secretsKey = secretsKeyFromEnv(this.env);
    if (!secretsKey) return { usable: [], saved: 0 };
    const rows = await this.ordered(workspaceId);
    const usable: RuntimeProvider[] = [];
    for (const r of rows) {
      try {
        usable.push({
          id: r.id,
          baseUrl: r.baseUrl,
          model: r.model,
          apiKey: decryptSecret(secretsKey, r.apiKeyCiphertext, workspaceId),
          label: providerLabel(r.baseUrl),
        });
      } catch {
        // skipped: the key has to be entered again
      }
    }
    return { usable, saved: rows.length };
  }
}
