import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lastConfirmedId, mergeMessages, startPolling, type ChatMessage } from "./chat";

const m = (id: string, t: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id, conversationId: "c", senderId: "u", body: id, createdAt: new Date(t * 1000).toISOString(), ...extra,
});

describe("mergeMessages", () => {
  it("重複を除き、時刻順に並べる", () => {
    const got = mergeMessages([m("a", 1), m("c", 3)], [m("b", 2), m("c", 3)]);
    expect(got.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
  it("送信中のものは一番下に残す", () => {
    const got = mergeMessages([m("a", 1), m("tmp", 9, { pending: true })], [m("b", 2)]);
    expect(got.map((x) => x.id)).toEqual(["a", "b", "tmp"]);
  });
  it("上限を超えたら古いものから捨てる", () => {
    const prev = Array.from({ length: 5 }, (_, i) => m(`p${i}`, i));
    const got = mergeMessages(prev, [m("n", 10)], 3);
    expect(got.map((x) => x.id)).toEqual(["p3", "p4", "n"]);
  });
  it("何も増えなければ同じ配列を返す（再描画しない）", () => {
    const prev = [m("a", 1)];
    expect(mergeMessages(prev, [])).toBe(prev);
    expect(mergeMessages(prev, [m("a", 1)])).toBe(prev);
  });
  it("lastConfirmedId は送信中・失敗を飛ばす", () => {
    expect(lastConfirmedId([m("a", 1), m("t", 2, { pending: true }), m("f", 3, { failed: true })])).toBe("a");
    expect(lastConfirmedId([])).toBeUndefined();
  });
});

describe("startPolling", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function fakeDoc() {
    const listeners = new Set<() => void>();
    return {
      hidden: false,
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
      fire() { listeners.forEach((l) => l()); },
      get count() { return listeners.size; },
    };
  }

  it("WebSocket でつながっている間は保険の長い間隔、切れたらすぐ確認していつもの間隔", async () => {
    const doc = fakeDoc();
    const tick = vi.fn(async () => false);
    const p = startPolling({ tick, fastMs: 1000, liveMs: 30_000, doc: doc as never });
    p.setLive(true);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(tick).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(tick).toHaveBeenCalledTimes(1);
    p.setLive(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(tick).toHaveBeenCalledTimes(2); // 切れた瞬間に確認
    await vi.advanceTimersByTimeAsync(1000);
    expect(tick).toHaveBeenCalledTimes(3);
    p.now();
    await vi.advanceTimersByTimeAsync(0);
    expect(tick).toHaveBeenCalledTimes(4);
    p.stop();
  });

  it("見ている間は速く、動きがなければ遅く、隠れたら止まり、戻ったらすぐ確認する", async () => {
    const doc = fakeDoc();
    const tick = vi.fn(async () => false);
    const p = startPolling({ tick, fastMs: 1000, slowMs: 5000, idleAfterMs: 2500, doc: doc as never });

    await vi.advanceTimersByTimeAsync(1000);
    expect(tick).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(tick).toHaveBeenCalledTimes(3); // 1秒ごと
    await vi.advanceTimersByTimeAsync(1000);
    expect(tick).toHaveBeenCalledTimes(3); // 2.5秒動きがない → 5秒間隔に
    await vi.advanceTimersByTimeAsync(4000);
    expect(tick).toHaveBeenCalledTimes(4);

    doc.hidden = true;
    doc.fire();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(tick).toHaveBeenCalledTimes(4); // 別のタブにいる間は呼ばない

    doc.hidden = false;
    doc.fire();
    await vi.advanceTimersByTimeAsync(0);
    expect(tick).toHaveBeenCalledTimes(5); // 戻った瞬間に確認

    p.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(tick).toHaveBeenCalledTimes(5);
    expect(doc.count).toBe(0); // イベント登録も残さない
  });

  it("止めたら進行中の通信も中断する", async () => {
    const doc = fakeDoc();
    let signal: AbortSignal | undefined;
    const p = startPolling({
      tick: (s) => { signal = s; return new Promise(() => {}); },
      fastMs: 10, doc: doc as never,
    });
    await vi.advanceTimersByTimeAsync(10);
    p.stop();
    expect(signal?.aborted).toBe(true);
  });
});
