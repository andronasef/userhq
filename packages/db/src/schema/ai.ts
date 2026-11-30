import { pgTable, uuid, text, timestamp } from "drizzle-orm/pg-core";
import { workspaces } from "./tenancy.js";

// One OpenAI-compatible provider per workspace. The API key is AES-256-GCM encrypted (AAD = workspaceId);
// only the last 4 characters are stored in clear so the UI can mask without decrypting.
export const workspaceAiProviders = pgTable("workspace_ai_providers", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  baseUrl: text("base_url").notNull(),
  model: text("model").notNull(),
  apiKeyCiphertext: text("api_key_ciphertext").notNull(),
  apiKeyLast4: text("api_key_last4").notNull(),
  lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
