import { useEffect, useState, type FormEvent } from "react";
import { createLazyRoute, getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../lib/api";
import { devLogin, firebaseEnabled, loadFirebase, loginWithGoogle, logout } from "../lib/auth";
import { meQuery } from "../lib/queries";
import { safeNext, useMe } from "../lib/useAuth";
import { useQuery } from "@tanstack/react-query";
import { isMyTurn, PurchaseHistory } from "../components/MyTransactions";
import { SellingHistory } from "../components/MyItems";
import { MyLikes } from "../components/MyLikes";
import { transactionsQuery } from "../lib/queries";
import { setMyIdHint } from "../lib/myid";
import { ProfileForm } from "../components/ProfileForm";
import { t } from "../lib/i18n";

export const Route = createLazyRoute("/login")({ component: LoginPage });
const routeApi = getRouteApi("/login");

function LoginPage() {
  const { auth, me } = useMe();
  const { next, tab } = routeApi.useSearch();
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
    return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  }
  if (auth.status === "out") return firebaseEnabled ? <GoogleLogin /> : <DevLogin />;
  if (me.isError) return <p className="err">{t("ユーザー情報を読み込めませんでした。時間をおいて再度お試しください。")}</p>;
  if (me.data === null) return <RegisterForm uid={auth.uid} />;

  return (
    <div className="mypage">
      <div className="mypage-head">
        <h1>{t("マイページ")}</h1>
        <Link to="/sell" className="btn">
          {t("出品する")}
        </Link>
      </div>
      {me.data && <ProfileForm uid={auth.uid} me={me.data} />}
      {auth.email && <p className="muted">{t("{email} でログイン中", { email: auth.email })}</p>}
      <MyTabs uid={auth.uid} tab={tab ?? "buying"} />
      <nav className="chips" aria-label={t("フォロー・ブロック")} style={{ margin: "24px 0" }}>
        <Link to="/me/following" className="chip">
          {t("フォロー中のユーザー")} ›
        </Link>
        <Link to="/me/blocks" className="chip">
          {t("ブロック中のユーザー")} ›
        </Link>
      </nav>
      <button className="btn btn-sub" onClick={() =>
          void logout().then(() => {
            qc.removeQueries({ queryKey: ["me"] }); // 共用 PC で次の人に情報を残さない
            qc.removeQueries({ queryKey: ["badges"] });
            setMyIdHint(null);
            for (const k of ["notifications", "like", "likedItems"]) qc.removeQueries({ queryKey: [k] });
            return navigate({ to: "/" });
          })
        }>
        {t("ログアウト")}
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
            ? t("ポップアップがブロックされました。ブラウザの設定で許可してください。")
            : t("ログインできませんでした。時間をおいて再度お試しください。"),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form">
      <h1>{t("ログイン")}</h1>
      <p className="muted">{t("Google アカウントでログインします。パスワードはこのサイトに送られません。")}</p>
      <button className="btn" onClick={() => void onClick()} disabled={busy}>
        {busy ? t("ログイン中…") : t("Google でログイン")}
      </button>
      {error && <p className="err">{error}</p>}
    </div>
  );
}

function RegisterForm({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await api.register({ nickname: nickname.trim() });
      qc.setQueryData(meQuery(uid).queryKey, u);
    } catch (err) {
      setError(err instanceof ApiError && err.field === "nickname" ? t("ニックネームは1〜20文字です。") : t("登録できませんでした。"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={(e) => void onSubmit(e)}>
      <h1>{t("はじめに")}</h1>
      <p className="muted">{t("取引相手に表示される名前を決めてください。")}</p>
      <label htmlFor="nick">{t("ニックネーム（20文字まで）")}</label>
      <input id="nick" required maxLength={20} value={nickname} onChange={(e) => setNickname(e.target.value)} />
      <button className="btn" type="submit" disabled={busy || !nickname.trim()}>
        {busy ? t("登録中…") : t("登録する")}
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
      <h1>{t("ログイン（開発用）")}</h1>
      <label htmlFor="uid">{t("好きな ID")}</label>
      <input id="uid" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
      <button className="btn" type="submit">
        {t("ログイン")}
      </button>
    </form>
  );
}

const TABS = [
  { key: "buying", label: "購入履歴" },
  { key: "selling", label: "出品履歴" },
  { key: "likes", label: "いいねした商品" },
] as const;

/**
 * 購入履歴・出品履歴・いいねした商品を横に並べて切り替える。開いているタブは URL（?tab=）に持つので、
 * 取引画面から戻っても同じタブが開く。「あなたの番」の取引があるタブには数を出す。
 */
function MyTabs({ uid, tab }: { uid: string; tab: "buying" | "selling" | "likes" }) {
  const navigate = useNavigate();
  const buying = useQuery(transactionsQuery(uid, "buying"));
  const selling = useQuery(transactionsQuery(uid, "selling"));
  const turns = {
    buying: buying.data?.filter(isMyTurn).length ?? 0,
    selling: selling.data?.filter(isMyTurn).length ?? 0,
    likes: 0,
  };
  return (
    <section>
      <div className="tabs" role="tablist" aria-label={t("マイページ")}>
        {TABS.map((x) => (
          <button
            key={x.key}
            id={`tab-${x.key}`}
            role="tab"
            aria-selected={tab === x.key}
            aria-controls="mypage-panel"
            onClick={() => void navigate({ to: "/login", search: x.key === "buying" ? {} : { tab: x.key }, replace: true })}
          >
            {t(x.label)}
            {turns[x.key] > 0 && (
              <span className="count" aria-label={t("{n}件があなたの番", { n: turns[x.key] })}>
                {turns[x.key]}
              </span>
            )}
          </button>
        ))}
      </div>
      <div id="mypage-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "buying" && <PurchaseHistory uid={uid} />}
        {tab === "selling" && <SellingHistory uid={uid} />}
        {tab === "likes" && <MyLikes uid={uid} />}
      </div>
    </section>
  );
}
