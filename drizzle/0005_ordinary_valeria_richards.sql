CREATE TABLE "addons" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"name" text NOT NULL,
	"price" integer DEFAULT 0 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_actions" (
	"id" serial PRIMARY KEY NOT NULL,
	"admin_id" integer NOT NULL,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" integer NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "distances" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"label" text NOT NULL,
	"distance_m" integer NOT NULL,
	"price" integer DEFAULT 0 NOT NULL,
	"quota" integer NOT NULL,
	"bib_prefix" text,
	"bib_start" integer DEFAULT 1 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "org_name" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "bank_name" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "bank_account" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "bank_account_name" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "contact_phone" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "required_private_fields" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "shirt_mode" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "shirt_cutoff_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "addons" ADD CONSTRAINT "addons_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_actions" ADD CONSTRAINT "admin_actions_admin_id_runners_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."runners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distances" ADD CONSTRAINT "distances_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "addons_event_idx" ON "addons" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "distances_event_label_uq" ON "distances" USING btree ("event_id","label");--> statement-breakpoint
CREATE INDEX "distances_event_idx" ON "distances" USING btree ("event_id");