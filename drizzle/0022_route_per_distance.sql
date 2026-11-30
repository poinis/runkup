DROP INDEX "routes_event_uq";--> statement-breakpoint
ALTER TABLE "routes" ADD COLUMN "distance_id" integer;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_distance_id_distances_id_fk" FOREIGN KEY ("distance_id") REFERENCES "public"."distances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "routes_event_distance_uq" ON "routes" USING btree ("event_id","distance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "routes_event_uq" ON "routes" USING btree ("event_id") WHERE "routes"."distance_id" is null;