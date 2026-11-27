import { useEffect, useState, type FormEvent } from "react";
import { createLazyRoute, getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError, type Campus } from "../lib/api";
import { devLogin, firebaseEnabled, loadFirebase, loginWithGoogle, logout } from "../lib/auth";
import { meQuery } from "../lib/queries";
import { safeNext, useMe } from "../lib/useAuth";
import { MyTransactions } from "../components/MyTransactions";

export const Route = createLazyRoute("/login")({ component: LoginPage });
const routeApi = getRouteApi("/login");

const CAMPUS: { value: Campus; label: string }[] = [
  { value: "komaba", label: "駒場" },
  { value: "hongo", label: "本郷" },
  { value: "kashiwa", label: "柏" },
  { value: "", label: "指定しない" },
];

function LoginPage() {
  const { auth, me } = useMe();
  const { next } = routeApi.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();

  // ポップアップをブロックされないよう、ボタンを押す前に SDK を読み込んでおく
  useEffect(() => {
    if (firebaseEnabled) void loadFirebase().catch(() => undefined);
  }, []);

  // ログインも登録も済んでいて、戻り先があるならそこへ
  useEffect(() => {
    if (me.data && next) void navigate({ to: safeNext(next), replace: true });
  }, [me.data, next, navigate]);

  if (auth.status === "loading" || (auth.status === "in" && me.isPending)) {
    return <div className="skel" aria-busy="true" aria-label="読み込み中" />;
  }
  if (auth.status === "out") return firebaseEnabled ? <GoogleLogin /> : <DevLogin />;
  if (me.isError) return <p className="err">ユーザー情報を読み込めませんでした。時間をおいて再度お試しください。</p>;
  if (me.data === null) return <RegisterForm uid={auth.uid} />;

  return (
    <div className="form">
      <h1>マイページ</h1>
      <p>
        <strong>{me.data?.nickname}</strong> さんとしてログイン中
        {auth.email && <span className="muted">（{auth.email}）</span>}
      </p>
      <p>
        <Link to="/sell" className="btn">
          出品する
        </Link>
      </p>
      <MyTransactions uid={auth.uid} />
      <button className="btn btn-sub" onClick={() =>
          void logout().then(() => {
            qc.removeQueries({ queryKey: ["me"] }); // 共用 PC で次の人に情報を残さない
            return navigate({ to: "/" });
          })
        }>
        ログアウト
      </button>
    </div>
  );
}

function GoogleLogin() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onClick() {
    setBusy(true);
    setError(null);
    try {
      await loginWithGoogle();
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      // 自分でポップアップを閉じたときはエラーを出さない
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setError(
          code === "auth/popup-blocked"
            ? "ポップアップがブロックされました。ブラウザの設定で許可してください。"
            : "ログインできませんでした。時間をおいて再度お試しください。",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form">
      <h1>ログイン</h1>
      <p className="muted">Google アカウントでログインします。パスワードはこのサイトに送られません。</p>
      <button className="btn" onClick={() => void onClick()} disabled={busy}>
        {busy ? "ログイン中…" : "Google でログイン"}
      </button>
      {error && <p className="err">{error}</p>}
    </div>
  );
}

function RegisterForm({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const [nickname, setNickname] = useState("");
  const [campus, setCampus] = useState<Campus>("komaba");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await api.register({ nickname: nickname.trim(), campus });
      qc.setQueryData(meQuery(uid).queryKey, u);
    } catch (err) {
      setError(err instanceof ApiError && err.field === "nickname" ? "ニックネームは1〜20文字です。" : "登録できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={(e) => void onSubmit(e)}>
      <h1>はじめに</h1>
      <p className="muted">取引相手に表示される名前を決めてください。</p>
      <label htmlFor="nick">ニックネーム（20文字まで）</label>
      <input id="nick" required maxLength={20} value={nickname} onChange={(e) => setNickname(e.target.value)} />
      <label htmlFor="campus">よく使うキャンパス</label>
      <select id="campus" value={campus} onChange={(e) => setCampus(e.target.value as Campus)}>
        {CAMPUS.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      <button className="btn" type="submit" disabled={busy || !nickname.trim()}>
        {busy ? "登録中…" : "登録する"}
      </button>
      {error && <p className="err">{error}</p>}
    </form>
  );
}

/** 開発モード（Firebase の設定がないとき）だけ表示される。本番では使えない。 */
function DevLogin() {
  const [name, setName] = useState("");
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) devLogin(name.trim());
      }}
    >
      <h1>ログイン（開発用）</h1>
      <label htmlFor="uid">好きな ID</label>
      <input id="uid" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
      <button className="btn" type="submit">
        ログイン
      </button>
    </form>
  );
}
