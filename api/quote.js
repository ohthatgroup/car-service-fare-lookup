"use strict";
/* Resolve short fare links for messaging previews and open the shared fare card.
   Previously issued sheet, grid, calculator and monthly snapshot links still resolve. */
const SB = "https://axmamofelrnewhbtkwlu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bWFtb2ZlbHJuZXdoYnRrd2x1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNjY3MzIsImV4cCI6MjEwOTk0MjczMn0.k7eq_pGtEsC9I7nv5AWQ9lk1AhsfmbxH4jrAMXXdsH4";

/** The line under a link's picture when the driver shared the fare with its breakdown. */
const BREAKDOWN_HINT = "Click for breakdown";

function esc(s){
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
async function db(path){
  const r = await fetch(SB + "/rest/v1/" + path, {
    headers: { "apikey": KEY, "Authorization": "Bearer " + KEY }
  });
  if(!r.ok) return null;
  return r.json();
}
/* One legacy share row by its code. Once the share-lookup migration is applied, rows can only be read this way,
   not listed; until then the function is missing (404) and the old direct read still works. */
async function shareRow(code){
  const r = await fetch(SB + "/rest/v1/rpc/fl_get_share", {
    method: "POST",
    headers: { "apikey": KEY, "Authorization": "Bearer " + KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_code: code })
  });
  if(r.ok){ const rows = await r.json(); return (Array.isArray(rows) ? rows[0] : rows) || null; }
  if(r.status !== 404) return null;
  const rows = await db("shares?code=eq." + encodeURIComponent(code) + "&select=*");
  return (rows && rows[0]) || null;
}
function plainPrice(p){
  if(p == null) return null;
  const s = String(p).replace(/[$,]/g, "").trim();
  if(!/^[\d.]+$/.test(s)) return null;
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}
function money(n){
  return "$" + (Number.isInteger(n) ? String(n) : n.toFixed(2));
}
/* v4.4: one price format everywhere — a raw DB string like "$85.00"
   becomes "$85"; a range or other unparseable price passes through. */
function printedMoney(s){ const n = plainPrice(s); return n != null ? money(n) : s; }
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
function fmtMonth(ym){
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
  if(!m) return String(ym || "");
  return MONTH_NAMES[Number(m[2]) - 1] + " " + m[1];
}
function miniVanAddition(oneWay, rules, round){
  if(oneWay == null || !rules || !rules.minivan_brackets) return null;
  for(const pair of rules.minivan_brackets){
    if(oneWay <= pair[0]) return (round && pair.length > 2) ? pair[2] : pair[1];
  }
  return null;
}

/* Returns { route, amount, appParams } for a short code, or null. */

function trimNum(n){ return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100); }
function extrasOf(row){
  let add = 0; const parts = [];
  const wa = parseFloat(row.wait_amount);
  if(wa && wa > 0){
    if(row.wait_unit === "once"){ add += wa; parts.push("WAIT +$" + trimNum(wa)); }
    else {
      const hrs = Math.max(1, parseFloat(row.wait_hours) || 1);
      add += wa * hrs; parts.push("WAIT " + trimNum(hrs) + " HR $" + trimNum(wa * hrs));
    }
  }
  (row.addons || []).forEach(a => {
    const amt = parseFloat(a.amount);
    if(a.name && amt > 0){ add += amt; parts.push(String(a.name).toUpperCase() + " +$" + trimNum(amt)); }
  });
  return { add, parts };
}
async function resolveShare(code){
  const row = await shareRow(code);
  if(!row) return null;
  const ex = extrasOf(row);
  const custom = row.custom_price != null ? Number(row.custom_price) : null;
  const extras = ((custom != null ? ["CUSTOM $" + trimNum(custom)] : []).concat(ex.parts)).join(" · ");
  if(row.grid){
    const cells = await db("grid_cells?base=eq." + encodeURIComponent(row.grid.base) +
      "&row_index=eq." + encodeURIComponent(String(row.grid.row)) + "&col_index=eq." + encodeURIComponent(String(row.grid.col)) + "&select=price");
    const cell = cells && cells[0];
    const p = cell ? plainPrice(cell.price) : null;
    const base = custom != null ? custom : p;
    return { route: row.grid.base + " zone fare",
      amount: base != null ? money(base + ex.add) : (cell ? printedMoney(cell.price) : ""), extras,
      appParams: { trip: row.trip === "round" ? "round" : "oneway" } };
  }
  if(row.fare_id){
    const fares = await db("fares?select=id,from_place,category,to_place,price,round_trip&id=eq." + row.fare_id);
    const fare = fares && fares[0];
    if(!fare) return null;
    const rulesRows = await db("base_rules?select=airport_pickup_fee,minivan_brackets&base=eq." + encodeURIComponent(fare.from_place));
    const rules = rulesRows && rulesRows[0];
    const oneWay = plainPrice(fare.price);
    const round = row.trip === "round" && !!fare.round_trip;
    const rtVal = fare.round_trip ? plainPrice(fare.round_trip) : null;
    let total = null, printed = fare.price;
    if(round && rtVal != null){ total = custom != null ? custom : rtVal; printed = fare.round_trip; }
    else if(round && custom != null){ total = custom; printed = fare.round_trip; }
    else if(!round && oneWay != null){ total = custom != null ? custom : oneWay; }
    else if(!round && custom != null){ total = custom; }
    else if(round){ printed = fare.round_trip; }
    if(total != null){
      total += ex.add;
      if(row.airport && rules && rules.airport_pickup_fee != null) total += Number(rules.airport_pickup_fee);
      if(row.minivan){
        const add = miniVanAddition(!round && custom != null ? custom : oneWay, rules, round);
        if(add != null) total += add;
      }
    }
    return { route: fare.from_place + " → " + fare.to_place,
      amount: total != null ? money(total) : printedMoney(printed), extras,
      appParams: { trip: row.trip === "round" ? "round" : "oneway" } };
  }
  return null;
}

async function resolveCode(code){
  const share = code.match(/^v([a-z0-9]{32})$/i);
  if(share){
    /* The phone opens the share sheet before its save lands, and WhatsApp asks for the preview at once,
       so a code not there yet is looked up again for a moment before giving up. */
    let fare = null;
    for(let tries = 0; tries < 4; tries++){
      if(tries) await new Promise(done => setTimeout(done, 750));
      fare = await db("rpc/fl_get_public_fare?p_code=" + encodeURIComponent(share[1])).catch(() => null);
      if(fare && typeof fare.amount === "string" && fare.amount) break;
      fare = null;
    }
    /* Still missing: the page still opens the shared fare by its code, which the app reads once it's saved. */
    if(!fare) return {route:"",amount:"",appParams:{view:"shared",code:share[1]},missing:true};
    const route = [fare.from,fare.to].filter(value => typeof value === "string" && value).join(" → ");
    return {route,amount:fare.amount,appParams:{view:"shared",code:share[1]},breakdown:fare.showLines === true};
  }
  const calc = code.match(/^c([a-z0-9]{4,})$/i);
  if(calc){
    const row = await shareRow(calc[1]);
    if(!row || row.calc_fare == null) return null;
    return {route:row.calc_route || "",amount:money(Number(row.calc_fare)),
      appParams:{trip:row.calc_roundtrip ? "round" : "oneway"}};
  }
  /* v4.4: month snapshot shares — the landing page shows the frozen
     month's numbers; the preview shows the take-home. */
  const month = code.match(/^m([a-z0-9]{4,})$/i);
  if(month){
    try {
      const row = await shareRow(month[1]);
      if(row && row.snap_month != null){
        return { route: fmtMonth(row.snap_month),
          amount: money(Number(row.snap_takehome)),
          appParams: {}, isMonth: true, snap: row };
      }
    } catch(e){ return null; }
    return null;
  }
  const shm = code.match(/^q([a-z0-9]{4,})$/i);
  if(shm){ try { return await resolveShare(shm[1]); } catch(e){ return null; } }
  const grid = code.match(/^g(\d+)-(\d+)-(\d+)$/);
  if(grid){
    const cells = await db("grid_cells?select=base,row_index,row_label,col_index,col_label,price&order=base.asc,row_index.asc,col_index.asc");
    if(!cells) return null;
    const bases = [...new Set(cells.map(c => c.base))].sort();
    const base = bases[Number(grid[1])];
    const cell = cells.find(c => c.base === base && c.row_index === Number(grid[2]) && c.col_index === Number(grid[3]));
    if(!cell) return null;
    const rulesRows = await db("base_rules?select=grid_label&base=eq." + encodeURIComponent(base));
    const label = (rulesRows && rulesRows[0] && rulesRows[0].grid_label) || (base + " zone fare");
    return {
      route: base + " → " + label,
      amount: printedMoney(cell.price),
      appParams: { gf: base, gr: cell.row_label, gc: cell.col_label }
    };
  }
  const m = code.match(/^(\d+)([rmp]*)$/);
  if(!m) return null;
  const rows = await db("fares?select=id,from_place,category,to_place,price,round_trip&id=eq." + m[1]);
  if(!rows || !rows.length) return null;
  const fare = rows[0];
  const flags = m[2];
  const round = flags.includes("r") && !!fare.round_trip;
  const rulesRows = await db("base_rules?select=airport_pickup_fee,minivan_brackets&base=eq." + encodeURIComponent(fare.from_place));
  const rules = rulesRows && rulesRows[0];
  const oneWay = plainPrice(fare.price);
  const rtVal = fare.round_trip ? plainPrice(fare.round_trip) : null;
  let total = null, printed = fare.price;
  if(round && rtVal != null){ total = rtVal; printed = fare.round_trip; }
  else if(!round && oneWay != null){ total = oneWay; }
  else if(round){ printed = fare.round_trip; }
  if(total != null){
    if(flags.includes("p") && rules && rules.airport_pickup_fee != null) total += Number(rules.airport_pickup_fee);
    if(flags.includes("m")){
      const add = miniVanAddition(oneWay, rules, round);
      if(add != null) total += add;
    }
  }
  const appParams = { f: fare.from_place, t: fare.to_place };
  if(round) appParams.trip = "round";
  if(flags.includes("m")) appParams.mv = "1";
  if(flags.includes("p")) appParams.ap = "1";
  return {
    route: fare.from_place + " → " + fare.to_place,
    amount: total != null ? money(total) : printedMoney(printed),
    appParams
  };
}

module.exports = async (req, res) => {
  const q = req.query || {};
  const host = req.headers.host || "farelookup.vercel.app";
  const origin = "https://" + host;

  let route = "", amount = "", appParams = null, extrasTxt = "", isMonth = false, snap = null, missing = false, breakdown = false;
  if(q.code){
    try {
      const res2 = await resolveCode(String(q.code));
      if(res2){ route = res2.route; amount = String(res2.amount || ""); appParams = res2.appParams; extrasTxt = res2.extras || ""; isMonth = !!res2.isMonth; snap = res2.snap || null; missing = !!res2.missing; breakdown = !!res2.breakdown; }
    } catch(e){ /* fall through to a generic page */ }
  }
  if(!appParams){
    route = q.gf ? q.gf + " zone fare" : q.f && q.t ? q.f + " → " + q.t : String(q.f || q.t || "");
    amount = String(q.a || "").slice(0, 24);
    appParams = {};
    for(const k of ["f", "t", "trip", "mv", "ap", "gf", "gr", "gc"]) if(q[k]) appParams[k] = q[k];
  }

  const title = (route + (amount ? " — " + amount : "")).trim() || "Car Service Fare Lookup";
  /* A shared fare's preview reads the fare by its code (its vehicle photo and extras too); the route and
     amount ride along for when the database can't be reached. */
  const ogQuery = new URLSearchParams();
  if(appParams.view === "shared" && appParams.code) ogQuery.set("code", appParams.code);
  ogQuery.set("a", amount || "Fare Lookup");
  ogQuery.set("r", route);
  if(extrasTxt) ogQuery.set("x", extrasTxt);
  const ogImg = origin + "/ogimg?" + ogQuery.toString();
  const [from,to] = route.split(" → ");
  const legacyFare = {from:from?.slice(0,250),to:to?.slice(0,250),amount:amount.slice(0,40),
    round:appParams.trip === "round"};
  const appUrl = appParams.view === "shared" ? origin + "/?" + new URLSearchParams(appParams) :
    amount ? origin + "/#fare=" + encodeURIComponent(JSON.stringify(legacyFare)) :
    origin + "/" + (Object.keys(appParams).length ? "?" + new URLSearchParams(appParams) : "");
  /* Month snapshots land on the frozen month: take-home big, the rest
     of the numbers under it, one button to the app home. No redirect. */
  if(isMonth && snap){
    const s = snap;
    const monthHtml = "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
      "<title>" + esc(title) + "</title>" +
      "<meta property=\"og:type\" content=\"website\">" +
      "<meta property=\"og:title\" content=\"" + esc(title) + "\">" +
      "<meta property=\"og:description\" content=\"Car service month snapshot — tap to open the app.\">" +
      "<meta property=\"og:image\" content=\"" + esc(ogImg) + "\">" +
      "<meta property=\"og:image:width\" content=\"1200\">" +
      "<meta property=\"og:image:height\" content=\"630\">" +
      "<meta name=\"twitter:card\" content=\"summary_large_image\">" +
      "</head><body style=\"font-family:-apple-system,sans-serif;text-align:center;padding:48px 20px;color:#111\">" +
      "<div style=\"font-size:17px;color:#666\">" + esc(route) + "</div>" +
      "<div style=\"font-size:64px;font-weight:800;letter-spacing:-.03em;margin:12px 0 4px\">" + esc(amount) + "</div>" +
      "<div style=\"font-size:15px;color:#666;margin-bottom:28px\">Take-home</div>" +
      "<div style=\"font-size:17px;line-height:1.9\">" +
        "Revenue " + esc(money(Number(s.snap_revenue))) + "<br>" +
        "Expenses " + esc(money(Number(s.snap_expenses))) + "<br>" +
        "Hours " + esc(String(Number(s.snap_hours))) + "<br>" +
        "Vehicle cost recovered " + esc(money(Number(s.snap_recovered))) +
      "</div>" +
      "<a href=\"https://farelookup.vercel.app/\" style=\"display:inline-block;background:#0071e3;color:#fff;text-decoration:none;font-size:17px;font-weight:600;padding:14px 28px;border-radius:12px;margin-top:28px\">Open FareLookup</a>" +
      "</body></html>";
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.status(200).send(monthHtml);
    return;
  }

  /* The owner's preview line from Settings > Sharing; the built-in one when it can't be read. A fare shared
     with its breakdown says the breakdown is there instead. */
  const pricing = breakdown ? null : await db("fl2_pricing?select=config&id=eq.1").catch(() => null);
  const preview = breakdown ? BREAKDOWN_HINT : typeof pricing?.[0]?.config?.previewText === "string" && pricing[0].config.previewText.trim()
    ? pricing[0].config.previewText.trim().slice(0, 120) : "Car service fare — tap to open the live quote.";
  const html = "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<title>" + esc(title) + "</title>" +
    "<meta property=\"og:type\" content=\"website\">" +
    "<meta property=\"og:title\" content=\"" + esc(title) + "\">" +
    "<meta property=\"og:description\" content=\"" + esc(preview) + "\">" +
    "<meta property=\"og:image\" content=\"" + esc(ogImg) + "\">" +
    "<meta property=\"og:image:width\" content=\"1200\">" +
    "<meta property=\"og:image:height\" content=\"630\">" +
    "<meta name=\"twitter:card\" content=\"summary_large_image\">" +
    "<meta http-equiv=\"refresh\" content=\"0;url=" + esc(appUrl) + "\">" +
    "</head><body style=\"font-family:-apple-system,sans-serif;text-align:center;padding:40px\">" +
    "<p>" + esc(title) + "</p>" +
    "<p><a href=\"" + esc(appUrl) + "\">Open the quote</a></p>" +
    "</body></html>";

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  // A fare not found yet isn't kept, so the next look finds it once it's saved.
  res.setHeader("Cache-Control", missing ? "no-store" : "public, max-age=300");
  res.status(200).send(html);
};
