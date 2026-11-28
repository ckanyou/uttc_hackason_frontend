import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { myItemsQuery, transactionsQuery } from "../lib/queries";
import { formatPrice, safeImageUrl } from "../lib/format";
import { statusLabel as txStatusLabel } from "../lib/transaction";
import { isMyTurn } from "./MyTransactions";
import type { TransactionSummary } from "../lib/api";
import { t } from "../lib/i18n";

/**
 * マイページの「出品履歴」。出品した商品を新しい順に並べ、売れたものは取引画面へ、出品中のものは編集へ進める。
 * 出品の一覧と「出品した取引」の一覧を商品 ID で突き合わせる（取引中・売れた商品にだけ取引がある）。
 */
export function SellingHistory({ uid }: { uid: string }) {
  const items = useQuery(myItemsQuery(uid));
  const txs = useQuery(transactionsQuery(uid, "selling"));
  if (items.isPending || txs.isPending) return <div className="skel" style={{ minHeight: 80 }} aria-busy="true" aria-label={t("読み込み中")} />;
  if (items.isError || txs.isError) return <p className="err">{t("出品履歴を読み込めませんでした。")}</p>;
  if (items.data.length === 0) {
    return (
      <p className="muted">
        {t("まだ出品していません。右上の「出品する」から始められます。")}
      </p>
    );
  }
  // キャンセルされた取引は除く（商品は出品中に戻っている）。同じ商品に複数あれば新しいもの
  const byItem = new Map<string, TransactionSummary>();
  for (const tx of txs.data) if (tx.status !== "canceled" && !byItem.has(tx.itemId)) byItem.set(tx.itemId, tx);

  return (
    <ul className="convs">
      {items.data.map((it) => {
        const img = safeImageUrl(it.thumbnail);
        const tx = byItem.get(it.id);
        const body = (
          <>
            <span className="conv-thumb">{img && <img src={img} alt="" width={56} height={56} loading="lazy" decoding="async" />}</span>
            <span className="conv-body">
              <span className="conv-head">
                <strong className="conv-item">{it.title}</strong>
                {tx && isMyTurn(tx) && <span className="turn">{t("あなたの番")}</span>}
              </span>
              <span className="muted">
                {formatPrice(it.price)}・{tx ? `${t(txStatusLabel[tx.status])}・${tx.otherNickname}` : t("出品中")}
              </span>
            </span>
          </>
        );
        return (
          <li key={it.id} className="conv-row">
            {tx ? (
              <Link to="/transactions/$id" params={{ id: tx.id }} className="conv">
                {body}
              </Link>
            ) : (
              <>
                <Link to="/items/$id" params={{ id: it.id }} className="conv">
                  {body}
                </Link>
                <Link to="/items/$id/edit" params={{ id: it.id }} className="btn btn-sub">
                  {t("編集")}
                </Link>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
