import { useState, type FormEvent } from "react";
import { createLazyRoute, useNavigate } from "@tanstack/react-router";
import { request } from "../lib/api";
import { devLogin, getUid, logout } from "../lib/auth";

export const Route = createLazyRoute("/login")({ component: LoginPage });

// 開発用ログイン。Firebase Auth（Google ログイン）は次の PR で置き換える。
function LoginPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const uid = getUid();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const nickname = name.trim();
    if (!nickname) return;
    devLogin(nickname);
    try {
      await request("/api/v1/users/me", { method: "POST", body: { nickname, campus: "komaba" } });
      await navigate({ to: "/" });
    } catch {
      logout();
      setError("ログインできませんでした。");
    }
  }

  if (uid) {
    return (
      <div>
        <h1>マイページ</h1>
        <p>{uid} としてログイン中（開発用ログイン）</p>
        <button className="btn btn-sub" onClick={() => { logout(); void navigate({ to: "/" }); }}>
          ログアウト
        </button>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} style={{ maxWidth: 360 }}>
      <h1>ログイン（開発用）</h1>
      <label htmlFor="nick" className="muted">
        ニックネーム
      </label>
      <input
        id="nick"
        value={name}
        maxLength={20}
        onChange={(e) => setName(e.target.value)}
        style={{ display: "block", width: "100%", minHeight: 44, margin: "8px 0 16px", padding: "0 12px", fontSize: 16 }}
      />
      <button className="btn" type="submit">
        ログイン
      </button>
      {error && <p className="err">{error}</p>}
    </form>
  );
}
