import { Link, useLocation } from "@tanstack/react-router";
import { useEffect } from "react";
import { CalendarIcon, GearIcon, TagIcon } from "../ui";
import { useAccount } from "../features/account";

const TABS = [
  { to: "/", label: "Quote", Icon: TagIcon },
  { to: "/today", label: "Today", Icon: CalendarIcon },
  { to: "/settings", label: "Settings", Icon: GearIcon },
] as const;

/**
 * The owner's tab bar: a floating glass capsule at the bottom, as in iOS 26. Everyone else has one
 * screen and no tab bar. Its height is published as --tab-bar so bottom bars sit above it.
 */
export function OwnerTabBar() {
  const account = useAccount();
  const path = useLocation({ select: location => location.pathname });
  const shown = account.status === "signedIn" && account.owner && (path === "/" || path === "/today" || path === "/settings");
  useEffect(() => {
    document.documentElement.style.setProperty("--tab-bar", shown ? "4.5rem" : "0px");
  }, [shown]);
  if (!shown) return null;
  return (
    <nav aria-label="Sections" className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
      <div className="glass pointer-events-auto mx-auto grid max-w-sm grid-cols-3 rounded-full p-1">
        {TABS.map(({ to, label, Icon }) => {
          const active = path === to;
          return (
            <Link key={to} to={to} aria-current={active ? "page" : undefined}
              className={"flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-medium " + (active ? "bg-fill text-tint" : "text-label-2")}>
              <Icon className="size-6" />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
