import { describe, expect, it } from "vitest";
import { remaining, remainingLabel } from "./format";
import { toNewItem } from "./sell";
import { ApiError } from "./api";
import { bidErrorMessage } from "../components/AuctionPanel";

describe("オークション", () => {
  const now = Date.parse("2026-12-09T10:00:00Z");
  it("残り時間は大きい単位で丸め、終わっていれば null・「終了」", () => {
    expect(remaining("2026-12-11T11:00:00Z", now)).toEqual({ n: 2, unit: "日" });
    expect(remaining("2026-12-09T13:30:00Z", now)).toEqual({ n: 3, unit: "時間" });
    expect(remaining("2026-12-09T10:12:59Z", now)).toEqual({ n: 12, unit: "分" });
    expect(remaining("2026-12-09T10:00:45Z", now)).toEqual({ n: 45, unit: "秒" });
    expect(remaining("2026-12-09T10:00:00Z", now)).toBeNull();
    expect(remainingLabel("2026-12-09T09:00:00Z", now)).toBe("終了");
    expect(remainingLabel("2026-12-09T10:05:00Z", now)).toBe("残り 5分");
  });

  it("オークションの出品は期間を送り、定額は fixed を送る（編集で売り方が勝手に変わらない）", () => {
    const base = { title: "t", description: "", categoryId: "c", condition: "good" as const, price: "1,000", images: ["u"],
      shippingPayer: "seller" as const, shippingMethod: "anonymous" as const };
    expect(toNewItem({ ...base, saleType: "auction", auctionMinutes: 60 })).toMatchObject({ saleType: "auction", auctionMinutes: 60, price: 1000 });
    expect(toNewItem(base)).toMatchObject({ saleType: "fixed" });
    expect(toNewItem(base)).not.toHaveProperty("auctionMinutes");
  });

  it("入札の失敗を理由ごとの言葉にする（同時入札の負けも分かる）", () => {
    expect(bidErrorMessage(new ApiError(409, "auction_ended"), 1000)).toBe("このオークションは終了しました。");
    expect(bidErrorMessage(new ApiError(409, "conflict"), 1000)).toContain("ほぼ同時");
    expect(bidErrorMessage(new ApiError(400, "invalid", "amount"), 1100)).toContain("1,100");
    expect(bidErrorMessage(new Error("x"), 1000)).toContain("通信");
  });
});
