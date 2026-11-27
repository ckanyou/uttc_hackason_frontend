import { describe, expect, it } from "vitest";
import { parseSearch, toApiQuery } from "./search";

const CAT = "01JD0000000000000000000001";

describe("parseSearch", () => {
  it("正しい値だけを残す", () => {
    expect(parseSearch({ q: "  線形代数 ", category: CAT, min: "500", max: "3000", onSale: "1" })).toEqual({
      q: "線形代数", category: CAT, min: 500, max: 3000, onSale: true,
    });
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
