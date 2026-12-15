CREATE TABLE "season_phrase_findings" (
	"id" serial PRIMARY KEY NOT NULL,
	"found_at" timestamp with time zone DEFAULT now() NOT NULL,
	"surface" text NOT NULL,
	"day" date NOT NULL,
	"phrase" text NOT NULL,
	"message" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "news_settings" ADD COLUMN "season_phrases_refuse" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "season_phrase_findings_once" ON "season_phrase_findings" USING btree ("surface","day","phrase");