import { describe, expect, test } from "vitest";
import { pt } from "@/i18n/pt";
import { totalsByPayee } from "@/lib/budget";
import { applySelection, type Selection } from "@/lib/expense-filters";
import { knownSpelling, readExpenseForm, validateExpense } from "@/lib/validation";

const form = (payee: string) => readExpenseForm(Object.entries({ description: "Obra", payee, "payment.0.amount": "10", "payment.0.month": "2026-12" }));

describe("payees", () => {
  test("trims and squeezes spaces; refuses a name too long", () => {
    const r = validateExpense(form("  Casa   Silva "), {}, pt);
    expect(r.ok && r.expense.payee).toBe("Casa Silva");
    expect(validateExpense(form("x".repeat(61)), {}, pt).ok).toBe(false);
  });

  test("keeps the spelling already in use, regardless of case and accents", () => {
    expect(knownSpelling("empreiteiro", ["Empreiteiro", "IKEA"])).toBe("Empreiteiro");
    expect(knownSpelling("Leroy", ["Leróy"])).toBe("Leróy");
    expect(knownSpelling("Notário", ["IKEA"])).toBe("Notário");
  });

  test("totals by payee: biggest first, installments counted once, no payee left out", () => {
    const rows = totalsByPayee([
      { expenseId: 1, amount: 100, status: "paid", roomId: null, payee: "IKEA" },
      { expenseId: 2, amount: 500, status: "paid", roomId: null, payee: "Empreiteiro" },
      { expenseId: 2, amount: 500.1, status: "planned", roomId: null, payee: "Empreiteiro" },
      { expenseId: 3, amount: 999, status: "planned", roomId: null, payee: "" },
    ]);
    expect(rows).toEqual([
      { name: "Empreiteiro", paid: 500, unpaid: 500.1, total: 1000.1, expenseCount: 1 },
      { name: "IKEA", paid: 100, unpaid: 0, total: 100, expenseCount: 1 },
    ]);
  });

  test("filter by payee, with an empty value for no payee", () => {
    const base = { month: "2026-12", status: "planned" as const, atDeed: false, atConstructionEnd: false, roomId: null };
    const list = [
      { ...base, id: 1, payee: "IKEA" },
      { ...base, id: 2, payee: "" },
      { ...base, id: 3, payee: "Empreiteiro" },
    ];
    const sel: Selection = { month: [], milestone: [], room: [], payee: ["IKEA", ""] };
    expect(applySelection(list, sel, "2026-12").map((x) => x.id)).toEqual([1, 2]);
  });
});
