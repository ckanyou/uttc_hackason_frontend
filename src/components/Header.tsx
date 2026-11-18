import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { getUid, onAuthChange } from "../lib/auth";

export function Header() {
  const [uid, setUid] = useState(getUid);
  useEffect(() => onAuthChange(setUid), []); // 戻り値で購読解除

  return (
    <header className="hdr">
      <Link to="/" className="logo">
        UTTCフリマ
      </Link>
      <nav aria-label="メイン">
        <Link to="/">さがす</Link>
        <Link to="/login">{uid ? "マイページ" : "ログイン"}</Link>
      </nav>
    </header>
  );
}
