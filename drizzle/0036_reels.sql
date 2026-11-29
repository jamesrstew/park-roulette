CREATE TABLE "reels" (
	"id" text PRIMARY KEY NOT NULL,
	"week" date NOT NULL,
	"topic" text NOT NULL,
	"spec" jsonb NOT NULL,
	"video_path" text NOT NULL,
	"cover_path" text NOT NULL,
	"caption" text NOT NULL,
	"status" text DEFAULT 'ready' NOT NULL,
	"feedback" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"rewrote" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"posted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reels_status" CHECK ("reels"."status" in ('draft', 'ready', 'posted'))
);
--> statement-breakpoint
CREATE INDEX "reels_week_idx" ON "reels" USING btree ("week");