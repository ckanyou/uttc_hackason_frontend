import { useState } from "react";
import { createLazyRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import { useMe } from "../lib/useAuth";
import { conditionLabel } from "../lib/labels";
import { AskAI } from "../components/AskAI";
import { LikeButton } from "../components/LikeButton";
import { Comments } from "../components/Comments";
import { itemPlaceholder, itemQuery, queryClient, userQuery } from "../lib/queries";
import { Avatar } from "../components/Avatar";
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
  const images = (it.images ?? []).map(safeImageUrl).filter((u): u is string => !!u); // API が null を返しても落ちない
  const onSale = it.status === "on_sale";
  const mine = !!me.data && it.sellerId === me.data.id;
  return (
    <article className="detail">
      <Gallery images={images} title={it.title} sold={!onSale} />

      <div>
        <h1>{it.title}</h1>
        <p className="price" style={{ fontSize: 24 }}>
          {formatPrice(it.price)} <LikeButton itemId={id} uid={auth.status === "in" && me.data ? auth.uid : ""} count={it.likeCount} />
        </p>
        {/* 詳細が届くまでは一覧の情報だけで描画し、届いたら説明などが追加される */}
        {it.condition && <p className="muted">商品の状態: {conditionLabel[it.condition] ?? it.condition}</p>}
        {it.sellerId && <SellerLink id={it.sellerId} />}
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
      {mine && onSale && <SellerControls id={id} />}
      {it.description !== undefined && it.sellerId && (
        <div className="detail-full">
          {auth.status === "out" ? (
            <p className="muted">
              <Link to="/login" search={{ next: `/items/${id}` }}>ログイン</Link>すると、この商品について AI に質問できます。
            </p>
          ) : (
            <AskAI itemId={id} onAskSeller={me.data && it.sellerId !== me.data.id ? () => ask.mutate() : undefined} />
          )}
          <Comments itemId={id} meId={me.data?.id} sellerId={it.sellerId} canPost={onSale} />
        </div>
      )}
    </article>
  );
}

/** 画像の切り替え。最初の1枚だけ優先して読み、ほかは小さな一覧から選ぶ。 */
function Gallery({ images, title, sold }: { images: string[]; title: string; sold: boolean }) {
  const [i, setI] = useState(0);
  const cur = images[Math.min(i, images.length - 1)];
  return (
    <div>
      <div className="thumb">
        {cur && <img key={cur} src={cur} alt={`${title}（${i + 1}/${images.length}枚目）`} width={800} height={800} fetchPriority={i === 0 ? "high" : "auto"} decoding="async" />}
        {sold && <span className="sold">SOLD</span>}
      </div>
      {images.length > 1 && (
        <div className="gallery" role="group" aria-label="画像を選ぶ">
          {images.map((u, n) => (
            <button key={u} type="button" className={n === i ? "on" : ""} aria-current={n === i} aria-label={`${n + 1}枚目を表示`} onClick={() => setI(n)}>
              <img src={u} alt="" width={64} height={64} loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** 出品者本人だけに出す「編集」「取り下げ」。取り下げは画面内で2段階の確認。 */
function SellerControls({ id }: { id: string }) {
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const hide = useMutation({
    mutationFn: () => api.hideItem(id),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["item", id] });
      void queryClient.invalidateQueries({ queryKey: ["items"] });
      void queryClient.invalidateQueries({ queryKey: ["myItems"] });
      void navigate({ to: "/login" });
    },
  });
  return (
    <div className="seller-controls">
      <Link to="/items/$id/edit" params={{ id }} className="btn btn-sub">
        編集する
      </Link>
      {confirm ? (
        <span>
          取り下げると、一覧にも詳細にも表示されなくなります。{" "}
          <button className="btn btn-sub" onClick={() => hide.mutate()} disabled={hide.isPending}>
            取り下げる
          </button>{" "}
          <button className="linkish" onClick={() => setConfirm(false)}>
            やめる
          </button>
        </span>
      ) : (
        <button className="linkish" onClick={() => setConfirm(true)}>
          出品を取り下げる
        </button>
      )}
      {hide.isError && <span className="err-inline">取り下げられませんでした（購入された可能性があります）。</span>}
    </div>
  );
}

/** 出品者の名前と評価。プロフィール画面へのリンク（触れた時点でプロフィールを先読み）。 */
function SellerLink({ id }: { id: string }) {
  const u = useQuery(userQuery(id));
  if (u.isError) return null; // 出品者が引けなくても商品は見られる
  if (!u.data) return <p className="muted">出品者: …</p>;
  const r = u.data.ratings;
  return (
    <Link to="/users/$id" params={{ id }} className="seller">
      <Avatar url={u.data.avatarUrl} name={u.data.nickname} size={32} />
      <span>
        {u.data.nickname}
        <span className="muted"> 良い {r.good}・普通 {r.normal}・残念 {r.bad}</span>
      </span>
    </Link>
  );
}
