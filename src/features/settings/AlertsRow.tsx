import { useEffect, useRef, useState } from "react";
import { Row, SwitchRow } from "../../ui";
import { alertsOn, alertsSupported, turnAlertsOff, turnAlertsOn } from "../rides";

/** Head-out alerts on this phone. Web push needs the app on the Home Screen, so a browser tab gets a plain row. */
export function AlertsRow({ onProblem }: { onProblem: (problem: string | null) => void }) {
  const [on, setOn] = useState<boolean | null>(null);
  // The switch follows the latest tap: an earlier one that ends later changes nothing.
  const latest = useRef(0);
  useEffect(() => { void alertsOn().then(value => { if (!latest.current) setOn(value); }, () => { if (!latest.current) setOn(false); }); }, []);
  if (!alertsSupported()) return <Row label="Head-out alerts" detail="Home Screen app only" />;
  return (
    <SwitchRow label="Head-out alerts" checked={!!on} onChange={next => {
      const tap = ++latest.current;
      onProblem(null);
      setOn(next);
      (next ? turnAlertsOn() : turnAlertsOff()).catch((error: unknown) => {
        if (tap !== latest.current) return;
        setOn(!next);
        onProblem(error instanceof Error ? error.message : "Couldn’t change alerts");
      });
    }} />
  );
}
