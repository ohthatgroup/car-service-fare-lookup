import { useState } from "react";
import { Checkmark, PullDown, Row, SearchField, Section, Sheet, SwitchRow, WrapInput } from "../../ui";
import { useLedger } from "../ledger";
import { inRetryRound, openAt, REASONS, type Mark, type Marks, type Package, type Plan } from "./plan";

type Show = "all" | "left" | "done";
const SHOW = [{ value: "all", label: "All stops" }, { value: "left", label: "Left to do" }, { value: "done", label: "Done" }] as const;

/** Every stop, to go to one next; a search finds each person by name, address or unit, done or not. */
export function StopsSheet({ plan, marks, current, onPick, onFind, onClose }: {
  plan: Plan; marks: Marks; current: number | null; onPick: (n: number) => void; onFind: (n: number, packageId: number) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>("left");
  const retryRound = inRetryRound(plan, marks);
  const q = query.trim().toLowerCase();
  const stops = plan.stops.filter(stop => {
    const left = openAt(stop, marks, retryRound).length > 0;
    if (show === "left" && !left) return false;
    if (show === "done" && left) return false;
    return true;
  });
  // A search lists people, not stops: each one with their own address and unit.
  const people = q ? plan.stops.flatMap(stop => stop.packages.map(item => ({ stop, item }))).filter(({ stop, item }) =>
    [item.name, item.door ?? stop.label, item.unit ?? "", item.phone ?? ""].some(text => text.toLowerCase().includes(q))) : [];
  return (
    <Sheet open onClose={onClose} title="Stops" closeLabel="Close" headerExtra={<SearchField value={query} onChange={setQuery} placeholder="Name or address" label="Find a person" />}>
      {q ? (
        <Section>
          {people.length ? people.map(({ stop, item }) => {
            const mark = marks.get(item.id);
            const status = mark?.status === "delivered" ? <Checkmark className="inline w-4 text-green" /> : mark ? <span className="text-orange">Not delivered</span> : null;
            return <Row key={item.id} onClick={() => onFind(stop.n, item.id)} label={item.name} detail={status}
              subtitle={[item.door ?? stop.label, item.unit ? "Unit " + item.unit : null].filter(Boolean).join(" · ")} />;
          }) : <Row label="No one found" />}
        </Section>
      ) : (<>
      <div className="mb-1.5 flex justify-center">
        <PullDown label="Show" title={SHOW.find(option => option.value === show)?.label ?? ""} value={show} options={SHOW} onChange={setShow} />
      </div>
      <Section>
        {stops.length ? stops.map(stop => {
          const done = stop.packages.filter(item => marks.has(item.id)).length;
          const missed = stop.packages.filter(item => marks.get(item.id)?.status === "missed").length;
          const status = done === stop.packages.length
            ? (missed ? <span className="text-orange">{missed} not delivered</span> : <Checkmark className="inline w-4 text-green" />)
            : done + " of " + stop.packages.length;
          return (
            <Row key={stop.n} onClick={() => onPick(stop.n)} detail={status}
              label={<span className="flex gap-3"><span className="w-6 shrink-0 text-right text-label-2 tabular-nums">{stop.n}</span><span className={stop.n === current ? "font-semibold" : ""}>{stop.label}</span></span>} />
          );
        }) : <Row label="No stops" />}
      </Section>
      </>)}
    </Sheet>
  );
}

/** Shrinks a photo to a JPEG of at most 960 px on its long side. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
    const ratio = Math.min(1, 960 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.78);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Not delivered: why, a note, a photo, and whether to try again once the rest are done. */
export function MissedSheet({ item, mark, onSave, onClear, onClose }: {
  item: Package; mark: Mark | null; onSave: (mark: Mark, photo?: string | null) => void; onClear: () => void; onClose: () => void;
}) {
  const was = mark?.status === "missed" ? mark : null;
  const settings = useLedger().data?.settings;
  // The driver's own reasons from Settings, with the one already picked kept in the list.
  const reasons: string[] = settings?.failureReasons?.length ? settings.failureReasons : [...REASONS];
  const shown = was?.reason && !reasons.includes(was.reason) ? [...reasons, was.reason] : reasons;
  const [reason, setReason] = useState<string>(was?.reason ?? reasons[0] ?? "No answer");
  const [note, setNote] = useState(was?.note ?? "");
  const [retry, setRetry] = useState(was ? !!was.retry : settings?.retryAtEnd ?? true);
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const [photoState, setPhotoState] = useState<"idle" | "working" | "failed">("idle");
  const hasPhoto = photo !== undefined ? !!photo : !!was?.hasPhoto;
  const save = () => onSave({ packageId: item.id, status: "missed", reason, note: note.trim() || null, retry, markedAt: was?.markedAt ?? new Date().toISOString() }, photo);
  return (
    <Sheet open onClose={onClose} title="Not delivered" trailing={<button type="button" onClick={save} disabled={photoState === "working"} className="min-h-tap px-1 font-semibold text-tint disabled:text-label-3">Save</button>}>
      <p className="mb-3 px-4 text-center text-subhead text-label-2 wrap-anywhere">{item.name}</p>
      <Section>
        {shown.map(option => (
          <button key={option} type="button" onClick={() => setReason(option)} aria-pressed={option === reason} className="flex min-h-tap w-full items-center px-4 py-2.5 text-left active:bg-fill">
            <span className="flex-1">{option}</span>
            {option === reason ? <Checkmark className="w-4 text-tint" /> : null}
          </button>
        ))}
      </Section>
      <Section>
        <div className="px-4 py-2.5"><WrapInput value={note} onChange={setNote} placeholder="Note" aria-label="Note" maxLength={600} className="w-full bg-transparent" /></div>
        <label className="flex min-h-tap w-full cursor-pointer items-center gap-3 px-4 py-2.5 active:bg-fill">
          <span className="flex-1 text-tint">{photoState === "working" ? "Adding photo…" : photoState === "failed" ? "Photo didn't open" : hasPhoto ? "Replace photo" : "Add photo"}</span>
          <input type="file" accept="image/*" className="sr-only" onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            setPhotoState("working");
            shrink(file).then(value => { setPhoto(value); setPhotoState("idle"); }, () => setPhotoState("failed"));
          }} />
        </label>
        {hasPhoto ? <Row label="Remove photo" danger onClick={() => setPhoto(null)} /> : null}
      </Section>
      <Section>
        <SwitchRow label="Try again at the end" checked={retry} onChange={setRetry} />
      </Section>
      {was ? <Section><Row label="Clear" danger onClick={onClear} /></Section> : null}
    </Sheet>
  );
}
