import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { lensMap } from "./lens";

type Props = {
  children: ReactNode;
  className?: string;
  /** Corner radius of the glass, in CSS pixels. */
  radius: number;
  /** How far in from the rim the glass bends, and how far it shifts content. */
  bezel?: number;
  strength?: number;
};

const SOLID_QUERY = "(prefers-reduced-transparency: reduce), (prefers-contrast: more)";

/**
 * Glass that bends its own content near the rim (Aave's approach: an SVG displacement filter driven by a
 * generated map). It never samples the page behind it, so the blur still comes from the .glass classes.
 * The map is made again only when the size changes, and each size gets a new filter id because Safari
 * caches filter output by id. Turns off where the phone asks for less transparency or more contrast.
 */
export function LiquidLens({ children, className, radius, bezel = 10, strength = 12 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const solid = useSolidGlass();

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry?.borderBoxSize[0];
      if (!box) return;
      const width = Math.round(box.inlineSize);
      const height = Math.round(box.blockSize);
      setSize(current => (current?.width === width && current.height === height ? current : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const map = useMemo(() => (size && !solid ? mapImage(size.width, size.height, radius, bezel) : null), [size, solid, radius, bezel]);
  const filterId = size ? `lens-${baseId}-${size.width}x${size.height}` : "";

  return (
    <div ref={ref} className={className} style={map ? { filter: `url(#${filterId})` } : undefined}>
      {map && size ? (
        <svg aria-hidden="true" width="0" height="0" className="absolute">
          <filter id={filterId} x="0" y="0" width={size.width} height={size.height} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage href={map} x="0" y="0" width={size.width} height={size.height} preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={strength} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      ) : null}
      {children}
    </div>
  );
}

/** The map is drawn at the screen's pixel density, so the bent rim stays smooth on a Retina screen. */
function mapImage(width: number, height: number, radius: number, bezel: number): string | null {
  if (width < 2 || height < 2) return null;
  const scale = Math.min(3, Math.max(1, Math.round(window.devicePixelRatio || 1)));
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.putImageData(new ImageData(lensMap(width * scale, height * scale, radius * scale, bezel * scale), width * scale, height * scale), 0, 0);
  return canvas.toDataURL("image/png");
}

/** True where the phone asks for less transparency or more contrast, so glass should be drawn solid. */
export function useSolidGlass(): boolean {
  return useMediaQuery(SOLID_QUERY);
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}
