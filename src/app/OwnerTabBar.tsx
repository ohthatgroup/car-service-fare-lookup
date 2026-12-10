import { Link, useLocation } from "@tanstack/react-router";
import { useEffect } from "react";
import { BoxIcon, CalendarIcon, GearIcon, Glass, GlassSelection, TagIcon } from "../ui";
import { useAccount } from "../features/account";

const TABS = [
  { to: "/", label: "Quote", Icon: TagIcon },
  { to: "/today", label: "Today", Icon: CalendarIcon },
  { to: "/settings", label: "Settings", Icon: GearIcon },
] as const;
const DELIVERIES_TAB = { to: "/deliveries", label: "Deliveries", Icon: BoxIcon } as const;

/**
 * A signed-in driver's tab bar: a floating glass capsule at the bottom, as in iOS 26. Someone signed out
 * has one screen and no tab bar. Its height is published as --tab-bar so bottom bars sit above it.
 */
export function OwnerTabBar() {
  const account = useAccount();
  const path = useLocation({ select: location => location.pathname });
  const isOwner = account.status === "signedIn" && account.owner;
  const tabs = isOwner ? [TABS[0], TABS[1], DELIVERIES_TAB, TABS[2]] : TABS;
  // Deliveries takes the whole screen, so the bar steps aside there.
  const shown = account.status === "signedIn" && path !== "/deliveries" && tabs.some(tab => tab.to === path);
  useEffect(() => {
    document.documentElement.style.setProperty("--tab-bar", shown ? "4.5rem" : "0px");
  }, [shown]);
  if (!shown) return null;
  return (
    <nav aria-label="Sections" className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
      {/* Liquid Glass: the capsule is glass, and a lens of glass travels to the chosen tab (and follows a finger dragged along the bar). */}
      <div data-glass-host="" role="tablist" className={"glass pointer-events-auto mx-auto grid max-w-sm rounded-full p-1 " + (isOwner ? "grid-cols-4" : "grid-cols-3")}>
        <Glass still />
        <GlassSelection value={path} />
        {tabs.map(({ to, label, Icon }) => {
          const active = path === to;
          return (
            <Link key={to} to={to} role="tab" aria-selected={active} aria-current={active ? "page" : undefined}
              className={"relative flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-medium " + (active ? "text-tint" : "text-label-2")}>
              {active ? <span aria-hidden="true" data-glass-highlight="" className="absolute inset-0 rounded-full bg-fill [[data-glass-moving]_&]:opacity-0" /> : null}
              <Icon className="relative z-20 size-6" />
              <span className="relative z-20">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
