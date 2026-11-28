import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useMe } from "../lib/useAuth";
import { t } from "../lib/i18n";
import { ItemCard } from "./ItemCard";

/**
 * さがす画面の上の段「あなたへのおすすめ」。
 * いいね・問い合わせ・購入をした商品を手がかりに、MerRec で学んだ「次に見る確率」で並べる（サーバーで計算）。
 * 手がかりが無い人には「人気の商品」（いいねの多い順）を出す。
 */
export function Recommendations() {
  const { auth, me } = useMe();
  const uid = auth.status === "in" && me.data ? me.data.id : "";
  const q = useQuery({
    queryKey: ["recommendations", uid],
    queryFn: ({ signal }) => api.recommendations(signal),
    enabled: auth.status !== "loading",
    staleTime: 60_000,
    retry: false,
  });
  const items = q.data?.items ?? [];
  if (items.length === 0) return null;
  const personal = q.data?.basis === "personal";
  return (
    <section aria-labelledby="reco-h" style={{ marginBottom: 16 }}>
      <h2 id="reco-h" style={{ fontSize: 18, margin: "8px 0" }}>
        {personal ? t("あなたへのおすすめ") : t("人気の商品")}
      </h2>
      {personal && <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>{t("いいねや問い合わせをした商品から、次に見たくなりそうな商品を選んでいます")}</p>}
      <ul
        style={{
          display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(140px, 40%)", gap: 12,
          overflowX: "auto", listStyle: "none", padding: "0 0 8px", margin: 0, scrollSnapType: "x mandatory",
        }}
      >
        {items.map((it) => (
          <li key={it.id} style={{ scrollSnapAlign: "start", minWidth: 0 }}>
            <ItemCard item={it} />
            {it.because && (
              <p className="muted" style={{ margin: "4px 0 0", fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {t("「{title}」から", { title: it.because })}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
