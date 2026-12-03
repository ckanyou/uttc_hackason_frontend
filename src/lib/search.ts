// 検索条件。URL のクエリ（?q=…&category=…）と1対1で、共有・戻る・再読み込みで同じ結果になる。

export interface SearchParams {
  q?: string;
  category?: string;
  /** タグで絞り込む（表記ゆれはサーバーがそろえる） */
  tag?: string;
  min?: number;
  max?: number;
  onSale?: boolean;
  /** トップのタブ。"mine" なら「自分の出品」（検索条件ではない） */
  view?: "mine";
}

const ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

const price = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.normalize("NFKC").replace(/[,円¥\s]/g, "")) : NaN;
  return Number.isInteger(n) && n > 0 && n <= 9_999_999 ? n : undefined;
};

/** URL から来た値を検証して整える（壊れた・悪意のある値は捨てる）。 */
export function parseSearch(input: object): SearchParams {
  const raw = input as Record<string, unknown>;
  const out: SearchParams = {};
  // 全角英数を半角にそろえる（「ＰＣ」と「PC」を同じに）。長すぎる語は切る
  const q = typeof raw.q === "string" ? raw.q.normalize("NFKC").trim().slice(0, 100) : "";
  if (q) out.q = q;
  if (typeof raw.category === "string" && ID.test(raw.category)) out.category = raw.category;
  const tag = typeof raw.tag === "string" ? raw.tag.normalize("NFKC").replace(/^#+/, "").trim().slice(0, 20) : "";
  if (tag) out.tag = tag;
  const min = price(raw.min);
  const max = price(raw.max);
  if (min) out.min = min;
  if (max && (!min || max >= min)) out.max = max;
  if (raw.onSale === true || raw.onSale === "1" || raw.onSale === 1) out.onSale = true;
  if (raw.view === "mine") out.view = "mine";
  return out;
}

/** API のクエリ文字列。キャッシュのキーにもなるので、項目の順番を固定する。 */
/** exclude は除く出品者（「さがす」で自分の出品を出さない）。ID の形でなければ付けない。 */
export function toApiQuery(p: SearchParams, cursor?: string, exclude?: string): string {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.category) qs.set("category", p.category);
  if (p.tag) qs.set("tag", p.tag);
  if (p.min) qs.set("min", String(p.min));
  if (p.max) qs.set("max", String(p.max));
  if (p.onSale) qs.set("onSale", "1");
  if (exclude && ID.test(exclude)) qs.set("exclude", exclude);
  if (cursor) qs.set("cursor", cursor);
  return qs.toString();
}

export const isFiltered = (p: SearchParams) => Object.keys(p).some((k) => k !== "view");

/** AI が読み取った条件を、URL の検索条件にする（範囲外の値は parseSearch が捨てる）。 */
export function fromIntent(i: { query: string; categoryId: string; minPrice: number; maxPrice: number; onSale: boolean }): SearchParams {
  return parseSearch({
    q: i.query || undefined,
    category: i.categoryId || undefined,
    min: i.minPrice || undefined,
    max: i.maxPrice || undefined,
    onSale: i.onSale ? "1" : undefined,
  });
}
