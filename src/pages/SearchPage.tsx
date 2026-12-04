import { createLazyRoute, getRouteApi } from "@tanstack/react-router";
import { parseSearch } from "../lib/search";
import { SearchView } from "./HomePage";

// 検索専用の画面（ヘッダーの「さがす」）。一覧の作りはホームと同じ部品で、条件の欄と人気のタグを出す
export const Route = createLazyRoute("/search")({ component: SearchPage });
const routeApi = getRouteApi("/search");

function SearchPage() {
  const search = routeApi.useSearch({ select: parseSearch }); // router.tsx の注意を参照
  return <SearchView search={search} mode="search" />;
}
