// 日本語 / English の切り替え。
//
// 日本語の文字列をそのまま鍵にして t("…") で包む（コードを読む人には日本語がそのまま見える）。
// 英語の辞書は English を選んだときだけ別のファイルとして読み込むので、日本語で使う人の初回の読み込みは増えない。
// 辞書に無い文字列は日本語のまま出る（i18n.test.ts が、ソースの t("…") がすべて辞書にあるかを確かめる）。
import { useSyncExternalStore } from "react";

export type Lang = "ja" | "en";
const KEY = "lang";

function stored(): Lang {
  try {
    return localStorage.getItem(KEY) === "en" ? "en" : "ja";
  } catch {
    return "ja";
  }
}

let lang: Lang = typeof localStorage === "undefined" ? "ja" : stored();
let dict: Record<string, string> | null = null;
const subs = new Set<() => void>();

/** 文字列を今の言語にする。{name} は vars の値で置き換える。 */
export function t(ja: string, vars?: Record<string, string | number>): string {
  let s = lang === "en" && dict ? (dict[ja] ?? ja) : ja;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return s;
}

export const currentLang = () => lang;
/** 日付・数の書式に使う地域（Intl に渡す） */
export const locale = () => (lang === "en" ? "en-US" : "ja-JP");

const fmts = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();
/** 今の言語の書式を作り、言語と設定ごとに使い回す（Intl のオブジェクトを作るのは重いので）。 */
export function dateFmt(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const k = "d" + lang + JSON.stringify(opts);
  let f = fmts.get(k) as Intl.DateTimeFormat | undefined;
  if (!f) fmts.set(k, (f = new Intl.DateTimeFormat(locale(), opts)));
  return f;
}
export function numberFmt(opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const k = "n" + lang + JSON.stringify(opts);
  let f = fmts.get(k) as Intl.NumberFormat | undefined;
  if (!f) fmts.set(k, (f = new Intl.NumberFormat(locale(), opts)));
  return f;
}

async function loadDict() {
  dict ??= (await import("./i18n/en")).en;
}

/** 言語を変える。英語の辞書が届いてから切り替えるので、途中で混ざらない。 */
export async function setLang(l: Lang) {
  if (l === "en") await loadDict();
  lang = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* 保存できなくても今の画面は切り替わる */
  }
  document.documentElement.lang = l;
  subs.forEach((f) => f());
}

/** 言語が変わったら呼ぶ（データを取り直すため）。戻り値で解除する。 */
export function onLangChange(f: () => void): () => void {
  subs.add(f);
  return () => subs.delete(f);
}

/** 起動時: 前回 English を選んでいたら、描く前に辞書を読む。 */
export async function initLang() {
  if (lang === "en") {
    try {
      await loadDict();
    } catch {
      lang = "ja"; // 辞書が読めなければ日本語で出す
    }
  }
  document.documentElement.lang = lang;
}

/** 今の言語（変わると描き直す）。 */
export function useLang(): Lang {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => lang,
    () => lang,
  );
}

/** テスト用: 辞書を差し替える。 */
export function _setForTest(l: Lang, d: Record<string, string> | null) {
  lang = l;
  dict = d;
}
