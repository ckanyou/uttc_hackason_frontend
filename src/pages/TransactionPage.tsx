import { useState, type FormEvent } from "react";
import { createLazyRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, type TransactionView } from "../lib/api";
import { transactionQuery } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { formatPrice, safeImageUrl } from "../lib/format";
import { formatPostal, methodLabel, paymentLabel } from "../lib/labels";
import { actionsFor, canComment, guidance, statusLabel, stepIndex, STEPS } from "../lib/transaction";
import { t } from "../lib/i18n";

export const Route = createLazyRoute("/transactions/$id")({ component: TransactionPage });

function TransactionPage() {
  const { id } = Route.useParams();
  const { auth, me } = useMe();
  // 相手が操作したら反映されるよう、見ている間は15秒ごとに確認（変化がなければ 304 で本文なし）
  const q = useQuery({ ...transactionQuery(id), enabled: !!me.data, refetchInterval: 15_000 });

  if (auth.status === "out" || me.data === null) return <Navigate to="/login" search={{ next: `/transactions/${id}` }} replace />;
  if (q.isError) {
    const nf = q.error instanceof ApiError && q.error.status === 404;
    return <p className="err">{nf ? t("この取引は見つかりません。") : t("読み込めませんでした。")}</p>;
  }
  if (!q.data || !me.data) return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  return <TransactionDetail v={q.data} id={id} />;
}

function TransactionDetail({ v, id }: { v: TransactionView; id: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const tx = v.transaction;
  const acts = actionsFor(tx.status, v.role);
  const img = safeImageUrl(v.itemThumbnail);
  const current = stepIndex(tx.status);

  const act = useMutation({
    mutationFn: (a: { action: "handover" | "cancel" | "complete" }) => api.act(id, a.action),
    onSuccess: () => {
      setError(null);
      setConfirmCancel(false);
      void qc.invalidateQueries({ queryKey: ["transaction", id] });
      void qc.invalidateQueries({ queryKey: ["transactions"] });
      void qc.invalidateQueries({ queryKey: ["badges"] });
      void qc.invalidateQueries({ queryKey: ["item", tx.itemId] });
      void qc.invalidateQueries({ queryKey: ["items"] });
    },
    onError: (e) => {
      // 相手が先に操作していた（キャンセルと発送が同時など）→ 最新の状態を見せる
      if (e instanceof ApiError && e.status === 409) void qc.invalidateQueries({ queryKey: ["transaction", id] });
      setError(e instanceof ApiError && e.status === 409 ? t("状態が変わっていました。最新の状態を表示します。") : t("操作できませんでした。"));
    },
  });
  const openChat = useMutation({
    mutationFn: () => api.transactionConversation(id),
    onSuccess: (c) => navigate({ to: "/messages/$id", params: { id: c.id } }),
    onError: () => setError(t("メッセージを開けませんでした。")),
  });

  const received = v.reviews.find((r) => r.revieweeId !== v.otherId);
  const given = v.reviews.find((r) => r.revieweeId === v.otherId);

  return (
    <div className="tx">
      <Link to="/items/$id" params={{ id: tx.itemId }} className="tx-item">
        <span className="conv-thumb">{img && <img src={img} alt="" width={56} height={56} decoding="async" />}</span>
        <span>
          <strong>{v.itemTitle}</strong>
          <br />
          <span className="price">{formatPrice(tx.price)}</span>
          <span className="muted">
            {" "}
            ・{v.role === "buyer" ? t("出品者") : t("購入者")}: <Link to="/users/$id" params={{ id: v.otherId }}>{v.otherNickname}</Link>
          </span>
        </span>
      </Link>

      {tx.status === "canceled" ? (
        <p className="err">{t("キャンセルされた取引です。")}</p>
      ) : (
        <ol className="steps" aria-label={t("取引の進み具合")}>
          {STEPS.map((s, i) => (
            <li key={s.status} className={i < current ? "done" : i === current ? "now" : ""} aria-current={i === current ? "step" : undefined}>
              {t(s.label)}
            </li>
          ))}
        </ol>
      )}

      <p role="status" className="tx-guide">
        <strong>{t(statusLabel[tx.status])}</strong>
        <br />
        {guidance(tx.status, v.role)}
      </p>

      {(tx.paymentMethod || tx.deliveryPlace || tx.shippingMethod) && (
        <dl className="tx-terms">
          <dt>{t("支払方法")}</dt>
          <dd>{t(paymentLabel[tx.paymentMethod ?? ""] ?? "未設定")}</dd>
          {tx.shippingMethod && (
            <>
              <dt>{t("配送の方法")}</dt>
              <dd>{t(methodLabel[tx.shippingMethod] ?? "")}</dd>
            </>
          )}
          {tx.shippingAddress ? (
            <>
              <dt>{t("配送先")}</dt>
              <dd>
                〒{formatPostal(tx.shippingAddress.postalCode)} {t(tx.shippingAddress.prefecture)}
                {tx.shippingAddress.address}
                <br />
                {t("{name} 様", { name: tx.shippingAddress.name })}
              </dd>
            </>
          ) : tx.addressHidden ? (
            <>
              <dt>{t("配送先")}</dt>
              <dd>{t("匿名配送のため表示されません（配送業者の窓口・コンビニで発送用の伝票を発行して送ります）")}</dd>
            </>
          ) : (
            tx.deliveryPlace && (
              <>
                <dt>{t("受け取り場所")}</dt>
                <dd>{tx.deliveryPlace}</dd>
              </>
            )
          )}
        </dl>
      )}

      {acts.includes("handover") && (
        <button className="btn" disabled={act.isPending} onClick={() => act.mutate({ action: "handover" })}>
          {t("発送しました")}
        </button>
      )}
      {acts.includes("complete") && (
        <button className="btn" disabled={act.isPending} onClick={() => act.mutate({ action: "complete" })}>
          {v.role === "buyer" ? t("受け取りました") : t("取引を完了する")}
        </button>
      )}

      <p>
        <button className="btn btn-sub" onClick={() => openChat.mutate()} disabled={openChat.isPending}>
          {t("{name} さんにメッセージ", { name: v.otherNickname })}
        </button>
      </p>

      {canComment(tx.status) && (
        <section className="tx-reviews">
          <h2>{t("取引コメント")}</h2>
          <p className="muted">{t("お互いに1つずつ書けます。相手のプロフィールで誰でも読めます。")}</p>
          {received ? (
            <p>
              <span className="muted">{t("{name} さんから: ", { name: v.otherNickname })}</span>
              <span className="tx-comment">{received.comment}</span>
            </p>
          ) : (
            <p className="muted">{t("{name} さんからのコメントはまだありません。", { name: v.otherNickname })}</p>
          )}
          {given ? (
            <p>
              <span className="muted">{t("あなたから:")} </span>
              <span className="tx-comment">{given.comment}</span>
            </p>
          ) : (
            <CommentForm txId={id} otherNickname={v.otherNickname} />
          )}
        </section>
      )}

      {acts.includes("cancel") &&
        (confirmCancel ? (
          <p className="tx-cancel">
            {t("本当にキャンセルしますか？ 商品は出品中に戻ります。")}{" "}
            <button className="btn btn-sub" onClick={() => act.mutate({ action: "cancel" })} disabled={act.isPending}>
              {t("キャンセルする")}
            </button>{" "}
            <button className="linkish" onClick={() => setConfirmCancel(false)}>
              {t("やめる")}
            </button>
          </p>
        ) : (
          <p>
            <button className="linkish" onClick={() => setConfirmCancel(true)}>
              {t("取引をキャンセルする")}
            </button>
          </p>
        ))}
      {error && <p className="err">{error}</p>}
    </div>
  );
}

/** 取引相手へのコメント（1つだけ・500文字まで）。書いたら取引画面を読み直す。 */
function CommentForm({ txId, otherNickname }: { txId: string; otherNickname: string }) {
  const qc = useQueryClient();
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const len = [...comment.trim()].length;
  const send = useMutation({
    mutationFn: () => api.commentTransaction(txId, comment.trim()),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["transaction", txId] }),
    onError: (e) => setError(e instanceof ApiError && e.status === 409 ? t("コメントはすでに書いています。") : t("送れませんでした。")),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (len > 0 && len <= 500 && !send.isPending) send.mutate();
  }
  return (
    <form className="form" onSubmit={submit}>
      <label htmlFor="cmt">
        {t("{name} さんへのコメント", { name: otherNickname })} <span className="muted">（{len}/500）</span>
      </label>
      <textarea id="cmt" rows={3} value={comment} placeholder={t("例: 丁寧に対応していただきありがとうございました。")} onChange={(e) => setComment(e.target.value)} />
      <button className="btn" type="submit" disabled={send.isPending || len === 0 || len > 500}>
        {send.isPending ? t("送信中…") : t("コメントを書く")}
      </button>
      {error && <span className="err-inline">{error}</span>}
    </form>
  );
}
