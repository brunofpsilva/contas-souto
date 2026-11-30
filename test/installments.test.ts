import { describe, expect, test } from "vitest";
import { pt } from "@/i18n/pt";
import { computeBudget } from "@/lib/budget";
import { keepRows, respread, splitAmount } from "@/lib/installments";
import { countExpenses } from "@/lib/forecast";
import { readExpenseForm, validateExpense } from "@/lib/validation";

describe("splitAmount", () => {
  test("equal parts; the last one gets the cents left over", () => {
    expect(splitAmount(1000, 3)).toEqual([333.33, 333.33, 333.34]);
    expect(splitAmount(899.99, 2)).toEqual([449.99, 450]);
    expect(splitAmount(0.01, 3)).toEqual([0, 0, 0.01]);
    expect(splitAmount(500, 1)).toEqual([500]);
  });

  test("the parts always add up to the total", () => {
    for (const [total, n] of [[1234.56, 7], [0.1, 3], [99999.99, 12]] as const) {
      const cents = splitAmount(total, n).reduce((s, v) => s + Math.round(v * 100), 0);
      expect(cents).toBe(Math.round(total * 100));
    }
  });

  test("no parts for an invalid count", () => {
    expect(splitAmount(100, 0)).toEqual([]);
    expect(splitAmount(100, 1.5)).toEqual([]);
  });
});

describe("an expense in installments", () => {
  const entries = {
    description: "Frigorífico",
    "payment.10.amount": "333,34",
    "payment.10.month": "2027-03",
    "payment.2.amount": "333,33",
    "payment.2.month": "2027-02",
    "payment.0.id": "7",
    "payment.0.amount": "333,33",
    "payment.0.month": "2027-01",
    "payment.0.paid": "on",
  };

  test("reads the payments in the order of their number, whatever the field order", () => {
    const v = readExpenseForm(Object.entries(entries));
    expect(v.payments.map((p) => [p.id, p.amount, p.month, p.paid])).toEqual([
      ["7", "333,33", "2027-01", true],
      ["", "333,33", "2027-02", false],
      ["", "333,34", "2027-03", false],
    ]);
  });

  test("each payment is validated on its own; errors say which one", () => {
    const ok = validateExpense(readExpenseForm(Object.entries(entries)), {}, pt);
    expect(ok.ok && ok.payments.map((p) => [p.id, p.amount, p.status])).toEqual([
      [7, 333.33, "paid"],
      [null, 333.33, "planned"],
      [null, 333.34, "planned"],
    ]);

    const bad = validateExpense(readExpenseForm(Object.entries({ ...entries, "payment.2.amount": "x", "payment.10.month": "" })), {}, pt);
    expect(!bad.ok && Object.keys(bad.errors).sort()).toEqual(["amount.1", "month.2"]);
  });

  test("one payment at the deed, the rest by month", () => {
    const r = validateExpense(
      readExpenseForm(Object.entries({ ...entries, "payment.10.when": "construction" })),
      { constructionEndDate: "2027-06-10" },
      pt,
    );
    expect(r.ok && r.payments[2]).toMatchObject({ month: "2027-06", atConstructionEnd: true });
  });

  test("an expense needs at least one payment, and at most 60", () => {
    const none = validateExpense(readExpenseForm(Object.entries({ description: "x" })), {}, pt);
    expect(!none.ok && none.errors.payments).toBeTruthy();
    const many = Object.fromEntries(Array.from({ length: 61 }, (_, i) => [[`payment.${i}.amount`, "1"], [`payment.${i}.month`, "2027-01"]]).flat());
    const tooMany = validateExpense(readExpenseForm(Object.entries({ description: "x", ...many })), {}, pt);
    expect(!tooMany.ok && tooMany.errors.payments).toBeTruthy();
  });

  test("the budget counts the expense once, with every installment in the amounts", () => {
    const b = computeBudget(
      [{ id: 1, name: "Cozinha", budget: 2000 }],
      [
        { expenseId: 5, amount: 333.33, status: "paid", roomId: 1 },
        { expenseId: 5, amount: 333.33, status: "planned", roomId: 1 },
        { expenseId: 5, amount: 333.34, status: "planned", roomId: 1 },
      ],
    );
    expect(b.rooms[0]).toMatchObject({ paid: 333.33, unpaid: 666.67, total: 1000, expenseCount: 1, remaining: 1000 });
  });
});

describe("respread (changing the total)", () => {
  test("the paid installments keep their amount; the others split the rest", () => {
    expect(respread([500, 250, 250], [true, false, false], 1100)).toEqual([null, 300, 300]);
  });

  test("below what is already paid nothing changes (no 0 € installments)", () => {
    expect(respread([500, 250, 250], [true, false, false], 400)).toBeNull();
  });

  test("a paid single payment split into 3: it takes its part and stays the 1st installment", () => {
    expect(respread([1000, 0, 0], [true, false, false], 1000, true)).toEqual([333.33, 333.33, 333.34]);
  });

  test("money still to pay never goes into a paid installment", () => {
    // [paid 300, 300, 400] down to 1: only the paid one is left, and it stays 300.
    expect(respread([300], [true], 1000)).toBeNull();
    expect(respread([1, 1], [true, true], 10)).toBeNull();
    expect(respread([5, 5], [true, true], 10)).toEqual([null, null]);
  });
});

describe("keepRows (lowering the count)", () => {
  test("unpaid installments leave first, from the end", () => {
    expect(keepRows([false, false, true], 2)).toEqual([0, 2]);
    expect(keepRows([true, false, false, false], 2)).toEqual([0, 1]);
  });

  test("never removes a paid installment", () => {
    expect(keepRows([true, false, true], 1)).toBeNull();
    expect(keepRows([true, true, false], 2)).toEqual([0, 1]);
  });

  test("raising the count keeps them all", () => {
    expect(keepRows([true, false], 5)).toEqual([0, 1]);
  });
});

test("countExpenses: installments of the same expense count once", () => {
  expect(countExpenses([{ expenseId: 1 }, { expenseId: 1 }, { expenseId: 2 }])).toBe(2);
  expect(countExpenses([{}, {}])).toBe(2);
});
