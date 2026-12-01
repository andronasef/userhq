import { z } from "zod";

export * from "./user.js";
export * from "./slugs.js";
export * from "./tenancy.js";
export * from "./palette.js";
export * from "./feedback.js";
export * from "./account.js";
export * from "./rank.js";
export * from "./roadmap.js";
export * from "./notifications.js";
export * from "./rich-text.js";
export * from "./changelog.js";
export * from "./faq.js";
export * from "./api-keys.js";
export * from "./export.js";
export * from "./webhooks.js";
export * from "./push.js";
export * from "./i18n.js";
export * from "./ai.js";

export const API_ERROR_CODES = [
  "unauthorized",
  "forbidden",
  "not_found",
  "no_file",
  "file_too_large",
  "unsupported_type",
  "image_too_large",
  "image_unreadable",
  "internal_error",
  "workspace_suspended",
  "validation_failed",
  "slug_taken",
  "slug_reserved",
  "slug_invalid",
  "name_required",
  "name_too_long",
  "status_name_taken",
  "invalid_url",
  "invalid_color",
  "tagline_too_long",
  "invalid_email",
  "already_member",
  "invite_pending",
  "not_allowed",
  "delete_default_status",
  "delete_last_status",
  "account_banned",
  "post_not_found",
  "comment_not_found",
  "post_locked",
  "edit_conflict",
  "merge_target_invalid",
  "category_invalid",
  "category_name_taken",
  "category_name_too_long",
  "tag_name_taken",
  "rate_limited",
  "invalid_token",
  "owned_workspaces_unresolved",
  "transfer_target_invalid",
  "platform_owner_account",
  "title_required",
  "title_too_short",
  "title_too_long",
  "description_too_long",
  "category_required",
  "comment_required",
  "comment_too_long",
  "note_too_long",
  "item_title_required",
  "item_title_length",
  "public_title_required",
  "public_title_length",
  "notes_too_long",
  "post_already_linked",
  "item_not_found",
  "move_failed",
  "title_length",
  "slug_required",
  "slug_format",
  "slug_conflict",
  "content_required",
  "invalid_image_url",
  "category_name_required",
  "category_not_found",
  "reorder_failed",
  "api_key_invalid",
  "api_key_route_forbidden",
  "api_key_expired",
  "api_key_revoked",
  "insufficient_scope",
  "product_restricted",
  "webhook_inactive",
  "delivery_not_final",
  "push_endpoint_conflict",
  "badge_not_found",
  "badge_rule_invalid",
  "badge_conflict",
  "badge_user_not_member",
  "ai_secrets_key_missing",
  "ai_api_key_required",
  "ai_provider_limit",
  "ai_not_configured",
  "ai_provider_error",
  "ai_rate_limited",
  "ai_bad_output",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const ApiErrorSchema = z.object({
  code: z.enum(API_ERROR_CODES),
  message: z.string(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const UPLOAD_MAX_BYTES = 2_097_152; // D-05
export const UPLOAD_MAX_WIDTH = 1600; // D-07
export const UPLOAD_MAX_INPUT_PIXELS = 40_000_000; // D-07 decompression-bomb guard
export const UPLOAD_URL_PATTERN = /^\/uploads\/[a-z0-9/-]+\.webp$/;

export const UploadResponseSchema = z.object({
  id: z.uuid(),
  url: z.string().regex(UPLOAD_URL_PATTERN),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  bytes: z.number().int().positive(),
  format: z.literal("webp"),
});
export type UploadResponse = z.infer<typeof UploadResponseSchema>;
export * from "./badges.js";
export * from "./analytics.js";
export * from "./notification-attribution.js";
