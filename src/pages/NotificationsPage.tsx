import { useEffect } from "react";
import { createLazyRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api, type Notification } from "../lib/api";
import { notificationsQuery, queryClient } from "../lib/queries";
import { useMe } from "../lib/useAuth";

export const Route = createLazyRoute("/notifications")({ component: NotificationsPage });

const text: Record<Notification["type"], (n: Notification) => string> = {
  like: (n) => `${n.actorNickname ?? "誰か"} さんが「${n.itemTitle ?? "商品"}」にいいねしました`,
  comment: (n) => `${n.actorNickname ?? "誰か"} さんが「${n.itemTitle ?? "商品"}」にコメントしました`,
  purchase: (n) => `「${n.itemTitle ?? "商品"}」が ${n.actorNickname ?? "誰か"} さんに購入されました。発送の準備をしてください`,
  review: (n) => `${n.actorNickname ?? "取引相手"} さんから「${n.itemTitle ?? "取引"}」の取引コメントが届きました`,
  shipped: (n) => `「${n.itemTitle ?? "商品"}」が発送されました。届いたら受け取りの操作をしてください`,
  received: (n) => `${n.actorNickname ?? "購入者"} さんが「${n.itemTitle ?? "商品"}」を受け取りました。取引が完了しました`,
  cancel: (n) => `${n.actorNickname ?? "取引相手"} さんが「${n.itemTitle ?? "商品"}」の取引をキャンセルしました`,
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
        <Link to="/login" search={{ next: "/notifications" }}>ログイン</Link>するとお知らせを見られます。
      </p>
    );
  }
  if (!q.data) {
    if (q.isError) return <p className="err">お知らせを読み込めませんでした。</p>;
    return <div className="skel" aria-busy="true" aria-label="読み込み中" />;
  }
  return (
    <div className="form">
      <h1>お知らせ</h1>
      {q.data.length === 0 ? (
        <p className="muted">お知らせはまだありません。</p>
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
                  {!n.read && <span className="count" aria-label="未読" />}
                  {text[n.type]?.(n) ?? "お知らせ"}
                </span>
                <span className="muted">{new Date(n.createdAt).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" })}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
