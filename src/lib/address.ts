import type { ShippingAddress } from "./api";
import { PREFECTURES } from "./labels";
import { t } from "./i18n";

export type AddressErrors = Partial<Record<keyof ShippingAddress, string>>;

/** 「123-4567」「１２３４５６７」を「1234567」に。数字以外が混ざれば空（サーバーと同じ規則）。 */
export function normalizePostal(s: string): string {
  let out = "";
  for (const ch of s.trim()) {
    if (ch >= "0" && ch <= "9") out += ch;
    else if (ch >= "０" && ch <= "９") out += String.fromCharCode(ch.charCodeAt(0) - 0xfee0);
    else if (!"-－ー ".includes(ch)) return "";
  }
  return out;
}

/** 配送先の入力の誤り（画面ですぐ出す。最終的な判定はサーバー）。 */
export function addressErrors(a: ShippingAddress): AddressErrors {
  const e: AddressErrors = {};
  const name = a.name.trim();
  if (!name || name.length > 50) e.name = t("お名前を50文字以内で入力してください");
  if (normalizePostal(a.postalCode).length !== 7) e.postalCode = t("郵便番号は7桁の数字で入力してください");
  if (!PREFECTURES.includes(a.prefecture)) e.prefecture = t("都道府県を選んでください");
  const addr = a.address.trim();
  if (!addr || addr.length > 150) e.address = t("市区町村・番地を150文字以内で入力してください");
  return e;
}
