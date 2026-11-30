CREATE TABLE "ops_event_teams" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	"linked_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ops_vol_team_members" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"runner_id" integer NOT NULL,
	"role" text DEFAULT 'staff' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ops_vol_teams" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"about" text,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_volunteer_pool" ALTER COLUMN "owner_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ops_team_invite" text;--> statement-breakpoint
ALTER TABLE "ops_volunteer_pool" ADD COLUMN "team_id" integer;--> statement-breakpoint
ALTER TABLE "ops_volunteers" ADD COLUMN "team_id" integer;--> statement-breakpoint
ALTER TABLE "ops_event_teams" ADD CONSTRAINT "ops_event_teams_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_event_teams" ADD CONSTRAINT "ops_event_teams_team_id_ops_vol_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."ops_vol_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_event_teams" ADD CONSTRAINT "ops_event_teams_linked_by_runners_id_fk" FOREIGN KEY ("linked_by") REFERENCES "public"."runners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_vol_team_members" ADD CONSTRAINT "ops_vol_team_members_team_id_ops_vol_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."ops_vol_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_vol_team_members" ADD CONSTRAINT "ops_vol_team_members_runner_id_runners_id_fk" FOREIGN KEY ("runner_id") REFERENCES "public"."runners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_vol_teams" ADD CONSTRAINT "ops_vol_teams_created_by_runners_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."runners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ops_event_teams_uq" ON "ops_event_teams" USING btree ("event_id","team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ops_vol_team_members_uq" ON "ops_vol_team_members" USING btree ("team_id","runner_id");--> statement-breakpoint
CREATE INDEX "ops_vol_team_members_runner_idx" ON "ops_vol_team_members" USING btree ("runner_id");--> statement-breakpoint
ALTER TABLE "ops_volunteer_pool" ADD CONSTRAINT "ops_volunteer_pool_team_id_ops_vol_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."ops_vol_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_volunteers" ADD CONSTRAINT "ops_volunteers_team_id_ops_vol_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."ops_vol_teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ops_volunteer_pool_team_uq" ON "ops_volunteer_pool" USING btree ("team_id","runner_id");