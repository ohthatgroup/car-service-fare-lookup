const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { createContext, runInContext } = require("node:vm");

const page = readFileSync(join(__dirname, "../index.html"), "utf8");
const script = page.match(/<script>\s*([\s\S]*?)\s*init\(\);\s*<\/script>/)?.[1];
assert.ok(script, "Expected the FareLookup client script");

function loadClient() {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) {
        elements.set(id, {
          classList: { contains: () => true },
          addEventListener() {},
          querySelectorAll: () => [],
        });
      }
      return elements.get(id);
    },
  };
  const context = createContext({
    document,
    localStorage: { getItem: () => null },
    window: {},
    URLSearchParams,
  });
  const run = code => runInContext(code, context);
  run(script);
  return {
    document,
    run,
    set(name, value) {
      context[name] = value;
    },
  };
}

test("the published quote anchors keep the same fare, take-home, and hourly earnings", () => {
  const { run, set } = loadClient();
  const cases = [
    [{ miles: 40, hours: 2, tolls: 10 }, [130, 77.62, 38.81]],
    [{ miles: 60, hours: 3, waitHours: 0.75, tolls: 10, mode: "round" }, [235, 149.71, 39.92]],
    [
      { miles: 40, hours: 2, tolls: 10, returnMiles: 20, returnHours: 0.5, returnTolls: 5 },
      [150, 79.24, 31.70],
    ],
  ];
  for (const [trip, expected] of cases) {
    set("fixtureTrip", trip);
    const quote = run("calcFare(fixtureTrip, CALC_DEFAULTS)");
    assert.deepEqual([quote.fare, quote.takeHome, quote.effectivePerHour], expected);
  }
});

const rental = (data = {}) => ({
  id: "rental-1",
  vehicle_name: "Suburban LT",
  starts_on: "2026-11-23",
  ends_before: "2026-12-21",
  fixed_cost: 2500,
  planned_hours: 160,
  hourly_goal: 40,
  repayment_required: true,
  ...data,
});

function loadRentals(rentals, expenses = []) {
  const client = loadClient();
  const { run, set } = client;
  set("fixtureLedger", {
    user: "owner",
    rentals,
    expenses,
    jobs: [],
    segments: [],
    purchases: [],
    allocations: [],
    payments: [],
  });
  run(`
    tdLedger = fixtureLedger;
    calcUser = { id: "owner" };
    todayNY = () => "2026-11-28";
    setStep = () => {};
  `);
  return client;
}

test("Rental Period follows the active rental and retains inclusive dates", () => {
  const { run } = loadRentals([
    rental({ id: "future", starts_on: "2026-12-21", ends_before: "2027-01-18" }),
    rental(),
  ]);
  run('tdDate = "2026-01-01"; todayPeriod = "month"');
  assert.equal(run("homeSelectedRental().id"), "rental-1");
  assert.equal(run("homeRentalLabel(homeSelectedRental())"), "Nov 23, 2026 to Dec 20, 2026");
  assert.doesNotMatch(run("homeHeader()"), /id="home-calendar"/);
  run('todayPeriod = "week"');
  assert.match(run("homeHeader()"), /id="home-calendar"/);
});

test("Rental Payments renders in Settings and keeps history when repayment is switched off", () => {
  const { document, run } = loadRentals([
    rental({ id: "enabled" }),
    rental({ id: "closed", vehicle_name: "Previous car", starts_on: "2026-10-26",
      ends_before: "2026-11-23", repayment_required: false }),
    rental({ id: "excluded", vehicle_name: "No repayment", starts_on: "2026-09-28",
      ends_before: "2026-10-26", repayment_required: false }),
  ], [
    { source: "rental_payment", amount: 200, business_date: "2026-11-24", notes: "enabled" },
    { source: "rental_payment", amount: 75, business_date: "2026-11-01", notes: "closed" },
  ]);
  run("renderAccountRentalPayments()");
  const html = document.getElementById("view").innerHTML;
  assert.equal(run("view"), "account-rental-payments");
  assert.match(html, /<h1[^>]*>Rental payments<\/h1>/);
  assert.match(html, /Total owed<\/span><b>\$2,300\.00/);
  assert.match(html, /Previous car.*?Payment history.*?Nov 1, 2026<\/span><b>\$75\.00/);
  assert.doesNotMatch(html, /No repayment/);
  assert.equal((html.match(/Record payment/g) || []).length, 1);
});

test("repayment math subtracts operating costs and payments already made and caps what is ready", () => {
  const { run } = loadRentals([rental({ fixed_cost: 1000 })], [
    { source: "manual", amount: 80, business_date: "2026-11-24" },
    { source: "rental_payment", amount: 200, business_date: "2026-11-24", notes: "rental-1" },
  ]);
  run('tdLedger.payments = [{received_on:"2026-11-24",amount:620}]');
  assert.equal(run('rentalReadyToPay(tdLedger.rentals[0],"2026-11-28",200)'), 340);
  run("tdLedger.payments[0].amount = 1500");
  assert.equal(run('rentalReadyToPay(tdLedger.rentals[0],"2026-11-28",200)'), 800);
  run("tdLedger.payments[0].amount = 100");
  assert.equal(run('rentalReadyToPay(tdLedger.rentals[0],"2026-11-28",200)'), 0);
});

test("editing a rental writes an exclusive end date and the chosen planned hours", async () => {
  const { run } = loadRentals([rental()]);
  run(`
    renderRentalEditor = (title, fields, save) => { globalThis.editor = { title, fields, save }; };
    sbUser = async (path, options) => {
      globalThis.rentalWrite = { path, method: options.method, body: JSON.parse(options.body) };
      return [{ id: "rental-1" }];
    };
    openLedgerRental(tdLedger.rentals[0]);
  `);
  assert.match(run("editor.fields"), /name="end" type="date" value="2026-12-20"/);
  assert.match(run("editor.fields"), /name="repayment" type="checkbox" role="switch" checked/);
  const data = new Map([
    ["start", "2026-11-23"], ["end", "2026-12-20"], ["vehicle", "Suburban LT"], ["amount", "2500"], ["hours", "150"],
  ]);
  await run("editor.save")(data, "owner");
  const update = run("rentalWrite");
  const query = new URLSearchParams(update.path.split("?")[1]);
  assert.equal(update.method, "PATCH");
  assert.equal(query.get("user_id"), "eq.owner");
  assert.equal(update.body.ends_before, "2026-12-21");
  assert.equal(update.body.repayment_required, false);
  assert.equal(update.body.planned_hours, 150);
  assert.equal(query.get("planned_hours"), "eq.160");
});

test("a Community outage leaves the fare catalog usable", async () => {
  const { run } = loadClient();
  run(`
    sb = async path => {
      if(path.startsWith("proposals?")) throw new Error("DB 503");
      if(path.startsWith("fares?")) return [
        {id:1, from_place:"Monsey", to_place:"Williamsburg", price:"$100", origin:"sheet"}
      ];
      return [];
    };
  `);
  await run("Promise.all([loadData(),loadProposals()])");
  assert.equal(run("proposalStatus"), "error");
  assert.equal(run("catalogReady"), true);
  assert.equal(run('findFare("Monsey","Williamsburg").fare.price'), "$100");
});

test("Aximote day sync uses New York midnight across daylight saving changes", () => {
  const { run } = loadClient();
  for (const [date, hours] of [
    ["2026-03-08", 23],
    ["2026-11-01", 25],
    ["2026-11-28", 24],
  ]) {
    const range = run(`aximoteDayRange("${date}")`);
    assert.equal((Date.parse(range.until) - Date.parse(range.since)) / 3600000, hours);
  }
});

test("the active rental supplies the same rate to Quotes and Home", () => {
  const { run } = loadRentals([
    rental({ starts_on:"2026-11-23", ends_before:"2026-12-21", fixed_cost: 2350, planned_hours: 100 }),
  ]);
  assert.equal(run("activeQuoteRental().id"), "rental-1");
  assert.equal(run("calcRates(calcCfg,activeQuoteRental()).vehiclePerHr"), 23.5);
  assert.equal(run('effectiveRentalRate({business_date:"2026-11-28"},tdLedger)'), 23.5);
  assert.equal(run('effectiveRentalRate({business_date:"2026-11-28",rental_hourly_snapshot:15.625},tdLedger)'), 15.625);
  run('todayNY = () => "2026-12-21"');
  assert.equal(run("activeQuoteRental()"), null);
  assert.equal(run("calcRates(calcCfg,activeQuoteRental()).vehiclePerHr"), 15.63);
});

test("quotes wait for rental settings independently of the rest of the ledger", async () => {
  const { run } = loadRentals([]);
  run(`
    tdLedger = null;
    calcReset();
    tdFetch = async () => [{id:"active", starts_on:"2026-11-20", ends_before:"2026-12-01",
      fixed_cost:2000, planned_hours:100}];
  `);
  assert.equal(run("calcQuoteReady({hours:2,miles:40})"), false);
  await run('fetchQuoteRentals("owner",tdLoadToken)');
  assert.equal(run("calcQuoteReady({hours:2,miles:40})"), true);
  assert.equal(run("calcRates(calcCfg,activeQuoteRental()).vehiclePerHr"), 20);
});

test("the community card returns to the route form without dropping typed driving details", () => {
  const { run } = loadRentals([]);
  run(`
    calc = {from:"Monsey",to:"Williamsburg",miles:40,hours:2,extras:[]};
    sel = {from:"Monsey",to:"Williamsburg",trip:"round",wait:{amount:"45",hours:1,unit:"hour"},
      addons:[{name:"Toll",amount:"10"}]};
    computeQuote = () => ({complex:false,total:160});
    renderRouteRates = () => { view = "quote-rates"; };
    openCalcFromQuote();
  `);
  assert.equal(run("view"), "quote-rates");
  assert.deepEqual(Array.from(run("[calc.miles,calc.hours,calc.mode,calc.adjustedFare,calc.waitHours,calc.tolls]")),
    [40,2,"round",160,1,10]);
});

test("rental vehicle options use the saved profile and preserve the recorded rental name", () => {
  const { run } = loadRentals([]);
  run('calcCfg.vehicle = {name:"New SUV"}');
  const options = run('rentalVehicleOptions("Previous SUV")');
  assert.match(options, /value="New SUV"/);
  assert.match(options, /value="Previous SUV" selected/);
  assert.doesNotMatch(run("rentalVehicleOptions()"), /Previous SUV/);
});

test("rental recovery shows worked hours at the recorded rates before linking to payments", () => {
  const { run, document } = loadRentals([rental()]);
  run(`
    tdLedger.jobs = [
      {business_date:"2026-11-28",status:"completed",working_minutes:90,rental_hourly_snapshot:20},
      {business_date:"2026-11-28",status:"completed",working_minutes:60,rental_hourly_snapshot:10}
    ];
    openDrawer = (title,html) => { globalThis.recovery = {title,html}; };
    wireRentalFunding("2026-11-28",null,tdDay("2026-11-28"));
  `);
  document.getElementById("td-rental-paid").onclick();
  const { title, html } = run("recovery");
  assert.equal(title,"Rental recovery");
  assert.ok(html.includes("1h 30m × $20/hr"));
  assert.match(html,/Total recovery<\/span><b>\$40\.00/);
  assert.match(html,/Rental payments/);
});

test("Rental Period shows cash ready to pay separately from hours-based recovery", () => {
  const {run} = loadRentals([rental({fixed_cost:1000, planned_hours:100})], [
    {source:"manual",amount:80,business_date:"2026-11-24",category:"toll"},
    {source:"rental_payment",amount:200,business_date:"2026-11-24",notes:"rental-1"},
  ]);
  run(`
    tdLedger.payments = [{received_on:"2026-11-24",amount:620}];
    tdLedger.jobs = [{business_date:"2026-11-24",status:"completed",fare:700,working_minutes:600}];
    todayPeriod = "month";
  `);
  const sheet = run('todaySheet(tdDay("2026-11-24"),"2026-11-24")');
  const paymentCard = run('rentalPeriodPaymentCard(tdLedger.rentals[0])');
  assert.match(sheet, /Rental recovery<\/span><b>−\$100/);
  assert.doesNotMatch(sheet, /Ready to pay/);
  assert.match(paymentCard, /Ready to pay<\/span><span class="tdmuted">\$340\.00/);
  assert.equal(run('rentalPeriodPaymentCard({...tdLedger.rentals[0],repayment_required:false})'), "");
});
