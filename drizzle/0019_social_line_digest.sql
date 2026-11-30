ALTER TABLE "runners" ADD COLUMN "notify_social_line" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "notified_at" timestamp with time zone;