CREATE TABLE "ops_deliveries" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"station_id" integer NOT NULL,
	"item" text NOT NULL,
	"qty_plan" real NOT NULL,
	"qty_sent" real,
	"source" text DEFAULT 'calc' NOT NULL,
	"delivered_at" timestamp with time zone,
	"delivered_by" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ops_plan_params" jsonb;--> statement-breakpoint
ALTER TABLE "ops_deliveries" ADD CONSTRAINT "ops_deliveries_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_deliveries" ADD CONSTRAINT "ops_deliveries_station_id_ops_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."ops_stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ops_deliveries_uq" ON "ops_deliveries" USING btree ("event_id","station_id","item");