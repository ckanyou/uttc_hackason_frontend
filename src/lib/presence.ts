// オンライン表示と既読（DM の画面用）。
import type { Presence } from "./api";
import { t } from "./i18n";

/** 「オンライン」か「オフライン（5分前）」。最後に見えた時刻が分からなければ「オフライン」だけ */
export function presenceText(p: Presence | null, now = Date.now()): string {
  if (!p) return "";
  if (p.online) return t("オンライン");
  if (!p.lastSeenAt) return t("オフライン");
  const min = Math.floor((now - Date.parse(p.lastSeenAt)) / 60_000);
  if (!(min >= 1)) return t("オフライン（たった今まで）");
  if (min < 60) return t("オフライン（{n}分前）", { n: min });
  const h = Math.floor(min / 60);
  if (h < 24) return t("オフライン（{n}時間前）", { n: h });
  return t("オフライン（{n}日前）", { n: Math.floor(h / 24) });
}

/** 自分が送ったメッセージが既読か（相手が最後に読んだ時刻より前に送ったもの） */
export function isRead(createdAt: string, partnerReadAt: string | undefined): boolean {
  return !!partnerReadAt && Date.parse(createdAt) <= Date.parse(partnerReadAt);
}

/** 新しい方の時刻（既読の時刻は戻さない） */
export function laterTime(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(b) > Date.parse(a) ? b : a;
}
