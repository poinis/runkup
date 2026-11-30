CREATE TABLE "ops_checkins" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"crew_id" integer NOT NULL,
	"station_id" integer,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"accuracy_m" integer,
	"distance_m" integer,
	"result" text NOT NULL,
	"confirmed_at" timestamp with time zone,
	"confirmed_by" integer,
	"photo_path" text,
	"device_id" text,
	"checkout_at" timestamp with time zone,
	"checkout_lat" double precision,
	"checkout_lng" double precision,
	"checkout_distance_m" integer,
	"checkout_result" text,
	"checkout_note" text
);
--> statement-breakpoint
CREATE TABLE "ops_incidents" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"station_id" integer,
	"crew_id" integer,
	"kind" text NOT NULL,
	"note" text,
	"lat" double precision,
	"lng" double precision,
	"photo_path" text,
	"status" text DEFAULT 'new' NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by" integer,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ops_checkin_open" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ops_checkin_close" text;--> statement-breakpoint
ALTER TABLE "ops_crew" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "ops_checkins" ADD CONSTRAINT "ops_checkins_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_checkins" ADD CONSTRAINT "ops_checkins_crew_id_ops_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."ops_crew"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_checkins" ADD CONSTRAINT "ops_checkins_station_id_ops_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."ops_stations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_checkins" ADD CONSTRAINT "ops_checkins_confirmed_by_runners_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."runners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_incidents" ADD CONSTRAINT "ops_incidents_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_incidents" ADD CONSTRAINT "ops_incidents_station_id_ops_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."ops_stations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_incidents" ADD CONSTRAINT "ops_incidents_crew_id_ops_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."ops_crew"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_incidents" ADD CONSTRAINT "ops_incidents_accepted_by_runners_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."runners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ops_checkins_event_idx" ON "ops_checkins" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "ops_checkins_crew_idx" ON "ops_checkins" USING btree ("crew_id");--> statement-breakpoint
CREATE INDEX "ops_incidents_event_idx" ON "ops_incidents" USING btree ("event_id","status");