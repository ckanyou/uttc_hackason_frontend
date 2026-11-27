import { useState } from "react";
import { createLazyRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import { getUid } from "../lib/auth";
import { itemPlaceholder, itemQuery, queryClient } from "../lib/queries";
import { formatPrice, safeImageUrl } from "../lib/format";

export const Route = createLazyRoute("/items/$id")({ component: ItemPage });

const conditionLabel: Record<string, string> = {
  new: "新品・未使用", like_new: "未使用に近い", good: "目立った傷や汚れなし",
  fair: "やや傷や汚れあり", poor: "傷や汚れあり", bad: "全体的に状態が悪い",
};

function ItemPage() {
  const { id } = Route.useParams();
  const q = useQuery({ ...itemQuery(id), placeholderData: () => itemPlaceholder(id) });
  const [message, setMessage] = useState<string | null>(null);

  const purchase = useMutation({
    mutationFn: () => api.purchase(id),
    onSuccess: () => {
      setMessage("購入しました。取引画面は次の PR で追加します。");
      void queryClient.invalidateQueries({ queryKey: ["item", id] });
      void queryClient.invalidateQueries({ queryKey: ["items"] });
    },
    onError: (e) => {
      const msg: Record<number, string> = {
        401: "ログインしてください。", 403: "自分の商品は購入できません（または未登録です）。",
        409: "この商品はすでに売れました。",
      };
      setMessage((e instanceof ApiError && msg[e.status]) || "購入できませんでした。");
    },
  });

  if (q.isError) {
    const notFound = q.error instanceof ApiError && q.error.status === 404;
    return <p className="err">{notFound ? "商品が見つかりません。" : "読み込めませんでした。"}</p>;
  }
  if (!q.data) return <div className="skel" aria-busy="true" aria-label="読み込み中" />;

  const it = q.data;
  const img = safeImageUrl(it.images?.[0]); // API が null を返しても落ちない
  const onSale = it.status === "on_sale";
  return (
    <article className="detail">
      <div className="thumb">
        {img && <img src={img} alt={it.title} width={800} height={800} fetchPriority="high" decoding="async" />}
        {!onSale && <span className="sold">SOLD</span>}
      </div>
      <div>
        <h1>{it.title}</h1>
        <p className="price" style={{ fontSize: 24 }}>
          {formatPrice(it.price)}
        </p>
        {/* 詳細が届くまでは一覧の情報だけで描画し、届いたら説明などが追加される */}
        {it.condition && <p className="muted">商品の状態: {conditionLabel[it.condition] ?? it.condition}</p>}
        {it.description && <p style={{ whiteSpace: "pre-wrap" }}>{it.description}</p>}
        <div style={{ margin: "24px 0" }}>
          {!getUid() ? (
            <Link to="/login" className="btn">
              ログインして購入
            </Link>
          ) : (
            <button className="btn" disabled={!onSale || purchase.isPending} onClick={() => purchase.mutate()}>
              {onSale ? (purchase.isPending ? "処理中…" : "購入する") : "売り切れました"}
            </button>
          )}
        </div>
        {message && (
          <p role="status" className="muted">
            {message}
          </p>
        )}
      </div>
    </article>
  );
}
