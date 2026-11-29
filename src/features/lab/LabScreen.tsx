import { useState, type ReactNode } from "react";
import { GlassSwitch, Screen, Section, SwitchRow } from "../../ui";

const noop = () => undefined;

/** Every switch state side by side, including the glass knob that normally shows only under a finger. */
export default function LabScreen() {
  const [live, setLive] = useState(false);
  return (
    <Screen title="Design lab">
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
        <SwitchRow label="Mini van" detail="+$20" checked={live} onChange={setLive} />
      </Section>
    </Screen>
  );
}

function LabRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-tap w-full items-center gap-3 px-4 py-2">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {children}
    </label>
  );
}
