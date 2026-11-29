import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { transactionsQuery } from "../lib/queries";
import { actionsFor, statusLabel } from "../lib/transaction";
import { formatPrice, safeImageUrl } from "../lib/format";
import type { TransactionSummary } from "../lib/api";
import { t } from "../lib/i18n";

/** 自分が操作する番か（キャンセルは「番」に数えない）。 */
export const isMyTurn = (tx: TransactionSummary) => actionsFor(tx.status, tx.role).some((a) => a !== "cancel");

/** マイページの「購入履歴」。自分が操作する番のものに印を付ける。 */
export function PurchaseHistory({ uid }: { uid: string }) {
  const q = useQuery(transactionsQuery(uid, "buying"));
  if (q.isPending) return <div className="skel" style={{ minHeight: 80 }} aria-busy="true" aria-label={t("読み込み中")} />;
  if (q.isError) return <p className="err">{t("購入履歴を読み込めませんでした。")}</p>;
  if (q.data.length === 0) {
    return (
      <p className="muted">
        {t("まだ購入した商品はありません。")}
        <Link to="/">{t("商品をさがす")}</Link>
      </p>
    );
  }
  // 件数が増えてもページが下に伸び続けないよう、高さを決めた枠の中でスクロールする（フォロー中・ブロック中と同じ高さ）
  return (
    <>
      <p className="muted" style={{ fontSize: 14 }}>
        {t("{n} 件", { n: q.data.length })}
      </p>
      <ul
        className="convs"
        aria-label={t("購入履歴")}
        tabIndex={0}
        style={{ maxHeight: "min(60vh, 520px)", overflowY: "auto", overscrollBehavior: "contain", border: "1px solid var(--c-line)", borderRadius: 8, padding: "0 12px" }}
      >
        {q.data.map((tx) => (
          <TxRow key={tx.id} tx={tx} />
        ))}
      </ul>
    </>
  );
}

export function TxRow({ tx }: { tx: TransactionSummary }) {
  const img = safeImageUrl(tx.itemThumbnail);
  return (
    <li>
      <Link to="/transactions/$id" params={{ id: tx.id }} className="conv">
        <span className="conv-thumb">{img && <img src={img} alt="" width={56} height={56} loading="lazy" decoding="async" />}</span>
        <span className="conv-body">
          <span className="conv-head">
            <strong className="conv-item">{tx.itemTitle}</strong>
            {isMyTurn(tx) && <span className="turn">{t("あなたの番")}</span>}
          </span>
          <span className="muted">
            {formatPrice(tx.price)}・{t(statusLabel[tx.status])}・{tx.otherNickname}
          </span>
        </span>
      </Link>
    </li>
  );
}
