ALTER TABLE "game_events" ADD COLUMN IF NOT EXISTS "shot_x" real;--> statement-breakpoint
ALTER TABLE "game_events" ADD COLUMN IF NOT EXISTS "shot_y" real;--> statement-breakpoint
ALTER TABLE "game_events" ADD COLUMN IF NOT EXISTS "on_goalie" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "shot_chart_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"game_id" uuid NOT NULL,
	"side" text DEFAULT 'us' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"data_base64" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "shot_chart_photos" ADD CONSTRAINT "shot_chart_photos_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "shot_chart_photos" ADD CONSTRAINT "shot_chart_photos_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shot_chart_photos_game_idx" ON "shot_chart_photos" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shot_chart_photos_team_idx" ON "shot_chart_photos" USING btree ("team_id");
