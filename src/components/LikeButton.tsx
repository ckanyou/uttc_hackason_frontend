import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, type LikeState } from "../lib/api";
import { likeQuery, queryClient } from "../lib/queries";
import { t } from "../lib/i18n";

/**
 * いいね。押した瞬間に見た目を変え（楽観的更新）、失敗したら元に戻す。
 * 未ログインならログイン画面へ（戻り先付き）。
 */
export function LikeButton({ itemId, uid, count }: { itemId: string; uid: string; count: number }) {
  const key = likeQuery(uid, itemId).queryKey;
  const q = useQuery({ ...likeQuery(uid, itemId), enabled: !!uid });
  const m = useMutation({
    mutationFn: (on: boolean) => api.setLike(itemId, on),
    onMutate: async (on) => {
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<LikeState>(key);
      const base = prev?.likeCount ?? count;
      queryClient.setQueryData<LikeState>(key, { liked: on, likeCount: Math.max(0, base + (on ? 1 : -1)) });
      return { prev };
    },
    onError: (_e, _on, ctx) => queryClient.setQueryData(key, ctx?.prev),
    onSuccess: (st) => {
      queryClient.setQueryData(key, st);
      void queryClient.invalidateQueries({ queryKey: ["likedItems", uid] });
    },
  });

  if (!uid) {
    return (
      <Link to="/login" search={{ next: `/items/${itemId}` }} className="like" aria-label={t("ログインしていいねする（{n}件）", { n: count })}>
        ♡ {count}
      </Link>
    );
  }
  const liked = q.data?.liked ?? false;
  const n = q.data?.likeCount ?? count;
  return (
    <button
      type="button"
      className={liked ? "like on" : "like"}
      aria-pressed={liked}
      aria-label={liked ? t("いいねを取り消す（{n}件）", { n }) : t("いいねする（{n}件）", { n })}
      disabled={q.isPending || m.isPending}
      onClick={() => m.mutate(!liked)}
    >
      {liked ? "♥" : "♡"} {n}
    </button>
  );
}
