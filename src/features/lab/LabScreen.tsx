import { useState } from "react";
import { Screen, Section, SwitchRow } from "../../ui";

/** Every switch state side by side, including the glass knob that normally shows only under a finger. */
export default function LabScreen() {
  const [live, setLive] = useState(false);
  const noop = () => undefined;
  return (
    <Screen title="Design lab">
      <Section header="Switches at rest">
        <SwitchRow label="Off" checked={false} onChange={noop} />
        <SwitchRow label="On" checked onChange={noop} />
      </Section>
      <Section header="Switches while touched" footer="The knob turns to glass and bends the track at its rim.">
        <SwitchRow label="Off, touched" checked={false} onChange={noop} forceGlass />
        <SwitchRow label="On, touched" checked onChange={noop} forceGlass />
      </Section>
      <Section header="Try it" footer="Press and hold, then slide or let go.">
        <SwitchRow label="Mini van" detail="+$20" checked={live} onChange={setLive} />
      </Section>
    </Screen>
  );
}
