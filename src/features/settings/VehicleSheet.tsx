import { useId, useState } from "react";
import { Row, Section, Sheet } from "../../ui";
import type { CalcSettings } from "../ledger";

/** Shared fare cards carry the photo, so it is kept small: a JPEG under 120,000 characters, as before. */
export function vehiclePhoto(value: unknown): string {
  return typeof value === "string" && value.length <= 120_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : "";
}

async function resizePhoto(file: File): Promise<string> {
  if (file.size > 20_000_000) throw new Error("Choose a photo under 20 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 600 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.78, 0.65, 0.5, 0.35]) {
      const photo = vehiclePhoto(canvas.toDataURL("image/jpeg", quality));
      if (photo) return photo;
    }
    throw new Error("Choose a smaller photo.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The car riders see on a fare you share. */
export function VehicleSheet({ open, onClose, settings, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; onSave: (vehicle: { name: string; photo: string }) => Promise<void>;
}) {
  const [name, setName] = useState(settings.vehicle?.name ?? "");
  const [photo, setPhoto] = useState(vehiclePhoto(settings.vehicle?.photo));
  const [problem, setProblem] = useState<string | null>(null);
  const nameId = useId();
  const fileId = useId();
  const done = () => {
    onSave({ name: name.trim(), photo }).then(onClose, (error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  };
  return (
    <Sheet open={open} onClose={onClose} title="Vehicle" trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      {photo ? <img src={photo} alt="" className="mb-4 w-full rounded-card object-cover" /> : null}
      <Section footer={problem ?? "Shown on fares you share."}>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={nameId} className="flex-1">Name</label>
          <input id={nameId} value={name} maxLength={80} onChange={event => setName(event.target.value)} placeholder="Suburban LT" className="w-44 bg-transparent text-right outline-none placeholder:text-label-3" />
        </div>
        <label htmlFor={fileId} className="flex min-h-tap cursor-pointer items-center px-4 text-tint">{photo ? "Change photo" : "Add photo"}</label>
        <input id={fileId} type="file" accept="image/*" className="sr-only"
          onChange={event => {
            const file = event.target.files?.[0];
            if (file) resizePhoto(file).then(setPhoto, (error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t read that photo."));
          }} />
        {photo ? <Row label="Remove photo" tint onClick={() => setPhoto("")} /> : null}
      </Section>
    </Sheet>
  );
}
