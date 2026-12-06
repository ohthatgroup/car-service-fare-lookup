import { createRootRoute, createRoute, createRouter, Navigate, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { lazy } from "react";
import { z } from "zod";
import { useAccount } from "../features/account";
import { SettingsScreen } from "../features/settings";
import { DriveSync, SharedReportScreen, TodayScreen } from "../features/today";
import { OwnerTabBar } from "./OwnerTabBar";
import { QuoteScreen, QuoteSearch } from "../features/quote";
import { fareFromHash, SharedFareScreen } from "../features/share";
import { parseSearch, stringifySearch } from "./searchParams";

const rootRoute = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <OwnerTabBar />
      <DriveSync />
    </>
  ),
});

const TodaySearchSchema = z.object({
  v: z.enum(["day", "week", "rental", "all"]).optional().catch(undefined),
  d: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
});

const todayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/today",
  validateSearch: search => TodaySearchSchema.parse(search),
  component: function TodayRoute() {
    const account = useAccount();
    const search = todayRoute.useSearch();
    const navigate = useNavigate({ from: "/today" });
    if (account.status === "loading") return null;
    if (account.status !== "signedIn") return <Navigate to="/" replace />;
    return <TodayScreen search={search} onSearch={next => void navigate({ search: next, replace: true })} />;
  },
});

const quoteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: search => QuoteSearch.parse(search),
  component: function QuoteRoute() {
    const search = quoteRoute.useSearch();
    const navigate = useNavigate({ from: "/" });
    const hash = useLocation({ select: location => location.hash });
    const sentFare = hash ? fareFromHash(hash) : null;
    if (search.view === "shared" || sentFare) {
      return (
        <SharedFareScreen
          code={search.code}
          fare={sentFare}
          onOwnQuote={({ from, to, round }) =>
            void navigate({ search: { f: from, t: to, trip: round && from && to ? "round" : undefined }, hash: "" })
          }
        />
      );
    }
    return (
      <QuoteScreen
        search={search}
        onSearch={(next, replace) => void navigate({ search: next, replace: replace ?? false })}
      />
    );
  },
});

/** A report someone shared, by its link: anyone with the link reads it, signed in or not. */
const sharedReportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/report/$code",
  component: function SharedReportRoute() {
    const { code } = sharedReportRoute.useParams();
    return <SharedReportScreen code={code} />;
  },
});

/** A page of components in every state, for design review. Left out of production builds. */
function labRoute() {
  const LabScreen = lazy(() => import("../features/lab/LabScreen"));
  return createRoute({ getParentRoute: () => rootRoute, path: "/lab", component: LabScreen });
}

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: function SettingsRoute() {
    const account = useAccount();
    if (account.status === "loading") return null;
    if (account.status !== "signedIn") return <Navigate to="/" replace />;
    return <SettingsScreen />;
  },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren(__DESIGN_LAB__ ? [quoteRoute, todayRoute, settingsRoute, sharedReportRoute, labRoute()] : [quoteRoute, todayRoute, settingsRoute, sharedReportRoute]),
  defaultPreload: "intent",
  parseSearch,
  stringifySearch,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
