CREATE TABLE "virtual_submissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"registration_id" integer NOT NULL,
	"photo_path" text NOT NULL,
	"distance_m" integer NOT NULL,
	"duration_sec" integer,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"review_note" text,
	"reviewed_by" integer,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "virtual_target_m" integer;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "virtual_cumulative" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "virtual_submissions" ADD CONSTRAINT "virtual_submissions_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "virtual_submissions" ADD CONSTRAINT "virtual_submissions_reviewed_by_runners_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."runners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "virtual_submissions_registration_idx" ON "virtual_submissions" USING btree ("registration_id");--> statement-breakpoint
CREATE INDEX "virtual_submissions_status_idx" ON "virtual_submissions" USING btree ("status");