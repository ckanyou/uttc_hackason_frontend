import { createRootRoute, createRoute, createRouter, Link, Outlet } from "@tanstack/react-router";
import { categoriesQuery, itemQuery, itemsQuery, queryClient, userQuery } from "./lib/queries";
import { recordNavigation } from "./lib/perf";
import { parseSearch, type SearchParams } from "./lib/search";
import { getMyIdHint } from "./lib/myid";
import { Header } from "./components/Header";
import { t } from "./lib/i18n";

/** マイページのタブ（購入履歴 / 出品履歴 / いいねした商品）。 */
export type MyTab = "selling" | "likes";

const rootRoute = createRootRoute({
  component: () => (
    <>
      <Header />
      <main>
        <Outlet />
      </main>
    </>
  ),
  notFoundComponent: () => (
    <div>
      <h1>{t("ページが見つかりません")}</h1>
      <Link to="/">{t("トップへ戻る")}</Link>
    </div>
  ),
});

// loader は「データの先読みを始めるだけ」で待たない。
// リンクに触れた時点（preload: intent）で呼ばれるので、クリックした頃にはデータが届いている。
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (s: Record<string, unknown>): SearchParams => parseSearch(s),
  // 注意: 子ルートの search には、親（ルート）の検証されていない値も混ざって渡ってくる。
  // そのまま使うと ?category=../../x のような値が API に届くので、使う側でもう一度 parseSearch を通す
  loaderDeps: ({ search }) => parseSearch(search),
  // 絞り込みのリンクに触れた時点で、その条件の一覧も先読みされる
  loader: ({ deps }) => {
    if (deps.view !== "mine") void queryClient.prefetchInfiniteQuery(itemsQuery(deps, getMyIdHint()));
    void queryClient.prefetchQuery(categoriesQuery);
  },
}).lazy(() => import("./pages/HomePage").then((m) => m.Route));

// 検索専用の画面（ヘッダーの「さがす」）。条件は「/」と同じ形で URL に持つ
const searchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/search",
  validateSearch: (s: Record<string, unknown>): SearchParams => parseSearch(s),
  loaderDeps: ({ search }) => parseSearch(search),
  loader: ({ deps }) => {
    void queryClient.prefetchInfiniteQuery(itemsQuery(deps, getMyIdHint()));
    void queryClient.prefetchQuery(categoriesQuery);
  },
}).lazy(() => import("./pages/SearchPage").then((m) => m.Route));

// 開催中のオークションの一覧（ヘッダーの「オークション」）
const auctionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/auctions",
}).lazy(() => import("./pages/AuctionsPage").then((m) => m.Route));

const itemRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/items/$id",
  loader: ({ params }) => {
    void queryClient.prefetchQuery(itemQuery(params.id));
  },
}).lazy(() => import("./pages/ItemPage").then((m) => m.Route));

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  // ログイン後の戻り先（検証は safeNext で行う）と、マイページで開いているタブ
  validateSearch: (s: Record<string, unknown>): { next?: string; tab?: MyTab } => ({
    next: typeof s.next === "string" ? s.next : undefined,
    tab: s.tab === "selling" || s.tab === "likes" ? s.tab : undefined, // 既定は購入履歴
  }),
}).lazy(() => import("./pages/LoginPage").then((m) => m.Route));

const sellRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sell",
  // sale=auction なら、売り方を「オークション」にして開く（オークション一覧の「オークションで出品する」から）
  validateSearch: (s: Record<string, unknown>): { sale?: "auction" } => (s.sale === "auction" ? { sale: "auction" } : {}),
  loader: () => {
    void queryClient.prefetchQuery(categoriesQuery);
  },
}).lazy(() => import("./pages/SellPage").then((m) => m.Route));

const messagesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/messages",
}).lazy(() => import("./pages/MessagesPage").then((m) => m.Route));

const chatRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/messages/$id",
}).lazy(() => import("./pages/ChatPage").then((m) => m.Route));

const purchaseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/items/$id/purchase",
  loader: ({ params }) => {
    void queryClient.prefetchQuery(itemQuery(params.id));
  },
}).lazy(() => import("./pages/PurchasePage").then((m) => m.Route));

const transactionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/transactions/$id",
}).lazy(() => import("./pages/TransactionPage").then((m) => m.Route));

const editRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/items/$id/edit",
  loader: ({ params }) => {
    void queryClient.prefetchQuery(itemQuery(params.id));
    void queryClient.prefetchQuery(categoriesQuery);
  },
}).lazy(() => import("./pages/EditPage").then((m) => m.Route));

const userRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/users/$id",
  loader: ({ params }) => {
    void queryClient.prefetchQuery(userQuery(params.id));
  },
}).lazy(() => import("./pages/UserPage").then((m) => m.Route));

const notificationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/notifications",
}).lazy(() => import("./pages/NotificationsPage").then((m) => m.Route));

// フォロー中・ブロック中（マイページから開く別々のページ）
const followingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/me/following",
}).lazy(() => import("./pages/FollowingPage").then((m) => m.Route));

const blocksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/me/blocks",
}).lazy(() => import("./pages/BlocksPage").then((m) => m.Route));

const perfRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/perf",
}).lazy(() => import("./pages/PerfPage").then((m) => m.Route));

const routeTree = rootRoute.addChildren([homeRoute, searchRoute, auctionsRoute, itemRoute, loginRoute, sellRoute, messagesRoute, chatRoute, transactionRoute, editRoute, purchaseRoute, userRoute, notificationsRoute, followingRoute, blocksRoute, perfRoute]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent", // ホバー/タッチ開始で JS とデータを先読み
  defaultPreloadDelay: 30,
  defaultPreloadStaleTime: 0, // データの鮮度は TanStack Query に任せる
  scrollRestoration: true,
  // 既定ではスクロール位置の記録キーが「遷移ごとの乱数」で、往復するたびに記録が1件ずつ増え続ける
  // （e2e/roundtrip.mjs で検出）。パスをキーにして、記録数を訪れたページの種類数で頭打ちにする。
  // 代償: 同じページを履歴に2回積んだ場合、スクロール位置は最後のものを共有する。
  getScrollRestorationKey: (location) => location.pathname,
});

// 画面遷移の時間を計測（クリック〜描画完了）
let navStart = 0;
router.subscribe("onBeforeNavigate", () => {
  navStart = performance.now();
});
router.subscribe("onRendered", () => {
  // 送るのは実際の URL ではなくルートの形（/items/$id）。商品 ID などは送らない
  if (navStart) recordNavigation(router.state.matches.at(-1)?.routeId ?? "", performance.now() - navStart);
  navStart = 0;
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
