import { Link } from "@tanstack/react-router";
import { useAuth } from "../lib/useAuth";

export function Header() {
  const auth = useAuth();
  const signedIn = auth.status !== "out"; // 復元中（loading）も「ログイン済み」の見た目にしてちらつかせない

  return (
    <header className="hdr">
      <Link to="/" className="logo">
        UTTCフリマ
      </Link>
      <nav aria-label="メイン">
        <Link to="/">さがす</Link>
        {signedIn && <Link to="/sell">出品</Link>}
        {signedIn && <Link to="/messages">メッセージ</Link>}
        <Link to="/login">{signedIn ? "マイページ" : "ログイン"}</Link>
      </nav>
    </header>
  );
}
