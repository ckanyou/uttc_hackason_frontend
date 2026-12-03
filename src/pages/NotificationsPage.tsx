import { useEffect } from "react";
import { createLazyRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api, type Notification } from "../lib/api";
import { notificationsQuery, queryClient } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { dateFmt, t } from "../lib/i18n";
import { formatPrice } from "../lib/format";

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
  new_item: (n) =>
    t("{who} さんが「{item}」を {price} で出品しました", {
      who: n.actorNickname ?? t("フォロー中の人"),
      item: n.itemTitle ?? t("商品"),
      price: formatPrice(n.price ?? 0),
    }),
  hidden: (n) => t("「{item}」は複数の通報があったため非公開になりました", { item: n.itemTitle ?? t("商品") }),
  price_drop: (n) =>
    t("いいねした「{item}」が {prev} から {price} に値下げされました", {
      item: n.itemTitle ?? t("商品"),
      prev: formatPrice(n.prevPrice ?? 0),
      price: formatPrice(n.price ?? 0),
    }),
  bid: (n) => t("「{item}」に {price} の入札がありました", { item: n.itemTitle ?? t("商品"), price: formatPrice(n.price ?? 0) }),
  outbid: (n) => t("「{item}」で {price} の入札があり、最高額ではなくなりました", { item: n.itemTitle ?? t("商品"), price: formatPrice(n.price ?? 0) }),
  auction_won: (n) => t("「{item}」を {price} で落札しました。購入手続きをしてください", { item: n.itemTitle ?? t("商品"), price: formatPrice(n.price ?? 0) }),
  auction_sold: (n) =>
    t("「{item}」が {who} さんに {price} で落札されました", { item: n.itemTitle ?? t("商品"), who: n.actorNickname ?? t("誰か"), price: formatPrice(n.price ?? 0) }),
  auction_unsold: (n) => t("「{item}」のオークションは入札なしで終了しました。編集から出品し直せます", { item: n.itemTitle ?? t("商品") }),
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
                  : n.type === "hidden" // 非公開になった商品は開けないので、マイページ（出品履歴）へ
                    ? { to: "/login", search: { tab: "selling" } }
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
