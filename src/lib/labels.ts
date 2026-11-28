import type { Condition, PaymentMethod, ShipDays, ShippingMethod, ShippingPayer } from "./api";

export const CONDITIONS: { value: Condition; label: string }[] = [
  { value: "new", label: "新品・未使用" },
  { value: "like_new", label: "未使用に近い" },
  { value: "good", label: "目立った傷や汚れなし" },
  { value: "fair", label: "やや傷や汚れあり" },
  { value: "poor", label: "傷や汚れあり" },
  { value: "bad", label: "全体的に状態が悪い" },
];

export const conditionLabel: Record<string, string> = Object.fromEntries(CONDITIONS.map((c) => [c.value, c.label]));

/** 支払方法（一般的なフリマアプリと同じ選択肢）。このアプリはデモなので実際の決済はせず、選んだ方法を記録するだけ。 */
export const PAYMENTS: { value: PaymentMethod; label: string; note: string }[] = [
  { value: "card", label: "クレジットカード", note: "すぐに支払いが完了します" },
  { value: "convenience", label: "コンビニ払い", note: "支払い番号を使って、コンビニで支払います" },
  { value: "carrier", label: "キャリア決済", note: "携帯電話の料金と一緒に支払います" },
  { value: "bank", label: "銀行振込", note: "振り込みが確認できたら、出品者が発送します" },
];

export const paymentLabel: Record<string, string> = {
  ...Object.fromEntries(PAYMENTS.map((p) => [p.value, p.label])),
  cash: "現金（手渡し）",
  app: "送金アプリ（手渡し）",
};

export const PAYERS: { value: ShippingPayer; label: string }[] = [
  { value: "seller", label: "送料込み（出品者負担）" },
  { value: "buyer", label: "着払い（購入者負担）" },
];

export const METHODS: { value: ShippingMethod; label: string; note: string }[] = [
  { value: "anonymous", label: "匿名配送", note: "お互いに氏名・住所を知らせずに送れます（送料込みのときだけ）" },
  { value: "post", label: "郵便", note: "定形外郵便・ゆうメールなど。小さく軽いものに" },
  { value: "courier", label: "宅配便", note: "大きいもの・壊れやすいものに" },
  { value: "undecided", label: "未定", note: "購入後にメッセージで相談します" },
];

export const DAYS: { value: ShipDays; label: string }[] = [
  { value: "1-2", label: "1〜2日で発送" },
  { value: "2-3", label: "2〜3日で発送" },
  { value: "4-7", label: "4〜7日で発送" },
];

const toMap = (xs: { value: string; label: string }[]): Record<string, string> => Object.fromEntries(xs.map((x) => [x.value, x.label]));
export const payerLabel = toMap(PAYERS);
export const methodLabel = toMap(METHODS);
export const daysLabel = toMap(DAYS);

// prettier-ignore
export const PREFECTURES = [
  "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県",
  "茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県",
  "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県", "岐阜県", "静岡県", "愛知県",
  "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県",
  "鳥取県", "島根県", "岡山県", "広島県", "山口県",
  "徳島県", "香川県", "愛媛県", "高知県",
  "福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県",
];

/** 「1234567」を「123-4567」に（表示用） */
export const formatPostal = (p: string) => (p.length === 7 ? `${p.slice(0, 3)}-${p.slice(3)}` : p);
