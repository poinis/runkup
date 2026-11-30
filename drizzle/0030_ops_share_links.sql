CREATE TABLE "ops_share_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"token" text NOT NULL,
	"label" text NOT NULL,
	"pages" jsonb NOT NULL,
	"teams" jsonb,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"uses" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ops_share_links" ADD CONSTRAINT "ops_share_links_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_share_links" ADD CONSTRAINT "ops_share_links_created_by_runners_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."runners"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ops_share_links_token_uq" ON "ops_share_links" USING btree ("token");--> statement-breakpoint
CREATE INDEX "ops_share_links_event_idx" ON "ops_share_links" USING btree ("event_id");