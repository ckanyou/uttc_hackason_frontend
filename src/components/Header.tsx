import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMe } from "../lib/useAuth";
import { badgesQuery } from "../lib/queries";

export function Header() {
  const { auth, me } = useMe();
  const signedIn = auth.status !== "out"; // 復元中（loading）も「ログイン済み」の見た目にしてちらつかせない
  const uid = auth.status === "in" ? auth.uid : "";
  // 登録が済んでからだけ数える（未登録だと 403 になる）
  const badges = useQuery({ ...badgesQuery(uid), enabled: !!me.data });

  return (
    <header className="hdr">
      <Link to="/" className="logo">
        UTTCフリマ
      </Link>
      <nav aria-label="メイン">
        <Link to="/">さがす</Link>
        {signedIn && <Link to="/sell">出品</Link>}
        {signedIn && (
          <Link to="/messages">
            メッセージ
            <Count n={badges.data?.unreadMessages} label="件の未読" />
          </Link>
        )}
        {signedIn && (
          <Link to="/notifications">
            お知らせ
            <Count n={badges.data?.notifications} label="件の未読のお知らせ" />
          </Link>
        )}
        <Link to="/login">
          {signedIn ? "マイページ" : "ログイン"}
          <Count n={badges.data?.myTurn} label="件の取引があなたの番" />
        </Link>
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
