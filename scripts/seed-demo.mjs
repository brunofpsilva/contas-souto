// Fills a LOCAL database with made-up demo data (household, rooms, expenses, Wallet accounts and
// 12 months of transactions, mortgage simulations from made-up banks), dated relative to today. Used for the README screenshots.
// Wipes every table first, so it refuses any database that is not on this machine.
//   DATABASE_URL=postgres://postgres:postgres@localhost:5432/contas_souto npm run db:seed:demo
import postgres from "postgres";
import { isLocalDatabase, sslFor } from "../src/db/ssl.mjs";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}
if (!isLocalDatabase(url)) {
  console.error(`Refusing to seed ${new URL(url).hostname}: the demo seed wipes the database and only runs on localhost.`);
  process.exit(1);
}

const ALEX = "alex@example.com";
const SAM = "sam@example.com";

// Same ids as src/lib/trend-rules.ts, so the forecast reads them as salaries and rent.
const SALARY = "5c5c2710-0064-8000-8000-000000000000";
const RENT = "5c5c1f43-0050-8000-8000-000000000000";
const SPENDING = [
  // [category id, name, group, usual amount per cycle]
  ["demo-groceries", "Groceries", "food_and_beverages", 520],
  ["demo-restaurants", "Restaurants", "food_and_beverages", 210],
  ["demo-fuel", "Fuel", "transportation", 160],
  ["demo-utilities", "Energy and water", "housing", 125],
  ["demo-phone", "Phone and internet", "communication_pc", 55],
  ["demo-health", "Health", "life_entertainment", 70],
  ["demo-shopping", "Shopping", "shopping", 180],
  ["demo-leisure", "Leisure", "life_entertainment", 110],
];

// Deterministic "random" (mulberry32), so the screenshots look the same every run.
let seed = 42;
function rand() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const vary = (amount, spread) => Math.round(amount * (1 - spread + 2 * spread * rand()) * 100) / 100;

const pad = (n) => String(n).padStart(2, "0");
const monthOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const today = new Date();
const shift = (months, day = 1) => new Date(today.getFullYear(), today.getMonth() + months, day, 12);
// shortcut: the salary cycle starts on the 26th (ignores the weekend/December rule in src/lib/cycle.ts), close enough for demo data.
const cycleOffset = today.getDate() >= 26 ? 1 : 0;
const cycle = (offset) => monthOf(shift(cycleOffset + offset));

const deed = shift(cycleOffset + 3, 15);
const constructionEnd = shift(cycleOffset + 9, 30);
const day = (d) => `${monthOf(d)}-${pad(d.getDate())}`;

const sql = postgres(url, { max: 1, onnotice: () => {}, ssl: sslFor(url) });
try {
  await sql.begin(async (tx) => {
    await tx`truncate users, rooms, expenses, payments, accounts, transactions, settings, spending_overrides, syncs, mortgage_offers, offer_documents restart identity cascade`;

    await tx`insert into users ${tx([
      { email: ALEX, name: "Alex Morgan" },
      { email: SAM, name: "Sam Rivera" },
    ])}`;
    await tx`insert into settings ${tx({
      id: 1,
      reserve: 3000,
      deed_date: day(deed),
      construction_end_date: day(constructionEnd),
      house_price: 280000,
      deposit_paid: 28000,
      young_buyer_share: 1,
      updated_by: ALEX,
    })}`;

    // Mortgage simulations from made-up banks (no logo: they show initials), one still to review.
    const received = day(shift(0, Math.max(1, today.getDate() - 10)));
    const validUntil = day(shift(2, 1));
    const offer = (o) => ({
      status: "active",
      source: "manual",
      origin: "",
      received_on: received,
      valid_until: validUntil,
      amount: 224000,
      term_months: 480,
      rate_index: null,
      spread: null,
      fixed_rate: null,
      fixed_years: null,
      reference_euribor: null,
      insurance_monthly: 48,
      upfront_costs: [{ name: "Valuation", amount: 280 }, { name: "Deed and registrations", amount: 900 }],
      offer_conditions: [],
      perks: [],
      note: "",
      created_by: ALEX,
      ...o,
    });
    await tx`insert into mortgage_offers ${tx(
      [
        offer({
          bank: "Banco A",
          origin: "Bank",
          rate_type: "mixed",
          rate_index: "euribor_12m",
          spread: 0.75,
          fixed_rate: 2.75,
          fixed_years: 3,
          reference_euribor: 2.3,
          offer_conditions: [
            { kind: "account", detail: "", required: true, rateIncrease: null },
            { kind: "salary", detail: "", required: false, rateIncrease: 0.25 },
            { kind: "lifeInsurance", detail: "", required: false, rateIncrease: 0.2 },
          ],
          perks: [{ text: "1% cashback at the deed", atDeed: 2240 }],
        }),
        offer({ bank: "Banco A", origin: "Credit broker", source: "claude", rate_type: "variable", rate_index: "euribor_6m", spread: 0.7, reference_euribor: 2.15 }),
        offer({
          bank: "Banco B",
          rate_type: "mixed",
          rate_index: "euribor_12m",
          spread: 0.8,
          fixed_rate: 2.65,
          fixed_years: 2,
          reference_euribor: 2.3,
          upfront_costs: [{ name: "Valuation", amount: 250 }, { name: "Opening fee", amount: 400 }],
          offer_conditions: [{ kind: "salary", detail: "", required: true, rateIncrease: null }],
        }),
        offer({ bank: "Banco C", status: "review", source: "claude", rate_type: "fixed", fixed_rate: 3.1, created_by: null }),
      ].map((r) => ({ ...r, upfront_costs: tx.json(r.upfront_costs), offer_conditions: tx.json(r.offer_conditions), perks: tx.json(r.perks) })),
      "bank", "origin", "status", "source", "received_on", "valid_until", "amount", "term_months", "rate_type", "rate_index", "spread",
      "fixed_rate", "fixed_years", "reference_euribor", "insurance_monthly", "upfront_costs", "offer_conditions", "perks", "note", "created_by",
    )}`;

    const rooms = await tx`insert into rooms ${tx(
      [
        ["Kitchen", 15000],
        ["Living room", 5000],
        ["Bedroom", 3500],
        ["Bathroom", 4500],
        ["Garden", null],
      ].map(([name, budget]) => ({ name, budget, created_by: ALEX })),
    )} returning id, name`;
    const room = Object.fromEntries(rooms.map((r) => [r.name, r.id]));

    // [description, amount, cycle offset or "deed"/"end", category, paid, room, installments (monthly from the offset)]
    const expenses = [
      ["Reservation deposit", 5000, -4, "deed_and_taxes", true, null],
      ["Architect", 3200, -3, "renovation", true, null],
      ["Structural survey", 450, -2, "renovation", true, null],
      ["Fridge", 980, -1, "appliances", true, "Kitchen"],
      ["Down payment", 20000, "deed", "deed_and_taxes", false, null],
      ["Property transfer tax", 5400, "deed", "deed_and_taxes", false, null],
      ["Stamp duty", 1800, "deed", "deed_and_taxes", false, null],
      ["Notary and land registry", 950, "deed", "deed_and_taxes", false, null],
      ["Final payment to the builder", 14000, "end", "renovation", false, null],
      ["Kitchen cabinets", 8900, 7, "kitchen", false, "Kitchen"],
      ["Oven and hob", 1350, 0, "appliances", false, "Kitchen", 3],
      ["Bathroom tiles", 2300, 5, "renovation", false, "Bathroom"],
      ["Shower screen", 480, 8, "renovation", false, "Bathroom"],
      ["Sofa", 1690, 9, "furniture", false, "Living room"],
      ["Dining table", 720, 9, "furniture", false, "Living room"],
      ["Bed and mattress", 1240, 9, "furniture", false, "Bedroom"],
      ["Wardrobe", 1100, 9, "furniture", false, "Bedroom"],
      ["Garden lights", 260, 9, "decoration", false, "Garden"],
      ["Curtains", 380, 9, "decoration", false, null],
      ["Electricity and water contracts", 160, 9, "utilities", false, null],
      ["Moving company", 650, 10, "moving", false, null],
    ];
    // Who is paid, by description; the rest have no payee.
    const payee = {
      "Reservation deposit": "Northgate Homes",
      "Down payment": "Northgate Homes",
      "Final payment to the builder": "Brightwall Builders",
      "Bathroom tiles": "Brightwall Builders",
      Architect: "Studio Lume",
      "Structural survey": "Studio Lume",
      "Property transfer tax": "Tax office",
      "Stamp duty": "Tax office",
      "Kitchen cabinets": "Oakline Kitchens",
      "Oven and hob": "Oakline Kitchens",
      Fridge: "ApplianceHub",
      Sofa: "Casa Furniture",
      "Dining table": "Casa Furniture",
      "Bed and mattress": "Casa Furniture",
      Wardrobe: "Casa Furniture",
    };
    const ids = await tx`insert into expenses ${tx(
      expenses.map(([description, , , category, , roomName], i) => ({
        description,
        category,
        payee: payee[description] ?? "",
        room_id: roomName ? room[roomName] : null,
        created_by: i % 2 ? SAM : ALEX,
      })),
    )} returning id`;
    await tx`insert into payments ${tx(
      expenses.flatMap(([, amount, when, , paid, , n = 1], i) =>
        Array.from({ length: n }, (_, k) => ({
          expense_id: ids[i].id,
          // As splitAmount in src/lib/installments.ts: equal parts, the cents left over in the last one.
          amount: (k === n - 1 ? Math.round(amount * 100) - Math.floor(Math.round(amount * 100) / n) * (n - 1) : Math.floor(Math.round(amount * 100) / n)) / 100,
          month: when === "deed" ? monthOf(deed) : when === "end" ? monthOf(constructionEnd) : cycle(when + k),
          status: paid ? "paid" : "planned",
          at_deed: when === "deed",
          at_construction_end: when === "end",
          paid_by: paid ? ALEX : null,
          paid_at: paid ? shift(cycleOffset + when, 10) : null,
        })),
      ),
    )}`;

    const now = new Date();
    await tx`insert into accounts ${tx(
      [
        ["demo-current", "Current account", "current", 7850],
        ["demo-savings", "Savings", "savings", 52300],
        ["demo-meal", "Meal card", "general", 214.6],
        ["demo-credit", "Credit card", "credit_card", -412.35],
      ].map(([id, name, type, balance]) => ({ id, name, type, balance, synced_at: now })),
    )}`;

    // 12 full cycles plus the current one up to today.
    const rows = [];
    for (let offset = -12; offset <= 0; offset++) {
      const month = cycle(offset);
      const [y, m] = month.split("-").map(Number);
      // In the current cycle, only up to yesterday (or the 1st, if the cycle has just started).
      const lastDay = offset < 0 ? 25 : cycleOffset ? 1 : Math.max(1, today.getDate() - 1);
      const at = (d) => new Date(y, m - 1, Math.min(d, lastDay), 12);
      const add = (amount, categoryId, categoryName, categoryGroup, date, note = "") =>
        rows.push({
          id: `demo-${rows.length + 1}`,
          account_id: "demo-current",
          date,
          month,
          amount,
          category_id: categoryId,
          category_name: categoryName,
          category_group: categoryGroup,
          note,
          synced_at: now,
        });

      add(1720, SALARY, "Salary", "income", at(1), "Alex");
      add(1580, SALARY, "Salary", "income", at(1), "Sam");
      add(-850, RENT, "Rent", "housing", at(2));
      // Some cycles cost more than others, so the forecast has a range to show.
      const cycleFactor = vary(1, 0.25);
      for (const [id, name, group, usual] of SPENDING) {
        // Spread each category over a few transactions in the cycle.
        const parts = 3;
        for (let p = 0; p < parts; p++) {
          const d = 2 + Math.floor(rand() * 23);
          if (d > lastDay) continue;
          add(-vary((usual * cycleFactor) / parts, 0.35), id, name, group, at(d));
        }
      }
    }
    await tx`insert into transactions ${tx(rows)}`;
    await tx`insert into syncs ${tx({
      source: "cron",
      started_at: now,
      finished_at: now,
      ok: true,
      account_count: 4,
      transaction_count: rows.length,
    })}`;
    console.log(`Demo data seeded: 5 rooms, ${expenses.length} expenses, 4 accounts, ${rows.length} transactions, 4 mortgage simulations.`);
  });
} catch (e) {
  console.error("Seed error:", e);
  process.exitCode = 1;
} finally {
  await sql.end();
}
