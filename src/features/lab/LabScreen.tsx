import { lazy, Suspense, useState, type ReactNode } from "react";
import { GlassSwitch, Screen, Section, SwitchRow } from "../../ui";
import { Ledger } from "../ledger";
import { calcFare } from "../pricing";
import { TodayContent, type TodaySearch } from "../today";
// The lab is left out of production builds; it reuses the synthetic test ledger rather than keeping a copy.
// eslint-disable-next-line no-restricted-imports
import sampleLedger from "../../../tests/fixtures/ledger.json";
import { PriceHero } from "../quote/PriceHero";
import { PricePair, type PricePick } from "../quote/PricePair";

// Sample numbers: Borough Park to JFK, 18.4 miles and 90 minutes, default costs, sheet price $85.
const SAMPLE_SETTINGS = { monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.5, mpg: 12.6 };
const SAMPLE_TRIP = { miles: 18.4, hours: 1.5 };
const sampleRate = calcFare(SAMPLE_TRIP, SAMPLE_SETTINGS, null, true);
const sampleSheetTakeHome = calcFare({ ...SAMPLE_TRIP, adjustedFare: 85 }, SAMPLE_SETTINGS, null, true).takeHome;

const noop = () => undefined;
const DeliveriesLab = lazy(() => import("./DeliveriesLab"));

/** Every switch state side by side, including the glass knob that normally shows only under a finger. */
const SAMPLE_LEDGER = Ledger.parse({ settings: { dailyHours: 8, weeklyHours: 45 }, rentals: sampleLedger.rentals, jobs: sampleLedger.jobs,
  drives: sampleLedger.segments, expenses: sampleLedger.expenses, purchases: sampleLedger.purchases, allocations: sampleLedger.allocations, payments: sampleLedger.payments });

export default function LabScreen() {
  const [today, setToday] = useState<TodaySearch>({ d: "2026-11-24" });
  const deliveries = new URLSearchParams(location.search).get("deliveries");
  if (deliveries) return <Suspense fallback={null}><DeliveriesLab screen={deliveries} /></Suspense>;
  if (new URLSearchParams(location.search).has("today")) {
    return <TodayContent search={today} onSearch={setToday} today="2026-11-28" ledger={SAMPLE_LEDGER} />;
  }
  return <Lab />;
}

function Lab() {
  const [live, setLive] = useState(false);
  const [pick, setPick] = useState<PricePick>("sheet");
  return (
    <Screen title="Design lab">
      <h2 className="mb-1.5 px-4 text-footnote uppercase text-label-2">Signed in: sheet price and your rate</h2>
      <PriceHero
        amount={pick === "rate" ? "$" + sampleRate.fare : "$85"}
        caption={"One way · " + (pick === "rate" ? "your rate" : "fare sheet")}
        pair={
          <PricePair
            sheetAmount="$85"
            own={{ status: "ready", result: sampleRate, sheetTakeHome: sampleSheetTakeHome, at: () => sampleRate, endsAtHub: true, inputs: SAMPLE_TRIP, from: { kind: "job", date: "2026-11-26" } }}
            pick={pick}
            onPick={setPick}
            onEdit={noop}
          />
        }
      />
      <Section header="Switches at rest">
        <SwitchRow label="Off" checked={false} onChange={noop} />
        <SwitchRow label="On" checked onChange={noop} />
      </Section>
      <Section header="Touched, bending glass" footer="The knob turns to glass and bends the track at its rim.">
        <SwitchRow label="Off" checked={false} onChange={noop} forceGlass />
        <SwitchRow label="On" checked onChange={noop} forceGlass />
      </Section>
      <Section header="Touched, plain glass" footer="The same knob without the bend, to compare.">
        <LabRow label="Off">
          <GlassSwitch checked={false} onChange={noop} pressed={false} forceGlass bend={false} />
        </LabRow>
        <LabRow label="On">
          <GlassSwitch checked onChange={noop} pressed={false} forceGlass bend={false} />
        </LabRow>
      </Section>
      <Section header="Try it" footer="Press and hold, then let go.">
        <SwitchRow label="Minivan / SUV (8 passenger)" detail="+$20" checked={live} onChange={setLive} />
      </Section>
    </Screen>
  );
}

function LabRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-tap w-full items-center gap-3 px-4 py-2">
      <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
      {children}
    </label>
  );
}
