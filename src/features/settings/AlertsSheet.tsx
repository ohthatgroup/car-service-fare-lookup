import { useState } from "react";
import { ChevronRight, ComputerDevice, PhoneDevice, PickerRow, Row, Section, Sheet, SwitchRow, TabletDevice, WrapInput } from "../../ui";
// eslint-disable-next-line no-restricted-imports -- one list of alerts, shared with the ride-alerts function that sends them
import { picked, type AlertKind } from "../../../supabase/functions/ride-alerts/kinds";
import { todayNY, type CalcSettings } from "../ledger";
import { alertsSupported, ARRIVE_CHOICES, arriveLabel, LEAD_CHOICES, leadLabel, minuteOptions, moveLeaveTimes, testDevice, thisModel, useDevices, type Device } from "../rides";
import { dayLabel } from "../today/format";
import { dateOffset } from "../today/totals";

type Patch = Partial<Pick<CalcSettings, "leaveBufferMinutes" | "alertLeadMinutes" | "curbMinutes">>;

/** Minutes from landing to the curb when unset, as the alert sender counts them (CURB_MINUTES in ride-alerts). */
const CURB_DEFAULT = 20;
const CURB_CHOICES = [10, 15, 20, 25, 30, 45, 60];
const curbLabel = (minutes: number) => (minutes === 0 ? "At landing" : minutes + " min after landing");

const GROUPS: { header: string; kinds: { kind: AlertKind; label: string }[] }[] = [
  { header: "Rides", kinds: [{ kind: "headOut", label: "Head out" }, { kind: "noLeave", label: "No leave time" }, { kind: "notPaid", label: "Not paid" }] },
  { header: "Flights", kinds: [
    { kind: "flightLate", label: "Late taking off" }, { kind: "flightAir", label: "Took off" },
    { kind: "flightTime", label: "Landing time changed" }, { kind: "flightLanded", label: "Landed" },
  ] },
];

const deviceName = (device: { name: string | null; model: string | null }) => device.name ?? device.model ?? "Device";
const thisOne = (model: string | null) => (model === "iPad" ? "This iPad" : model === "Mac" || model === "PC" ? "This computer" : "This phone");

/** "Used today", "Used Friday", "Used Dec 12". */
function usedLabel(seenAt: string): string {
  const today = todayNY();
  const day = todayNY(new Date(seenAt));
  if (day >= today) return "Used today";
  if (day === dateOffset(today, -1)) return "Used yesterday";
  return "Used " + dayLabel(day, day > dateOffset(today, -7) ? { weekday: "long" } : { month: "short", day: "numeric" });
}

/** "6 alerts on", or the one it's down to: "Head out only". */
function alertsLabel(device: Device): string {
  if (!device.on) return "Off";
  const on = GROUPS.flatMap(group => group.kinds).filter(({ kind }) => picked(device.picks, kind));
  return on.length === 1 && on[0] ? on[0].label + " only" : on.length ? on.length + " alerts on" : "No alerts on";
}

function DeviceIcon({ model }: { model: string | null }) {
  const className = "size-8.5";
  return model === "iPad" ? <TabletDevice className={className} /> : model === "Mac" || model === "PC" ? <ComputerDevice className={className} /> : <PhoneDevice className={className} />;
}

function DeviceCard({ name, model, lines, mine, onOpen }: { name: string; model: string | null; lines: string[]; mine: boolean; onOpen?: () => void }) {
  const body = (
    <>
      <span className={"grid h-16 w-13 shrink-0 place-items-center rounded-xl " + (mine ? "bg-tint/10 text-tint" : "bg-fill text-label-2")}><DeviceIcon model={model} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[1.25rem] leading-tight font-semibold wrap-anywhere">{name}</span>
        {lines.map(line => <span key={line} className="block text-subhead text-label-2 wrap-anywhere">{line}</span>)}
      </span>
      {onOpen ? <ChevronRight className="size-3.5 shrink-0 text-label-3" /> : null}
    </>
  );
  const className = "mb-2.5 flex w-full items-center gap-3.5 rounded-2xl bg-surface px-4 py-3.5 text-left";
  return onOpen ? <button type="button" onClick={onOpen} className={className + " active:bg-fill"}>{body}</button> : <div className={className}>{body}</div>;
}

/** Alerts: each device on its own card, opening its own switches, and the timing every alert goes by. */
export function AlertsSheet({ open, onClose, settings, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; onSave: (patch: Patch) => Promise<void>;
}) {
  const { devices, failed, ...actions } = useDevices(open);
  // The open device by its endpoint; "mine" is the one in hand, which may not be signed up yet.
  const [shown, setShown] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const mine = devices?.find(device => device.mine);
  const device = shown === "mine" ? mine : devices?.find(item => item.endpoint === shown);
  const model = thisModel();
  const lead = settings.alertLeadMinutes ?? 0;
  const arrive = settings.leaveBufferMinutes ?? 0;
  const curb = settings.curbMinutes ?? CURB_DEFAULT;
  const save = (patch: Patch, then?: () => Promise<void>) => {
    setProblem(null);
    onSave(patch).then(then).catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  };
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Alerts" closeLabel="Back">
        <div className="mb-7">
          {devices && !mine ? (
            <DeviceCard mine name={model} model={model} lines={[thisOne(model), alertsSupported() ? "Off" : "Home Screen app only"]} onOpen={alertsSupported() ? () => setShown("mine") : undefined} />
          ) : null}
          {devices?.map(item => (
            <DeviceCard key={item.endpoint} mine={item.mine} name={deviceName(item)} model={item.model}
              lines={[item.mine ? thisOne(item.model) : usedLabel(item.seenAt), alertsLabel(item)]} onOpen={() => setShown(item.mine ? "mine" : item.endpoint)} />
          ))}
          {devices ? null : <p className="px-4 py-6 text-center text-label-2">{failed ? "Couldn’t load devices" : "Loading…"}</p>}
        </div>
        <Section header="Timing" footer={problem ? <span role="alert" className="text-red">{problem}</span> : undefined}>
          <PickerRow tint label="Alert me" value={String(lead)} options={minuteOptions(LEAD_CHOICES, [lead], leadLabel)} onChange={value => save({ alertLeadMinutes: Number(value) })} />
          {/* Rides already planned leave by the new time too. */}
          <PickerRow tint label="Arrive" value={String(arrive)} options={minuteOptions(ARRIVE_CHOICES, [arrive], arriveLabel)}
            onChange={value => save({ leaveBufferMinutes: Number(value) }, () => moveLeaveTimes(arrive - Number(value)))} />
          <PickerRow tint label="Airport pickup" value={String(curb)} options={minuteOptions(CURB_CHOICES, [curb], curbLabel)} onChange={value => save({ curbMinutes: Number(value) })} />
        </Section>
      </Sheet>
      {shown === "mine" || device ? <DeviceSheet key={shown} device={device} model={model} actions={actions} onClose={() => setShown(null)} /> : null}
    </>
  );
}

/** One device: its switch, its name, a test, each kind of alert, and off the list. The device in hand may not be on it yet. */
function DeviceSheet({ device, model, actions, onClose }: {
  device: Device | undefined; model: string; actions: Pick<ReturnType<typeof useDevices>, "change" | "turnOn" | "remove">; onClose: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  // The switch shows the tap while the phone signs up.
  const [turning, setTurning] = useState<boolean | null>(null);
  const [test, setTest] = useState<"busy" | "sent" | null>(null);
  const [naming, setNaming] = useState(false);
  const run = (work: Promise<unknown>) => {
    setProblem(null);
    return work.catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Didn’t work"));
  };
  const toggle = (on: boolean) => {
    if (turning !== null) return;
    setTurning(on);
    // The device in hand asks iOS and signs up; any other is only switched.
    const work = on && (!device || device.mine) ? actions.turnOn(device) : device ? actions.change(device, { on }) : Promise.resolve();
    void run(work).finally(() => setTurning(null));
  };
  const sendTest = () => {
    if (!device) return;
    setTest("busy");
    void run(testDevice(device.endpoint).then(() => setTest("sent"), (error: unknown) => {
      setTest(null);
      throw error;
    }));
  };
  const name = device ? deviceName(device) : model;
  const on = turning ?? device?.on ?? false;
  return (
    <>
      <Sheet open onClose={onClose} title={name} closeLabel="Back">
        <Section footer={problem ? <span role="alert" className="text-red">{problem}</span> : undefined}>
          <SwitchRow label="Alerts" checked={on} onChange={toggle} />
          {device ? <Row label="Name" detail={name} onClick={() => setNaming(true)} /> : null}
          {device?.on ? (
            <Row label="Send test alert" tint chevron={false} onClick={test === "busy" ? undefined : sendTest}
              detail={test === "busy" ? "Sending…" : test === "sent" ? <span role="status" className="text-green">✓ Sent</span> : undefined} />
          ) : null}
        </Section>
        {device?.on ? GROUPS.map(group => (
          <Section key={group.header} header={group.header}>
            {group.kinds.map(({ kind, label }) => (
              <SwitchRow key={kind} label={label} checked={picked(device.picks, kind)} onChange={value => void run(actions.change(device, { picks: { ...device.picks, [kind]: value } }))} />
            ))}
          </Section>
        )) : null}
        {device ? <Section><Row label={"Remove " + name} danger onClick={() => void run(actions.remove(device).then(onClose))} /></Section> : null}
      </Sheet>
      {naming && device ? <NameSheet device={device} onClose={() => setNaming(false)} onSave={next => actions.change(device, { name: next })} /> : null}
    </>
  );
}

/** What the driver calls a device. Blank goes back to what it is. */
function NameSheet({ device, onClose, onSave }: { device: Device; onClose: () => void; onSave: (name: string | null) => Promise<void> }) {
  const [name, setName] = useState(deviceName(device));
  const [problem, setProblem] = useState<string | null>(null);
  const done = () => {
    const next = name.trim();
    onSave(next && next !== device.model ? next : null).then(onClose, (error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  };
  return (
    <Sheet open onClose={onClose} title="Name" trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      <Section footer={problem ?? undefined}>
        <div className="flex min-h-tap items-center px-4 py-2">
          <WrapInput aria-label="Name" value={name} maxLength={40} placeholder={device.model ?? "Device"} onChange={setName} className="w-full" />
        </div>
      </Section>
    </Sheet>
  );
}
