CREATE TABLE "workspace_ai_providers" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"base_url" text NOT NULL,
	"model" text NOT NULL,
	"api_key_ciphertext" text NOT NULL,
	"api_key_last4" text NOT NULL,
	"last_tested_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "locale" text;
--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "source_locale" text;
--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "translations" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "content_hash" text GENERATED ALWAYS AS (md5("comments"."body")) STORED NOT NULL;
--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "translated_hash" text;
--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "source_locale" text;
--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "translations" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "content_hash" text GENERATED ALWAYS AS (md5("posts"."title" || E'
' || coalesce("posts"."description", ''))) STORED NOT NULL;
--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "translated_hash" text;
--> statement-breakpoint
ALTER TABLE "posts" drop column "search";
--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "search" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('english', "posts"."title"), 'A') || setweight(to_tsvector('simple', "posts"."title"), 'A') || setweight(to_tsvector('english', coalesce("posts"."description", '')), 'B') || setweight(to_tsvector('simple', coalesce("posts"."description", '')), 'B') || setweight(jsonb_to_tsvector('simple', "posts"."translations", '["string"]'), 'C')) STORED NOT NULL;
--> statement-breakpoint
CREATE INDEX "posts_search_gin" ON "posts" USING gin ("search");
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "ai_translation_enabled" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "ai_replies_enabled" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "workspace_ai_providers" ADD CONSTRAINT "workspace_ai_providers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;