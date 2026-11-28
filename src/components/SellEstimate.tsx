import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type MLEstimate } from "../lib/api";
import { formatPrice } from "../lib/format";
import { t } from "../lib/i18n";

/** 入力が止まってから ms 待った値（打つたびに問い合わせない）。 */
function useSettled<T>(v: T, ms = 400): T {
  const [s, setS] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setS(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return s;
}

export function estimateQuery(q: { categoryId: string; condition: string; price: number; shippingPayer: string }) {
  return {
    queryKey: ["mlEstimate", q.categoryId, q.condition, q.price, q.shippingPayer],
    queryFn: ({ signal }: { signal: AbortSignal }) => api.mlEstimate(q, signal),
    staleTime: 60 * 60_000,
    enabled: !!q.categoryId && q.price >= 300 && q.price <= 9_999_999,
    retry: false,
  };
}

/** 平均の何倍か（確率そのものは数%で分かりにくいので、カテゴリの平均と比べて見せる）。 */
const times = (p: number, prior: number) => t("平均の{x}倍", { x: (p / prior).toFixed(1) });

/**
 * 出品画面の「売れやすさ」（教師あり）と「価格の確認」（教師なし）。
 * どちらもメルカリ米国の取引データ（MerRec）で学習した独自モデルで、価格を変えると予測がどう変わるかも見せる。
 */
export function SellEstimate(props: { categoryId: string; condition: string; price: number; shippingPayer: string; onPrice: (p: number) => void }) {
  const q = useSettled({ categoryId: props.categoryId, condition: props.condition, price: props.price, shippingPayer: props.shippingPayer });
  const est = useQuery(estimateQuery(q));
  const d = est.data;
  if (!d?.available || d.probability === undefined || !d.prior) return null;
  const prior = d.prior;
  const curve = d.curve ?? [];
  const max = Math.max(...curve.map((c) => c.probability), 0.01);
  // 1割下げたときの予測（下げる価値があるかの目安）
  const cheaper = curve.find((c) => c.price < q.price && c.price >= q.price * 0.85);
  const pc = d.priceCheck;
  return (
    <section className="tx-terms" aria-label={t("売れやすさの予測")} style={{ display: "block", marginTop: 8 }}>
      <strong>
        {t("売れやすさ（独自モデル）")}: {times(d.probability, prior)}
      </strong>
      {cheaper && cheaper.probability > d.probability && (
        <span className="muted">
          {" "}
          {t("{price} にすると {p}", { price: formatPrice(cheaper.price), p: times(cheaper.probability, prior) })}
        </span>
      )}
      <div role="img" aria-label={t("価格ごとの売れやすさ")} style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 64, margin: "8px 0 4px" }}>
        {curve.map((c) => (
          <button
            key={c.price}
            type="button"
            title={`${formatPrice(c.price)}: ${times(c.probability, prior)}`}
            aria-label={`${formatPrice(c.price)}: ${times(c.probability, prior)}`}
            onClick={() => props.onPrice(c.price)}
            style={{
              flex: 1, minWidth: 0, border: 0, borderRadius: 4, cursor: "pointer", padding: 0,
              height: `${Math.max(8, (c.probability / max) * 100)}%`,
              background: c.price === q.price ? "var(--c-main)" : "var(--c-line)",
            }}
          />
        ))}
      </div>
      <div className="muted" style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
        <span>{curve[0] && formatPrice(curve[0].price)}</span>
        <span>{t("棒を押すとその価格にします")}</span>
        <span>{curve.at(-1) && formatPrice(curve.at(-1)!.price)}</span>
      </div>
      {pc && <PriceCheckNote pc={pc} />}
      <p className="muted" style={{ margin: "6px 0 0", fontSize: 12 }}>
        {t("メルカリ米国の取引データ（MerRec）で学習したモデルです（AUC {auc}）。平均＝このカテゴリの商品の平均。", { auc: (d.auc ?? 0).toFixed(2) })}
      </p>
    </section>
  );
}

function PriceCheckNote({ pc }: { pc: NonNullable<MLEstimate["priceCheck"]> }) {
  const range = t("{low}〜{high}", { low: formatPrice(pc.typicalJPY[0]), high: formatPrice(pc.typicalJPY[1]) });
  if (pc.anomaly) {
    return (
      <p className="err-inline" role="alert" style={{ margin: "6px 0 0" }}>
        {pc.direction === "low"
          ? t("この価格はこのカテゴリでよくある範囲（{range}）よりかなり安いです。入力ミスや、詐欺と誤解されることがあります。", { range })
          : t("この価格はこのカテゴリでよくある範囲（{range}）よりかなり高いです。", { range })}
      </p>
    );
  }
  return (
    <p className="muted" style={{ margin: "6px 0 0" }}>
      {t("このカテゴリでよくある価格: {range}", { range })}
      {pc.tiers > 1 && ` ${t("（{n} つの価格帯のうち {i} 番目）", { n: pc.tiers, i: pc.tier + 1 })}`}
    </p>
  );
}

/** 商品ページで、相場からとても安い価格に注意を出す（買う人向け。教師なしの外れ検知）。 */
export function CheapWarning(props: { categoryId: string; condition: string; price: number; shippingPayer: string }) {
  const est = useQuery(estimateQuery(props));
  const pc = est.data?.priceCheck;
  if (!pc?.anomaly || pc.direction !== "low") return null;
  return (
    <p className="err-inline" role="note" style={{ margin: "8px 0" }}>
      {t("このカテゴリの相場よりかなり安い価格です。写真と説明をよく確かめてから購入しましょう。")}
    </p>
  );
}
