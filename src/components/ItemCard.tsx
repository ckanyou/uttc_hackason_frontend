import { memo } from "react";
import { Link } from "@tanstack/react-router";
import type { ItemSummary } from "../lib/api";
import { formatPrice, safeImageUrl } from "../lib/format";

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
      </div>
    </Link>
  );
});
