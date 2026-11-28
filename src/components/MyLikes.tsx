import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { likedItemsQuery } from "../lib/queries";
import { formatPrice, safeImageUrl } from "../lib/format";
import { t } from "../lib/i18n";

/** マイページの「いいねした商品」。 */
export function MyLikes({ uid }: { uid: string }) {
  const q = useQuery(likedItemsQuery(uid));
  if (q.isPending) return <div className="skel" style={{ minHeight: 80 }} aria-busy="true" aria-label={t("読み込み中")} />;
  if (q.isError) return <p className="err">{t("いいねした商品を読み込めませんでした。")}</p>;
  return (
    <section>
      {q.data.length === 0 ? (
        <p className="muted">{t("まだありません。商品ページの ♡ を押すとここに並びます。")}</p>
      ) : (
        <ul className="convs">
          {q.data.map((it) => {
            const img = safeImageUrl(it.thumbnail);
            return (
              <li key={it.id} className="conv">
                <Link to="/items/$id" params={{ id: it.id }} className="conv-thumb">
                  {img && <img src={img} alt="" width={56} height={56} loading="lazy" decoding="async" />}
                </Link>
                <Link to="/items/$id" params={{ id: it.id }} className="conv-body">
                  <strong className="conv-item">{it.title}</strong>
                  <span className="muted">
                    {formatPrice(it.price)}
                    {it.status !== "on_sale" && t("・売り切れ")}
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
