import { useEffect, useState } from "react";
import { Row, SwitchRow } from "../../ui";
import { alertsOn, alertsSupported, turnAlertsOff, turnAlertsOn } from "../rides";

/** Head-out alerts on this phone. Web push needs the app on the Home Screen, so a browser tab gets a plain row. */
export function AlertsRow({ onProblem }: { onProblem: (problem: string | null) => void }) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => { void alertsOn().then(setOn, () => setOn(false)); }, []);
  if (!alertsSupported()) return <Row label="Head-out alerts" detail="Home Screen app only" />;
  return (
    <SwitchRow label="Head-out alerts" checked={!!on} onChange={next => {
      onProblem(null);
      setOn(next);
      (next ? turnAlertsOn() : turnAlertsOff()).catch((error: unknown) => {
        setOn(!next);
        onProblem(error instanceof Error ? error.message : "Couldn’t change alerts");
      });
    }} />
  );
}
