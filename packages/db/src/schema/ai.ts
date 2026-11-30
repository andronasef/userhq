import { pgTable, uuid, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { products, workspaces } from "./tenancy.js";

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

// One row per AI operation (a translation job attempt, an assist call, a connection test) for the usage dashboard.
// Never holds content or keys: outcome code, token counts and timing only. Pruned after 30 days by the sweep.
export const aiUsageEvents = pgTable(
  "ai_usage_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    feature: text("feature").notNull(),
    outcome: text("outcome").notNull(),
    model: text("model").notNull(),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [index("ai_usage_events_workspace_id_created_at_idx").on(t.workspaceId, t.createdAt)],
);
