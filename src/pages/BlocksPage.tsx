import { createLazyRoute, Link } from "@tanstack/react-router";
import { useMe } from "../lib/useAuth";
import { t } from "../lib/i18n";
import { BlockList } from "../components/Block";
import { PeopleTabs } from "../components/People";

export const Route = createLazyRoute("/me/blocks")({ component: BlocksPage });

/** ブロック中のユーザー（マイページから開く）。 */
function BlocksPage() {
  const { auth } = useMe();
  if (auth.status === "out") {
    return (
      <p>
        <Link to="/login" search={{ next: "/me/blocks" }}>{t("ログイン")}</Link>
        {t("するとブロック中のユーザーを見られます。")}
      </p>
    );
  }
  return (
    <div className="form">
      <h1>{t("ブロック中")}</h1>
      <PeopleTabs current="blocks" />
      <p className="muted" style={{ fontSize: 14, marginTop: 0 }}>
        {t("ブロックしている相手とは、お互いにコメント・メッセージ・購入・フォローができません。")}
      </p>
      {auth.status === "in" ? <BlockList uid={auth.uid} /> : <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />}
    </div>
  );
}
