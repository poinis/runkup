CREATE TABLE "activities" (
	"id" serial PRIMARY KEY NOT NULL,
	"runner_id" integer NOT NULL,
	"title" text NOT NULL,
	"source" text NOT NULL,
	"visibility" text DEFAULT 'public' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"distance_m" integer NOT NULL,
	"moving_time_sec" integer NOT NULL,
	"elapsed_time_sec" integer,
	"elevation_gain_m" integer,
	"avg_hr" integer,
	"max_hr" integer,
	"calories" integer,
	"device" text,
	"coordinates" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"splits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"photo_paths" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_runner_id_runners_id_fk" FOREIGN KEY ("runner_id") REFERENCES "public"."runners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_runner_started_idx" ON "activities" USING btree ("runner_id","started_at");