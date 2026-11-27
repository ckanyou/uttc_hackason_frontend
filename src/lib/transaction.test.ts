import { describe, expect, it } from "vitest";
import { actionsFor, guidance, stepIndex } from "./transaction";

describe("actionsFor（バックエンドの遷移表と同じか）", () => {
  it.each([
    ["paid", "seller", ["handover", "cancel"]],
    ["paid", "buyer", ["cancel"]],
    ["handed_over", "buyer", ["review"]],
    ["handed_over", "seller", []],
    ["buyer_reviewed", "seller", ["review"]],
    ["buyer_reviewed", "buyer", []],
    ["completed", "buyer", []],
    ["canceled", "seller", []],
  ] as const)("%s / %s → %j", (status, role, want) => {
    expect(actionsFor(status, role)).toEqual(want);
  });

  it("段階と案内", () => {
    expect(stepIndex("paid")).toBe(0);
    expect(stepIndex("completed")).toBe(3);
    expect(stepIndex("canceled")).toBe(-1);
    expect(guidance("paid", "seller")).toContain("受け渡し完了");
    expect(guidance("handed_over", "seller")).toContain("待っています");
  });
});
