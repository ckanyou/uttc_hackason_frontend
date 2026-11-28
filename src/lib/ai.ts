// AI による商品説明の下書き。バックエンドが SSE で少しずつ返す文字を、届いた順に画面へ流す。
import { ApiError, requestStream, type Condition } from "./api";

export interface DescribeRequest {
  title: string;
  categoryId: string;
  condition: Condition | "";
  notes: string;
  images: string[];
  autofill?: boolean; // カテゴリ・状態・価格の提案も受け取る
}

/** AI の提案。どれも空のことがある（選択肢にない・範囲外だった）。 */
export interface Suggestion {
  categoryId: string;
  condition: Condition | "";
  price: number;
  priceReason: string;
}

/** ほかのサイトでの相場（Google 検索で調べた結果）。sources は根拠にしたページ。 */
export interface MarketPrice {
  low: number;
  high: number;
  price: number;
  reason: string;
  sources: { title: string; url: string }[];
}

export type SSEEvent = { event: string; data: string };

/** SSE のバイト列を少しずつ受け取り、完成したイベントだけを返す（途中の分は内部に残す）。 */
export class SSEParser {
  private buf = "";
  private dec = new TextDecoder();

  push(chunk: Uint8Array): SSEEvent[] {
    // stream: true で、マルチバイト文字（日本語）が途中で切れても壊れない
    this.buf += this.dec.decode(chunk, { stream: true });
    const out: SSEEvent[] = [];
    let i: number;
    while ((i = this.buf.indexOf("\n\n")) >= 0) {
      const block = this.buf.slice(0, i);
      this.buf = this.buf.slice(i + 2);
      let event = "message";
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      }
      if (data.length) out.push({ event, data: data.join("\n") });
    }
    return out;
  }
}

export interface StreamStats {
  firstMs: number; // ボタンを押してから最初の文字が出るまで
  totalMs: number;
}

export class AIError extends Error {
  constructor(readonly code: "blocked" | "failed" | "rate_limited" | "unavailable" | "invalid" | "network" | "login") {
    super(code);
  }
}

/** AI の SSE を読み、本文の文字を onText に、名前付きのイベントを onEvent に渡す。done の data を返す。 */
async function streamSSE(
  path: string,
  body: unknown,
  onText: (chunk: string) => void,
  signal: AbortSignal,
  onEvent?: (event: string, data: string) => void,
): Promise<StreamStats & { done: Record<string, unknown> }> {
  const t0 = performance.now();
  let first = 0;
  let stream: ReadableStream<Uint8Array>;
  try {
    stream = await requestStream(path, body, signal);
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.status === 429) throw new AIError("rate_limited");
      if (e.status === 503) throw new AIError("unavailable");
      if (e.status === 400) throw new AIError("invalid");
      if (e.status === 401 || e.status === 403) throw new AIError("login");
    }
    if (signal.aborted) throw e;
    throw new AIError("network");
  }
  const reader = stream.getReader();
  const parser = new SSEParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const ev of parser.push(value)) {
        if (ev.event === "message") {
          if (!first) first = performance.now() - t0;
          onText(JSON.parse(ev.data) as string);
        } else if (ev.event === "error") {
          const code = (JSON.parse(ev.data) as { error?: string }).error;
          throw new AIError(code === "blocked" ? "blocked" : "failed");
        } else if (ev.event === "done") {
          return { firstMs: first, totalMs: performance.now() - t0, done: JSON.parse(ev.data) as Record<string, unknown> };
        } else {
          onEvent?.(ev.event, ev.data);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
  // done が来ないまま切れた（通信が途中で切れた）
  throw new AIError("network");
}

export async function streamDescription(
  req: DescribeRequest,
  onText: (chunk: string) => void,
  signal: AbortSignal,
  onSuggestion?: (s: Suggestion) => void,
  onMarket?: (m: MarketPrice) => void,
): Promise<StreamStats> {
  const { firstMs, totalMs } = await streamSSE(
    "/api/v1/ai/item-description",
    { ...req, condition: req.condition || undefined },
    onText,
    signal,
    (event, data) => {
      if (event === "attributes") onSuggestion?.(JSON.parse(data) as Suggestion);
      if (event === "market") onMarket?.(JSON.parse(data) as MarketPrice);
    },
  );
  return { firstMs, totalMs };
}

/** 答えの先頭のこの印は「商品情報からは分からない」の意味（バックエンドの ai.UnknownMark と同じ）。 */
export const UNKNOWN_MARK = "【不明】";

/** 商品への質問。cached は「以前の同じ質問の答えを即座に返した」。 */
export async function streamAnswer(
  itemId: string,
  question: string,
  onText: (chunk: string) => void,
  signal: AbortSignal,
): Promise<StreamStats & { cached: boolean }> {
  const r = await streamSSE("/api/v1/ai/item-qa", { itemId, question }, onText, signal);
  return { firstMs: r.firstMs, totalMs: r.totalMs, cached: r.done.cached === true };
}

/** 答えを表示用に分ける（印は表示せず、「分からなかった」かどうかだけを返す）。 */
export function splitAnswer(raw: string): { text: string; unknown: boolean } {
  const t = raw.trimStart();
  return t.startsWith(UNKNOWN_MARK) ? { text: t.slice(UNKNOWN_MARK.length).trimStart(), unknown: true } : { text: raw, unknown: false };
}

export const aiErrorMessage: Record<AIError["code"], string> = {
  blocked: "この内容では説明文を作れませんでした。商品名やメモを見直してください。",
  failed: "説明文を作れませんでした。時間をおいて再度お試しください。",
  rate_limited: "短時間に使いすぎです。10秒ほど待ってから再度お試しください。",
  unavailable: "いまは AI を使えません。",
  invalid: "商品名か画像を入れてから使ってください。",
  network: "通信が切れました。もう一度お試しください。",
  login: "ログインしてから使ってください。",
};
