import { afterEach, describe, expect, it, vi } from "vitest";
import { backoff, openChatSocket, socketUrl, type SocketState } from "./chatSocket";

class FakeWS {
  static OPEN = 1;
  static all: FakeWS[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: (e: { code: number }) => void;
  constructor(public url: string) {
    FakeWS.all.push(this);
  }
  send(s: string) {
    this.sent.push(s);
  }
  close() {
    this.readyState = 3;
  }
  // テストから操作する
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  push(o: unknown) {
    this.onmessage?.({ data: JSON.stringify(o) });
  }
  drop(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const doc = { hidden: false, addEventListener: () => {}, removeEventListener: () => {} };
const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  FakeWS.all = [];
  vi.useRealTimers();
});

describe("chatSocket", () => {
  it("API の URL から wss の URL を作る", () => {
    expect(socketUrl("https://api.example.run.app", "01ABC")).toBe("wss://api.example.run.app/api/v1/conversations/01ABC/ws");
    expect(socketUrl("http://127.0.0.1:8080", "x")).toBe("ws://127.0.0.1:8080/api/v1/conversations/x/ws");
  });

  it("つなぎ直しの間隔は延びていき、30秒で止まる", () => {
    const mid = () => 0.5;
    expect(backoff(0, mid)).toBe(1000);
    expect(backoff(3, mid)).toBe(8000);
    expect(backoff(10, mid)).toBe(30_000);
  });

  it("最初の1通でトークンを送り、ready で live、message を渡す", async () => {
    const states: SocketState[] = [];
    const got: string[] = [];
    let readies = 0;
    const s = openChatSocket({
      url: "wss://x/ws", token: async () => "tok", WebSocketImpl: FakeWS as never, doc,
      onMessage: (m) => got.push(m.body), onState: (st) => states.push(st), onReady: () => readies++,
    });
    const ws = FakeWS.all[0]!;
    ws.open();
    await flush();
    expect(ws.sent).toEqual([JSON.stringify({ token: "tok" })]);
    ws.push({ type: "ready" });
    ws.push({ type: "message", message: { id: "1", body: "こんにちは" } });
    expect(states).toEqual(["connecting", "live"]);
    expect(got).toEqual(["こんにちは"]);
    expect(readies).toBe(1);
    s.close();
  });

  it("認証の失敗・他人の会話ではつなぎ直さない。それ以外の切断ではつなぎ直す", async () => {
    vi.useFakeTimers();
    const states: SocketState[] = [];
    const s = openChatSocket({ url: "wss://x/ws", token: async () => "tok", WebSocketImpl: FakeWS as never, doc, onMessage: () => {}, onState: (st) => states.push(st) });
    FakeWS.all[0]!.drop(1006); // 通信が切れた
    expect(states.at(-1)).toBe("offline");
    await vi.advanceTimersByTimeAsync(1500);
    expect(FakeWS.all.length).toBe(2);
    FakeWS.all[1]!.drop(4404);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWS.all.length).toBe(2); // もうつながない
    s.close();
  });

  it("close したらつなぎ直さない", async () => {
    vi.useFakeTimers();
    const s = openChatSocket({ url: "wss://x/ws", token: async () => "tok", WebSocketImpl: FakeWS as never, doc, onMessage: () => {}, onState: () => {} });
    s.close();
    FakeWS.all[0]!.drop(1006);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWS.all.length).toBe(1);
  });
});
