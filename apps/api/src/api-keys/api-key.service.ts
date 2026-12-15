import { Injectable, Inject } from "@nestjs/common";
import { randomBytes, createHash } from "node:crypto";
import { eq, and, desc } from "drizzle-orm";
import { z } from "zod";
import { DB, type Db, workspaceApiKeys, type WorkspaceApiKey, user } from "@userhq/db";
import { INTEGRATION_ACTOR_PREFIX } from "../auth/principal.js";
import type {
  CreateApiKeyInput,
  UpdateApiKeyInput,
  ApiKeyMetadata,
  CreatedApiKeyResponse,
  ApiKeyScope,
} from "@userhq/types";
import { ApiException } from "../common/api-error.filter.js";
import { resolveProductRestrictions } from "./authorization.js";

export interface ValidatedApiKey {
  id: string;
  workspaceId: string;
  name: string;
  displayName: string | null;
  avatarUrl: string | null;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  productRestrictions: string[] | null;
  createdByUserId: string | null;
}

/** The user row that authors a key's content. Single source of the default "<key name> (integration)" name. */
function integrationIdentity(key: { id: string; name: string; displayName: string | null; avatarUrl: string | null }) {
  return {
    id: `${INTEGRATION_ACTOR_PREFIX}${key.id}`,
    email: `${key.id}@api.userhq.invalid`,
    name: key.displayName ?? `${key.name} (integration)`,
    image: key.avatarUrl ?? null,
  };
}

@Injectable()
export class ApiKeyService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async integrationActor(key: ValidatedApiKey) {
    const { id, name, email, image } = integrationIdentity(key);
    // Both id and email are unique. Concurrent first use can conflict on either,
    // so allow either insert conflict, then refresh only this exact actor identity.
    await this.db.insert(user).values({
      id,
      name,
      image,
      email,
      emailVerified: false,
      commentEmails: false,
    }).onConflictDoNothing();
    const [actor] = await this.db.update(user)
      .set({ name, image })
      .where(and(eq(user.id, id), eq(user.email, email)))
      .returning({ id: user.id });
    if (!actor) throw new ApiException("internal_error", 500, "Integration identity could not be initialized.");
    return { id, name, image };
  }

  static hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  async createKey(
    workspaceId: string,
    userId: string,
    dto: CreateApiKeyInput
  ): Promise<CreatedApiKeyResponse> {
    const random = randomBytes(24).toString("base64url");
    const token = `uhq_live_${random}`;
    const keyPrefix = `uhq_live_${random.slice(0, 8)}`;
    const keyHash = ApiKeyService.hashToken(token);

    const productRestrictions = await resolveProductRestrictions(this.db, workspaceId, dto.productRestrictions);
    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 86_400_000)
      : null;

    const [row] = await this.db
      .insert(workspaceApiKeys)
      .values({
        workspaceId,
        name: dto.name,
        displayName: dto.displayName ?? null,
        avatarUrl: dto.avatarUrl ?? null,
        keyPrefix,
        keyHash,
        scopes: dto.scopes,
        productRestrictions,
        createdByUserId: userId,
        expiresAt,
      })
      .returning();

    return {
      key: this.formatMetadata(row),
      token,
    };
  }

  async listKeys(workspaceId: string): Promise<ApiKeyMetadata[]> {
    const rows = await this.db
      .select()
      .from(workspaceApiKeys)
      .where(eq(workspaceApiKeys.workspaceId, workspaceId))
      .orderBy(desc(workspaceApiKeys.createdAt));

    return rows.map((r) => this.formatMetadata(r));
  }

  async updateKey(workspaceId: string, keyId: string, dto: UpdateApiKeyInput): Promise<ApiKeyMetadata> {
    // A non-uuid id cannot match a row: 404, like an unknown id.
    if (!z.uuid().safeParse(keyId).success) throw new ApiException("not_found", 404, "API key not found.");
    const scope = and(eq(workspaceApiKeys.id, keyId), eq(workspaceApiKeys.workspaceId, workspaceId));

    return this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(workspaceApiKeys)
        .set({
          ...(dto.displayName !== undefined && { displayName: dto.displayName }),
          ...(dto.avatarUrl !== undefined && { avatarUrl: dto.avatarUrl }),
          updatedAt: new Date(),
        })
        .where(scope)
        .returning();
      if (!updated) throw new ApiException("not_found", 404, "API key not found.");

      // Content the key already made is authored by this user row, so it changes right away.
      // Matching id AND email keeps this off human accounts; no row yet (key never acted) is a no-op.
      const { id, email, name, image } = integrationIdentity(updated);
      await tx.update(user).set({ name, image }).where(and(eq(user.id, id), eq(user.email, email)));
      return this.formatMetadata(updated);
    });
  }

  async revokeKey(workspaceId: string, keyId: string): Promise<ApiKeyMetadata> {
    const [existing] = await this.db
      .select()
      .from(workspaceApiKeys)
      .where(
        and(
          eq(workspaceApiKeys.id, keyId),
          eq(workspaceApiKeys.workspaceId, workspaceId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new ApiException("not_found", 404, "API key not found.");
    }

    if (existing.revokedAt) {
      return this.formatMetadata(existing);
    }

    const now = new Date();
    const [updated] = await this.db
      .update(workspaceApiKeys)
      .set({
        revokedAt: now,
        updatedAt: now,
      })
      .where(eq(workspaceApiKeys.id, keyId))
      .returning();

    return this.formatMetadata(updated);
  }

  async validateToken(
    token: string
  ): Promise<
    | { valid: true; key: ValidatedApiKey }
    | { valid: false; error: "api_key_invalid" | "api_key_expired" | "api_key_revoked" }
  > {
    const keyHash = ApiKeyService.hashToken(token);

    const [row] = await this.db
      .select()
      .from(workspaceApiKeys)
      .where(eq(workspaceApiKeys.keyHash, keyHash))
      .limit(1);

    if (!row) {
      return { valid: false, error: "api_key_invalid" };
    }

    if (row.revokedAt) {
      return { valid: false, error: "api_key_revoked" };
    }

    if (row.expiresAt && row.expiresAt < new Date()) {
      return { valid: false, error: "api_key_expired" };
    }

    // Touch lastUsedAt asynchronously without blocking request
    this.db
      .update(workspaceApiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(workspaceApiKeys.id, row.id))
      .catch(() => {});

    return {
      valid: true,
      key: {
        id: row.id,
        workspaceId: row.workspaceId,
        name: row.name,
        displayName: row.displayName ?? null,
        avatarUrl: row.avatarUrl ?? null,
        keyPrefix: row.keyPrefix,
        scopes: row.scopes as ApiKeyScope[],
        productRestrictions: row.productRestrictions as string[] | null,
        createdByUserId: row.createdByUserId,
      },
    };
  }

  private formatMetadata(row: any): ApiKeyMetadata {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      name: row.name,
      displayName: row.displayName ?? null,
      avatarUrl: row.avatarUrl ?? null,
      keyPrefix: row.keyPrefix,
      scopes: row.scopes as ApiKeyScope[],
      productRestrictions: (row.productRestrictions as string[] | null) ?? null,
      createdByUserId: row.createdByUserId ?? null,
      lastUsedAt: row.lastUsedAt ? new Date(row.lastUsedAt).toISOString() : null,
      expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
      revokedAt: row.revokedAt ? new Date(row.revokedAt).toISOString() : null,
      createdAt: new Date(row.createdAt).toISOString(),
      updatedAt: new Date(row.updatedAt).toISOString(),
    };
  }
}
