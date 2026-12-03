import { describe, expect, it } from "vitest";
import { addTags, cleanTag, tagKey } from "./TagEditor";

describe("タグ（画面側）", () => {
  it("表記ゆれは同じ鍵（サーバーの NormalizeTag と同じ考え方）", () => {
    expect(tagKey("ｉＰｈｏｎｅ")).toBe(tagKey("iphone"));
    expect(tagKey("ｱｲﾌｫﾝ")).toBe(tagKey("あいふぉん"));
    expect(tagKey("コンピューター")).toBe(tagKey("コンピュータ"));
    expect(tagKey("T-シャツ")).toBe(tagKey("ｔしゃつ"));
  });
  it("整える・弾く", () => {
    expect(cleanTag(" #ｉＰｈｏｎｅ ")).toBe("iPhone");
    expect(cleanTag("<b>")).toBeNull();
    expect(cleanTag("・・")).toBeNull();
    expect(cleanTag("あ".repeat(21))).toBeNull();
  });
  it("重なりは足さず、10個で止まる", () => {
    expect(addTags(["iPhone"], ["IPHONE", "アイフォン", "ケース"])).toEqual(["iPhone", "アイフォン", "ケース"]);
    const ten = Array.from({ length: 10 }, (_, i) => `t${i}`);
    expect(addTags(ten, ["x"])).toHaveLength(10);
  });
});
