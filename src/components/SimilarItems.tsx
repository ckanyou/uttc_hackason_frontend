import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useMe } from "../lib/useAuth";
import { t } from "../lib/i18n";
import { ItemCard } from "./ItemCard";

/**
 * 「こちらもおすすめ」。購入の完了画面と商品ページの下に出す。
 * タグ（表記ゆれ込み）・カテゴリ・価格の近さと、MerRec で学んだ「次に見られやすさ」でサーバーが並べる。
 */
export function SimilarItems({ itemId, title }: { itemId: string; title: string }) {
  const { auth, me } = useMe();
  const uid = auth.status === "in" && me.data ? me.data.id : "";
  const q = useQuery({
    queryKey: ["similar", itemId, uid],
    queryFn: ({ signal }) => api.similar(itemId, signal),
    enabled: auth.status !== "loading",
    staleTime: 60_000,
    retry: false,
  });
  const items = q.data ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="similar-h" style={{ margin: "24px 0", textAlign: "left" }}>
      <h2 id="similar-h" style={{ fontSize: 18, margin: "8px 0" }}>
        {title}
      </h2>
      <ul
        style={{
          display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(140px, 40%)", gap: 12,
          overflowX: "auto", listStyle: "none", padding: "0 0 8px", margin: 0, scrollSnapType: "x mandatory",
        }}
      >
        {items.map((it) => (
          <li key={it.id} style={{ scrollSnapAlign: "start", minWidth: 0 }}>
            <ItemCard item={it} />
            <p className="muted" style={{ margin: "4px 0 0", fontSize: 12 }}>
              {it.reason === "tag" ? t("タグが近い") : t("同じカテゴリ")}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
