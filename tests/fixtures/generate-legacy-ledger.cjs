// Runs the legacy app's own take-home code (tdDay, homePeriodLedger, homePeriodTotals, rentalReadyToPay,
// unpaidTrips, workWeekDates) on tests/fixtures/ledger.json and records its answers in legacy-ledger.json.
// Kept for the record: it ran the pre-rewrite index.html (main @ 059996d).
// Usage: node generate-legacy-ledger.cjs <legacy-index.html> <ledger.json> <out.json>
const { readFileSync, writeFileSync } = require("node:fs");
const { createContext, runInContext } = require("node:vm");
const [, , pagePath, fixturePath, outPath] = process.argv;
const page = readFileSync(pagePath, "utf8");
const script = page.match(/<script>\s*([\s\S]*?)\s*init\(\);\s*<\/script>/)[1];
const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
const el = () => ({ classList: { contains: () => true, add() {}, remove() {}, toggle() {} }, addEventListener() {}, querySelectorAll: () => [], style: {}, dataset: {} });
const elements = new Map();
const document = { getElementById: id => (elements.has(id) || elements.set(id, el()), elements.get(id)), body: { dataset: {} } };
const storage = { getItem: () => null, setItem() {}, removeItem() {} };
const context = createContext({ document, localStorage: storage, sessionStorage: storage,
  window: { FL_CONFIG: { SUPABASE_URL: "https://example.test", SUPABASE_ANON_KEY: "anon" } },
  URLSearchParams, URL, Intl, Date, Math, JSON, console, crypto: globalThis.crypto, AbortSignal });
const run = code => runInContext(code, context);
run(script);
context.__ledger = { user: "owner", jobs: fixture.jobs, segments: fixture.segments, expenses: fixture.expenses, purchases: fixture.purchases,
  allocations: fixture.allocations, payments: fixture.payments, rentals: fixture.rentals, reconciliations: [], legacyLinks: [] };
run('tdLedger = __ledger; calcUser = { id: "owner" }; calcTripsArr = []; todayNY = () => "2026-11-28";');
const plain = value => JSON.parse(JSON.stringify(value));
const ids = rows => rows.map(row => row.id).sort();

const days = ["2026-10-01", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"].map(date => {
  context.__date = date;
  const d = plain(run("tdDay(__date)"));
  return { date, result: {
    jobs: ids(d.jobs), drives: ids(d.segments), expenses: ids(d.expenses), fuelCost: d.fuelCost, fuelConfirmed: d.fuelConfirmed,
    operatingCost: d.operatingCost, gross: d.gross, hours: d.hours, completeTime: d.completeTime, completeFare: d.completeFare,
    rentalKnown: d.rentalKnown, recordedWork: d.recordedWork, rent: d.rent, miles: d.miles,
  } };
});

const periods = [
  { name: "week with zmanim", period: { start: "2026-11-21", end: "2026-11-27", opens: Date.parse("2026-11-21T22:20:00Z"), closes: Date.parse("2026-11-27T21:10:00Z") } },
  { name: "week by dates", period: { start: "2026-11-21", end: "2026-11-27" } },
  { name: "rental period", period: { start: "2026-11-23", end: "2026-12-20" } },
  { name: "all time", period: { start: null, end: null } },
].map(({ name, period }) => {
  context.__period = period;
  const ledger = run("homePeriodLedger(__period)");
  context.__periodLedger = ledger;
  const t = plain(run("homePeriodTotals(__periodLedger)"));
  return { name, period, result: {
    jobs: ids(t.jobs), gross: t.gross, hours: t.hours, completeTime: t.completeTime, completeFare: t.completeFare,
    operating: t.operating, rentalCost: t.rentalCost, uncertain: ledger.uncertain.length,
    purchases: ids(ledger.purchases), drives: ids(ledger.segments), expenses: ids(ledger.expenses),
  } };
});

const ready = [
  { cutoff: "2026-11-28", paid: null },
  { cutoff: "2026-11-24", paid: null },
  { cutoff: "2026-11-28", paid: 2400 },
].map(({ cutoff, paid }) => {
  context.__cutoff = cutoff;
  context.__paid = paid;
  return { cutoff, paid, result: run(paid == null ? "rentalReadyToPay(tdLedger.rentals[1], __cutoff)" : "rentalReadyToPay(tdLedger.rentals[1], __cutoff, __paid)") };
});

const unpaid = plain(run("unpaidTrips(tdLedger.jobs)")).map(entry => ({ job: entry.job.id, due: entry.due }));
const weeks = ["2026-11-21", "2026-11-24", "2026-11-27", "2026-11-28"].map(date => ({ date, result: plain(run(`workWeekDates("${date}")`)) }));

writeFileSync(outPath, JSON.stringify({ days, periods, ready, unpaid, weeks }, null, 1) + "\n");
