import { createLazyRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { queryClient } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { t } from "../lib/i18n";
import { Avatar } from "../components/Avatar";
import { PeopleTabs, ScrollList } from "../components/People";

export const Route = createLazyRoute("/me/following")({ component: FollowingPage });

/** フォロー中のユーザー（マイページから開く）。その人が出品するとお知らせが届く。 */
function FollowingPage() {
  const { auth } = useMe();
  if (auth.status === "out") {
    return (
      <p>
        <Link to="/login" search={{ next: "/me/following" }}>{t("ログイン")}</Link>
        {t("するとフォロー中のユーザーを見られます。")}
      </p>
    );
  }
  return (
    <div className="form">
      <h1>{t("フォロー中")}</h1>
      <PeopleTabs current="following" />
      <p className="muted" style={{ fontSize: 14, marginTop: 0 }}>
        {t("フォローしている人が出品すると、お知らせが届きます。")}
      </p>
      {auth.status === "in" ? <FollowingList uid={auth.uid} /> : <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />}
    </div>
  );
}

function FollowingList({ uid }: { uid: string }) {
  const q = useQuery({ queryKey: ["myFollowing", uid], queryFn: ({ signal }) => api.myFollowing(signal), staleTime: 30_000 });
  const unfollow = useMutation({
    mutationFn: (id: string) => api.setFollow(id, false),
    onSuccess: (_, id) => {
      queryClient.setQueryData(["follow", id], false);
      void queryClient.invalidateQueries({ queryKey: ["myFollowing"] });
    },
  });
  if (!q.data) {
    if (q.isError) return <p className="err">{t("読み込めませんでした。")}</p>;
    return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  }
  if (q.data.length === 0) {
    return (
      <p className="muted">
        {t("まだ誰もフォローしていません。出品者のプロフィールから「フォローする」を押せます。")}
      </p>
    );
  }
  return (
    <>
      <p className="muted" style={{ fontSize: 14 }}>
        {t("{n} 人", { n: q.data.length })}
      </p>
      <ScrollList label={t("フォロー中のユーザー")}>
        {q.data.map((u) => (
          <li key={u.id} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 56 }}>
            <Link to="/users/$id" params={{ id: u.id }} style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minHeight: 44 }}>
              <Avatar url={u.avatarUrl} name={u.nickname} size={32} />
              <span>
                {u.nickname}
                <span className="muted" style={{ fontSize: 13 }}>
                  {" "}
                  {t("出品中 {n} 件", { n: u.onSale })}
                </span>
              </span>
            </Link>
            <button type="button" className="btn btn-sub" style={{ padding: "0 12px", fontSize: 14 }} onClick={() => unfollow.mutate(u.id)} disabled={unfollow.isPending}>
              {t("フォローをやめる")}
            </button>
          </li>
        ))}
      </ScrollList>
    </>
  );
}
