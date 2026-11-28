import { useState, type FormEvent } from "react";
import { createLazyRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, type TransactionView } from "../lib/api";
import { transactionQuery } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { formatPrice, safeImageUrl } from "../lib/format";
import { formatPostal, methodLabel, paymentLabel } from "../lib/labels";
import { actionsFor, canComment, guidance, statusLabel, stepIndex, STEPS } from "../lib/transaction";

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

      {(tx.paymentMethod || tx.deliveryPlace || tx.shippingMethod) && (
        <dl className="tx-terms">
          <dt>支払方法</dt>
          <dd>{paymentLabel[tx.paymentMethod ?? ""] ?? "未設定"}</dd>
          {tx.shippingMethod && (
            <>
              <dt>配送の方法</dt>
              <dd>{methodLabel[tx.shippingMethod]}</dd>
            </>
          )}
          {tx.shippingAddress ? (
            <>
              <dt>配送先</dt>
              <dd>
                〒{formatPostal(tx.shippingAddress.postalCode)} {tx.shippingAddress.prefecture}
                {tx.shippingAddress.address}
                <br />
                {tx.shippingAddress.name} 様
              </dd>
            </>
          ) : tx.addressHidden ? (
            <>
              <dt>配送先</dt>
              <dd>匿名配送のため表示されません（配送業者の窓口・コンビニで発送用の伝票を発行して送ります）</dd>
            </>
          ) : (
            tx.deliveryPlace && (
              <>
                <dt>受け取り場所</dt>
                <dd>{tx.deliveryPlace}</dd>
              </>
            )
          )}
        </dl>
      )}

      {acts.includes("handover") && (
        <button className="btn" disabled={act.isPending} onClick={() => act.mutate({ action: "handover" })}>
          発送しました
        </button>
      )}
      {acts.includes("complete") && (
        <button className="btn" disabled={act.isPending} onClick={() => act.mutate({ action: "complete" })}>
          {v.role === "buyer" ? "受け取りました" : "取引を完了する"}
        </button>
      )}

      <p>
        <button className="btn btn-sub" onClick={() => openChat.mutate()} disabled={openChat.isPending}>
          {v.otherNickname} さんにメッセージ
        </button>
      </p>

      {canComment(tx.status) && (
        <section className="tx-reviews">
          <h2>取引コメント</h2>
          <p className="muted">お互いに1つずつ書けます。相手のプロフィールで誰でも読めます。</p>
          {received ? (
            <p>
              <span className="muted">{v.otherNickname} さんから: </span>
              <span className="tx-comment">{received.comment}</span>
            </p>
          ) : (
            <p className="muted">{v.otherNickname} さんからのコメントはまだありません。</p>
          )}
          {given ? (
            <p>
              <span className="muted">あなたから: </span>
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

/** 取引相手へのコメント（1つだけ・500文字まで）。書いたら取引画面を読み直す。 */
function CommentForm({ txId, otherNickname }: { txId: string; otherNickname: string }) {
  const qc = useQueryClient();
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const len = [...comment.trim()].length;
  const send = useMutation({
    mutationFn: () => api.commentTransaction(txId, comment.trim()),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["transaction", txId] }),
    onError: (e) => setError(e instanceof ApiError && e.status === 409 ? "コメントはすでに書いています。" : "送れませんでした。"),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (len > 0 && len <= 500 && !send.isPending) send.mutate();
  }
  return (
    <form className="form" onSubmit={submit}>
      <label htmlFor="cmt">
        {otherNickname} さんへのコメント <span className="muted">（{len}/500）</span>
      </label>
      <textarea id="cmt" rows={3} value={comment} placeholder="例: 丁寧に対応していただきありがとうございました。" onChange={(e) => setComment(e.target.value)} />
      <button className="btn" type="submit" disabled={send.isPending || len === 0 || len > 500}>
        {send.isPending ? "送信中…" : "コメントを書く"}
      </button>
      {error && <span className="err-inline">{error}</span>}
    </form>
  );
}
