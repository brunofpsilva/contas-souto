import { afterEach, describe, expect, it, vi } from "vitest";

// The last sync, as the database would give it; nothing else is read before "too_soon".
const last = { startedAt: new Date(), finishedAt: new Date() };
vi.mock("@/db", () => ({
  db: { select: () => ({ from: () => ({ orderBy: () => ({ limit: async () => [last] }) }) }) },
  schema: { syncs: { startedAt: "started_at" } },
}));
vi.mock("@/lib/wallet", () => ({ fetchAccounts: vi.fn(), fetchTransactions: vi.fn(), WalletError: class extends Error {} }));

const { sync } = await import("@/lib/sync");
const { POST } = await import("@/app/api/cron/sync/route");

describe("security: the cron's secret can't make it sync over and over", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("a cron call minutes after the last sync does nothing", async () => {
    last.startedAt = new Date(Date.now() - 2 * 60_000);
    expect(await sync({ source: "cron" })).toMatchObject({ ok: false, code: "too_soon" });
  });

  it("and is no failure for the workflow (200, not 502)", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-for-tests");
    last.startedAt = new Date(Date.now() - 60_000);
    const res = await POST(new Request("https://app.example/api/cron/sync", { method: "POST", headers: { authorization: "Bearer s3cret-for-tests" } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: false, code: "too_soon" });
  });
});
