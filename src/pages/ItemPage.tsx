import { useState } from "react";
import { createLazyRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import { useMe } from "../lib/useAuth";
import { conditionLabel, methodLabel, payerLabel } from "../lib/labels";
import { AskAI } from "../components/AskAI";
import { LikeButton } from "../components/LikeButton";
import { Comments } from "../components/Comments";
import { itemPlaceholder, itemQuery, queryClient, userQuery } from "../lib/queries";
import { Avatar } from "../components/Avatar";
import { formatPrice, safeImageUrl } from "../lib/format";
import { t } from "../lib/i18n";
import { CheapWarning } from "../components/SellEstimate";
import { Report } from "../components/Report";
import { blockedMessage } from "../components/Block";
import { AuctionPanel } from "../components/AuctionPanel";
import { SimilarItems } from "../components/SimilarItems";

export const Route = createLazyRoute("/items/$id")({ component: ItemPage });

function ItemPage() {
  const { id } = Route.useParams();
  const q = useQuery({
    ...itemQuery(id),
    placeholderData: () => itemPlaceholder(id),
    // 開催中のオークションは5秒ごとに取り直し、ほかの人の入札をすぐ反映する（画面が隠れている間は止まる）
    // 英語の画面で訳が間に合っていなければ、3秒後にもう一度（3回まで）
    refetchInterval: (qq) =>
      qq.state.data?.auction && !qq.state.data.auction.ended ? 5000 : qq.state.data?.translating && qq.state.dataUpdateCount < 4 ? 3000 : false,
  });
  const [original, setOriginal] = useState(false); // 訳ではなく元の文を見る
  const [message, setMessage] = useState<string | null>(null);
  const { auth, me } = useMe();
  const navigate = useNavigate();
  const ask = useMutation({
    mutationFn: () => api.startConversation(id),
    onSuccess: (c) => navigate({ to: "/messages/$id", params: { id: c.id } }),
    onError: (e) =>
      setMessage(e instanceof ApiError && e.code === "blocked" ? blockedMessage() : t("メッセージを始められませんでした。")),
  });

  if (q.isError) {
    const notFound = q.error instanceof ApiError && q.error.status === 404;
    return <p className="err">{notFound ? t("商品が見つかりません。") : t("読み込めませんでした。")}</p>;
  }
  if (!q.data) return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;

  const it = q.data;
  const images = (it.images ?? []).map(safeImageUrl).filter((u): u is string => !!u); // API が null を返しても落ちない
  const onSale = it.status === "on_sale";
  const mine = !!me.data && it.sellerId === me.data.id;
  const auction = it.saleType === "auction" && it.auction;
  const tr = !original ? it.translation : undefined;
  const title = tr?.title || it.title;
  const description = tr?.description || it.description;
  return (
    <article className="detail">
      <Gallery images={images} title={title} sold={!onSale} />

      <div>
        <h1 lang={tr ? tr.lang : undefined}>{title}</h1>
        {it.translation && (
          <p className="muted" style={{ fontSize: 13, margin: "-4px 0 8px" }}>
            {original ? t("出品者が書いた元の文です。") : t("AI が訳した商品名・説明です。")}{" "}
            <button
              type="button"
              style={{ border: 0, background: "none", color: "var(--c-main)", textDecoration: "underline", font: "inherit", padding: 0, cursor: "pointer" }}
              onClick={() => setOriginal((v) => !v)}>
              {original ? t("訳を見る") : t("元の文を見る")}
            </button>
          </p>
        )}
        {!it.translation && it.translating && <p className="muted" style={{ fontSize: 13 }}>{t("商品名と説明を訳しています…")}</p>}
        <p className="price" style={{ fontSize: 24 }}>
          {formatPrice(it.price)} {it.shippingPayer && <span className="muted ship-note">{t(payerLabel[it.shippingPayer] ?? "")}</span>}{" "}
          <LikeButton itemId={id} uid={auth.status === "in" && me.data ? auth.uid : ""} count={it.likeCount} />
        </p>
        {/* 詳細が届くまでは一覧の情報だけで描画し、届いたら説明などが追加される */}
        {it.condition && (
          <dl className="tx-terms item-spec">
            <dt>{t("商品の状態")}</dt>
            <dd>{t(conditionLabel[it.condition] ?? it.condition)}</dd>
            {it.shippingMethod && (
              <>
                <dt>{t("配送の方法")}</dt>
                <dd>{t(methodLabel[it.shippingMethod] ?? "")}</dd>
              </>
            )}
          </dl>
        )}
        {onSale && it.categoryId && it.condition && !mine && (
          <CheapWarning categoryId={it.categoryId} condition={it.condition} price={it.price} shippingPayer={it.shippingPayer ?? "seller"} />
        )}
        {it.sellerId && <SellerLink id={it.sellerId} />}
        {description && (
          <p lang={tr ? tr.lang : undefined} style={{ whiteSpace: "pre-wrap" }}>
            {description}
          </p>
        )}
        {it.tags && it.tags.length > 0 && (
          <nav className="chips" aria-label={t("タグ")}>
            {it.tags.map((tag) => (
              // 同じタグ（表記ゆれ込み）の商品の一覧へ
              <Link key={tag} to="/search" search={{ tag }} className="chip">
                #{tag}
              </Link>
            ))}
          </nav>
        )}
        <div style={{ margin: "24px 0" }}>
          {auction ? (
            <AuctionPanel item={it} meId={me.data?.id} loggedIn={auth.status !== "out"} />
          ) : auth.status === "out" ? (
            <Link to="/login" search={{ next: `/items/${id}` }} className="btn">
              {t("ログインして購入")}
            </Link>
          ) : me.data && it.sellerId === me.data.id ? (
            <p className="muted">{t("あなたが出品した商品です。")}</p>
          ) : (
            onSale ? (
              <Link to="/items/$id/purchase" params={{ id }} className="btn">
                {t("購入手続きへ")}
              </Link>
            ) : (
              <button className="btn" disabled>
                {t("売り切れました")}
              </button>
            )
          )}
        </div>
        {auth.status !== "out" && me.data && it.sellerId && it.sellerId !== me.data.id && (
          <p>
            <button className="btn btn-sub" onClick={() => ask.mutate()} disabled={ask.isPending}>
              {ask.isPending ? t("開いています…") : t("出品者に質問する")}
            </button>
          </p>
        )}
        {auth.status === "out" && (
          <p>
            <Link to="/login" search={{ next: `/items/${id}` }} className="muted">
              {t("ログインすると出品者に質問できます")}
            </Link>
          </p>
        )}
        {message && (
          <p role="status" className="muted">
            {message}
          </p>
        )}
        {me.data && it.sellerId && !mine && <Report targetType="item" targetId={id} />}
      </div>
      {mine && onSale && !(auction && auction.bidCount > 0) && <SellerControls id={id} />}
      {it.description !== undefined && it.sellerId && (
        <div className="detail-full">
          {auth.status === "out" ? (
            <p className="muted">
              <Link to="/login" search={{ next: `/items/${id}` }}>{t("ログイン")}</Link>
              {t("すると、この商品について AI に質問できます。")}
            </p>
          ) : (
            <AskAI itemId={id} onAskSeller={me.data && it.sellerId !== me.data.id ? () => ask.mutate() : undefined} />
          )}
          <Comments itemId={id} meId={me.data?.id} sellerId={it.sellerId} canPost={onSale} />
          <SimilarItems itemId={id} title={t("こちらもおすすめ")} />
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
        {cur && <img key={cur} src={cur} alt={t("{title}（{i}/{n}枚目）", { title, i: i + 1, n: images.length })} width={800} height={800} fetchPriority={i === 0 ? "high" : "auto"} decoding="async" />}
        {sold && <span className="sold">SOLD</span>}
      </div>
      {images.length > 1 && (
        <div className="gallery" role="group" aria-label={t("画像を選ぶ")}>
          {images.map((u, n) => (
            <button key={u} type="button" className={n === i ? "on" : ""} aria-current={n === i} aria-label={t("{i}枚目を表示", { i: n + 1 })} onClick={() => setI(n)}>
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
        {t("編集する")}
      </Link>
      {confirm ? (
        <span>
          {t("取り下げると、一覧にも詳細にも表示されなくなります。")}{" "}
          <button className="btn btn-sub" onClick={() => hide.mutate()} disabled={hide.isPending}>
            {t("取り下げる")}
          </button>{" "}
          <button className="linkish" onClick={() => setConfirm(false)}>
            {t("やめる")}
          </button>
        </span>
      ) : (
        <button className="linkish" onClick={() => setConfirm(true)}>
          {t("出品を取り下げる")}
        </button>
      )}
      {hide.isError && <span className="err-inline">{t("取り下げられませんでした（購入された可能性があります）。")}</span>}
    </div>
  );
}

/** 出品者の名前と実績（取引完了・取引コメントの数）。プロフィール画面へのリンク（触れた時点でプロフィールを先読み）。 */
function SellerLink({ id }: { id: string }) {
  const u = useQuery(userQuery(id));
  if (u.isError) return null; // 出品者が引けなくても商品は見られる
  if (!u.data) return <p className="muted">{t("出品者: …")}</p>;
  return (
    <Link to="/users/$id" params={{ id }} className="seller">
      <Avatar url={u.data.avatarUrl} name={u.data.nickname} size={32} />
      <span>
        {u.data.nickname}
        <span className="muted"> {t("取引完了 {sold}件・コメント {comments}件", { sold: u.data.sold, comments: u.data.comments })}</span>
      </span>
    </Link>
  );
}
