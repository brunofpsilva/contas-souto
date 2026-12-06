ALTER TABLE "mortgage_offers" ADD COLUMN "offer_conditions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD COLUMN "perks" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD COLUMN "early_repayment_fixed" numeric(6, 3);--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD COLUMN "early_repayment_variable" numeric(6, 3);--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD COLUMN "claude_edited_at" timestamp with time zone;--> statement-breakpoint
-- The conditions saved as sentences become conditions of kind "other", for the rate (the connector
-- asked for "what the bank asks for to keep the spread"). The old column stays until no deployed
-- version reads it.
UPDATE "mortgage_offers" SET "offer_conditions" = (
	SELECT coalesce(jsonb_agg(jsonb_build_object('kind', 'other', 'detail', c, 'required', false, 'rateIncrease', null) ORDER BY n), '[]'::jsonb)
	FROM jsonb_array_elements_text("conditions") WITH ORDINALITY AS x(c, n)
);
