import { describe, expect, test } from "vitest";
import { routeOf } from "@/lib/routes";

describe("routeOf", () => {
  test("an expense opens to read, and editing goes back to it", () => {
    expect(routeOf("/expenses/7")).toMatchObject({ title: "expense", tab: "/expenses", parent: "/expenses" });
    expect(routeOf("/expenses/7/edit")).toMatchObject({ title: "editExpense", tab: "/expenses", parent: "/expenses/7" });
    expect(routeOf("/expenses/new")).toMatchObject({ title: "newExpense", parent: "/expenses" });
  });

  test("tabs have no parent; unknown paths have no title", () => {
    expect(routeOf("/expenses")).toEqual({ title: "expenses", tab: "/expenses" });
    expect(routeOf("/expenses/abc").title).toBeNull();
  });
});
