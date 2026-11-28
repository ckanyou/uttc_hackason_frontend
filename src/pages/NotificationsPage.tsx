import { useEffect } from "react";
import { createLazyRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api, type Notification } from "../lib/api";
import { notificationsQuery, queryClient } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { dateFmt, t } from "../lib/i18n";

export const Route = createLazyRoute("/notifications")({ component: NotificationsPage });

const text: Record<Notification["type"], (n: Notification) => string> = {
  like: (n) => t("{who} さんが「{item}」にいいねしました", { who: n.actorNickname ?? t("誰か"), item: n.itemTitle ?? t("商品") }),
  comment: (n) => t("{who} さんが「{item}」にコメントしました", { who: n.actorNickname ?? t("誰か"), item: n.itemTitle ?? t("商品") }),
  purchase: (n) =>
    t("「{item}」が {who} さんに購入されました。発送の準備をしてください", { who: n.actorNickname ?? t("誰か"), item: n.itemTitle ?? t("商品") }),
  review: (n) => t("{who} さんから「{item}」の取引コメントが届きました", { who: n.actorNickname ?? t("取引相手"), item: n.itemTitle ?? t("取引") }),
  shipped: (n) => t("「{item}」が発送されました。届いたら受け取りの操作をしてください", { item: n.itemTitle ?? t("商品") }),
  received: (n) => t("{who} さんが「{item}」を受け取りました。取引が完了しました", { who: n.actorNickname ?? t("購入者"), item: n.itemTitle ?? t("商品") }),
  cancel: (n) => t("{who} さんが「{item}」の取引をキャンセルしました", { who: n.actorNickname ?? t("取引相手"), item: n.itemTitle ?? t("商品") }),
};

function NotificationsPage() {
  const { auth, me } = useMe();
  const uid = auth.status === "in" ? auth.uid : "";
  const q = useQuery({ ...notificationsQuery(uid), enabled: !!me.data });
  const hasUnread = !!q.data?.some((n) => !n.read);

  // 開いたら既読にする。一覧は「未読だった印」を残したまま表示し、ヘッダーの数だけ消す
  useEffect(() => {
    if (!hasUnread) return;
    void api.readNotifications().then(() => queryClient.invalidateQueries({ queryKey: ["badges"] }));
  }, [hasUnread]);

  if (auth.status === "out") {
    return (
      <p>
        <Link to="/login" search={{ next: "/notifications" }}>{t("ログイン")}</Link>
        {t("するとお知らせを見られます。")}
      </p>
    );
  }
  if (!q.data) {
    if (q.isError) return <p className="err">{t("お知らせを読み込めませんでした。")}</p>;
    return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  }
  return (
    <div className="form">
      <h1>{t("お知らせ")}</h1>
      {q.data.length === 0 ? (
        <p className="muted">{t("お知らせはまだありません。")}</p>
      ) : (
        <ul className="convs">
          {q.data.map((n) => (
            <li key={n.id} className="conv">
              <Link
                {...(n.transactionId
                  ? { to: "/transactions/$id", params: { id: n.transactionId } }
                  : { to: "/items/$id", params: { id: n.itemId ?? "" } })}
                className="conv-body"
              >
                <span>
                  {!n.read && <span className="count" aria-label={t("未読")} />}
                  {text[n.type]?.(n) ?? t("お知らせ")}
                </span>
                <span className="muted">{dateFmt({ dateStyle: "short", timeStyle: "short" }).format(new Date(n.createdAt))}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
