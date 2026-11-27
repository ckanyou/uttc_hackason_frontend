import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { transactionsQuery } from "../lib/queries";
import { actionsFor, statusLabel } from "../lib/transaction";
import { formatPrice, safeImageUrl } from "../lib/format";

/** マイページの「購入した / 出品した」取引の一覧。自分が操作する番のものに印を付ける。 */
export function MyTransactions({ uid }: { uid: string }) {
  const [tab, setTab] = useState<"buying" | "selling">("buying");
  const q = useQuery(transactionsQuery(uid, tab));

  return (
    <section>
      <h2>取引</h2>
      <div className="tabs" role="tablist">
        {(["buying", "selling"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === "buying" ? "購入した" : "出品した"}
          </button>
        ))}
      </div>
      {q.isPending ? (
        <div className="skel" style={{ minHeight: 80 }} aria-busy="true" aria-label="読み込み中" />
      ) : q.isError ? (
        <p className="err">取引を読み込めませんでした。</p>
      ) : q.data.length === 0 ? (
        <p className="muted">{tab === "buying" ? "まだ購入した商品はありません。" : "まだ売れた商品はありません。"}</p>
      ) : (
        <ul className="convs">
          {q.data.map((t) => {
            const img = safeImageUrl(t.itemThumbnail);
            const myTurn = actionsFor(t.status, t.role).some((a) => a !== "cancel");
            return (
              <li key={t.id}>
                <Link to="/transactions/$id" params={{ id: t.id }} className="conv">
                  <span className="conv-thumb">{img && <img src={img} alt="" width={56} height={56} loading="lazy" decoding="async" />}</span>
                  <span className="conv-body">
                    <span className="conv-head">
                      <strong className="conv-item">{t.itemTitle}</strong>
                      {myTurn && <span className="turn">あなたの番</span>}
                    </span>
                    <span className="muted">
                      {formatPrice(t.price)}・{statusLabel[t.status]}・{t.otherNickname}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
