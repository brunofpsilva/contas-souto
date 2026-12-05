// Euribor from the ECB: the monthly average of the daily rates, by index (docs/credito-habitacao.md,
// section 6). A simulation uses the average of the month before its date, as Portuguese banks do
// when they set or revise the rate. Pure functions; reading and saving are in euribor-store.ts.
import { RATE_INDEXES, type RateIndex } from "./domain";
import { addMonths } from "./months";

/** Month (YYYY-MM) → value (%), by index. */
export type EuriborHistory = Partial<Record<RateIndex, Record<string, number>>>;

/** The ECB series of each index: "historical close, average of observations through period". */
const ECB_SERIES: Record<RateIndex, string> = {
  euribor_3m: "EURIBOR3MD_",
  euribor_6m: "EURIBOR6MD_",
  euribor_12m: "EURIBOR1YD_",
};

/** ECB data portal: no key, CSV. */
export function ecbUrl(index: RateIndex, fromMonth: string): string {
  return `https://data-api.ecb.europa.eu/service/data/FM/M.U2.EUR.RT.MM.${ECB_SERIES[index]}.HSTA?startPeriod=${fromMonth}&format=csvdata`;
}

/** Splits a CSV line, with fields in double quotes that may have commas (and "" for a quote). */
function csvFields(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      fields.push(field);
      field = "";
    } else field += c;
  }
  fields.push(field);
  return fields;
}

/** The months and values of an ECB CSV answer (columns TIME_PERIOD and OBS_VALUE), with 3 decimals. */
export function parseEcbCsv(csv: string): { month: string; value: number }[] {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  if (!header) return [];
  const columns = csvFields(header);
  const monthAt = columns.indexOf("TIME_PERIOD");
  const valueAt = columns.indexOf("OBS_VALUE");
  if (monthAt < 0 || valueAt < 0) return [];
  return rows.flatMap((row) => {
    const fields = csvFields(row);
    const month = fields[monthAt];
    const value = Number(fields[valueAt]);
    return /^\d{4}-\d{2}$/.test(month ?? "") && fields[valueAt]?.trim() && Number.isFinite(value)
      ? [{ month, value: Math.round(value * 1000) / 1000 }]
      : [];
  });
}

/** The month whose average a simulation made on `date` (YYYY-MM-DD) uses: the one before. */
export function euriborMonthFor(date: string): string {
  return addMonths(date.slice(0, 7), -1);
}

/**
 * The Euribor for `index` of a simulation made on `date`: the average of the month before or,
 * while the ECB hasn't published it yet, of the latest month up to 2 months earlier. Null
 * without a value that recent.
 */
export function euriborOn(history: EuriborHistory, index: RateIndex | null, date: string): { month: string; value: number } | null {
  if (!index) return null;
  const values = history[index] ?? {};
  const wanted = euriborMonthFor(date);
  const oldest = addMonths(wanted, -2);
  const month = Object.keys(values)
    .filter((m) => m <= wanted && m >= oldest)
    .sort()
    .at(-1);
  return month ? { month, value: values[month]! } : null;
}

/** The latest month with a value for every index, and those values. */
export function latestEuribor(history: EuriborHistory): { month: string; values: Record<RateIndex, number> } | null {
  const common = RATE_INDEXES.map((i) => new Set(Object.keys(history[i] ?? {})));
  const month = [...common[0]].filter((m) => common.every((s) => s.has(m))).sort().at(-1);
  if (!month) return null;
  return { month, values: Object.fromEntries(RATE_INDEXES.map((i) => [i, history[i]![month]])) as Record<RateIndex, number> };
}
