import { createLazyRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { conversationsQuery } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { safeImageUrl } from "../lib/format";
import { dateFmt, t } from "../lib/i18n";

export const Route = createLazyRoute("/messages")({ component: MessagesPage });

const timeFmt = () => dateFmt({ month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

function MessagesPage() {
  const { auth, me } = useMe();
  const uid = auth.status === "in" ? auth.uid : "";
  const q = useQuery({ ...conversationsQuery(uid), enabled: !!me.data });

  if (auth.status === "out" || me.data === null) return <Navigate to="/login" search={{ next: "/messages" }} replace />;
  if (q.isPending) return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  if (q.isError) return <p className="err">{t("メッセージを読み込めませんでした。")}</p>;

  return (
    <>
      <h1>{t("メッセージ")}</h1>
      {q.data.length === 0 ? (
        <p className="muted">{t("まだメッセージはありません。商品の詳細画面の「出品者に質問する」から始められます。")}</p>
      ) : (
        <ul className="convs">
          {q.data.map((c) => {
            const img = safeImageUrl(c.itemThumbnail);
            return (
              <li key={c.id}>
                <Link to="/messages/$id" params={{ id: c.id }} className={`conv${c.unread ? " conv-unread" : ""}`}>
                  <span className="conv-thumb">{img && <img src={img} alt="" width={56} height={56} loading="lazy" decoding="async" />}</span>
                  <span className="conv-body">
                    <span className="conv-head">
                      <strong>{c.otherNickname}</strong>
                      <span className="muted">{c.role === "seller" ? t("購入希望") : t("出品者")}</span>
                      <time className="muted" dateTime={c.lastMessageAt}>{timeFmt().format(new Date(c.lastMessageAt))}</time>
                    </span>
                    <span className="conv-item muted">{c.itemTitle}</span>
                    <span className="conv-last">{c.lastMessage || t("（まだメッセージはありません）")}</span>
                  </span>
                  {c.unread && <span className="badge" aria-label={t("未読")}>●</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
