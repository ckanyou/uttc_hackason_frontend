import { memo } from "react";
import { Link } from "@tanstack/react-router";
import type { ItemSummary } from "../lib/api";
import { formatPrice, remainingLabel, safeImageUrl } from "../lib/format";
import { t } from "../lib/i18n";

interface Props {
  item: ItemSummary;
  /** 最初に見える数枚だけ優先して読み込む（LCP 対策）。それ以外は遅延読み込み。 */
  priority?: boolean;
}

export const ItemCard = memo(function ItemCard({ item, priority = false }: Props) {
  const src = safeImageUrl(item.thumbnail);
  const sold = item.status !== "on_sale";
  return (
    <Link to="/items/$id" params={{ id: item.id }} className="card">
      <div className="thumb">
        {src && (
          <img
            src={src}
            alt=""
            width={400}
            height={400}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            decoding="async"
          />
        )}
        {sold && <span className="sold">SOLD</span>}
      </div>
      <div className="card-body">
        <p className="card-title">{item.title}</p>
        <span className="price">{formatPrice(item.price)}</span>
        {item.auction && <AuctionTag endsAt={item.endsAt} bids={item.bidCount ?? 0} />}
      </div>
    </Link>
  );
});

/** 一覧のオークションの印：「入札 3件・残り 2時間」。終了後は「終了」 */
function AuctionTag({ endsAt, bids }: { endsAt?: string; bids: number }) {
  return (
    <span className="muted auction-tag" style={{ display: "block", fontSize: 12 }}>
      {t("オークション")}・{t("入札 {n}件", { n: bids })}・{remainingLabel(endsAt)}
    </span>
  );
}
