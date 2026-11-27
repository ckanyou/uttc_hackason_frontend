import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { myItemsQuery } from "../lib/queries";
import { formatPrice, safeImageUrl } from "../lib/format";

const statusLabel: Record<string, string> = { on_sale: "出品中", trading: "取引中", sold: "売り切れ" };

/** マイページの「出品した商品」。出品中なら編集できる。 */
export function MyItems({ uid }: { uid: string }) {
  const q = useQuery(myItemsQuery(uid));
  if (q.isPending) return <div className="skel" style={{ minHeight: 80 }} aria-busy="true" aria-label="読み込み中" />;
  if (q.isError) return <p className="err">出品した商品を読み込めませんでした。</p>;
  return (
    <section>
      <h2>出品した商品</h2>
      {q.data.length === 0 ? (
        <p className="muted">
          まだ出品していません。<Link to="/sell">出品する</Link>
        </p>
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
                    {formatPrice(it.price)}・{statusLabel[it.status] ?? it.status}
                  </span>
                </Link>
                {it.status === "on_sale" && (
                  <Link to="/items/$id/edit" params={{ id: it.id }} className="btn btn-sub">
                    編集
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
