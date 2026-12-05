// The Euribor history kept in the database, brought from the ECB when a month is missing.
// If the ECB doesn't answer, the app goes on with what it has (docs/credito-habitacao.md, section 6).
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { RATE_INDEXES } from "./domain";
import { ecbUrl, euriborMonthFor, euriborOn, parseEcbCsv, type EuriborHistory } from "./euribor";
import { parseMilestoneDate } from "./milestones";
import { addMonths, dayOf } from "./months";

const TIMEOUT_MS = 8_000;
/** The first time, the history starts here (older simulations bring their own months). */
const FIRST_MONTH = "2024-01";
/** While the ECB hasn't published last month yet, ask again at most this often (per server instance). */
const RETRY_MS = 6 * 60 * 60 * 1000;
let lastAttempt = 0;
/** After the ECB failed (down, slow, blocked), ask again at most this often, even for old months (per server instance). */
const FAILED_RETRY_MS = 10 * 60 * 1000;
let lastFailure = 0;

const r = schema.euriborRates;

export async function getEuriborHistory(): Promise<EuriborHistory> {
  const rows = await db.select({ rateIndex: r.rateIndex, month: r.month, value: r.value }).from(r);
  const history: EuriborHistory = {};
  for (const row of rows) (history[row.rateIndex] ??= {})[row.month] = row.value;
  return history;
}

/** Brings every index from `fromMonth` on and saves it. False if the ECB couldn't be reached. */
async function fetchFromEcb(fromMonth: string): Promise<boolean> {
  try {
    const answers = await Promise.all(
      RATE_INDEXES.map(async (index) => {
        const res = await fetch(ecbUrl(index, fromMonth), { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) throw new Error(`ECB answered ${res.status} for ${index}.`);
        return parseEcbCsv(await res.text()).map((v) => ({ rateIndex: index, ...v }));
      }),
    );
    const rows = answers.flat();
    if (rows.length) {
      await db
        .insert(r)
        .values(rows)
        .onConflictDoUpdate({ target: [r.rateIndex, r.month], set: { value: sql`excluded.value`, updatedAt: new Date() } });
    }
    return true;
  } catch (e) {
    console.error("Couldn't bring the Euribor from the ECB:", e);
    return false;
  }
}

/**
 * The history, with the months needed for simulations made on `dates` (and today) brought from
 * the ECB when they are missing. Never fails: without the ECB, it is what is already saved.
 */
export async function ensureEuribor(dates: string[] = []): Promise<EuriborHistory> {
  const history = await getEuriborHistory();
  const wanted = [dayOf(new Date()), ...dates].map(euriborMonthFor);
  const missing = wanted.filter((m) => RATE_INDEXES.some((i) => history[i]?.[m] == null));
  if (!missing.length) return history;

  const saved = RATE_INDEXES.flatMap((i) => Object.keys(history[i] ?? {})).sort();
  const oldestMissing = [...missing].sort()[0];
  // Missing before what is saved (an old simulation): from there. Otherwise, from the last saved month.
  const from = !saved.length ? (oldestMissing < FIRST_MONTH ? oldestMissing : FIRST_MONTH) : oldestMissing < saved[0] ? oldestMissing : addMonths(saved.at(-1)!, -1);
  const olderThanSaved = saved.length > 0 && oldestMissing < saved[0];
  // The ECB just failed: whatever is missing, don't wait for it again on every request.
  if (Date.now() - lastFailure < FAILED_RETRY_MS) return history;
  // Only last month missing: it may not be published yet, so don't ask on every page.
  if (!olderThanSaved && saved.length && Date.now() - lastAttempt < RETRY_MS) return history;
  lastAttempt = Date.now();
  if (await fetchFromEcb(from)) return getEuriborHistory();
  lastFailure = Date.now();
  return history;
}

/**
 * The day a simulation was made (today when left empty) and the ECB's Euribor for its index on
 * that day, saved with it so it doesn't change later. Null on a fixed rate or without the ECB.
 * The values are as typed in the form (or as the connector turned them into form values).
 */
export async function simulationEuribor(values: { receivedOn: string; rateType: string; rateIndex: string }): Promise<{ receivedOn: string; euribor: number | null }> {
  const parsed = parseMilestoneDate(values.receivedOn);
  const receivedOn = (parsed.ok && parsed.date) || dayOf(new Date());
  if (values.rateType === "fixed") return { receivedOn, euribor: null };
  const index = RATE_INDEXES.find((i) => i === values.rateIndex) ?? null;
  return { receivedOn, euribor: euriborOn(await ensureEuribor([receivedOn]), index, receivedOn)?.value ?? null };
}
