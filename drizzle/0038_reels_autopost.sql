ALTER TABLE "social_posts" DROP CONSTRAINT "social_posts_kind";--> statement-breakpoint
ALTER TABLE "social_posts" DROP CONSTRAINT "social_posts_status";--> statement-breakpoint
ALTER TABLE "news_settings" ADD COLUMN "reels_mode" text DEFAULT 'stage' NOT NULL;--> statement-breakpoint
ALTER TABLE "reels" ADD COLUMN "auto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "news_settings" ADD CONSTRAINT "news_settings_reels_mode" CHECK ("news_settings"."reels_mode" in ('off', 'stage', 'live'));--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_kind" CHECK ("social_posts"."kind" in ('park_post', 'unpack', 'teaser', 'story', 'events_week', 'at_home', 'mashup', 'reel'));--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_status" CHECK ("social_posts"."status" in ('queued', 'creating', 'publishing', 'published', 'skipped', 'failed', 'dry_run', 'replaced', 'staged'));