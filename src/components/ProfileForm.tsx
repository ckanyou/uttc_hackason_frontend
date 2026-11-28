import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { api, ApiError, type User } from "../lib/api";
import { queryClient } from "../lib/queries";
import { Avatar } from "./Avatar";
import { t } from "../lib/i18n";

/** マイページのプロフィール編集。アイコンは選んだ瞬間に縮めてアップロードする。 */
export function ProfileForm({ uid, me }: { uid: string; me: User }) {
  const [open, setOpen] = useState(false);
  const [nickname, setNickname] = useState(me.nickname);
  const [bio, setBio] = useState(me.bio ?? "");
  const [avatarUrl, setAvatarUrl] = useState(me.avatarUrl ?? "");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => api.updateProfile({ nickname, bio, avatarUrl }),
    onSuccess: (u) => {
      queryClient.setQueryData(["me", uid], u);
      void queryClient.invalidateQueries({ queryKey: ["user", u.id] });
      setOpen(false);
      setError(null);
    },
    onError: (e) => setError(e instanceof ApiError && e.status === 400 ? t("入力を確認してください。") : t("保存できませんでした。")),
  });

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    setError(null);
    try {
      const { uploadAvatar } = await import("../lib/upload"); // 編集する人だけが読む
      setAvatarUrl(await uploadAvatar(f));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("画像を送れませんでした。"));
    } finally {
      setUploading(false);
    }
  };

  if (!open) {
    return (
      <section className="profile">
        <Avatar url={me.avatarUrl} name={me.nickname} size={56} />
        <div>
          <strong>{me.nickname}</strong>
          {me.bio && <p className="bio">{me.bio}</p>}
          <p>
            <button className="linkish" style={{ color: "var(--c-main)", fontSize: 14 }} onClick={() => setOpen(true)}>
              {t("プロフィールを編集")}
            </button>{" "}
            <Link to="/users/$id" params={{ id: me.id }} className="muted" style={{ display: "inline-flex", alignItems: "center", minHeight: 44 }}>
              {t("公開ページを見る")}
            </Link>
          </p>
        </div>
      </section>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!uploading) save.mutate();
  };
  return (
    <form className="form" onSubmit={submit}>
      <h2>{t("プロフィールを編集")}</h2>
      <label>
        {t("アイコン")}
        <span className="profile">
          <Avatar url={avatarUrl} name={nickname || "?"} size={56} />
          <input type="file" accept="image/*" onChange={(e) => void pick(e.target.files?.[0])} disabled={uploading} />
          {avatarUrl && (
            <button type="button" className="linkish" onClick={() => setAvatarUrl("")}>
              {t("外す")}
            </button>
          )}
        </span>
      </label>
      <label>
        {t("ニックネーム（20文字まで）")}
        <input value={nickname} maxLength={20} required onChange={(e) => setNickname(e.target.value)} />
      </label>
      <label>
        {t("自己紹介（300文字まで）")}
        <textarea value={bio} maxLength={300} rows={3} onChange={(e) => setBio(e.target.value)} />
      </label>
      <p>
        <button className="btn" disabled={uploading || save.isPending || !nickname.trim()}>
          {uploading ? t("画像を送信中…") : save.isPending ? t("保存中…") : t("保存する")}
        </button>{" "}
        <button type="button" className="btn btn-sub" onClick={() => setOpen(false)}>
          {t("やめる")}
        </button>
      </p>
      {error && <p className="err-inline">{error}</p>}
    </form>
  );
}
