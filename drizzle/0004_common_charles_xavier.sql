CREATE TABLE "running_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"runner_id" integer NOT NULL,
	"source" text NOT NULL,
	"event_id" integer,
	"registration_id" integer,
	"event_title" text NOT NULL,
	"event_type" text,
	"date" date NOT NULL,
	"distance_m" integer NOT NULL,
	"finish_time_sec" integer,
	"rank" integer,
	"verified" boolean DEFAULT false NOT NULL,
	"note" text,
	"photo_paths" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "running_records" ADD CONSTRAINT "running_records_runner_id_runners_id_fk" FOREIGN KEY ("runner_id") REFERENCES "public"."runners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "running_records" ADD CONSTRAINT "running_records_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "running_records" ADD CONSTRAINT "running_records_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "running_records_registration_uq" ON "running_records" USING btree ("registration_id");--> statement-breakpoint
CREATE INDEX "running_records_runner_date_idx" ON "running_records" USING btree ("runner_id","date");