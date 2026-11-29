import { useEffect, useState } from "react";
import { LiquidLens, useSolidGlass } from "./LiquidLens";

const TRACK_W = 51;
const TRACK_H = 31;
const KNOB = 27;
const PAD = 2;
// While touched, the knob grows into a glass lozenge a little taller than the track, as on iOS 26,
// so the track's edges sit under the lens's rim and bend.
const GLASS_W = 45;
const GLASS_H = 35;

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The finger is on the row; the knob turns to glass. */
  pressed: boolean;
  /** Draw the glass knob without a touch (for the design lab). */
  forceGlass?: boolean;
  /** Bend the track at the knob's rim. Off draws the same glass without the bend (for comparison). */
  bend?: boolean;
  label?: string;
};

/**
 * An iOS switch whose knob turns to bending glass while touched and while it slides (Aave's method:
 * the knob holds its own copy of the track and bends it near the rim). A real checkbox sits on top,
 * transparent, so taps, keyboard and screen readers work as with any switch.
 */
export function GlassSwitch({ checked, onChange, pressed, forceGlass, bend = true, label }: Props) {
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!moving) return;
    const timer = setTimeout(() => setMoving(false), 360);
    return () => clearTimeout(timer);
  }, [moving]);

  const solid = useSolidGlass();
  const glass = !solid && (forceGlass || pressed || moving);
  const width = glass ? GLASS_W : KNOB;
  const height = glass ? GLASS_H : KNOB;
  const left = checked ? TRACK_W - PAD - width + (glass ? 4 : 0) : PAD - (glass ? 4 : 0);
  const top = (TRACK_H - height) / 2;
  const track = checked ? "bg-green" : "bg-fill";

  return (
    <span className="relative inline-block shrink-0" style={{ width: TRACK_W, height: TRACK_H }}>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        onChange={event => {
          setMoving(true);
          onChange(event.target.checked);
        }}
        className="peer absolute inset-0 z-10 m-0 cursor-pointer appearance-none rounded-full opacity-0"
      />
      <span aria-hidden="true" className={"absolute inset-0 rounded-full transition-colors duration-200 motion-reduce:transition-none peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-tint " + track} />
      <span
        aria-hidden="true"
        className={"absolute rounded-full transition-[left,width,height,top] duration-300 motion-reduce:transition-none ease-[cubic-bezier(0.32,0.72,0,1)] " + (glass ? "glass-knob" : "bg-white shadow-[0_3px_8px_rgb(0_0_0/0.15),0_1px_1px_rgb(0_0_0/0.16)]")}
        style={{ left, top, width, height }}
      >
        {glass ? (
          // The round clip sits outside the bent layer, so the bend never drags the clipped edge with it.
          <span className="absolute inset-0 overflow-hidden rounded-full">
            {bend ? (
              <LiquidLens radius={height / 2} bezel={10} strength={16} className="absolute inset-0 bg-surface">
                <TrackCopy className={track} left={-left} top={-top} />
              </LiquidLens>
            ) : (
              <span className="absolute inset-0 bg-surface">
                <TrackCopy className={track} left={-left} top={-top} />
              </span>
            )}
          </span>
        ) : null}
      </span>
    </span>
  );
}

function TrackCopy({ className, left, top }: { className: string; left: number; top: number }) {
  return <span className={"absolute rounded-full " + className} style={{ left, top, width: TRACK_W, height: TRACK_H }} />;
}
