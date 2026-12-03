CREATE TABLE "news_ig_dm_deferred" (
	"message_id" text PRIMARY KEY NOT NULL,
	"first_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tries" integer DEFAULT 1 NOT NULL,
	"last_error" text,
	"alerted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "news_ig_dm_sync" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"ok_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "news_ig_suggestions" ADD COLUMN "resolve_tried_at" timestamp with time zone;