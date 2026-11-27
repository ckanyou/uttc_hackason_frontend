import { createLazyRoute } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { itemsQuery } from "../lib/queries";
import { ItemCard } from "../components/ItemCard";

export const Route = createLazyRoute("/")({ component: HomePage });

function HomePage() {
  const q = useInfiniteQuery(itemsQuery);

  if (q.isPending) return <div className="skel" aria-busy="true" aria-label="読み込み中" />;
  if (q.isError) return <p className="err">商品を読み込めませんでした。時間をおいて再度お試しください。</p>;

  const items = q.data.pages.flatMap((p) => p.items);
  return (
    <>
      <h1>新着の商品</h1>
      {items.length === 0 ? (
        <p className="muted">まだ出品がありません。</p>
      ) : (
        <ul className="grid">
          {items.map((it, i) => (
            <li key={it.id}>
              <ItemCard item={it} priority={i < 4} />
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && (
        <div className="center">
          <button className="btn btn-sub" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>
            {q.isFetchingNextPage ? "読み込み中…" : "もっと見る"}
          </button>
        </div>
      )}
    </>
  );
}
