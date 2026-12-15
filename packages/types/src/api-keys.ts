import { z } from "zod";

export const API_KEY_SCOPES = [
  "admin",
  "requests:read",
  "requests:write",
  "comments:read",
  "comments:write",
  "roadmap:read",
  "roadmap:write",
  "changelog:read",
  "changelog:write",
  "export:read",
  "webhooks:read",
  "webhooks:write",
  "settings:read",
  "settings:write",
  "faq:read",
  "faq:write",
] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const apiKeyScopeSchema = z.enum(API_KEY_SCOPES);

/** Omitted or null means every product; otherwise a non-empty list. An empty list is neither "all" nor "none", so it is rejected. */
export const productRestrictionsInputSchema = z
  .array(z.string().uuid())
  .min(1, "Select at least one product, or leave the restriction off for all products")
  .nullable()
  .optional();

/** Mirrors UPLOAD_URL_PATTERN in index.ts, inlined because index.ts re-exports this file (same as rich-text.ts). */
const API_KEY_AVATAR_PATTERN = /^\/uploads\/[a-z0-9/-]+\.webp$/;

export const apiKeyDisplayNameSchema = z
  .string()
  .trim()
  .min(1, "Public name cannot be empty")
  .max(100, "Public name must be 100 characters or fewer");

export const apiKeyAvatarUrlSchema = z
  .string()
  .regex(API_KEY_AVATAR_PATTERN, "Picture must be an image uploaded to UserHQ");

export const createApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(100, "Name must be 100 characters or fewer"),
  scopes: z
    .array(apiKeyScopeSchema)
    .min(1, "At least one scope must be selected"),
  displayName: apiKeyDisplayNameSchema.nullable().optional(),
  avatarUrl: apiKeyAvatarUrlSchema.nullable().optional(),
  productRestrictions: productRestrictionsInputSchema,
  expiresInDays: z
    .number()
    .int()
    .positive()
    .max(3650, "Expiration cannot exceed 10 years")
    .nullable()
    .optional(),
});

export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;

/** Only the public identity is editable. undefined leaves a field unchanged, null clears it; unknown keys are stripped. */
export const updateApiKeySchema = z.object({
  displayName: apiKeyDisplayNameSchema.nullable().optional(),
  avatarUrl: apiKeyAvatarUrlSchema.nullable().optional(),
});

export type UpdateApiKeyInput = z.infer<typeof updateApiKeySchema>;

export const apiKeyMetadataSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  name: z.string(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  keyPrefix: z.string(),
  scopes: z.array(apiKeyScopeSchema),
  productRestrictions: z.array(z.string().uuid()).nullable(),
  createdByUserId: z.string().nullable(),
  lastUsedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ApiKeyMetadata = z.infer<typeof apiKeyMetadataSchema>;

export const createdApiKeyResponseSchema = z.object({
  key: apiKeyMetadataSchema,
  token: z.string(), // Full unhashed token: only displayed once
});

export type CreatedApiKeyResponse = z.infer<typeof createdApiKeyResponseSchema>;

export const apiKeyListResponseSchema = z.object({
  keys: z.array(apiKeyMetadataSchema),
});

export type ApiKeyListResponse = z.infer<typeof apiKeyListResponseSchema>;

/** Public shape of "which integration made this": never carries the key id. */
export const IntegrationSourceSchema = z.object({
  kind: z.literal("integration"),
  name: z.string(),
});
export type IntegrationSource = z.infer<typeof IntegrationSourceSchema>;

/** Admin-only shape: adds the key id. */
export const AdminIntegrationSourceSchema = IntegrationSourceSchema.extend({
  apiKeyId: z.string().uuid(),
});
export type AdminIntegrationSource = z.infer<typeof AdminIntegrationSourceSchema>;

/** Sliding-window limit applied to every request authenticated by one API key. */
export const API_KEY_RATE_LIMIT = { limit: 120, windowSeconds: 60 } as const;
