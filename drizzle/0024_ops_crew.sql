CREATE TABLE "ops_crew" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"name" text NOT NULL,
	"rank" text,
	"unit" text,
	"phone" text,
	"team" text NOT NULL,
	"role" text DEFAULT 'staff' NOT NULL,
	"note" text,
	"runner_id" integer,
	"station_id" integer,
	"status" text DEFAULT 'confirmed' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ops_teams" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_crew" ADD CONSTRAINT "ops_crew_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_crew" ADD CONSTRAINT "ops_crew_runner_id_runners_id_fk" FOREIGN KEY ("runner_id") REFERENCES "public"."runners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_crew" ADD CONSTRAINT "ops_crew_station_id_ops_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."ops_stations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_teams" ADD CONSTRAINT "ops_teams_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ops_crew_event_idx" ON "ops_crew" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "ops_crew_station_idx" ON "ops_crew" USING btree ("station_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ops_teams_event_key_uq" ON "ops_teams" USING btree ("event_id","key");