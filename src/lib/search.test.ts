import { describe, expect, it } from "vitest";
import { fromIntent, isFiltered, parseSearch, toApiQuery } from "./search";

const CAT = "01JD0000000000000000000001";

describe("parseSearch", () => {
  it("正しい値だけを残す", () => {
    expect(parseSearch({ q: "  線形代数 ", category: CAT, min: "500", max: "3000", onSale: "1" })).toEqual({
      q: "線形代数", category: CAT, min: 500, max: 3000, onSale: true,
    });
  });
  it("タグは先頭の # を除き、全角を半角に。API にも渡す", () => {
    expect(parseSearch({ tag: "#ｉＰｈｏｎｅ" })).toEqual({ tag: "iPhone" });
    expect(toApiQuery({ tag: "本", category: CAT })).toBe(`category=${CAT}&tag=%E6%9C%AC`);
  });
  it("全角英数を半角にそろえる", () => {
    expect(parseSearch({ q: "ＰＣ　ケース", min: "１，０００" })).toEqual({ q: "PC ケース", min: 1000 });
  });
  it("壊れた・悪意のある値は捨てる", () => {
    expect(parseSearch({ category: "../../x", min: "-1", max: "abc", onSale: "yes", q: "" })).toEqual({});
    expect(parseSearch({ min: 5000, max: 100 })).toEqual({ min: 5000 }); // 上限が下限より小さければ上限を捨てる
    expect(parseSearch({ q: "あ".repeat(150) }).q).toHaveLength(100);
  });
});

describe("toApiQuery", () => {
  it("並び順が固定（キャッシュのキーが同じ条件で同じになる）", () => {
    expect(toApiQuery({ onSale: true, q: "本", category: CAT })).toBe(`q=%E6%9C%AC&category=${CAT}&onSale=1`);
    expect(toApiQuery({}, "CUR")).toBe("cursor=CUR");
    expect(toApiQuery({})).toBe("");
  });
});

describe("fromIntent", () => {
  it("AI の条件を URL の条件にする（範囲外・逆転・不正な ID は捨てる）", () => {
    expect(fromIntent({ query: "統計 教科書", categoryId: "", minPrice: 0, maxPrice: 1000, onSale: true })).toEqual({
      q: "統計 教科書",
      max: 1000,
      onSale: true,
    });
    expect(fromIntent({ query: "", categoryId: "../x", minPrice: 5000, maxPrice: 1000, onSale: false })).toEqual({ min: 5000 });
  });
});

describe("自分の出品を除く・タブ", () => {
  it("exclude は ID の形のときだけ付ける。view は API の条件にも絞り込みにも数えない", () => {
    expect(toApiQuery({ q: "本" }, undefined, CAT)).toBe(`q=%E6%9C%AC&exclude=${CAT}`);
    expect(toApiQuery({}, undefined, "' OR 1=1")).toBe("");
    const p = parseSearch({ view: "mine" });
    expect(p).toEqual({ view: "mine" });
    expect(toApiQuery(p)).toBe("");
    expect(isFiltered(p)).toBe(false);
    expect(parseSearch({ view: "other" })).toEqual({});
  });
});
