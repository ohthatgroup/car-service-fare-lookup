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
export const ChevronLeft = ({ className }: IconProps) => (
  <svg viewBox="0 0 8 14" strokeWidth={2} className={className} {...base}><path d="M7 1L1 7l6 6" /></svg>
);
export const Plus = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={2} className={className} {...base}><path d="M12 5v14M5 12h14" /></svg>
);
export const TagIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9z" /><circle cx="7.5" cy="7.5" r="1.5" /></svg>
);
/** A page of lines: a report. */
export const ReportIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></svg>
);
/** A package: deliveries. */
export const BoxIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9M8 5.3l8 4.5" /></svg>
);
/** A road between two places: routes. */
export const RouteIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><circle cx="6" cy="19" r="2.2" /><circle cx="18" cy="5" r="2.2" /><path d="M8.2 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.8" /></svg>
);
export const CalendarIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M8 3v4M16 3v4M3.5 10h17" /></svg>
);
export const GearIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
);
export const Ellipsis = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" /></svg>
);
export const ChevronDown = ({ className }: IconProps) => (
  <svg viewBox="0 0 14 8" strokeWidth={2} className={className} {...base}><path d="M1 1l6 6 6-6" /></svg>
);
export const Checkmark = ({ className }: IconProps) => (
  <svg viewBox="0 0 16 13" strokeWidth={2.2} className={className} {...base}><path d="M1.5 7l4.5 4.5L14.5 1.5" /></svg>
);
export const LocationArrow = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true"><path d="M20.5 3.5 3.8 10.6c-.8.3-.7 1.5.1 1.7l6.6 1.2 1.2 6.6c.2.8 1.4.9 1.7.1z" fill="currentColor" /></svg>
);
export const PhoneIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z" /></svg>
);
/** A folded map: see the route on a map. */
export const MapIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.8} className={className} {...base}><path d="M9 4.5 3.5 6.5v13l5.5-2 6 2 5.5-2v-13l-5.5 2z" /><path d="M9 4.5v13M15 6.5v13" /></svg>
);
/** A phone, a tablet and a computer: the devices alerts go to. */
export const PhoneDevice = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.5} className={className} {...base}><rect x="7" y="2.5" width="10" height="19" rx="2.6" /><path d="M11 5h2" /></svg>
);
export const TabletDevice = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.5} className={className} {...base}><rect x="4" y="2.5" width="16" height="19" rx="2.4" /><path d="M10.5 18.5h3" /></svg>
);
export const ComputerDevice = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" strokeWidth={1.5} className={className} {...base}><rect x="4" y="4.5" width="16" height="11.5" rx="1.8" /><path d="M2.5 19.5h19" /></svg>
);
