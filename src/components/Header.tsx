import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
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
  // オンライン表示: 画面を閉じる・別のタブに移ったらすぐ「オフライン」、戻ったら（未読の確認の通信で）「オンライン」
  useEffect(() => {
    if (!registered) return;
    const on = () => {
      if (document.hidden) void api.offline().catch(() => {});
      else void badges.refetch();
    };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch は毎回同じ働き
  }, [registered]);

  return (
    <header className="hdr">
      <BackButton />
      <Link to="/" className="logo">
        {t("UTTCフリマ")}
      </Link>
      <nav aria-label={t("メイン")}>
        <Link to="/search">{t("さがす")}</Link>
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
