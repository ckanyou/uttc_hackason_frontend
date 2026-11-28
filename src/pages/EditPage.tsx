import { createLazyRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { itemQuery } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { SellFormView } from "./SellPage";
import { t } from "../lib/i18n";

export const Route = createLazyRoute("/items/$id/edit")({ component: EditPage });

function EditPage() {
  const { id } = Route.useParams();
  const { auth, me } = useMe();
  const q = useQuery(itemQuery(id));
  if (auth.status === "out" || me.data === null) return <Navigate to="/login" search={{ next: `/items/${id}/edit` }} replace />;
  if (q.isError) return <p className="err">{t("商品が見つかりません。")}</p>;
  if (!q.data || !me.data || !q.data.sellerId) return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  if (q.data.sellerId !== me.data.id) return <p className="err">{t("自分の商品だけ編集できます。")}</p>;
  if (q.data.status !== "on_sale") {
    return (
      <p className="err">
        {t("購入された商品は編集できません。")}
        <Link to="/items/$id" params={{ id }}>{t("商品に戻る")}</Link>
      </p>
    );
  }
  // key: 別の商品の編集に移ったら、フォームを作り直す（前の入力を持ち越さない）
  return <SellFormView key={q.data.id} initial={q.data} />;
}
