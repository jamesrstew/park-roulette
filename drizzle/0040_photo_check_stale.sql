ALTER TABLE "social_photo_checks" ADD COLUMN "stale_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "social_photo_checks" ADD COLUMN "method" text;