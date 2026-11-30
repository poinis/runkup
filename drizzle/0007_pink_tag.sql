CREATE TABLE "shirt_sizes" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"label" text NOT NULL,
	"stock" integer,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shirt_sizes" ADD CONSTRAINT "shirt_sizes_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "shirt_sizes_event_label_uq" ON "shirt_sizes" USING btree ("event_id","label");--> statement-breakpoint
CREATE INDEX "shirt_sizes_event_idx" ON "shirt_sizes" USING btree ("event_id");