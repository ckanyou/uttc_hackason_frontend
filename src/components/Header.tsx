import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, sendOfflineOnUnload } from "../lib/api";
import { useMe } from "../lib/useAuth";
import { badgesQuery } from "../lib/queries";
import { setLang, t, useLang } from "../lib/i18n";

export function Header() {
  const { auth, me } = useMe();
  const signedIn = auth.status !== "out"; // 復元中（loading）も「ログイン済み」の見た目にしてちらつかせない
  const uid = auth.status === "in" ? auth.uid : "";
  // 登録が済んでからだけ数える（未登録だと 403 になる）
  const badges = useQuery({ ...badgesQuery(uid), enabled: !!me.data });
  const registered = !!me.data;
  // オンライン表示: アプリを開いている間はオンライン（開いた・戻った瞬間に知らせ、あとは30秒ごと）。
  // ページを閉じる・ほかのサイトに移ると、すぐオフライン。知らせが届かなくても90秒でオフラインになる
  useEffect(() => {
    if (!registered) return;
    const online = () => void api.online().catch(() => {});
    online();
    const h = setInterval(online, 30_000);
    const onVisible = () => {
      if (!document.hidden) online();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", sendOfflineOnUnload);
    return () => {
      clearInterval(h);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", sendOfflineOnUnload);
    };
  }, [registered]);

  return (
    <header className="hdr">
      <BackButton />
      <Link to="/" className="logo">
        {t("UTTCフリマ")}
      </Link>
      <nav aria-label={t("メイン")}>
        <Link to="/search">{t("さがす")}</Link>
        <Link to="/auctions">{t("オークション")}</Link>
        {signedIn && <Link to="/sell">{t("出品")}</Link>}
        {signedIn && (
          <Link to="/messages">
            {t("メッセージ")}
            <Count n={badges.data?.unreadMessages} label={t("件の未読")} />
          </Link>
        )}
        {signedIn && (
          <Link to="/notifications">
            {t("お知らせ")}
            <Count n={badges.data?.notifications} label={t("件の未読のお知らせ")} />
          </Link>
        )}
        <Link to="/login">
          {signedIn ? t("マイページ") : t("ログイン")}
          <Count n={badges.data?.myTurn} label={t("件の取引があなたの番")} />
        </Link>
        <LangToggle />
      </nav>
    </header>
  );
}

function Count({ n, label }: { n?: number; label: string }) {
  if (!n) return null;
  return (
    <span className="count" aria-label={`${n}${label}`}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** 日本語 / English の切り替え。押すと相手の言語の名前を出す（今の言語ではなく、切り替え先を示す）。 */
function LangToggle() {
  const lang = useLang();
  const next = lang === "ja" ? "en" : "ja";
  return (
    <button type="button" className="lang" lang={next} aria-label={next === "en" ? "Switch to English" : "日本語に切り替える"} onClick={() => void setLang(next)}>
      {next === "en" ? "EN" : "日本語"}
    </button>
  );
}

/** 戻る。ホームでは出さない。この画面から開いた（履歴が無い）ときはホームへ */
function BackButton() {
  const router = useRouter();
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (path === "/") return null;
  return (
    <button
      type="button"
      aria-label={t("戻る")}
      title={t("戻る")}
      onClick={() => (router.history.canGoBack() ? router.history.back() : void router.navigate({ to: "/" }))}
      style={{ minWidth: 44, minHeight: 44, marginLeft: -12, border: 0, background: "none", color: "inherit", fontSize: 20, cursor: "pointer" }}
    >
      ←
    </button>
  );
}
