// Three directions for a layered Today, for the owner to pick from. Lab only: never in a production build.
// Each shows the day at the top level and one layer down. The numbers are the screenshot ledger's Nov 24.
import type { ReactNode } from "react";
import { money } from "../../lib/money";
import { CalendarIcon, Checkmark, ChevronDown, ChevronLeft, ChevronRight, GearIcon, Plus, TagIcon } from "../../ui";

type Drive = { time: string; route: string; miles: number; minutes: number; job: string | null; kind: string };
const DAY = {
  eyebrow: "Tuesday, Nov 24",
  takeHome: 104.59, gross: 155, perHour: 44.82, worked: "2 hr 20 min", workedShare: 140 / 480, car: 36.47, gasTolls: 13.94,
  jobs: [
    { time: "8:05 AM", route: "Borough Park → JFK", fare: 95, worked: "1 hr 30 min", due: 0,
      drives: [{ time: "7:40 AM", kind: "Drive to pickup", miles: 3.1, minutes: 15 }, { time: "8:05 AM", kind: "With passenger", miles: 18.4, minutes: 45 }] },
    { time: "9:00 AM", route: "JFK → Williamsburg", fare: 60, worked: "50 min", due: 20,
      drives: [{ time: "9:00 AM", kind: "With passenger", miles: 14.2, minutes: 50 }] },
  ],
  toMatch: [
    { time: "10:05 AM", route: "Williamsburg → Borough Park", miles: 6.2, minutes: 25, job: "JFK → Williamsburg", kind: "Drive back empty" },
    { time: "3:00 PM", route: "Borough Park", miles: 4, minutes: 12, job: null, kind: "Personal" },
  ] as Drive[],
  costs: [{ label: "Gas", detail: "Estimate", amount: 7 }, { label: "Toll", detail: "Borough Park → JFK", amount: 6.94 }],
};
const costsTotal = DAY.car + DAY.gasTolls;
const due = DAY.jobs.reduce((total, job) => total + job.due, 0);
const facts = (drive: { miles: number; minutes: number }) => drive.miles + " mi · " + drive.minutes + " min";

/** The tab bar as the owner sees it, Today selected. */
function TabBar() {
  const tabs = [["Quote", TagIcon], ["Today", CalendarIcon], ["Settings", GearIcon]] as const;
  return (
    <nav aria-label="Sections" className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
      <div className="glass pointer-events-auto mx-auto grid max-w-sm grid-cols-3 rounded-full p-1">
        {tabs.map(([label, Icon]) => (
          <span key={label} className={"flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-medium " + (label === "Today" ? "bg-fill text-tint" : "text-label-2")}>
            <Icon className="size-6" />
            {label}
          </span>
        ))}
      </div>
    </nav>
  );
}

/** Large title with the day above it; the day is the period menu. One primary action: add. */
function Header({ title = "Today" }: { title?: string }) {
  return (
    <header className="mb-4 flex items-end justify-between gap-3">
      <div>
        <button type="button" className="-ml-0.5 flex items-center gap-1 text-footnote font-semibold uppercase tracking-wide text-label-2">
          {DAY.eyebrow}<ChevronDown className="w-2.5 text-tint" />
        </button>
        <h1 className="text-large-title leading-tight font-bold tracking-tight">{title}</h1>
      </div>
      <span aria-label="Add" className="glass grid size-tap place-items-center rounded-full text-tint"><Plus className="size-6" /></span>
    </header>
  );
}

function Page({ children, header = <Header /> }: { children: ReactNode; header?: ReactNode }) {
  return (
    <>
      <main className="mx-auto w-full max-w-xl px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+10.5rem)]">
        {header}
        {children}
      </main>
      <TabBar />
    </>
  );
}

/** A pushed screen: back to Today on the left, its one action on the right, then a large title. */
function Pushed({ title, action, children }: { title: string; action?: string; children: ReactNode }) {
  return (
    <Page header={(
      <header className="mb-3">
        <div className="flex min-h-tap items-center justify-between">
          <span className="-ml-2 flex items-center gap-0.5 text-tint"><ChevronLeft className="h-4" />Today</span>
          {action ? <span className="font-semibold text-tint">{action}</span> : null}
        </div>
        <h1 className="text-large-title leading-tight font-bold tracking-tight">{title}</h1>
      </header>
    )}>
      {children}
    </Page>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// A. Summary: four cards, each one tap down (Health's Summary).

function Card({ title, tone, children, onClick = true }: { title: string; tone: string; children: ReactNode; onClick?: boolean }) {
  return (
    <section className="mb-3 rounded-2xl bg-surface px-4 pt-3 pb-3.5">
      <p className="flex items-center justify-between">
        <span className={"text-subhead font-semibold " + tone}>{title}</span>
        {onClick ? <ChevronRight className="size-3.5 text-label-3" /> : null}
      </p>
      {children}
    </section>
  );
}

function Value({ value, unit }: { value: string; unit?: string }) {
  return (
    <p className="mt-1.5 flex items-baseline gap-1.5">
      <span className="font-rounded text-title1 leading-none font-bold tabular-nums">{value}</span>
      {unit ? <span className="text-subhead text-label-2 tabular-nums">{unit}</span> : null}
    </p>
  );
}

function SummaryToday() {
  return (
    <Page>
      <Card title="Take-home" tone="text-green">
        <p className="mt-1.5 flex items-baseline gap-2">
          <span className="font-rounded text-[2.75rem] leading-none font-bold tracking-tight tabular-nums">{money(DAY.takeHome)}</span>
          <span className="text-subhead text-label-2 tabular-nums">of {money(DAY.gross)}</span>
        </p>
        <p className="mt-1.5 text-subhead text-label-2 tabular-nums">{money(DAY.perHour)} an hour</p>
      </Card>
      <section className="mb-3 overflow-hidden rounded-2xl bg-surface">
        <p className="px-4 pt-3 text-subhead font-semibold text-orange">Needs you</p>
        <div className="[&>*+*]:border-t [&>*+*]:border-separator/60">
          <NeedRow dot="bg-tint" label={DAY.toMatch.length + " drives to match"} />
          <NeedRow dot="bg-orange" label={money(due) + " to collect"} />
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3">
        <Card title="Jobs" tone="text-tint"><Value value={String(DAY.jobs.length)} unit={DAY.worked} /></Card>
        <Card title="Costs" tone="text-indigo"><Value value={money(costsTotal)} /></Card>
      </div>
    </Page>
  );
}

function NeedRow({ dot, label }: { dot: string; label: string }) {
  return (
    <span className="flex min-h-tap items-center gap-3 px-4 py-2.5">
      <span className={"size-2.5 shrink-0 rounded-full " + dot} />
      <span className="flex-1">{label}</span>
      <ChevronRight className="size-3.5 text-label-3" />
    </span>
  );
}

function SummaryDrives() {
  return (
    <Pushed title="Drives to match" action="Save">
      {DAY.toMatch.map(drive => (
        <section key={drive.time} className="mb-3 rounded-2xl bg-surface px-4 py-3">
          <p className="flex items-baseline justify-between gap-3">
            <span className="text-headline font-semibold">{drive.time}</span>
            <span className="text-subhead text-label-2 tabular-nums">{facts(drive)}</span>
          </p>
          <p className="text-subhead text-label-2">{drive.route}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Pill>{drive.job ?? "No job"}</Pill>
            <Pill>{drive.kind}</Pill>
          </div>
        </section>
      ))}
    </Pushed>
  );
}

function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-h-9 items-center gap-1 rounded-full bg-fill px-3 text-subhead text-tint">
      {children}<ChevronDown className="w-2.5" />
    </span>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// B. Needs you first: one card at a time, the rest peeking behind (Wallet's stack), the day folded below.

function StackToday({ sheet = false }: { sheet?: boolean }) {
  const drive = DAY.toMatch[0] as Drive;
  return (
    <>
      <Page>
        <button type="button" className="mb-4 flex w-full items-center justify-between rounded-2xl bg-surface px-4 py-2.5 text-left">
          <span>
            <span className="block text-footnote text-label-2">Take-home</span>
            <span className="font-rounded text-title2 font-bold tabular-nums">{money(DAY.takeHome)}</span>
          </span>
          <span className="flex items-center gap-2 text-subhead text-label-2 tabular-nums">{money(DAY.perHour)}/hr<ChevronRight className="size-3.5 text-label-3" /></span>
        </button>
        <div className="relative mb-8">
          <div className="absolute inset-x-6 -bottom-4 h-10 rounded-[1.375rem] bg-surface opacity-50" />
          <div className="absolute inset-x-3 -bottom-2 h-10 rounded-[1.5rem] bg-surface opacity-80" />
          <section className="relative rounded-[1.625rem] bg-surface px-5 pt-3.5 pb-2 shadow-[0_8px_30px_rgb(0_0_0/0.08)]">
            <p className="flex items-center justify-between text-footnote font-semibold uppercase tracking-wide">
              <span className="text-tint">Drive to match</span>
              <span className="text-label-2">1 of 3</span>
            </p>
            <p className="mt-2 flex items-baseline justify-between gap-3">
              <span className="font-rounded text-title2 font-bold">{drive.time}</span>
              <span className="text-subhead text-label-2 tabular-nums">{facts(drive)}</span>
            </p>
            <p className="text-subhead text-label-2">{drive.route}</p>
            <div className="mt-3 rounded-2xl bg-fill px-4 py-2.5">
              <p className="text-headline font-semibold">{drive.job}</p>
              <p className="text-subhead text-label-2">{drive.kind}</p>
            </div>
            <span className="mt-3 flex min-h-12 items-center justify-center rounded-full bg-tint font-semibold text-white">Confirm</span>
            <span className="flex min-h-tap items-center justify-center text-tint">Change</span>
          </section>
        </div>
        <section className="overflow-hidden rounded-2xl bg-surface [&>*+*]:border-t [&>*+*]:border-separator/60">
          <Line label="Jobs" detail={String(DAY.jobs.length)} />
          <Line label="Costs" detail={money(costsTotal)} />
        </section>
      </Page>
      {sheet ? <ChangeSheet drive={drive} /> : null}
    </>
  );
}

function Line({ label, detail }: { label: string; detail: string }) {
  return (
    <span className="flex min-h-tap items-center gap-3 px-4 py-2.5">
      <span className="flex-1">{label}</span>
      <span className="text-label-2 tabular-nums">{detail}</span>
      <ChevronRight className="size-3.5 text-label-3" />
    </span>
  );
}

/** A half-height sheet over the day, as iOS's medium detent: pick the job, then the kind, then Save. */
function ChangeSheet({ drive }: { drive: Drive }) {
  const choices = ["Borough Park → JFK", "JFK → Williamsburg", "No job"];
  const kinds = ["Drive to pickup", "With passenger", "Drive back empty", "Personal"];
  return (
    <div className="fixed inset-0 z-30 bg-black/25">
      <div className="absolute inset-x-0 bottom-0 max-h-[62%] overflow-hidden rounded-t-[1.75rem] bg-bg pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_40px_rgb(0_0_0/0.15)]">
        <div className="mx-auto mt-2 h-1.5 w-9 rounded-full bg-label-3" />
        <div className="flex min-h-tap items-center gap-2 px-4">
          <span className="grid size-10 place-items-center rounded-full bg-fill text-label-2">✕</span>
          <h2 className="flex-1 text-center text-headline font-semibold">{drive.time} drive</h2>
          <span className="min-w-10 text-right font-semibold text-tint">Save</span>
        </div>
        <div className="px-4 pt-2">
          <section className="mb-5 overflow-hidden rounded-2xl bg-surface [&>*+*]:border-t [&>*+*]:border-separator/60">
            {choices.map(choice => (
              <span key={choice} className="flex min-h-tap items-center gap-3 px-4 py-2.5">
                <span className="flex-1">{choice}</span>
                {choice === drive.job ? <Checkmark className="w-4 text-tint" /> : null}
              </span>
            ))}
          </section>
          <div className="flex flex-wrap gap-2">
            {kinds.map(kind => (
              <span key={kind} className={"inline-flex min-h-9 items-center rounded-full px-3.5 text-subhead " + (kind === drive.kind ? "bg-tint text-white" : "bg-fill")}>{kind}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// C. Timeline: the day in order, each job folded, drives to match where they happened (Calendar's day).

function TimelineToday({ open = false }: { open?: boolean }) {
  const items = [
    ...DAY.jobs.map((job, index) => ({ kind: "job" as const, time: job.time, job, index })),
    ...DAY.toMatch.map(drive => ({ kind: "drive" as const, time: drive.time, drive })),
  ];
  return (
    <Page>
      <section className="mb-5 grid grid-cols-3 rounded-2xl bg-surface px-2 py-3 text-center">
        <Stat label="Take-home" value={money(DAY.takeHome)} tone="text-green" />
        <Stat label="Worked" value="2:20" />
        <Stat label="An hour" value={money(DAY.perHour)} />
      </section>
      <ol className="relative">
        <span aria-hidden="true" className="absolute top-3 bottom-3 left-[calc(4.875rem-0.5px)] w-px bg-separator" />
        {items.map(item => item.kind === "job" ? (
          <li key={item.time} className="relative mb-2 flex gap-3">
            <span className="w-[3.75rem] shrink-0 pt-3 whitespace-nowrap text-right text-footnote text-label-2 tabular-nums">{item.time}</span>
            <span className="relative z-10 mt-4 size-3 shrink-0 rounded-full border-2 border-bg bg-tint" />
            <div className="min-w-0 flex-1 rounded-2xl bg-surface">
              <span className="flex items-center gap-2 px-3.5 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{item.job.route}</span>
                  <span className="block text-subhead text-label-2 tabular-nums">
                    {money(item.job.fare)} · {item.job.worked}{item.job.due ? <span className="text-orange"> · Due {money(item.job.due)}</span> : null}
                  </span>
                </span>
                <ChevronDown className={"w-3 text-label-3 " + (open && item.index === 0 ? "rotate-180" : "")} />
              </span>
              {open && item.index === 0 ? (
                <div className="border-t border-separator/60 px-3.5 py-2">
                  {item.job.drives.map(drive => (
                    <p key={drive.time} className="flex items-baseline justify-between gap-3 py-1">
                      <span className="min-w-0">
                        <span className="block truncate text-subhead">{drive.kind}</span>
                        <span className="block text-footnote text-label-2 tabular-nums">{drive.time}</span>
                      </span>
                      <span className="shrink-0 text-footnote text-label-2 tabular-nums">{facts(drive)}</span>
                    </p>
                  ))}
                  <p className="flex justify-between py-1 text-subhead"><span>Paid</span><span className="text-label-2 tabular-nums">{money(item.job.fare)}</span></p>
                </div>
              ) : null}
            </div>
          </li>
        ) : (
          <li key={item.time} className="relative mb-2 flex items-center gap-3">
            <span className="w-[3.75rem] shrink-0 whitespace-nowrap text-right text-footnote text-label-2 tabular-nums">{item.time}</span>
            <span className="relative z-10 size-3 shrink-0 rounded-full border-2 border-dashed border-tint bg-bg" />
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-dashed border-separator px-3.5 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-subhead">{item.drive.route}</span>
                <span className="block text-footnote text-label-2 tabular-nums">{facts(item.drive)}</span>
              </span>
              <span className="rounded-full bg-tint/12 px-3 py-1.5 text-subhead font-semibold text-tint">Match</span>
            </div>
          </li>
        ))}
      </ol>
      <section className="mt-5 overflow-hidden rounded-2xl bg-surface">
        <Line label="Costs" detail={money(costsTotal)} />
      </section>
    </Page>
  );
}

function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <span>
      <span className="block text-footnote text-label-2">{label}</span>
      <span className={"font-rounded text-[1.25rem] font-bold tabular-nums " + tone}>{value}</span>
    </span>
  );
}

/** /lab?design=a|b|c&screen=1|2 */
export function DesignPreview({ design, screen }: { design: string; screen: string }) {
  if (design === "a") return screen === "2" ? <SummaryDrives /> : <SummaryToday />;
  if (design === "b") return <StackToday sheet={screen === "2"} />;
  return <TimelineToday open={screen === "2"} />;
}
