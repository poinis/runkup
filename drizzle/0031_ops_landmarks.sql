CREATE TABLE "ops_landmarks" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"name" text NOT NULL,
	"subtitle" text,
	"detail" text,
	"icon" text DEFAULT '📍' NOT NULL,
	"color" text DEFAULT '#7c3aed' NOT NULL,
	"lng" double precision NOT NULL,
	"lat" double precision NOT NULL,
	"photo_path" text,
	"credit" text,
	"credit_url" text,
	"hold" integer DEFAULT 6 NOT NULL,
	"play" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_landmarks" ADD CONSTRAINT "ops_landmarks_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ops_landmarks_event_idx" ON "ops_landmarks" USING btree ("event_id");