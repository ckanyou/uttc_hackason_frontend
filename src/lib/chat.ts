// DM の新着確認と、メッセージの並びの管理。
//
// 常時接続（WebSocket・SSE）ではなく、短い間隔で「この ID より後はある？」と聞く方式にした:
// - Cloud Run は接続している間ずっと課金され、最小0台の設定とも相性が悪い
// - 新着がなければ応答は 304（本文なし）で、サーバーは索引を1回引くだけ
// 代わりに、届くまで最大で確認間隔ぶん遅れる。画面を見ている間は3秒、しばらく動きがなければ10秒、
// 別のタブにいる間は止める。
import type { Message } from "./api";

export const MAX_KEPT = 200; // 画面に持っておく件数の上限（何時間開いていてもメモリが増え続けない）

export interface ChatMessage extends Message {
  pending?: boolean; // 送信中（まだサーバーの ID がない）
  failed?: boolean;
}

/** 新しく届いた分を足す。同じ ID は1つにし、時刻順に並べ、古いものから上限を超えた分を捨てる。 */
export function mergeMessages(prev: ChatMessage[], incoming: Message[], cap = MAX_KEPT): ChatMessage[] {
  if (incoming.length === 0) return prev;
  const seen = new Set(prev.map((m) => m.id));
  const add = incoming.filter((m) => !seen.has(m.id));
  if (add.length === 0) return prev;
  const confirmed = prev.filter((m) => !m.pending && !m.failed);
  const local = prev.filter((m) => m.pending || m.failed); // 送信中のものは常に一番下
  const merged = [...confirmed, ...add].sort((a, b) =>
    a.createdAt === b.createdAt ? (a.id < b.id ? -1 : 1) : a.createdAt < b.createdAt ? -1 : 1,
  );
  return [...merged.slice(-cap), ...local];
}

/** サーバーで確定した最後のメッセージ ID（新着確認の起点）。 */
export function lastConfirmedId(ms: ChatMessage[]): string | undefined {
  for (let i = ms.length - 1; i >= 0; i--) if (!ms[i]!.pending && !ms[i]!.failed) return ms[i]!.id;
  return undefined;
}

export interface PollerOptions {
  tick: (signal: AbortSignal) => Promise<boolean>; // 新着があれば true
  fastMs?: number;
  slowMs?: number;
  idleAfterMs?: number; // この間新着がなければ間隔を延ばす
  liveMs?: number; // WebSocket でつながっている間の間隔（取りこぼしの保険なので長く）
  doc?: Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;
}

/** 新着確認を繰り返す。戻り値の関数で完全に止まる（タイマー・通信・イベント登録をすべて片付ける）。 */
export function startPolling({ tick, fastMs = 3000, slowMs = 10_000, idleAfterMs = 60_000, liveMs = 30_000, doc = document }: PollerOptions) {
  let live = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ctl: AbortController | undefined;
  let lastActivity = Date.now();
  let stopped = false;

  const schedule = () => {
    if (stopped || doc.hidden) return;
    const idle = Date.now() - lastActivity > idleAfterMs;
    timer = setTimeout(run, live ? liveMs : idle ? slowMs : fastMs);
  };
  const run = async () => {
    timer = undefined;
    if (stopped || doc.hidden) return;
    ctl = new AbortController();
    try {
      if (await tick(ctl.signal)) lastActivity = Date.now();
    } catch {
      /* 一時的な失敗は次の回でやり直す */
    }
    ctl = undefined;
    schedule();
  };
  const onVisibility = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    if (!doc.hidden) {
      lastActivity = Date.now(); // 戻ってきたらすぐ確認し、しばらく速い間隔で
      void run();
    }
  };
  doc.addEventListener("visibilitychange", onVisibility);
  schedule();

  return {
    /**
     * WebSocket でつながったら true（新着は即座に届くので、確認は保険として間隔を延ばす）。
     * false に戻ったら（切れたら）すぐ1回確認して、いつもの間隔に戻す。
     */
    setLive(v: boolean) {
      if (live === v || stopped) return;
      live = v;
      if (timer) clearTimeout(timer);
      timer = undefined;
      if (v) schedule();
      else void run();
    },
    /** すぐ1回確認する（つなぎ直したときに、切れていた間の分を取る）。 */
    now() {
      if (stopped) return;
      if (timer) clearTimeout(timer);
      timer = undefined;
      void run();
    },
    /** 自分が送ったときなど、動きがあったことを知らせて間隔を戻す。 */
    poke() {
      lastActivity = Date.now();
    },
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      ctl?.abort();
      doc.removeEventListener("visibilitychange", onVisibility);
    },
  };
}
