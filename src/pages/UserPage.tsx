import { createLazyRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../lib/api";
import { userItemsQuery, userQuery, userReviewsQuery } from "../lib/queries";
import { ItemCard } from "../components/ItemCard";
import { Avatar } from "../components/Avatar";
import { useMe } from "../lib/useAuth";
import { t } from "../lib/i18n";
import { Report } from "../components/Report";
import { BlockButton } from "../components/Block";
import { FollowButton } from "../components/Follow";

export const Route = createLazyRoute("/users/$id")({ component: UserPage });

function UserPage() {
  const { id } = Route.useParams();
  const { me } = useMe();
  const p = useQuery(userQuery(id));
  const items = useQuery(userItemsQuery(id));
  const reviews = useQuery(userReviewsQuery(id));

  if (p.isError) {
    const nf = p.error instanceof ApiError && p.error.status === 404;
    return <p className="err">{nf ? t("ユーザーが見つかりません。") : t("読み込めませんでした。")}</p>;
  }
  if (!p.data) return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  const u = p.data;

  return (
    <div>
      <section className="profile">
        <Avatar url={u.avatarUrl} name={u.nickname} size={72} />
        <div>
          <h1>{u.nickname}</h1>
          <p className="muted">
            {t("取引コメント {comments}件・取引完了 {sold}件・出品中 {onSale}件", { comments: u.comments, sold: u.sold, onSale: u.onSale })}
          </p>
          <p className="muted" style={{ marginTop: 0 }}>
            {t("フォロワー {followers}人・フォロー {following}人", { followers: u.followers ?? 0, following: u.following ?? 0 })}
          </p>
          {me.data?.id === u.id && (
            <Link to="/login" className="muted">
              {t("プロフィールを編集する")}
            </Link>
          )}
          {me.data && me.data.id !== u.id && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <FollowButton userId={u.id} />
              <BlockButton userId={u.id} nickname={u.nickname} />
              <Report targetType="user" targetId={u.id} />
            </div>
          )}
        </div>
      </section>
      {u.bio && <p className="bio">{u.bio}</p>}

      <h2>{t("出品")}</h2>
      {items.data?.length === 0 && <p className="muted">{t("出品はまだありません。")}</p>}
      {items.data && items.data.length > 0 && (
        <ul className="grid">
          {items.data.map((it) => (
            <li key={it.id}>
              <ItemCard item={it} />
            </li>
          ))}
        </ul>
      )}

      <h2>{t("取引コメント")}</h2>
      {reviews.data?.length === 0 && <p className="muted">{t("まだ取引コメントはありません。")}</p>}
      {reviews.data && reviews.data.length > 0 && (
        <ul className="comment-list">
          {reviews.data.map((r) => (
            <li key={r.id}>
              <span className="muted">
                <Link to="/users/$id" params={{ id: r.reviewerId }}>{r.reviewerNickname}</Link>{" "}
                {r.as === "seller" ? t("さん（出品者として）") : t("さん（購入者として）")}・「{r.itemTitle}」
              </span>
              {r.comment && <p>{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
