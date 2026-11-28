import { afterEach, describe, expect, it } from "vitest";
import { _setForTest, t } from "./i18n";
import { en } from "./i18n/en";
import { CONDITIONS, METHODS, PAYERS, PAYMENTS, paymentLabel, PREFECTURES } from "./labels";
import { STEPS, statusLabel } from "./transaction";
import { aiErrorMessage } from "./ai";

// 画面のソースをすべて文字列として読む（テスト・辞書・この仕組みそのものは除く）
const sources = import.meta.glob(["/src/**/*.{ts,tsx}", "!/src/**/*.test.*", "!/src/lib/i18n.ts", "!/src/lib/i18n/**"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

afterEach(() => _setForTest("ja", null));

describe("i18n", () => {
  it("ソースの t(\"…\") はすべて英語の辞書にあり、{名前} も同じ", () => {
    const missing: string[] = [];
    const wrongVars: string[] = [];
    expect(Object.keys(sources).length).toBeGreaterThan(30);
    for (const [f, src] of Object.entries(sources)) {
      for (const m of src.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)) {
        const key = JSON.parse(`"${m[1]}"`) as string;
        if (!(key in en)) missing.push(`${f}: ${key}`);
        else if (placeholders(key).join() !== placeholders(en[key]!).join()) wrongVars.push(key);
      }
    }
    expect(missing).toEqual([]);
    expect(wrongVars).toEqual([]);
  });

  it("表示のときに訳す定数（状態・配送・支払・取引・AI のエラー・カテゴリ）も辞書にある", () => {
    const keys = [
      ...CONDITIONS.map((c) => c.label),
      ...METHODS.flatMap((m) => [m.label, m.note]),
      ...PAYERS.map((p) => p.label),
      ...PAYMENTS.flatMap((p) => [p.label, p.note]),
      ...Object.values(paymentLabel),
      ...STEPS.map((s) => s.label),
      ...Object.values(statusLabel),
      ...Object.values(aiErrorMessage),
      ...PREFECTURES,
      // バックエンドの 000005 のカテゴリ名
      ...["本・雑誌・漫画", "ファッション", "家電・スマホ・カメラ", "インテリア・住まい・小物", "おもちゃ・ホビー・グッズ", "音楽・ゲーム・映像"],
      ...["スポーツ・レジャー", "ハンドメイド", "コスメ・香水・美容", "ベビー・キッズ", "その他"],
    ];
    expect(keys.filter((k) => !(k in en))).toEqual([]);
  });

  it("日本語ではそのまま、英語では辞書の値。{名前} を置き換え、辞書に無ければ日本語のまま", () => {
    expect(t("{price} で購入する", { price: "¥1,000" })).toBe("¥1,000 で購入する");
    _setForTest("en", en);
    expect(t("{price} で購入する", { price: "¥1,000" })).toBe("Buy for ¥1,000");
    expect(t("辞書にない文")).toBe("辞書にない文");
    expect(t("{a}と{b}", { a: 1 })).toBe("1と{b}"); // 渡されなかった名前は残す
  });
});
