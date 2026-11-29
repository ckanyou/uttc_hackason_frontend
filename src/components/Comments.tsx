import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import { commentsQuery, queryClient } from "../lib/queries";
import { blockedMessage } from "./Block";
import { dateFmt, t } from "../lib/i18n";

const MAX = 500;

/** 商品ページの公開コメント。本文はテキストとして表示する（HTML として解釈しない）。 */
export function Comments({ itemId, meId, sellerId, canPost }: { itemId: string; meId?: string; sellerId: string; canPost: boolean }) {
  const q = useQuery(commentsQuery(itemId));
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["comments", itemId] });
  const add = useMutation({
    mutationFn: (b: string) => api.addComment(itemId, b),
    onSuccess: (c) => {
      queryClient.setQueryData(commentsQuery(itemId).queryKey, (old) => [...(old ?? []), c]);
      setBody("");
      setError(null);
    },
    onError: (e) =>
      setError(
        e instanceof ApiError && e.code === "blocked"
          ? blockedMessage()
          : e instanceof ApiError && e.status === 409
            ? t("この商品にはもうコメントできません。")
            : t("送信できませんでした。"),
      ),
  });
  const del = useMutation({ mutationFn: (id: string) => api.deleteComment(id), onSettled: refresh });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const b = body.trim();
    if (b && b.length <= MAX && !add.isPending) add.mutate(b);
  };

  return (
    <section className="comments" aria-labelledby="comments-h">
      <h2 id="comments-h">
        {t("コメント")}
        {q.data && q.data.length > 0 ? `（${q.data.length}）` : ""}
      </h2>
      {q.isError && <p className="err">{t("コメントを読み込めませんでした。")}</p>}
      {q.data && q.data.length === 0 && <p className="muted">{t("まだコメントはありません。")}</p>}
      {q.data && q.data.length > 0 && (
        <ul className="comment-list">
          {q.data.map((c) => (
            <li key={c.id}>
              <span className="muted">
                <Link to="/users/$id" params={{ id: c.userId }}>{c.nickname}</Link>
                {c.userId === sellerId && t("（出品者）")}・{dateFmt({ dateStyle: "short", timeStyle: "short" }).format(new Date(c.createdAt))}
              </span>
              <p>{c.body}</p>
              {meId && (c.userId === meId || sellerId === meId) && (
                <button className="linkish" onClick={() => del.mutate(c.id)} disabled={del.isPending}>
                  {t("削除")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!meId ? (
        <p className="muted">
          <Link to="/login" search={{ next: `/items/${itemId}` }}>{t("ログイン")}</Link>
          {t("するとコメントできます。")}
        </p>
      ) : canPost ? (
        <form onSubmit={submit}>
          <label htmlFor="comment-body" className="muted">
            {t("コメント（誰でも読めます。個人的なやり取りはメッセージで）")}
          </label>
          <textarea id="comment-body" value={body} maxLength={MAX} rows={2} onChange={(e) => setBody(e.target.value)} />
          <button className="btn btn-sub" disabled={!body.trim() || add.isPending}>
            {add.isPending ? t("送信中…") : t("コメントする")}
          </button>
          {error && <span className="err-inline">{error}</span>}
        </form>
      ) : null}
    </section>
  );
}
