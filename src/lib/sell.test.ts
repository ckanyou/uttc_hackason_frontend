import { describe, expect, it } from "vitest";
import { charCount, parsePrice, toNewItem, validateSell, type SellForm } from "./sell";
import { fitWithin } from "./image";
import { safeNext } from "./useAuth";
import { addressErrors, normalizePostal } from "./address";

const ok: SellForm = {
  title: "線形代数の教科書",
  description: "書き込みなし",
  categoryId: "01JD0000000000000000000001",
  condition: "good",
  price: "1500",
  images: ["https://firebasestorage.googleapis.com/v0/b/x/o/a.webp"],
  shippingPayer: "seller",
  shippingMethod: "anonymous",
  shipFrom: "東京都",
  shipDays: "2-3",
};

describe("validateSell", () => {
  it("正しい入力ならエラーなし", () => {
    expect(validateSell(ok)).toEqual({});
  });

  it("バックエンドと同じ境界値で判定する", () => {
    expect(validateSell({ ...ok, price: "299" }).price).toBeDefined();
    expect(validateSell({ ...ok, price: "300" }).price).toBeUndefined();
    expect(validateSell({ ...ok, price: "9999999" }).price).toBeUndefined();
    expect(validateSell({ ...ok, price: "10000000" }).price).toBeDefined();
    expect(validateSell({ ...ok, title: "あ".repeat(80) }).title).toBeUndefined();
    expect(validateSell({ ...ok, title: "あ".repeat(81) }).title).toBeDefined();
    expect(validateSell({ ...ok, title: "   " }).title).toBeDefined();
    expect(validateSell({ ...ok, images: [] }).images).toBeDefined();
    expect(validateSell({ ...ok, images: Array(5).fill(ok.images[0]) }).images).toBeDefined();
    expect(validateSell({ ...ok, condition: "" }).condition).toBeDefined();
    expect(validateSell({ ...ok, categoryId: "" }).categoryId).toBeDefined();
    // 匿名配送は着払いにできない（バックエンドの Shipping.Normalize と同じ）
    expect(validateSell({ ...ok, shippingPayer: "buyer" }).shippingMethod).toBeDefined();
    expect(validateSell({ ...ok, shippingPayer: "buyer", shippingMethod: "courier" }).shippingMethod).toBeUndefined();
  });

  it("絵文字は1文字として数える（バックエンドの utf8.RuneCount と同じ）", () => {
    expect(charCount("📚")).toBe(1);
    expect(validateSell({ ...ok, title: "📚".repeat(80) }).title).toBeUndefined();
  });
});

describe("parsePrice", () => {
  it("全角・カンマ・円記号を受け付ける", () => {
    expect(parsePrice("１，５００")).toBe(1500);
    expect(parsePrice("¥2,000")).toBe(2000);
    expect(parsePrice("3000円")).toBe(3000);
  });
  it("数でないもの・小数・負の数は NaN", () => {
    for (const s of ["", "abc", "1.5", "-300", "1e5"]) expect(parsePrice(s)).toBeNaN();
  });
});

describe("toNewItem", () => {
  it("前後の空白を取り、価格を数にする", () => {
    const n = toNewItem({ ...ok, title: "  本  ", price: "１５００" });
    expect(n.title).toBe("本");
    expect(n.price).toBe(1500);
  });
});

describe("fitWithin", () => {
  it("長辺を 1280 に縮め、縦横比を保つ", () => {
    expect(fitWithin(4032, 3024)).toEqual({ w: 1280, h: 960 });
    expect(fitWithin(3024, 4032)).toEqual({ w: 960, h: 1280 });
  });
  it("小さい画像は拡大しない", () => {
    expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 });
  });
});

describe("safeNext", () => {
  it("サイト内のパスだけ許す（オープンリダイレクト対策）", () => {
    expect(safeNext("/sell")).toBe("/sell");
    expect(safeNext("/items/abc")).toBe("/items/abc");
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", undefined, 1]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});

describe("address", () => {
  it("郵便番号は全角やハイフンを受け付け、桁違いは弾く", () => {
    expect(normalizePostal("１２３-4567")).toBe("1234567");
    expect(normalizePostal("123a567")).toBe("");
  });
  it("配送先の必須項目", () => {
    expect(addressErrors({ name: "山田", postalCode: "100-0001", prefecture: "東京都", address: "千代田区1-1" })).toEqual({});
    const e = addressErrors({ name: " ", postalCode: "12", prefecture: "東京", address: "" });
    expect(Object.keys(e).sort()).toEqual(["address", "name", "postalCode", "prefecture"]);
  });
});
