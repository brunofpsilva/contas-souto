-- Expenses and payments apart: an expense can be paid in several installments. Every existing
-- expense gets one payment with its amount, month, status and milestone, before those columns
-- leave "expenses", so nothing is lost and the forecast stays the same.

CREATE TABLE "payments" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"expense_id" integer NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"month" char(7) NOT NULL,
	"status" "expense_status" DEFAULT 'planned' NOT NULL,
	"at_deed" boolean DEFAULT false NOT NULL,
	"at_construction_end" boolean DEFAULT false NOT NULL,
	"paid_by" text,
	"paid_at" timestamp with time zone,
	CONSTRAINT "payments_amount_positive" CHECK ("payments"."amount" >= 0),
	CONSTRAINT "payments_month_format" CHECK ("payments"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "payments_paid_consistent" CHECK ("payments"."status" = 'paid' OR ("payments"."paid_at" IS NULL AND "payments"."paid_by" IS NULL)),
	CONSTRAINT "payments_one_milestone" CHECK (NOT ("payments"."at_deed" AND "payments"."at_construction_end"))
);
--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_amount_positive";--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_month_format";--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_paid_consistent";--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_one_milestone";--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_paid_by_users_email_fk";
--> statement-breakpoint
DROP INDEX "expenses_status_month_idx";--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_paid_by_users_email_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("email") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payments_status_month_idx" ON "payments" USING btree ("status","month");--> statement-breakpoint
CREATE INDEX "payments_expense_idx" ON "payments" USING btree ("expense_id");--> statement-breakpoint
INSERT INTO "payments" ("expense_id", "amount", "month", "status", "at_deed", "at_construction_end", "paid_by", "paid_at")
SELECT "id", "amount", "month", "status", "at_deed", "at_construction_end", "paid_by", "paid_at" FROM "expenses" ORDER BY "id";--> statement-breakpoint
ALTER TABLE "expenses" DROP COLUMN "amount";--> statement-breakpoint
ALTER TABLE "expenses" DROP COLUMN "month";--> statement-breakpoint
ALTER TABLE "expenses" DROP COLUMN "status";--> statement-breakpoint
ALTER TABLE "expenses" DROP COLUMN "at_deed";--> statement-breakpoint
ALTER TABLE "expenses" DROP COLUMN "at_construction_end";--> statement-breakpoint
ALTER TABLE "expenses" DROP COLUMN "paid_by";--> statement-breakpoint
ALTER TABLE "expenses" DROP COLUMN "paid_at";