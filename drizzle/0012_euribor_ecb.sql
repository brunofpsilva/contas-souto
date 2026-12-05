CREATE TABLE "euribor_rates" (
	"rate_index" "rate_index" NOT NULL,
	"month" char(7) NOT NULL,
	"value" numeric(6, 3) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "euribor_rates_rate_index_month_pk" PRIMARY KEY("rate_index","month")
);
--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "young_buyer_share" SET DEFAULT 1;--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD COLUMN "reference_euribor" numeric(6, 3);--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "deed_costs" numeric(12, 2);--> statement-breakpoint
-- The new default for the existing row too (a half chosen by hand stays).
UPDATE "settings" SET "young_buyer_share" = 1 WHERE "young_buyer_share" = 0;
