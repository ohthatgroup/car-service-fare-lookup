type IconProps = { className?: string };
const base = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const ChevronRight = ({ className }: IconProps) => (
  <svg viewBox="0 0 8 14" strokeWidth={2} className={className} {...base}><path d="M1 1l6 6-6 6" /></svg>
);
export const SwapVertical = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4" /></svg>
);
export const Info = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></svg>
);
export const Search = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={2} className={className} {...base}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
);
export const Clock = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
);
export const ShareIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><path d="M12 15V3M8 7l4-4 4 4M7 10H5.5A1.5 1.5 0 0 0 4 11.5v8A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H17" /></svg>
);
export const Close = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={2} className={className} {...base}><path d="M7 7l10 10M17 7L7 17" /></svg>
);
