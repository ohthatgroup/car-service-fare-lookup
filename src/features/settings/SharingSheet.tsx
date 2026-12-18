import { useId, useState } from "react";
import { Row, Section, Sheet, SwitchRow, WrapInput } from "../../ui";
import { useCatalog, useSavePricing } from "../fares";
import type { CalcSettings } from "../ledger";
import { pricingNow, type PricingConfig } from "../pricing";

type Patch = Partial<Pick<CalcSettings, "breakdownOnLinks" | "businessName" | "runLinkPhotos" | "runLinkNotes">>;
type Text = { title: string; value: string; placeholder: string; max: number; save: (value: string) => Promise<void> } | null;

/** Sharing: the vehicle, links and what they show, the name on PDFs; for the owner, what every shared fare offers. */
export function SharingSheet({ open, onClose, owner, settings, links, onVehicle, onLinks, onSave }: {
  open: boolean; onClose: () => void; owner: boolean; settings: CalcSettings; links: number;
  onVehicle: () => void; onLinks: () => void; onSave: (patch: Patch) => Promise<void>;
}) {
  const catalog = useCatalog();
  const savePricing = useSavePricing();
  const [text, setText] = useState<Text>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [, saves] = useState(0);
  void catalog.data;
  const pricing = pricingNow();
  const fare = (patch: Partial<PricingConfig>) => savePricing({ ...pricingNow(), ...patch }).then(() => saves(count => count + 1)).catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Sharing" closeLabel="Back">
        <Section>
          <Row label="Vehicle" subtitle={settings.vehicle?.name || undefined} onClick={onVehicle} />
          <Row label="Name on PDFs" detail={settings.businessName?.trim() || "FareLookup"}
            onClick={() => setText({ title: "Name on PDFs", value: settings.businessName ?? "", placeholder: "FareLookup", max: 60, save: value => onSave({ businessName: value }) })} />
          {links ? <Row label="Report links" detail={links} onClick={onLinks} /> : null}
        </Section>
        <Section header="Fare links" footer={problem ?? undefined}>
          <SwitchRow label="Breakdown on new quotes" checked={settings.breakdownOnLinks ?? false} onChange={breakdownOnLinks => void onSave({ breakdownOnLinks })} />
          {owner ? <SwitchRow label="Get your own quote" checked={pricing.quoteButton} onChange={quoteButton => void fare({ quoteButton })} /> : null}
          {owner ? (
            <Row label="Preview text" subtitle={pricing.previewText}
              onClick={() => setText({ title: "Preview text", value: pricing.previewText, placeholder: "Preview text", max: 120, save: previewText => fare({ previewText: previewText || "Car service fare — tap to open the live quote." }) })} />
          ) : null}
          {owner ? (
            <Row label="Contact link" subtitle={pricing.contactLink ?? "WhatsApp"}
              onClick={() => setText({ title: "Contact link", value: pricing.contactLink ?? "", placeholder: "https://wa.me/…", max: 200, save: value => fare({ contactLink: /^https?:\/\/\S+$/.test(value) ? value : null }) })} />
          ) : null}
        </Section>
        {owner ? (
          <Section header="Run links">
            <SwitchRow label="Photos" checked={settings.runLinkPhotos ?? true} onChange={runLinkPhotos => void onSave({ runLinkPhotos })} />
            <SwitchRow label="Notes" checked={settings.runLinkNotes ?? true} onChange={runLinkNotes => void onSave({ runLinkNotes })} />
          </Section>
        ) : null}
      </Sheet>
      {text ? <TextSheet key={text.title} text={text} onClose={() => setText(null)} /> : null}
    </>
  );
}

function TextSheet({ text, onClose }: { text: NonNullable<Text>; onClose: () => void }) {
  const [value, setValue] = useState(text.value);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  const done = () => text.save(value.trim().slice(0, text.max)).then(onClose, (error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  return (
    <Sheet open onClose={onClose} title={text.title} trailing={<button type="button" onClick={() => void done()} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      <Section footer={problem ?? undefined}>
        <div className="flex min-h-tap items-center px-4 py-2">
          <WrapInput id={id} aria-label={text.title} value={value} maxLength={text.max} placeholder={text.placeholder} onChange={setValue} className="w-full" />
        </div>
      </Section>
    </Sheet>
  );
}
