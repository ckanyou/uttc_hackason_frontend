import { afterEach, describe, expect, it, vi } from "vitest";
import { AIError, SSEParser, streamDescription } from "./ai";

const enc = new TextEncoder();
const req = { title: "本", categoryId: "", condition: "" as const, notes: "", images: [] };

function sseResponse(chunks: string[], status = 200) {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
  return new Response(body, { status, headers: { "Content-Type": "text/event-stream" } });
}

afterEach(() => vi.unstubAllGlobals());

describe("SSEParser", () => {
  it("イベントの途中で切れても、続きが届いてから1つにまとめる", () => {
    const p = new SSEParser();
    expect(p.push(enc.encode('data: "線形'))).toEqual([]);
    expect(p.push(enc.encode('代数"\n\nevent: done\ndata: {}\n\n'))).toEqual([
      { event: "message", data: '"線形代数"' },
      { event: "done", data: "{}" },
    ]);
  });

  it("日本語の1文字がバイトの途中で切れても壊れない", () => {
    const p = new SSEParser();
    const bytes = enc.encode('data: "教"\n\n');
    const cut = 8; // 「教」（3バイト）の途中
    expect(p.push(bytes.slice(0, cut))).toEqual([]);
    expect(p.push(bytes.slice(cut))).toEqual([{ event: "message", data: '"教"' }]);
  });
});

describe("streamDescription", () => {
  it("届いた順に文字を渡し、時間を返す", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => sseResponse(['data: "線形代数の"\n\n', 'data: "教科書\\n"\n\n', "event: done\ndata: {}\n\n"])));
    const got: string[] = [];
    const stats = await streamDescription(req, (s) => got.push(s), new AbortController().signal);
    expect(got).toEqual(["線形代数の", "教科書\n"]);
    expect(stats.totalMs).toBeGreaterThanOrEqual(stats.firstMs);
  });

  it("提案のイベントを受け取る（説明文の途中に来てもよい）", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => sseResponse([
      'data: "a"\n\n',
      'event: attributes\ndata: {"categoryId":"C1","condition":"good","price":1200,"priceReason":"似た商品"}\n\n',
      'data: "b"\n\n', "event: done\ndata: {}\n\n",
    ])));
    const text: string[] = [];
    const sug: unknown[] = [];
    await streamDescription({ ...req, autofill: true }, (s) => text.push(s), new AbortController().signal, (s) => sug.push(s));
    expect(text).toEqual(["a", "b"]);
    expect(sug).toEqual([{ categoryId: "C1", condition: "good", price: 1200, priceReason: "似た商品" }]);
  });

  it("途中のエラーイベントを AIError にする", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => sseResponse(['data: "a"\n\n', 'event: error\ndata: {"error":"blocked"}\n\n'])));
    await expect(streamDescription(req, () => {}, new AbortController().signal)).rejects.toMatchObject({ code: "blocked" });
  });

  it("done が来ないまま切れたら通信エラー", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => sseResponse(['data: "a"\n\n'])));
    await expect(streamDescription(req, () => {}, new AbortController().signal)).rejects.toMatchObject({ code: "network" });
  });

  it("回数制限・無効・入力不正を区別する", async () => {
    for (const [status, code] of [[429, "rate_limited"], [503, "unavailable"], [400, "invalid"]] as const) {
      vi.stubGlobal("fetch", vi.fn(async () => new Response('{"error":"x"}', { status })));
      const err = await streamDescription(req, () => {}, new AbortController().signal).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AIError);
      expect((err as AIError).code).toBe(code);
    }
  });
});

describe("streamAnswer / splitAnswer", () => {
  it("答えを流し、覚えた答えかどうかを返す", async () => {
    const { streamAnswer } = await import("./ai");
    vi.stubGlobal("fetch", vi.fn(async () => sseResponse(['data: "書き込みは"\n\n', 'data: "ありません。"\n\n', 'event: done\ndata: {"cached":true}\n\n'])));
    let text = "";
    const r = await streamAnswer("I1", "書き込みは？", (s) => (text += s), new AbortController().signal);
    expect(text).toBe("書き込みはありません。");
    expect(r.cached).toBe(true);
  });

  it("【不明】の印は表示せず、分からなかったことだけを返す", async () => {
    const { splitAnswer } = await import("./ai");
    expect(splitAnswer("【不明】商品情報からは分かりません。")).toEqual({ text: "商品情報からは分かりません。", unknown: true });
    expect(splitAnswer("書き込みはありません。")).toEqual({ text: "書き込みはありません。", unknown: false });
    expect(splitAnswer("【不")).toEqual({ text: "【不", unknown: false }); // 途中まで届いた状態
  });

  it("未ログインは login", async () => {
    const { streamAnswer, AIError } = await import("./ai");
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"error":"unauthorized"}', { status: 401 })));
    const err = await streamAnswer("I1", "q", () => {}, new AbortController().signal).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AIError);
    expect((err as InstanceType<typeof AIError>).code).toBe("login");
  });
});
