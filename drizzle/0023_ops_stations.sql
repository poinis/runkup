CREATE TABLE "ops_stations" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"kind" text NOT NULL,
	"team" text NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"lng" double precision NOT NULL,
	"lat" double precision NOT NULL,
	"km_mark" real,
	"distance_id" integer,
	"radius_m" integer,
	"shift_start" text,
	"shift_end" text,
	"need_count" integer DEFAULT 1 NOT NULL,
	"sector" text,
	"note" text,
	"open_volunteer" boolean DEFAULT false NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_stations" ADD CONSTRAINT "ops_stations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_stations" ADD CONSTRAINT "ops_stations_distance_id_distances_id_fk" FOREIGN KEY ("distance_id") REFERENCES "public"."distances"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ops_stations_event_idx" ON "ops_stations" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ops_stations_event_code_uq" ON "ops_stations" USING btree ("event_id","code") WHERE "ops_stations"."code" is not null;