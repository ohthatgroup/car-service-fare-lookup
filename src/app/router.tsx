import { createRootRoute, createRoute, createRouter, Outlet, useNavigate } from "@tanstack/react-router";
import { QuoteScreen, QuoteSearch } from "../features/quote";
import { parseSearch, stringifySearch } from "./searchParams";

const rootRoute = createRootRoute({ component: () => <Outlet /> });

const quoteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: search => QuoteSearch.parse(search),
  component: function QuoteRoute() {
    const search = quoteRoute.useSearch();
    const navigate = useNavigate({ from: "/" });
    return (
      <QuoteScreen
        search={search}
        onSearch={(next, replace) => void navigate({ search: next, replace: replace ?? false })}
      />
    );
  },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([quoteRoute]),
  defaultPreload: "intent",
  parseSearch,
  stringifySearch,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
