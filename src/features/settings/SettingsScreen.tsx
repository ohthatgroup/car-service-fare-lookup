import { useState } from "react";
import { money, perMile } from "../../lib/money";
import { Row, Screen, Section, SwitchRow } from "../../ui";
import { AccountSection, useAccount } from "../account";
import { CommunityChanges } from "../community";
import { useCatalog, useGoogleKey } from "../fares";
import { rentalOn, todayNY, useLedger, useSaveSettings, type RentalRow } from "../ledger";
import { calcRates, MINIVAN, rentalDailyRate, rentalRecoveryRate } from "../pricing";
import { dayLabel } from "../today/format";
import { useAximote, useReportLinks } from "../today";
import { useRunLinks } from "../deliveries";
import { dateOffset } from "../today/totals";
import { AlertsRow } from "./AlertsRow";
import { AximoteSheet } from "./AximoteSheet";
import { GoogleKeySheet } from "./GoogleKeySheet";
import { AliasesSheet, ZonesSheet } from "./PlacesSheets";
import { RatesSheet } from "./RatesSheet";
import { RentalSheet } from "./RentalSheet";
import { DashboardSheet, PERIOD_LABELS } from "./DashboardSheet";
import { ReportLinksSheet } from "./ReportLinksSheet";
import { VehicleSheet } from "./VehicleSheet";
import { MinivanLabelSheet } from "./MinivanLabelSheet";

type Open = { sheet: "rates" | "zones" | "aliases" | "vehicle" | "rental" | "aximote" | "google" | "reportLinks" | "dashboard" | "minivanLabel"; rental?: RentalRow | null; key: number } | null;

/** A driver's own settings: costs and plan, where they work, rental periods, drives, the vehicle and the names that find each place. */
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
  const [open, setOpen] = useState<Open>(null);
  const [note, setNote] = useState<string | null>(null);
  const show = (sheet: NonNullable<Open>["sheet"], rental?: RentalRow | null) => setOpen({ sheet, rental, key: Date.now() });
  const close = () => setOpen(null);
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
  const zones = settings.operatingZones ?? [];
  const sheetZones = settings.allFareSheetZones ?? !Array.isArray(settings.operatingZones);
  const rentals = [...data.rentals].sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  return (
    <Screen title="Settings">
      {note ? <p role="status" className="mb-3 rounded-2xl bg-surface px-4 py-2.5 text-footnote text-label-2">{note}</p> : null}
      <Section header="Your rate">
        <Row label="Rates" subtitle={rates.passengerPerHr || rates.fuelPerMile ? money(rates.passengerPerHr) + " an hour · " + perMile(rates.fuelPerMile) + " a mile" : "Not set"} onClick={() => show("rates")} />
        <Row label="Where you work" subtitle={[sheetZones ? "Every fare-sheet place" : null, ...zones].filter(Boolean).join(", ") || "None"} onClick={() => show("zones")} />
      </Section>
      <Section header="Quote">
        <SwitchRow label="Mini van" checked={settings.minivanDefault ?? true} onChange={minivanDefault => void saved({ minivanDefault })} />
        <Row label="Mini van line" subtitle={settings.minivanLabel?.trim() || MINIVAN} onClick={() => show("minivanLabel")} />
        <Row label="Google key" detail={googleKey.checked ? (googleKey.saved ? "Connected" : "Add") : undefined} onClick={() => show("google")} />
      </Section>
      <Section header="Dashboard">
        <Row label="Default period" detail={PERIOD_LABELS[settings.dashboardPeriod ?? "day"]} onClick={() => show("dashboard")} />
      </Section>
      {owner ? (
        <Section header="Routes">
          <AlertsRow onProblem={setNote} />
        </Section>
      ) : null}
      <Section header="Rental periods">
        {rentals.map(rental => (
          <Row key={rental.id} label={(rental.vehicle_name ?? "Rental") + (rental.starts_on <= today && today < rental.ends_before ? " · now" : "")}
            subtitle={dayLabel(rental.starts_on, { month: "short", day: "numeric" }) + " – " + dayLabel(dateOffset(rental.ends_before, -1), { month: "short", day: "numeric" }) +
              " · " + (settings.carRecovery === "day" ? money(rentalDailyRate(rental)) + " a day" : money(rentalRecoveryRate(rental)) + " an hour")}
            onClick={() => show("rental", rental)} />
        ))}
        <Row label="Add rental period" tint onClick={() => show("rental", null)} />
      </Section>
      <Section header="Drives">
        <Row label="Aximote" detail={aximote.checked ? (aximote.saved ? "Connected" : "Connect") : undefined} onClick={() => show("aximote")} />
      </Section>
      <Section header="Sharing and search">
        <Row label="Vehicle" subtitle={settings.vehicle?.name || undefined} onClick={() => show("vehicle")} />
        <Row label="Place aliases" onClick={() => show("aliases")} />
        {linkCount ? <Row label="Report links" detail={linkCount} onClick={() => show("reportLinks")} /> : null}
      </Section>
      {owner ? <CommunityChanges /> : null}
      <AccountSection />
      {open?.sheet === "rates" ? <RatesSheet key={open.key} open onClose={close} settings={settings} rental={activeRental} onSave={saved} /> : null}
      {open?.sheet === "zones" ? <ZonesSheet key={open.key} open onClose={close} settings={settings} catalog={catalog.data} onSave={patch => void saved(patch)} /> : null}
      {open?.sheet === "aliases" ? <AliasesSheet key={open.key} open onClose={close} settings={settings} catalog={catalog.data} onSave={patch => void saved(patch)} /> : null}
      {open?.sheet === "vehicle" ? <VehicleSheet key={open.key} open onClose={close} settings={settings} onSave={vehicle => saved({ vehicle })} /> : null}
      {open?.sheet === "reportLinks" ? <ReportLinksSheet key={open.key} open onClose={close} /> : null}
      {open?.sheet === "dashboard" ? <DashboardSheet key={open.key} open onClose={close} value={settings.dashboardPeriod ?? "day"} onSave={dashboardPeriod => saved({ dashboardPeriod })} /> : null}
      {open?.sheet === "minivanLabel" ? <MinivanLabelSheet key={open.key} open onClose={close} value={settings.minivanLabel} onSave={minivanLabel => saved({ minivanLabel })} /> : null}
      {open?.sheet === "google" ? <GoogleKeySheet key={open.key} open onClose={close} /> : null}
      {open?.sheet === "aximote" ? <AximoteSheet key={open.key} open onClose={close} saved={aximote.saved} /> : null}
      {open?.sheet === "rental" ? <RentalSheet key={open.key} open onClose={close} rental={open.rental ?? null} ledger={data} userId={ledger.userId} today={today} /> : null}
    </Screen>
  );
}
