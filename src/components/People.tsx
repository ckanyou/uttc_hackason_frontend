import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { t } from "../lib/i18n";

/**
 * 人の一覧の共通の枠。件数が増えてもページが下に伸び続けないよう、高さを決めて枠の中でスクロールさせる
 * （画面の高さの 60%、最大 520px。1行 56px なので9行ほどが見える）。
 */
export function ScrollList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul
      aria-label={label}
      tabIndex={0} // キーボードでも枠の中をスクロールできるように
      style={{
        listStyle: "none",
        padding: "4px 12px",
        margin: 0,
        display: "grid",
        gap: 4,
        maxHeight: "min(60vh, 520px)",
        overflowY: "auto",
        overscrollBehavior: "contain",
        border: "1px solid var(--c-line)",
        borderRadius: 8,
      }}
    >
      {children}
    </ul>
  );
}

/** 「フォロー中 / ブロック中」のページの切り替え（マイページから開く別々のページ）。 */
export function PeopleTabs({ current }: { current: "following" | "blocks" }) {
  const tab = (to: "/me/following" | "/me/blocks", label: string, on: boolean) => (
    // 今のページの印は、ルーターが aria-current="page" を付けるので、見た目は style で付ける
    <Link to={to} className="chip" replace style={on ? { background: "var(--c-text)", color: "var(--c-bg)" } : undefined}>
      {label}
    </Link>
  );
  return (
    <nav className="chips" aria-label={t("フォロー・ブロック")}>
      {tab("/me/following", t("フォロー中"), current === "following")}
      {tab("/me/blocks", t("ブロック中"), current === "blocks")}
    </nav>
  );
}
