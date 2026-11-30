CREATE TABLE "ops_volunteer_prefs" (
	"id" serial PRIMARY KEY NOT NULL,
	"volunteer_id" integer NOT NULL,
	"station_id" integer NOT NULL,
	"rank" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ops_volunteers" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"runner_id" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"crew_id" integer,
	"note" text,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" integer,
	"cancel_reason" text,
	"cancelled_at" timestamp with time zone,
	"score" integer,
	"score_note" text,
	"pay_amount" integer,
	"paid_at" timestamp with time zone,
	"pay_slip_path" text
);
--> statement-breakpoint
ALTER TABLE "runner_private" ADD COLUMN "bank_name" text;--> statement-breakpoint
ALTER TABLE "runner_private" ADD COLUMN "bank_account_enc" text;--> statement-breakpoint
ALTER TABLE "runner_private" ADD COLUMN "bank_holder" text;--> statement-breakpoint
ALTER TABLE "runner_private" ADD COLUMN "bank_qr_path" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ops_volunteer_open" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ops_volunteer_auto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ops_volunteer_cancel_hours" integer DEFAULT 48 NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ops_volunteer_info" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ops_volunteer_pay" integer;--> statement-breakpoint
ALTER TABLE "ops_volunteer_prefs" ADD CONSTRAINT "ops_volunteer_prefs_volunteer_id_ops_volunteers_id_fk" FOREIGN KEY ("volunteer_id") REFERENCES "public"."ops_volunteers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_volunteer_prefs" ADD CONSTRAINT "ops_volunteer_prefs_station_id_ops_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."ops_stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_volunteers" ADD CONSTRAINT "ops_volunteers_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_volunteers" ADD CONSTRAINT "ops_volunteers_runner_id_runners_id_fk" FOREIGN KEY ("runner_id") REFERENCES "public"."runners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_volunteers" ADD CONSTRAINT "ops_volunteers_crew_id_ops_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."ops_crew"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_volunteers" ADD CONSTRAINT "ops_volunteers_decided_by_runners_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."runners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ops_volunteer_prefs_uq" ON "ops_volunteer_prefs" USING btree ("volunteer_id","station_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ops_volunteers_event_runner_uq" ON "ops_volunteers" USING btree ("event_id","runner_id");--> statement-breakpoint
CREATE INDEX "ops_volunteers_runner_idx" ON "ops_volunteers" USING btree ("runner_id");