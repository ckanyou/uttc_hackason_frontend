import type { Condition } from "./api";

export const CONDITIONS: { value: Condition; label: string }[] = [
  { value: "new", label: "新品・未使用" },
  { value: "like_new", label: "未使用に近い" },
  { value: "good", label: "目立った傷や汚れなし" },
  { value: "fair", label: "やや傷や汚れあり" },
  { value: "poor", label: "傷や汚れあり" },
  { value: "bad", label: "全体的に状態が悪い" },
];

export const conditionLabel: Record<string, string> = Object.fromEntries(CONDITIONS.map((c) => [c.value, c.label]));

/** 支払方法。アプリでは決済しない（受け渡しのときに当事者どうしで支払う）ので、取り決めとして記録する。 */
export const PAYMENTS: { value: "cash" | "app" | "bank"; label: string; note: string }[] = [
  { value: "cash", label: "現金（受け渡しのときに）", note: "おつりが出ないよう、ちょうどの金額を用意しましょう" },
  { value: "app", label: "送金アプリ（PayPay など）", note: "受け渡しのときに、その場で送金します" },
  { value: "bank", label: "銀行振込", note: "振込先はメッセージで出品者に聞きます" },
];

export const paymentLabel: Record<string, string> = Object.fromEntries(PAYMENTS.map((p) => [p.value, p.label]));

/** 受け取り場所の候補（学内で人目のある場所）。自由に書き換えられる。 */
export const PLACE_SUGGESTIONS = ["駒場キャンパス 正門前", "駒場キャンパス 生協前", "本郷キャンパス 赤門前", "本郷キャンパス 安田講堂前", "柏キャンパス 正門前"];
