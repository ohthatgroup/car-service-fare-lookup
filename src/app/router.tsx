import { createRootRoute, createRoute, createRouter, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { lazy } from "react";
import { QuoteScreen, QuoteSearch } from "../features/quote";
import { fareFromHash, SharedFareScreen } from "../features/share";
import { parseSearch, stringifySearch } from "./searchParams";

const rootRoute = createRootRoute({ component: () => <Outlet /> });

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

/** A page of components in every state, for design review. Left out of production builds. */
function labRoute() {
  const LabScreen = lazy(() => import("../features/lab/LabScreen"));
  return createRoute({ getParentRoute: () => rootRoute, path: "/lab", component: LabScreen });
}

export const router = createRouter({
  routeTree: rootRoute.addChildren(__DESIGN_LAB__ ? [quoteRoute, labRoute()] : [quoteRoute]),
  defaultPreload: "intent",
  parseSearch,
  stringifySearch,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
