import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { transactionsQuery } from "../lib/queries";
import { actionsFor, statusLabel } from "../lib/transaction";
import { formatPrice, safeImageUrl } from "../lib/format";
import type { TransactionSummary } from "../lib/api";

/** 自分が操作する番か（キャンセルは「番」に数えない）。 */
export const isMyTurn = (t: TransactionSummary) => actionsFor(t.status, t.role).some((a) => a !== "cancel");

/** マイページの「購入履歴」。自分が操作する番のものに印を付ける。 */
export function PurchaseHistory({ uid }: { uid: string }) {
  const q = useQuery(transactionsQuery(uid, "buying"));
  if (q.isPending) return <div className="skel" style={{ minHeight: 80 }} aria-busy="true" aria-label="読み込み中" />;
  if (q.isError) return <p className="err">購入履歴を読み込めませんでした。</p>;
  if (q.data.length === 0) {
    return (
      <p className="muted">
        まだ購入した商品はありません。<Link to="/">商品をさがす</Link>
      </p>
    );
  }
  return (
    <ul className="convs">
      {q.data.map((t) => (
        <TxRow key={t.id} t={t} />
      ))}
    </ul>
  );
}

export function TxRow({ t }: { t: TransactionSummary }) {
  const img = safeImageUrl(t.itemThumbnail);
  return (
    <li>
      <Link to="/transactions/$id" params={{ id: t.id }} className="conv">
        <span className="conv-thumb">{img && <img src={img} alt="" width={56} height={56} loading="lazy" decoding="async" />}</span>
        <span className="conv-body">
          <span className="conv-head">
            <strong className="conv-item">{t.itemTitle}</strong>
            {isMyTurn(t) && <span className="turn">あなたの番</span>}
          </span>
          <span className="muted">
            {formatPrice(t.price)}・{statusLabel[t.status]}・{t.otherNickname}
          </span>
        </span>
      </Link>
    </li>
  );
}
