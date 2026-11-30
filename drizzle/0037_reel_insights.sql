CREATE TABLE "reel_insights" (
	"id" serial PRIMARY KEY NOT NULL,
	"reel_id" text NOT NULL,
	"ig_media_id" text NOT NULL,
	"metrics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reels" ADD COLUMN "ig_media_id" text;--> statement-breakpoint
ALTER TABLE "reels" ADD COLUMN "ig_permalink" text;--> statement-breakpoint
ALTER TABLE "reels" ADD COLUMN "ig_posted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reels" ADD COLUMN "ig_rejected" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "reels" ADD COLUMN "ig_gone_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reels" ADD COLUMN "emailed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reel_insights" ADD CONSTRAINT "reel_insights_reel_id_reels_id_fk" FOREIGN KEY ("reel_id") REFERENCES "public"."reels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reel_insights_reel_idx" ON "reel_insights" USING btree ("reel_id","fetched_at");--> statement-breakpoint
ALTER TABLE "reels" ADD CONSTRAINT "reels_ig_media_id_unique" UNIQUE("ig_media_id");--> statement-breakpoint
-- Reels made before this column were emailed when they were made.
UPDATE "reels" SET "emailed_at" = "updated_at";