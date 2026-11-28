import { describe, expect, it } from "vitest";
import { actionsFor, canComment, guidance, stepIndex, STEPS } from "./transaction";

describe("actionsFor（バックエンドの遷移表と同じか）", () => {
  const cases: [Parameters<typeof actionsFor>[0], Parameters<typeof actionsFor>[1], string[]][] = [
    ["paid", "seller", ["handover", "cancel"]],
    ["paid", "buyer", ["cancel"]],
    ["handed_over", "buyer", ["complete"]], // 受け取り完了で取引完了（評価の手順は無い）
    ["handed_over", "seller", []],
    ["buyer_reviewed", "seller", ["complete"]], // 以前の流れで止まっている取引
    ["buyer_reviewed", "buyer", []],
    ["completed", "buyer", []],
    ["canceled", "seller", []],
  ];
  it.each(cases)("%s / %s → %j", (s, r, want) => {
    expect(actionsFor(s, r)).toEqual(want);
  });

  it("段階と案内", () => {
    expect(STEPS.map((s) => s.status)).toEqual(["paid", "handed_over", "completed"]);
    expect(stepIndex("completed")).toBe(2);
    expect(stepIndex("buyer_reviewed")).toBe(1); // 以前の流れの「評価済み」は受け渡しの段
    expect(stepIndex("canceled")).toBe(-1);
    expect(guidance("paid", "seller")).toContain("受け渡し完了");
    expect(guidance("handed_over", "buyer")).toContain("受け取り完了");
  });

  it("取引コメントは受け渡しの後だけ（キャンセルは不可）", () => {
    expect(["paid", "handed_over", "buyer_reviewed", "completed", "canceled"].map((s) => canComment(s as never))).toEqual([
      false, true, true, true, false,
    ]);
  });
});
