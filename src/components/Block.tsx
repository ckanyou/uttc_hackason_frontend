import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { api } from "../lib/api";
import { queryClient } from "../lib/queries";
import { dateFmt, t } from "../lib/i18n";
import { Avatar } from "./Avatar";

/** ブロックしている / されているときに出す文言（購入・コメント・DM でサーバーが "blocked" を返したとき）。 */
export const blockedMessage = () => t("この相手とはブロック中のため、取引やメッセージができません。");

/**
 * プロフィール画面の「ブロックする / ブロックを解除」。ブロックすると、お互いにコメント・メッセージ・購入ができなくなる。
 * 押し間違いを防ぐため、ブロックするときだけ画面内で2段階の確認をする。
 */
export function BlockButton({ userId, nickname }: { userId: string; nickname: string }) {
  const q = useQuery({ queryKey: ["block", userId], queryFn: ({ signal }) => api.blockState(userId, signal), staleTime: 60_000 });
  const [confirm, setConfirm] = useState(false);
  const set = useMutation({
    mutationFn: (on: boolean) => api.setBlock(userId, on),
    onSuccess: (on) => {
      queryClient.setQueryData(["block", userId], on);
      void queryClient.invalidateQueries({ queryKey: ["myBlocks"] });
      setConfirm(false);
    },
  });
  if (q.data === undefined) return null;
  if (q.data) {
    return (
      <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span className="muted" style={{ fontSize: 14 }}>{t("ブロック中")}</span>
        <button type="button" className="btn btn-sub" onClick={() => set.mutate(false)} disabled={set.isPending}>
          {t("ブロックを解除")}
        </button>
      </span>
    );
  }
  if (confirm) {
    return (
      <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 14 }}>
        {t("{name} さんをブロックすると、お互いにコメント・メッセージ・購入ができなくなります。", { name: nickname })}
        <button type="button" className="btn btn-sub" onClick={() => set.mutate(true)} disabled={set.isPending}>
          {t("ブロックする")}
        </button>
        <button type="button" className="linkish" onClick={() => setConfirm(false)}>
          {t("やめる")}
        </button>
        {set.isError && <span className="err-inline">{t("できませんでした。")}</span>}
      </span>
    );
  }
  return (
    <button type="button" className="linkish" style={{ color: "var(--c-sub)" }} onClick={() => setConfirm(true)}>
      {t("このユーザーをブロックする")}
    </button>
  );
}

/** マイページの「ブロックしたユーザー」。人数が0なら何も出さない。 */
export function MyBlocks({ uid }: { uid: string }) {
  const q = useQuery({ queryKey: ["myBlocks", uid], queryFn: ({ signal }) => api.myBlocks(signal), staleTime: 60_000 });
  const unblock = useMutation({
    mutationFn: (id: string) => api.setBlock(id, false),
    onSuccess: (_, id) => {
      queryClient.setQueryData(["block", id], false);
      void queryClient.invalidateQueries({ queryKey: ["myBlocks"] });
    },
  });
  if (!q.data || q.data.length === 0) return null;
  return (
    <section aria-labelledby="blocks-h" style={{ margin: "24px 0" }}>
      <h2 id="blocks-h" style={{ fontSize: 18 }}>
        {t("ブロックしたユーザー")}
      </h2>
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
        {q.data.map((u) => (
          <li key={u.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Link to="/users/$id" params={{ id: u.id }} style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minHeight: 44 }}>
              <Avatar url={u.avatarUrl} name={u.nickname} size={32} />
              <span>
                {u.nickname}
                <span className="muted" style={{ fontSize: 13 }}>
                  {" "}
                  {t("{date} にブロック", { date: dateFmt({ dateStyle: "medium" }).format(new Date(u.blockedAt)) })}
                </span>
              </span>
            </Link>
            <button type="button" className="btn btn-sub" onClick={() => unblock.mutate(u.id)} disabled={unblock.isPending}>
              {t("解除")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
