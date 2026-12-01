import { describe, expect, test } from "vitest";
import { applySelection, countBy, readSelection, selectionQuery, type Selection } from "@/lib/expense-filters";

const e = (id: number, month: string, roomId: number | null, extra: { paid?: boolean; atDeed?: boolean; expenseId?: number; payee?: string } = {}) => ({
  id,
  expenseId: extra.expenseId ?? id,
  month,
  roomId,
  payee: extra.payee ?? "",
  status: extra.paid ? ("paid" as const) : ("planned" as const),
  atDeed: extra.atDeed ?? false,
  atConstructionEnd: false,
});
const list = [e(1, "2026-10", 1), e(2, "2026-12", 1, { atDeed: true }), e(3, "2026-12", 2), e(4, "2026-12", null), e(5, "2026-10", 2, { paid: true })];
const none: Selection = { month: [], milestone: [], room: [], payee: [] };
const ids = (xs: { id: number }[]) => xs.map((x) => x.id);

describe("expense filters", () => {
  test("OR within a filter, AND across filters", () => {
    expect(ids(applySelection(list, { ...none, room: ["1", "none"] }, "2026-11"))).toEqual([1, 2, 4]);
    expect(ids(applySelection(list, { ...none, room: ["1"], milestone: ["deed"] }, "2026-11"))).toEqual([2]);
    expect(ids(applySelection(list, { ...none, milestone: ["none"] }, "2026-11"))).toEqual([1, 3, 4, 5]);
  });

  test("an overdue expense counts in the month it is listed under", () => {
    expect(ids(applySelection(list, { ...none, month: ["2026-11"] }, "2026-11"))).toEqual([1]);
    expect(ids(applySelection(list, { ...none, month: ["2026-10"] }, "2026-11"))).toEqual([5]);
  });

  test("counts ignore their own filter but respect the others", () => {
    const c = countBy(list, { ...none, room: ["1"], month: ["2026-12"] }, "room", "2026-11");
    expect([...c]).toEqual([
      ["1", 1],
      ["2", 1],
      ["none", 1],
    ]);
  });

  test("an expense in installments counts once", () => {
    const split = [e(1, "2026-12", 1), e(2, "2027-01", 1, { expenseId: 1 }), e(3, "2026-12", 2)];
    expect(countBy(split, none, "room", "2026-11").get("1")).toBe(1);
  });

  test("reads repeated values, drops unknown ones and duplicates", () => {
    const sel = readSelection({ room: ["1", "1", "99"], month: "2026-12", milestone: undefined }, (f, v) => f !== "room" || v === "1");
    expect(sel).toEqual({ month: ["2026-12"], milestone: [], room: ["1"], payee: [] });
    expect(selectionQuery("all", sel)).toBe("show=all&month=2026-12&room=1");
  });
});
