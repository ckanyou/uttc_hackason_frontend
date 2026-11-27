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
  constructor(readonly code: "blocked" | "failed" | "rate_limited" | "unavailable" | "invalid" | "network") {
    super(code);
  }
}

export async function streamDescription(
  req: DescribeRequest,
  onText: (chunk: string) => void,
  signal: AbortSignal,
  onSuggestion?: (s: Suggestion) => void,
): Promise<StreamStats> {
  const t0 = performance.now();
  let first = 0;
  let body: ReadableStream<Uint8Array>;
  try {
    body = await requestStream("/api/v1/ai/item-description", { ...req, condition: req.condition || undefined }, signal);
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.status === 429) throw new AIError("rate_limited");
      if (e.status === 503) throw new AIError("unavailable");
      if (e.status === 400) throw new AIError("invalid");
    }
    if (signal.aborted) throw e;
    throw new AIError("network");
  }
  const reader = body.getReader();
  const parser = new SSEParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const ev of parser.push(value)) {
        if (ev.event === "message") {
          if (!first) first = performance.now() - t0;
          onText(JSON.parse(ev.data) as string);
        } else if (ev.event === "attributes") {
          onSuggestion?.(JSON.parse(ev.data) as Suggestion);
        } else if (ev.event === "error") {
          const code = (JSON.parse(ev.data) as { error?: string }).error;
          throw new AIError(code === "blocked" ? "blocked" : "failed");
        } else if (ev.event === "done") {
          return { firstMs: first, totalMs: performance.now() - t0 };
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
  // done が来ないまま切れた（通信が途中で切れた）
  throw new AIError("network");
}

export const aiErrorMessage: Record<AIError["code"], string> = {
  blocked: "この内容では説明文を作れませんでした。商品名やメモを見直してください。",
  failed: "説明文を作れませんでした。時間をおいて再度お試しください。",
  rate_limited: "短時間に使いすぎです。10秒ほど待ってから再度お試しください。",
  unavailable: "いまは AI を使えません。",
  invalid: "商品名か画像を入れてから使ってください。",
  network: "通信が切れました。もう一度お試しください。",
};
