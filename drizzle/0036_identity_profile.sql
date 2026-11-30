ALTER TABLE "auth_identities" ADD COLUMN "profile" jsonb;--> statement-breakpoint
ALTER TABLE "auth_identities" ADD COLUMN "profile_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "auth_identities" ADD COLUMN "last_login_at" timestamp with time zone;