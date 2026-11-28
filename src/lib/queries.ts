import { QueryClient, infiniteQueryOptions, queryOptions, type InfiniteData } from "@tanstack/react-query";
import { toApiQuery, type SearchParams } from "./search";
import { api, ApiError, type ItemsPage, type ItemSummary, type Item } from "./api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000, // 30秒以内に戻った画面は通信せず即表示
      gcTime: 5 * 60_000, // 5分使われなかったデータは捨てる（行き来しても溜まらない）
      // 404・403 などはやり直しても同じなので、すぐに結果を出す。通信の失敗や 5xx だけ1回やり直す
      retry: (count, err) => count < 1 && !(err instanceof ApiError && err.status < 500),
      refetchOnWindowFocus: false,
    },
  },
});

export const categoriesQuery = queryOptions({
  queryKey: ["categories"],
  queryFn: ({ signal }) => api.categories(signal).then((r) => r.categories),
  staleTime: 60 * 60_000,
});

/** 検索条件ごとの一覧。条件なし（トップ）もこれ。 */
export const itemsQuery = (p: SearchParams = {}, exclude?: string) =>
  infiniteQueryOptions({
    queryKey: ["items", toApiQuery(p, undefined, exclude)],
    queryFn: ({ pageParam, signal }) => api.items(toApiQuery(p, pageParam, exclude), signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: ItemsPage) => last.nextCursor,
    // 戻ってきたときに読み込むのは最大3ページ分だけにする（DOM とメモリを増やしすぎない）
    maxPages: 3,
  });

/** 一覧で見えていた情報（タイトル・価格・サムネイル）を探す。詳細画面の初期表示に使う。 */
export function summaryFromList(id: string): ItemSummary | undefined {
  // トップでも検索結果でも、いまキャッシュにある一覧のどれかに載っていれば使う
  for (const [, data] of queryClient.getQueriesData<InfiniteData<ItemsPage>>({ queryKey: ["items"] })) {
    for (const page of data?.pages ?? []) {
      const hit = page.items.find((i) => i.id === id);
      if (hit) return hit;
    }
  }
  return undefined;
}

export const itemQuery = (id: string) =>
  queryOptions({
    queryKey: ["item", id],
    queryFn: ({ signal }) => api.item(id, signal),
  });

/** 一覧から来た場合は、詳細の取得完了を待たずに分かっている部分（タイトル・価格・画像）を先に描く。 */
export function itemPlaceholder(id: string): Item | undefined {
  const s = summaryFromList(id);
  if (!s) return undefined;
  return {
    id: s.id, title: s.title, price: s.price, status: s.status, likeCount: s.likeCount,
    images: s.thumbnail ? [s.thumbnail] : [], createdAt: s.createdAt, updatedAt: s.createdAt,
    sellerId: "", categoryId: "", description: "", condition: "",
  };
}

/** ログイン中のユーザーの登録情報。uid ごとに別のキーにして、ログインし直したら取り直す。 */
export const meQuery = (uid: string) =>
  queryOptions({
    queryKey: ["me", uid],
    queryFn: ({ signal }) => api.me(signal),
    staleTime: 10 * 60_000,
  });

export const conversationsQuery = (uid: string) =>
  queryOptions({
    queryKey: ["conversations", uid],
    queryFn: ({ signal }) => api.conversations(signal),
    staleTime: 0, // 開くたびに確認する（変わっていなければ 304 で本文は来ない）
  });

export const userQuery = (id: string) =>
  queryOptions({
    queryKey: ["user", id],
    queryFn: ({ signal }) => api.user(id, signal),
    staleTime: 60_000,
    // 商品ページを開くたびに出品者を引くので、失敗した（いない・落ちている）ときに毎回取り直さない。
    // 取り直し続けると、200往復テストで JS ヒープが増え続けた（失敗の記録が積み上がる）
    retryOnMount: false,
  });

export const userItemsQuery = (id: string) =>
  queryOptions({
    queryKey: ["userItems", id],
    queryFn: ({ signal }) => api.userItems(id, signal),
  });

export const userReviewsQuery = (id: string) =>
  queryOptions({
    queryKey: ["userReviews", id],
    queryFn: ({ signal }) => api.userReviews(id, signal),
  });

export const transactionQuery = (id: string) =>
  queryOptions({
    queryKey: ["transaction", id],
    queryFn: ({ signal }) => api.transaction(id, signal),
    staleTime: 0,
  });

export const transactionsQuery = (uid: string, role: "buying" | "selling") =>
  queryOptions({
    queryKey: ["transactions", uid, role],
    queryFn: ({ signal }) => api.transactions(role, signal),
    staleTime: 0,
  });

export const myItemsQuery = (uid: string) =>
  queryOptions({
    queryKey: ["myItems", uid],
    queryFn: ({ signal }) => api.myItems(signal),
    staleTime: 0,
  });

/** ヘッダーの数。開いている間30秒ごとに確認（別タブでは止まる。変化がなければ 304） */
export const badgesQuery = (uid: string) =>
  queryOptions({
    queryKey: ["badges", uid],
    queryFn: ({ signal }) => api.badges(signal),
    staleTime: 10_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

/** いいねの状態は本人ごと。いいね数は押した直後に返る値で上書きする。 */
export const likeQuery = (uid: string, id: string) =>
  queryOptions({
    queryKey: ["like", uid, id],
    queryFn: ({ signal }) => api.likeState(id, signal),
    staleTime: 60_000,
  });

export const likedItemsQuery = (uid: string) =>
  queryOptions({
    queryKey: ["likedItems", uid],
    queryFn: ({ signal }) => api.likedItems(signal),
    staleTime: 0,
  });

export const commentsQuery = (id: string) =>
  queryOptions({
    queryKey: ["comments", id],
    queryFn: ({ signal }) => api.comments(id, signal),
    staleTime: 10_000,
  });

export const notificationsQuery = (uid: string) =>
  queryOptions({
    queryKey: ["notifications", uid],
    queryFn: ({ signal }) => api.notifications(signal),
    staleTime: 0,
  });
