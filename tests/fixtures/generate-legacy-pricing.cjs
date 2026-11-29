// Runs the legacy app's own pricing code against a fixture catalog and records its answers.
// How tests/fixtures/legacy-pricing.json was made, kept for the record: it ran the pre-rewrite index.html
// (main @ 059996d) against tests/fixtures/catalog.json. The new pricing modules must give the same answers.
// Usage: node generate.cjs <legacy-index.html> <fixture-catalog.json> <out.json>
const { readFileSync, writeFileSync } = require("node:fs");
const { createContext, runInContext } = require("node:vm");
const [, , pagePath, fixturePath, outPath] = process.argv;
const page = readFileSync(pagePath, "utf8");
const script = page.match(/<script>\s*([\s\S]*?)\s*init\(\);\s*<\/script>/)[1];
const catalog = JSON.parse(readFileSync(fixturePath, "utf8"));
const el = () => ({ classList: { contains: () => true, add() {}, remove() {}, toggle() {} }, addEventListener() {}, querySelectorAll: () => [], style: {}, dataset: {} });
const elements = new Map();
const document = { getElementById: id => (elements.has(id) || elements.set(id, el()), elements.get(id)), body: { dataset: {} } };
const fetchStub = async url => {
  const path = String(url).split("/rest/v1/")[1] || "";
  const body = path.startsWith("fares?") ? catalog.fares : path.startsWith("grid_cells?") ? catalog.grid : path.startsWith("base_rules?") ? catalog.rules : [];
  return { ok: true, text: async () => JSON.stringify(body) };
};
const context = createContext({ document, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  window: { FL_CONFIG: { SUPABASE_URL: "https://example.test", SUPABASE_ANON_KEY: "anon" } }, URLSearchParams, URL, fetch: fetchStub, Intl, Date, Math, JSON, console, crypto: globalThis.crypto, AbortSignal });
const run = code => runInContext(code, context);
run(script);
(async () => {
  await run("loadData()");
  const out = { quotes: [], options: [], findFare: [], resolvePlace: [], miniVan: [], money: [], calcFare: [], places: null };
  out.places = { topPlaces: run("topPlaces"), places: run("places"), bases: run("bases") };
  const fares = catalog.fares;
  const extrasSets = [
    { wait: { amount: "", unit: "hour", hours: 1 }, addons: [] },
    { wait: { amount: "45", unit: "hour", hours: 2 }, addons: [] },
    { wait: { amount: "30", unit: "once", hours: 1 }, addons: [{ name: "Toll", amount: "16.12" }, { name: " ", amount: "5" }] },
  ];
  const quote = (fareId, reversed, trip, minivan, airport, customPrice, extras) => {
    context.__sel = { resolved: { fare: fares.find(f => f.id === fareId), reversed }, trip, minivan, airport, customPrice, wait: extras.wait, addons: extras.addons };
    run("sel = __sel");
    const options = run("optionsApply()");
    run("sel.minivan = sel.minivan && optionsApply().minivan; sel.airport = sel.airport && optionsApply().airport");
    const q = JSON.parse(JSON.stringify(run("computeQuote()")));
    return { input: { fareId, reversed, trip, minivan: run("sel.minivan"), airport: run("sel.airport"), customPrice, wait: extras.wait, addons: extras.addons }, options: JSON.parse(JSON.stringify(options)), result: q };
  };
  for (const f of fares) for (const reversed of [false, true]) for (const trip of ["oneway", "round"]) for (const minivan of [false, true]) for (const airport of [false, true]) {
    out.quotes.push(quote(f.id, reversed, trip, minivan, airport, null, extrasSets[0]));
  }
  for (const id of [1, 3, 6, 13, 14]) for (const trip of ["oneway", "round"]) for (const custom of [null, 99]) for (const extras of extrasSets) {
    out.quotes.push(quote(id, false, trip, true, false, custom == null ? null : { trip, price: custom }, extras));
  }
  // A custom price saved for the other trip type does not apply.
  out.quotes.push(quote(1, false, "round", false, false, { trip: "oneway", price: 99 }, extrasSets[0]));
  const queries = [["Borough Park","JFK"],["JFK","Borough Park"],["Boro Park","JFK Airport"],["BP","kennedy airport"],["borough park","jfk"],["Borough Park","Palisades Mall"],["Borough Park","Palisades Center"],["Borough Park","Kiryas Kasho"],["Monsey","Williamsburg Brooklyn"],["Williamsburg","Monsey"],["Monsey NY","JFK"],["Monroe NY","EWR"],["Lakewood NJ","LGA"],["Borough Park","Nowhere"],["",""],["Monsey","Upstate Camp"]];
  for (const [a, b] of queries) { context.__a = a; context.__b = b; const r = run("findFare(__a,__b)"); out.findFare.push({ from: a, to: b, result: r ? { fareId: r.fare.id, reversed: r.reversed } : null }); }
  for (const name of ["Boro Park","BP","JFK Airport","ewr","Palisades Center","Kiryas Kasho","Monsey","Nowhere","","Williamsburg Brooklyn"]) { context.__n = name; out.resolvePlace.push({ name, result: run("resolvePlace(__n)") }); }
  for (const [ow, base, trip] of [[15,"Borough Park","oneway"],[50,"Borough Park","oneway"],[50,"Borough Park","round"],[51,"Borough Park","round"],[399,"Borough Park","oneway"],[401,"Borough Park","oneway"],[20,"Monsey","round"],[null,"Borough Park","oneway"],[85,"Nowhere","oneway"]]) {
    context.__o = ow; context.__b = base; context.__t = trip; out.miniVan.push({ oneWay: ow, base, trip, result: run("miniVanAddition(__o,__b,__t)") });
  }
  for (const v of [0, 5, 85, 85.5, 1020, 1234567.891, -12.5, "12", null]) { context.__v = v; out.money.push({ value: v, money: run("money(__v)") }); }
  for (const p of ["$85.00", "85", "$1,050.00", "$20-$24", "$95/$105", "", null, "$ 7.5"]) { context.__p = p; out.money.push({ price: p, plain: run("plainPrice(__p)"), printed: run("printedMoney(__p)") }); }
  const cfgs = {
    defaults: run("CALC_DEFAULTS"),
    custom: { monthlyFixed: 2350, targetHours: 100, earningsTarget: 35, gasPrice: 3.89, mpg: 18, hourlyMiles: 22 },
  };
  const rental = { fixed_cost: 2500, planned_hours: 150 };
  const trips = [
    { miles: 40, hours: 2, tolls: 10, endAtDropoff: true },
    { miles: 60, hours: 3, waitHours: 0.75, tolls: 10, mode: "round", endAtDropoff: true },
    { miles: 40, hours: 2, tolls: 10, returnMiles: 20, returnHours: 0.5, returnTolls: 5, endAtDropoff: false },
    { miles: 40, hours: 2, tolls: 10, returnMiles: 20, returnHours: 0.5, returnTolls: 5, endAtDropoff: true },
    { miles: 12.345, hours: 0.75, parking: 8, endAtDropoff: true },
    { pricing: "hourly", hours: 4, waitHours: 0.5, tolls: 6.5, endAtDropoff: true },
    { pricing: "hourly", hours: 3, returnMiles: 30, returnHours: 0.75, endAtDropoff: false },
    { miles: 40, hours: 2, adjustedFare: 140, endAtDropoff: true },
    { miles: 0, hours: 0, endAtDropoff: true },
    { miles: "", hours: "1.5", tolls: "", endAtDropoff: true },
  ];
  for (const [cfgName, cfg] of Object.entries(cfgs)) for (const useRental of [false, true]) for (const trip of trips) {
    context.__t = trip; context.__c = cfg; context.__r = useRental ? rental : null;
    out.calcFare.push({ cfg: cfgName, rental: useRental ? rental : null, trip, result: JSON.parse(JSON.stringify(run("calcFare(__t,__c,__r)"))) });
  }
  out.cfgs = cfgs;
  writeFileSync(outPath, JSON.stringify(out, null, 1));
  console.log("quotes", out.quotes.length, "calcFare", out.calcFare.length, "findFare", out.findFare.length);
})().catch(e => { console.error(e); process.exit(1); });
