import { useState, type ReactNode } from "react";
import { GlassSwitch } from "./GlassSwitch";
import { ChevronRight } from "./icons";

/** An inset grouped list, the standard iOS settings-style section. */
export function Section({ header, footer, children }: { header?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-7">
      {header ? <h2 className="mb-1.5 px-4 text-footnote font-normal uppercase text-label-2">{header}</h2> : null}
      <div className="overflow-hidden rounded-card bg-surface [&>*+*]:border-t [&>*+*]:border-separator/60">{children}</div>
      {footer ? <p className="mt-1.5 px-4 text-footnote text-label-2">{footer}</p> : null}
    </section>
  );
}

type RowProps = {
  label: ReactNode;
  detail?: ReactNode;
  subtitle?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  tint?: boolean;
  danger?: boolean;
};

/** A value long enough to wrap reads better on its own line under the label, as Contacts shows an address. */
const isLong = (detail: ReactNode) => typeof detail === "string" && detail.length > 24;

/** One list row. With onClick it is a full-width button at least 44 pt tall. */
export function Row({ label, detail, subtitle, onClick, danger, chevron = !!onClick && !danger, tint }: RowProps) {
  const under = !subtitle && isLong(detail);
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className={"block wrap-anywhere " + (danger ? "text-red" : tint ? "text-tint" : "")}>{label}</span>
        {subtitle ? <span className="block text-subhead text-label-2 wrap-anywhere">{subtitle}</span> : null}
        {under ? <span className="block text-label-2 wrap-anywhere">{detail}</span> : null}
      </span>
      {detail != null && !under ? <span className="max-w-[55%] text-right text-label-2 tabular-nums wrap-anywhere">{detail}</span> : null}
      {chevron ? <ChevronRight className="size-3.5 shrink-0 text-label-3" /> : null}
    </>
  );
  const className = "flex min-h-tap w-full items-center gap-3 px-4 py-2.5 text-left";
  return onClick ? (
    <button type="button" onClick={onClick} className={className + " active:bg-fill"}>
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  );
}

/** A row with an iOS switch. The whole row is the label, so the thumb doesn't have to hit the switch. */
export function SwitchRow({ label, detail, subtitle, checked, onChange, forceGlass }: {
  label: ReactNode; detail?: ReactNode; subtitle?: ReactNode; checked: boolean; onChange: (checked: boolean) => void; forceGlass?: boolean;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <label
      className="flex min-h-tap w-full cursor-pointer items-center gap-3 px-4 py-2"
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
    >
      <span className="min-w-0 flex-1">
        <span className="block wrap-anywhere">{label}</span>
        {subtitle ? <span className="block text-subhead text-label-2 wrap-anywhere">{subtitle}</span> : null}
      </span>
      {detail != null ? <span className="max-w-[55%] text-right text-label-2 tabular-nums wrap-anywhere">{detail}</span> : null}
      <GlassSwitch checked={checked} onChange={onChange} pressed={pressed} forceGlass={forceGlass} />
    </label>
  );
}
