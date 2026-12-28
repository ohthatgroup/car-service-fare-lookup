import { useState, type ReactNode } from "react";
import { money, perMile } from "../../lib/money";
import { Row, Screen, Section, Sheet } from "../../ui";
import { AccountSection, useAccount } from "../account";
import { useCatalog, useGoogleKey } from "../fares";
import { rentalOn, todayNY, useLedger, useSaveSettings, type RentalRow } from "../ledger";
import { calcRates, rentalDailyRate, rentalRecoveryRate } from "../pricing";
import { dayLabel } from "../today/format";
import { useAximote, useReportLinks } from "../today";
import { useRunLinks } from "../deliveries";
import { dateOffset } from "../today/totals";
import { AlertsSheet } from "./AlertsSheet";
import { AximoteSheet } from "./AximoteSheet";
import { GoogleKeySheet } from "./GoogleKeySheet";
import { PlacesSheet } from "./PlacesSheets";
import { RatesSheet } from "./RatesSheet";
import { RentalSheet } from "./RentalSheet";
import { DashboardSheet } from "./DashboardSheet";
import { DaySheet } from "./DaySheet";
import { ReportLinksSheet } from "./ReportLinksSheet";
import { VehicleSheet } from "./VehicleSheet";
import { MinivanLabelSheet } from "./MinivanLabelSheet";
import { PricingSheet } from "./PricingSheet";
import { RidesSheet } from "./RidesSheet";
import { SharingSheet } from "./SharingSheet";

/** The groups Settings opens into, one row each. */
type Group = "pricing" | "costs" | "places" | "day" | "alerts" | "rides" | "sharing" | "connections";
/** The sheet a group's row opens on top of it. */
type Detail = { sheet: "rates" | "vehicle" | "rental" | "aximote" | "google" | "reportLinks" | "dashboard" | "minivanLabel"; rental?: RentalRow | null; key: number } | null;

/** A driver's own settings, one row a group: each opens its own screen, so this one stays short. */
export function SettingsScreen() {
  const ledger = useLedger();
  const account = useAccount();
  const owner = account.status === "signedIn" && account.owner;
  const aximote = useAximote();
  const googleKey = useGoogleKey();
  const reportLinks = useReportLinks();
  const runLinks = useRunLinks();
  const linkCount = (reportLinks.data?.length ?? 0) + (runLinks.data?.length ?? 0);
  const catalog = useCatalog();
  const save = useSaveSettings();
  const [group, setGroup] = useState<Group | null>(null);
  const [detail, setDetail] = useState<Detail>(null);
  const [note, setNote] = useState<string | null>(null);
  const show = (sheet: NonNullable<Detail>["sheet"], rental?: RentalRow | null) => setDetail({ sheet, rental, key: Date.now() });
  const close = () => setDetail(null);
  const saved = async (patch: Parameters<typeof save>[0]) => {
    const result = await save(patch);
    setNote(result.status === "pending" ? "Waiting to send" : null);
  };
  const data = ledger.data;
  if (!data || !ledger.userId) {
    return <Screen title="Settings"><p className="px-4 py-8 text-center text-label-2">{ledger.isError ? "Couldn’t load settings" : "Loading…"}</p></Screen>;
  }
  const settings = data.settings;
  const today = todayNY();
  const activeRental = rentalOn(data.rentals, today);
  const rates = calcRates(settings, activeRental);
  const rentals = [...data.rentals].sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  const status = note ? <p role="status" className="mb-3 rounded-2xl bg-surface px-4 py-2.5 text-footnote text-label-2">{note}</p> : null;
  const groupSheet = (key: Group, title: string, children: ReactNode) => (
    <Sheet open={group === key} onClose={() => setGroup(null)} title={title} closeLabel="Back">{status}{children}</Sheet>
  );
  return (
    <Screen title="Settings">
      {status}
      <Section>
        <Row label="Pricing" onClick={() => setGroup("pricing")} />
        <Row label="My costs" onClick={() => setGroup("costs")} />
        <Row label="Places" onClick={() => setGroup("places")} />
        <Row label="Day" onClick={() => setGroup("day")} />
        {owner ? <Row label="Alerts" onClick={() => setGroup("alerts")} /> : null}
        {owner ? <Row label="Rides and runs" onClick={() => setGroup("rides")} /> : null}
        <Row label="Sharing" onClick={() => setGroup("sharing")} />
        <Row label="Connections" onClick={() => setGroup("connections")} />
      </Section>
      <AccountSection />

      <PricingSheet open={group === "pricing"} onClose={() => setGroup(null)} owner={owner} minivanDefault={settings.minivanDefault ?? true}
        minivanLabel={settings.minivanLabel} onMinivanDefault={minivanDefault => void saved({ minivanDefault })} onMinivanLabel={() => show("minivanLabel")}>
        {status}
      </PricingSheet>
      {groupSheet("costs", "My costs", (
        <>
          <Section>
            <Row label="Rates" subtitle={rates.passengerPerHr || rates.fuelPerMile ? money(rates.passengerPerHr) + " an hour · " + perMile(rates.fuelPerMile) + " a mile" : "Not set"} onClick={() => show("rates")} />
          </Section>
          <Section header="Rental periods">
            {rentals.map(rental => (
              <Row key={rental.id} label={(rental.vehicle_name ?? "Rental") + (rental.starts_on <= today && today < rental.ends_before ? " · now" : "")}
                subtitle={dayLabel(rental.starts_on, { month: "short", day: "numeric" }) + " – " + dayLabel(dateOffset(rental.ends_before, -1), { month: "short", day: "numeric" }) +
                  " · " + (settings.carRecovery === "day" ? money(rentalDailyRate(rental)) + " a day" : money(rentalRecoveryRate(rental)) + " an hour")}
                onClick={() => show("rental", rental)} />
            ))}
            <Row label="Add rental period" tint onClick={() => show("rental", null)} />
          </Section>
        </>
      ))}
      <PlacesSheet open={group === "places"} onClose={() => setGroup(null)} settings={settings} catalog={catalog.data} onSave={patch => saved(patch)} />
      <DaySheet open={group === "day"} onClose={() => setGroup(null)} settings={settings} onPeriod={() => show("dashboard")} onSave={patch => saved(patch)} />
      {owner ? <AlertsSheet open={group === "alerts"} onClose={() => setGroup(null)} settings={settings} onSave={patch => saved(patch)} /> : null}
      {owner ? <RidesSheet open={group === "rides"} onClose={() => setGroup(null)} settings={settings} onSave={patch => saved(patch)} /> : null}
      <SharingSheet open={group === "sharing"} onClose={() => setGroup(null)} owner={owner} settings={settings} links={linkCount}
        onVehicle={() => show("vehicle")} onLinks={() => show("reportLinks")} onSave={patch => saved(patch)} />
      {groupSheet("connections", "Connections", (
        <Section>
          <Row label="Google key" detail={googleKey.checked ? (googleKey.saved ? "Connected" : "Add") : undefined} onClick={() => show("google")} />
          <Row label="Aximote" detail={aximote.checked ? (aximote.saved ? "Connected" : "Connect") : undefined} onClick={() => show("aximote")} />
        </Section>
      ))}

      {detail?.sheet === "rates" ? <RatesSheet key={detail.key} open onClose={close} settings={settings} rental={activeRental} onSave={saved} /> : null}
      {detail?.sheet === "vehicle" ? <VehicleSheet key={detail.key} open onClose={close} settings={settings} onSave={vehicle => saved({ vehicle })} /> : null}
      {detail?.sheet === "reportLinks" ? <ReportLinksSheet key={detail.key} open onClose={close} /> : null}
      {detail?.sheet === "dashboard" ? <DashboardSheet key={detail.key} open onClose={close} value={settings.dashboardPeriod ?? "day"} onSave={dashboardPeriod => saved({ dashboardPeriod })} /> : null}
      {detail?.sheet === "minivanLabel" ? <MinivanLabelSheet key={detail.key} open onClose={close} value={settings.minivanLabel} onSave={minivanLabel => saved({ minivanLabel })} /> : null}
      {detail?.sheet === "google" ? <GoogleKeySheet key={detail.key} open onClose={close} /> : null}
      {detail?.sheet === "aximote" ? <AximoteSheet key={detail.key} open onClose={close} saved={aximote.saved} /> : null}
      {detail?.sheet === "rental" ? <RentalSheet key={detail.key} open onClose={close} rental={detail.rental ?? null} ledger={data} userId={ledger.userId} today={today} /> : null}
    </Screen>
  );
}
