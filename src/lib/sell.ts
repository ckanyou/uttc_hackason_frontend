// 出品フォームの入力チェック。バックエンド（internal/domain/item.go）と同じ条件にして、
// 送信する前に画面で気づけるようにする（最終的な判定はバックエンドが行う）。
import type { Condition, NewItem, ShipDays, ShippingMethod, ShippingPayer } from "./api";

export const LIMITS = {
  minPrice: 300,
  maxPrice: 9_999_999,
  maxTitle: 80,
  maxDesc: 3000,
  maxImages: 4,
} as const;

export interface SellForm {
  title: string;
  description: string;
  categoryId: string;
  condition: Condition | "";
  price: string; // 入力欄の文字列のまま持つ
  images: string[]; // アップロード済みの URL
  thumbnail?: string; // 1枚目の一覧用の小さい画像（あれば）
  shippingPayer: ShippingPayer;
  shippingMethod: ShippingMethod;
  shipFrom: string;
  shipDays: ShipDays;
}

export type SellErrors = Partial<Record<keyof SellForm, string>>;

/** 文字数はバックエンドと同じく、コードポイント単位で数える（絵文字1つ = 1文字）。 */
export const charCount = (s: string) => [...s].length;

/** 全角数字やカンマ入りの入力も受け付けて、整数にする。数として読めなければ NaN。 */
export function parsePrice(raw: string): number {
  const s = raw.normalize("NFKC").replace(/[,\s円¥]/g, "");
  return /^\d{1,8}$/.test(s) ? Number(s) : NaN;
}

export function validateSell(f: SellForm): SellErrors {
  const e: SellErrors = {};
  const title = f.title.trim();
  if (charCount(title) === 0) e.title = "商品名を入力してください";
  else if (charCount(title) > LIMITS.maxTitle) e.title = `商品名は${LIMITS.maxTitle}文字以内です`;
  if (charCount(f.description.trim()) > LIMITS.maxDesc) e.description = `説明は${LIMITS.maxDesc}文字以内です`;
  if (!f.categoryId) e.categoryId = "カテゴリを選んでください";
  if (!f.condition) e.condition = "商品の状態を選んでください";
  const price = parsePrice(f.price);
  if (Number.isNaN(price) || price < LIMITS.minPrice || price > LIMITS.maxPrice) {
    e.price = "300〜9,999,999円で入力してください";
  }
  if (f.shippingMethod === "anonymous" && f.shippingPayer !== "seller") e.shippingMethod = "匿名配送は「送料込み」のときだけ選べます";
  if (f.images.length === 0) e.images = "画像を1枚以上追加してください";
  else if (f.images.length > LIMITS.maxImages) e.images = `画像は${LIMITS.maxImages}枚までです`;
  return e;
}

export function toNewItem(f: SellForm): NewItem {
  return {
    title: f.title.trim(),
    description: f.description.trim(),
    categoryId: f.categoryId,
    condition: f.condition as Condition,
    price: parsePrice(f.price),
    images: f.images,
    thumbnail: f.thumbnail ?? "",
    shippingPayer: f.shippingPayer,
    shippingMethod: f.shippingMethod,
    shipFrom: f.shipFrom,
    shipDays: f.shipDays,
  };
}
