import { useState, type FormEvent } from "react";
import { createLazyRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, type TransactionView } from "../lib/api";
import { transactionQuery } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { formatPrice, safeImageUrl } from "../lib/format";
import { paymentLabel } from "../lib/labels";
import { actionsFor, guidance, ratingLabel, statusLabel, stepIndex, STEPS } from "../lib/transaction";

export const Route = createLazyRoute("/transactions/$id")({ component: TransactionPage });

function TransactionPage() {
  const { id } = Route.useParams();
  const { auth, me } = useMe();
  // 相手が操作したら反映されるよう、見ている間は15秒ごとに確認（変化がなければ 304 で本文なし）
  const q = useQuery({ ...transactionQuery(id), enabled: !!me.data, refetchInterval: 15_000 });

  if (auth.status === "out" || me.data === null) return <Navigate to="/login" search={{ next: `/transactions/${id}` }} replace />;
  if (q.isError) {
    const nf = q.error instanceof ApiError && q.error.status === 404;
    return <p className="err">{nf ? "この取引は見つかりません。" : "読み込めませんでした。"}</p>;
  }
  if (!q.data || !me.data) return <div className="skel" aria-busy="true" aria-label="読み込み中" />;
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
    mutationFn: (a: { action: "handover" | "cancel" | "review"; review?: { rating: number; comment: string } }) =>
      api.act(id, a.action, a.review),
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
      // 相手が先に操作していた（キャンセルと受け渡しが同時など）→ 最新の状態を見せる
      if (e instanceof ApiError && e.status === 409) void qc.invalidateQueries({ queryKey: ["transaction", id] });
      setError(e instanceof ApiError && e.status === 409 ? "状態が変わっていました。最新の状態を表示します。" : "操作できませんでした。");
    },
  });
  const openChat = useMutation({
    mutationFn: () => api.transactionConversation(id),
    onSuccess: (c) => navigate({ to: "/messages/$id", params: { id: c.id } }),
    onError: () => setError("メッセージを開けませんでした。"),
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
            ・{v.role === "buyer" ? "出品者" : "購入者"}: <Link to="/users/$id" params={{ id: v.otherId }}>{v.otherNickname}</Link>
          </span>
        </span>
      </Link>

      {tx.status === "canceled" ? (
        <p className="err">キャンセルされた取引です。</p>
      ) : (
        <ol className="steps" aria-label="取引の進み具合">
          {STEPS.map((s, i) => (
            <li key={s.status} className={i < current ? "done" : i === current ? "now" : ""} aria-current={i === current ? "step" : undefined}>
              {s.label}
            </li>
          ))}
        </ol>
      )}

      <p role="status" className="tx-guide">
        <strong>{statusLabel[tx.status]}</strong>
        <br />
        {guidance(tx.status, v.role)}
      </p>

      {(tx.paymentMethod || tx.deliveryPlace) && (
        <dl className="tx-terms">
          <dt>支払方法</dt>
          <dd>{paymentLabel[tx.paymentMethod ?? ""] ?? "未設定"}</dd>
          <dt>受け取り場所</dt>
          <dd>{tx.deliveryPlace || "未設定（メッセージで相談）"}</dd>
        </dl>
      )}

      {acts.includes("handover") && (
        <button className="btn" disabled={act.isPending} onClick={() => act.mutate({ action: "handover" })}>
          受け渡し完了
        </button>
      )}
      {acts.includes("review") && (
        <ReviewForm pending={act.isPending} onSubmit={(review) => act.mutate({ action: "review", review })} />
      )}

      <p>
        <button className="btn btn-sub" onClick={() => openChat.mutate()} disabled={openChat.isPending}>
          {v.otherNickname} さんにメッセージ
        </button>
      </p>

      {(received || given) && (
        <section className="tx-reviews">
          <h2>評価</h2>
          {received && (
            <p>
              <span className="muted">あなたへの評価: </span>
              <strong>{ratingLabel[received.rating]}</strong>
              {received.comment && <span className="tx-comment">{received.comment}</span>}
            </p>
          )}
          {given && (
            <p>
              <span className="muted">あなたからの評価: </span>
              <strong>{ratingLabel[given.rating]}</strong>
              {given.comment && <span className="tx-comment">{given.comment}</span>}
            </p>
          )}
        </section>
      )}

      {acts.includes("cancel") &&
        (confirmCancel ? (
          <p className="tx-cancel">
            本当にキャンセルしますか？ 商品は出品中に戻ります。{" "}
            <button className="btn btn-sub" onClick={() => act.mutate({ action: "cancel" })} disabled={act.isPending}>
              キャンセルする
            </button>{" "}
            <button className="linkish" onClick={() => setConfirmCancel(false)}>
              やめる
            </button>
          </p>
        ) : (
          <p>
            <button className="linkish" onClick={() => setConfirmCancel(true)}>
              取引をキャンセルする
            </button>
          </p>
        ))}
      {error && <p className="err">{error}</p>}
    </div>
  );
}

function ReviewForm({ pending, onSubmit }: { pending: boolean; onSubmit: (r: { rating: number; comment: string }) => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const len = [...comment.trim()].length;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (rating && len <= 500) onSubmit({ rating, comment: comment.trim() });
  }

  return (
    <form className="form" onSubmit={submit}>
      <fieldset>
        <legend>相手を評価する</legend>
        <div className="rating">
          {[3, 2, 1].map((n) => (
            <label key={n} className={rating === n ? "on" : ""}>
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} />
              {ratingLabel[n]}
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor="cmt">
        ひとこと <span className="muted">（任意・{len}/500）</span>
      </label>
      <textarea id="cmt" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
      <button className="btn" type="submit" disabled={pending || !rating || len > 500}>
        評価して進む
      </button>
    </form>
  );
}
