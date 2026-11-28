import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { queryClient } from "./lib/queries";
import { router } from "./router";
import { initAuth } from "./lib/auth";
import { initPerf } from "./lib/perf";
import { installCdnFallback } from "./lib/format";

initAuth();
installCdnFallback();
initPerf(() => router.state.matches.at(-1)?.routeId ?? "");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
