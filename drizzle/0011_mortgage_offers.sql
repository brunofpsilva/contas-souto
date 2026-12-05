CREATE TYPE "public"."offer_phase" AS ENUM('simulation', 'approved', 'fine');--> statement-breakpoint
CREATE TYPE "public"."offer_source" AS ENUM('manual', 'claude');--> statement-breakpoint
CREATE TYPE "public"."offer_status" AS ENUM('review', 'active', 'chosen', 'rejected', 'archived');--> statement-breakpoint
CREATE TYPE "public"."rate_index" AS ENUM('euribor_3m', 'euribor_6m', 'euribor_12m');--> statement-breakpoint
CREATE TYPE "public"."rate_type" AS ENUM('variable', 'fixed', 'mixed');--> statement-breakpoint
CREATE TABLE "mortgage_offers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mortgage_offers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"bank" varchar(60) NOT NULL,
	"phase" "offer_phase" DEFAULT 'simulation' NOT NULL,
	"status" "offer_status" DEFAULT 'active' NOT NULL,
	"source" "offer_source" DEFAULT 'manual' NOT NULL,
	"replaces_id" integer,
	"received_on" date,
	"valid_until" date,
	"amount" numeric(12, 2) NOT NULL,
	"term_months" integer NOT NULL,
	"rate_type" "rate_type" NOT NULL,
	"rate_index" "rate_index",
	"index_value" numeric(6, 3),
	"spread" numeric(6, 3),
	"fixed_rate" numeric(6, 3),
	"fixed_years" integer,
	"tan" numeric(6, 3),
	"taeg" numeric(6, 3),
	"installment" numeric(12, 2),
	"installment_after" numeric(12, 2),
	"insurance_monthly" numeric(12, 2),
	"other_monthly" numeric(12, 2),
	"mtic" numeric(14, 2),
	"upfront_costs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"conditions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sources" jsonb,
	"note" varchar(200) DEFAULT '' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mortgage_offers_amount_positive" CHECK ("mortgage_offers"."amount" > 0),
	CONSTRAINT "mortgage_offers_term_range" CHECK ("mortgage_offers"."term_months" BETWEEN 1 AND 600),
	CONSTRAINT "mortgage_offers_installment_positive" CHECK ("mortgage_offers"."installment" >= 0)
);
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "house_price" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "deposit_paid" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "reference_euribor" numeric(6, 3);--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "young_buyer_share" numeric(3, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD CONSTRAINT "mortgage_offers_replaces_id_mortgage_offers_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."mortgage_offers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD CONSTRAINT "mortgage_offers_created_by_users_email_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("email") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mortgage_offers" ADD CONSTRAINT "mortgage_offers_updated_by_users_email_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("email") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mortgage_offers_one_chosen" ON "mortgage_offers" USING btree ("status") WHERE "mortgage_offers"."status" = 'chosen';--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_house_price_positive" CHECK ("settings"."house_price" >= 0);--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_deposit_positive" CHECK ("settings"."deposit_paid" >= 0);--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_young_buyer_share_range" CHECK ("settings"."young_buyer_share" BETWEEN 0 AND 1);