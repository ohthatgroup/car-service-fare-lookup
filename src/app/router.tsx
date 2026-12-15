import { createRootRoute, createRoute, createRouter, Navigate, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { z } from "zod";
import { useAccount } from "../features/account";
// The driver's own screens load only when opened, so someone checking a price downloads just the price list.
const TodayScreen = lazy(() => import("../features/today").then(module => ({ default: module.TodayScreen })));
const SharedReportScreen = lazy(() => import("../features/today").then(module => ({ default: module.SharedReportScreen })));
const DriveSync = lazy(() => import("../features/today").then(module => ({ default: module.DriveSync })));
const DeliveriesScreen = lazy(() => import("../features/deliveries/DeliveriesScreen"));
const RunLinkScreen = lazy(() => import("../features/deliveries/RunLinkScreen"));
const SettingsScreen = lazy(() => import("../features/settings").then(module => ({ default: module.SettingsScreen })));
import { OwnerTabBar } from "./OwnerTabBar";
import { QuoteScreen, QuoteSearch } from "../features/quote";
import { fareFromHash, SharedFareScreen } from "../features/share";
import { parseSearch, stringifySearch } from "./searchParams";

/** Drive sync runs for a signed-in driver only, so its code loads only then. */
function SignedInSync() {
  const account = useAccount();
  return account.status === "signedIn" ? <Suspense fallback={null}><DriveSync /></Suspense> : null;
}

const rootRoute = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <OwnerTabBar />
      <SignedInSync />
    </>
  ),
});

const TodaySearchSchema = z.object({
  v: z.enum(["day", "week", "rental", "all"]).optional().catch(undefined),
  d: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
});

const todayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard",
  validateSearch: search => TodaySearchSchema.parse(search),
  component: function TodayRoute() {
    const account = useAccount();
    const search = todayRoute.useSearch();
    const navigate = useNavigate({ from: "/dashboard" });
    if (account.status === "loading") return null;
    if (account.status !== "signedIn") return <Navigate to="/" replace />;
    return <Suspense fallback={null}><TodayScreen search={search} onSearch={next => void navigate({ search: next, replace: true })} /></Suspense>;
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
    return <Suspense fallback={null}><SharedReportScreen code={code} /></Suspense>;
  },
});

/** A delivery run someone shared: anyone with the link sees it as it stands, signed in or not. */
const runLinkRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/run/$code",
  component: function RunLinkRoute() {
    const { code } = runLinkRoute.useParams();
    return <Suspense fallback={null}><RunLinkScreen code={code.toLowerCase()} /></Suspense>;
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
    return <Suspense fallback={null}><SettingsScreen /></Suspense>;
  },
});

/** Today became Dashboard and Deliveries became Routes: old addresses and home-screen links still land. */
const oldTodayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/today",
  validateSearch: search => TodaySearchSchema.parse(search),
  component: function OldTodayRoute() {
    const search = oldTodayRoute.useSearch();
    return <Navigate to="/dashboard" search={search} replace />;
  },
});
const oldDeliveriesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/deliveries",
  component: () => <Navigate to="/routes" search={{ run: "open" }} replace />,
});

const RoutesSearchSchema = z.object({ run: z.literal("open").optional().catch(undefined) });

const deliveriesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/routes",
  validateSearch: search => RoutesSearchSchema.parse(search),
  component: function DeliveriesRoute() {
    const account = useAccount();
    const search = deliveriesRoute.useSearch();
    const navigate = useNavigate({ from: "/routes" });
    if (account.status === "loading") return null;
    if (account.status !== "signedIn" || !account.owner) return <Navigate to="/" replace />;
    return <Suspense fallback={null}><DeliveriesScreen runOpen={search.run === "open"} onRunOpen={open => void navigate({ search: open ? { run: "open" } : {}, replace: !open })} /></Suspense>;
  },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren(__DESIGN_LAB__ ? [quoteRoute, todayRoute, deliveriesRoute, settingsRoute, sharedReportRoute, runLinkRoute, oldTodayRoute, oldDeliveriesRoute, labRoute()] : [quoteRoute, todayRoute, deliveriesRoute, settingsRoute, sharedReportRoute, runLinkRoute, oldTodayRoute, oldDeliveriesRoute]),
  defaultPreload: "intent",
  parseSearch,
  stringifySearch,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
