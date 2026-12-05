import { describe, expect, it, vi } from "vitest";

// The saved history: 2024-01 to 2026-11 for every index (made-up values), no database.
const rows = ["euribor_3m", "euribor_6m", "euribor_12m"].flatMap((rateIndex) =>
  Array.from({ length: 35 }, (_, i) => ({ rateIndex, month: `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, value: 2.5 })),
);
vi.mock("@/db", () => ({
  db: { select: () => ({ from: async () => rows }), insert: () => ({ values: () => ({ onConflictDoUpdate: async () => {} }) }) },
  schema: { euriborRates: { rateIndex: "rate_index", month: "month" } },
}));

const { ensureEuribor } = await import("@/lib/euribor-store");

describe("security: the ECB isn't asked again on every request while it fails", () => {
  it("one attempt for an old simulation, not one per request", async () => {
    vi.setSystemTime(new Date("2026-12-05T12:00:00Z"));
    const fetchMock = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 5; i++) await ensureEuribor(["2020-01-15"]);
    expect(fetchMock).toHaveBeenCalledTimes(3); // one attempt: one request per index
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
});
