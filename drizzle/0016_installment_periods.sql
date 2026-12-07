ALTER TABLE "mortgage_offers" ADD COLUMN "installment_periods" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD COLUMN "installment_discounts" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD COLUMN "monthly_credits" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD COLUMN "clawback" jsonb;--> statement-breakpoint
-- The installment as periods: the one of the fixed years (or of the whole term) and, on a mixed rate
-- with its fixed years, the one after them. The rate stays null: the app keeps working it out from
-- the simulation's TAN, Euribor and spread, as before, so every figure stays the same. The old
-- columns stay, kept in step, until no deployed version reads them.
UPDATE "mortgage_offers" SET "installment_periods" = CASE
	WHEN "rate_type" = 'mixed' AND "fixed_years" IS NOT NULL AND "fixed_years" * 12 < "term_months" THEN jsonb_build_array(
		jsonb_build_object('fromMonth', 1, 'toMonth', "fixed_years" * 12, 'rate', null, 'amount', "installment"),
		jsonb_build_object('fromMonth', "fixed_years" * 12 + 1, 'toMonth', "term_months", 'rate', null, 'amount', "installment_after")
	)
	ELSE jsonb_build_array(jsonb_build_object('fromMonth', 1, 'toMonth', "term_months", 'rate', null, 'amount', "installment"))
END;
