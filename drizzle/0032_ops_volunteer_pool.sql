CREATE TABLE "ops_volunteer_pool" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner_id" integer NOT NULL,
	"runner_id" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"tags" text,
	"note" text,
	"source" text DEFAULT 'apply' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "ops_volunteer_pool" ADD CONSTRAINT "ops_volunteer_pool_owner_id_runners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."runners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_volunteer_pool" ADD CONSTRAINT "ops_volunteer_pool_runner_id_runners_id_fk" FOREIGN KEY ("runner_id") REFERENCES "public"."runners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ops_volunteer_pool_uq" ON "ops_volunteer_pool" USING btree ("owner_id","runner_id");--> statement-breakpoint
CREATE INDEX "ops_volunteer_pool_runner_idx" ON "ops_volunteer_pool" USING btree ("runner_id");--> statement-breakpoint
INSERT INTO "ops_volunteer_pool" ("owner_id", "runner_id", "status", "source", "decided_at")
SELECT e."created_by", v."runner_id",
  CASE WHEN bool_or(v."status" = 'confirmed') THEN 'approved' ELSE 'pending' END,
  'apply',
  CASE WHEN bool_or(v."status" = 'confirmed') THEN now() END
FROM "ops_volunteers" v JOIN "events" e ON e."id" = v."event_id"
WHERE e."created_by" IS NOT NULL AND v."runner_id" <> e."created_by"
GROUP BY e."created_by", v."runner_id"
ON CONFLICT DO NOTHING;
