import { createLazyRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../lib/api";
import { userItemsQuery, userQuery, userReviewsQuery } from "../lib/queries";
import { ItemCard } from "../components/ItemCard";
import { Avatar } from "../components/Avatar";
import { useMe } from "../lib/useAuth";

export const Route = createLazyRoute("/users/$id")({ component: UserPage });

const ratingLabel = { 3: "良い", 2: "普通", 1: "残念" } as const;

function UserPage() {
  const { id } = Route.useParams();
  const { me } = useMe();
  const p = useQuery(userQuery(id));
  const items = useQuery(userItemsQuery(id));
  const reviews = useQuery(userReviewsQuery(id));

  if (p.isError) {
    const nf = p.error instanceof ApiError && p.error.status === 404;
    return <p className="err">{nf ? "ユーザーが見つかりません。" : "読み込めませんでした。"}</p>;
  }
  if (!p.data) return <div className="skel" aria-busy="true" aria-label="読み込み中" />;
  const u = p.data;
  const total = u.ratings.good + u.ratings.normal + u.ratings.bad;

  return (
    <div>
      <section className="profile">
        <Avatar url={u.avatarUrl} name={u.nickname} size={72} />
        <div>
          <h1>{u.nickname}</h1>
          <p className="muted">
            評価 {total}件（良い {u.ratings.good}・普通 {u.ratings.normal}・残念 {u.ratings.bad}）・取引完了 {u.sold}件・出品中 {u.onSale}件
          </p>
          {me.data?.id === u.id && (
            <Link to="/login" className="muted">
              プロフィールを編集する
            </Link>
          )}
        </div>
      </section>
      {u.bio && <p className="bio">{u.bio}</p>}

      <h2>出品</h2>
      {items.data?.length === 0 && <p className="muted">出品はまだありません。</p>}
      {items.data && items.data.length > 0 && (
        <ul className="grid">
          {items.data.map((it) => (
            <li key={it.id}>
              <ItemCard item={it} />
            </li>
          ))}
        </ul>
      )}

      <h2>受け取った評価</h2>
      {reviews.data?.length === 0 && <p className="muted">まだ評価はありません。</p>}
      {reviews.data && reviews.data.length > 0 && (
        <ul className="comment-list">
          {reviews.data.map((r) => (
            <li key={r.id}>
              <span className="muted">
                <strong>{ratingLabel[r.rating]}</strong>・
                <Link to="/users/$id" params={{ id: r.reviewerId }}>{r.reviewerNickname}</Link> さん（{r.as === "seller" ? "出品者" : "購入者"}として）・「{r.itemTitle}」
              </span>
              {r.comment && <p>{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
