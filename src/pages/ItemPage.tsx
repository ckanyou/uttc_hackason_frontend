import { useState } from "react";
import { createLazyRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import { useMe } from "../lib/useAuth";
import { conditionLabel } from "../lib/labels";
import { AskAI } from "../components/AskAI";
import { itemPlaceholder, itemQuery, queryClient } from "../lib/queries";
import { formatPrice, safeImageUrl } from "../lib/format";

export const Route = createLazyRoute("/items/$id")({ component: ItemPage });

function ItemPage() {
  const { id } = Route.useParams();
  const q = useQuery({ ...itemQuery(id), placeholderData: () => itemPlaceholder(id) });
  const [message, setMessage] = useState<string | null>(null);
  const { auth, me } = useMe();
  const navigate = useNavigate();
  const ask = useMutation({
    mutationFn: () => api.startConversation(id),
    onSuccess: (c) => navigate({ to: "/messages/$id", params: { id: c.id } }),
    onError: () => setMessage("メッセージを始められませんでした。"),
  });

  const purchase = useMutation({
    mutationFn: () => api.purchase(id),
    onSuccess: (tx) => {
      void queryClient.invalidateQueries({ queryKey: ["item", id] });
      void queryClient.invalidateQueries({ queryKey: ["items"] });
      void queryClient.invalidateQueries({ queryKey: ["transactions"] });
      void queryClient.invalidateQueries({ queryKey: ["badges"] });
      void navigate({ to: "/transactions/$id", params: { id: tx.id } }); // 購入したら取引画面へ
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
          {auth.status === "out" ? (
            <Link to="/login" search={{ next: `/items/${id}` }} className="btn">
              ログインして購入
            </Link>
          ) : me.data && it.sellerId === me.data.id ? (
            <p className="muted">あなたが出品した商品です。</p>
          ) : (
            <button className="btn" disabled={!onSale || purchase.isPending} onClick={() => purchase.mutate()}>
              {onSale ? (purchase.isPending ? "処理中…" : "購入する") : "売り切れました"}
            </button>
          )}
        </div>
        {auth.status !== "out" && me.data && it.sellerId && it.sellerId !== me.data.id && (
          <p>
            <button className="btn btn-sub" onClick={() => ask.mutate()} disabled={ask.isPending}>
              {ask.isPending ? "開いています…" : "出品者に質問する"}
            </button>
          </p>
        )}
        {auth.status === "out" && (
          <p>
            <Link to="/login" search={{ next: `/items/${id}` }} className="muted">
              ログインすると出品者に質問できます
            </Link>
          </p>
        )}
        {message && (
          <p role="status" className="muted">
            {message}
          </p>
        )}
      </div>
          {it.description !== undefined && it.sellerId && (
        <div className="detail-full">
          {auth.status === "out" ? (
            <p className="muted">
              <Link to="/login" search={{ next: `/items/${id}` }}>ログイン</Link>すると、この商品について AI に質問できます。
            </p>
          ) : (
            <AskAI itemId={id} onAskSeller={me.data && it.sellerId !== me.data.id ? () => ask.mutate() : undefined} />
          )}
        </div>
      )}
    </article>
  );
}
