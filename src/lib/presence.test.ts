import { describe, expect, it } from "vitest";
import { isRead, laterTime, presenceText } from "./presence";

describe("オンライン表示と既読", () => {
  const now = Date.parse("2026-12-09T10:00:00Z");
  it("オンライン・オフライン（何分前）", () => {
    expect(presenceText({ online: true }, now)).toBe("オンライン");
    expect(presenceText({ online: false }, now)).toBe("オフライン");
    expect(presenceText({ online: false, lastSeenAt: "2026-12-09T09:59:30Z" }, now)).toBe("オフライン（たった今まで）");
    expect(presenceText({ online: false, lastSeenAt: "2026-12-09T09:55:00Z" }, now)).toBe("オフライン（5分前）");
    expect(presenceText({ online: false, lastSeenAt: "2026-12-09T07:00:00Z" }, now)).toBe("オフライン（3時間前）");
    expect(presenceText({ online: false, lastSeenAt: "2026-12-07T09:00:00Z" }, now)).toBe("オフライン（2日前）");
    expect(presenceText(null, now)).toBe("");
  });
  it("既読は相手が読んだ時刻以前に送ったもの。時刻は戻さない", () => {
    expect(isRead("2026-12-09T09:00:00Z", "2026-12-09T09:00:00Z")).toBe(true);
    expect(isRead("2026-12-09T09:00:01Z", "2026-12-09T09:00:00Z")).toBe(false);
    expect(isRead("2026-12-09T09:00:00Z", undefined)).toBe(false);
    expect(laterTime("2026-12-09T10:00:00Z", "2026-12-09T09:00:00Z")).toBe("2026-12-09T10:00:00Z");
    expect(laterTime(undefined, "2026-12-09T09:00:00Z")).toBe("2026-12-09T09:00:00Z");
  });
});
