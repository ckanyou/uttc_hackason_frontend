import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { queryClient } from "./lib/queries";
import { router } from "./router";
import { initAuth } from "./lib/auth";
import { initPerf } from "./lib/perf";
import { installCdnFallback } from "./lib/format";
import { initLang, onLangChange, useLang } from "./lib/i18n";

initAuth();
installCdnFallback();
initPerf(() => router.state.matches.at(-1)?.routeId ?? "");
// 言語を変えたら取り直す（商品名・説明の訳は言語ごとに違う答えになる）
onLangChange(() => void queryClient.invalidateQueries());

/** 言語が変わったら画面を描き直す（URL はそのまま。データは上で取り直す）。 */
function App() {
  const lang = useLang();
  return <RouterProvider key={lang} router={router} />;
}

void initLang().then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  ),
);
