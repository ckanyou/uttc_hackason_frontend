// DM の新着を WebSocket で受け取る（バックエンドの internal/httpapi/chatsocket.go）。
// 送信は今まで通り REST。ここは「届く」ほうだけを受け持つ。
// 切れたら少しずつ間隔を空けてつなぎ直す。つながらない間は、新着確認（ポーリング）がそのまま働く。
import type { Message, Presence } from "./api";

export type SocketState = "connecting" | "live" | "offline";

export interface ChatSocketOptions {
  url: string; // wss://…/api/v1/conversations/{id}/ws
  token: () => Promise<string | null>;
  onMessage: (m: Message) => void;
  /** 相手が会話を読んだ（既読の表示を進める） */
  onRead?: (readAt: string) => void;
  /** 相手のオンライン表示が変わった */
  onPresence?: (p: Presence) => void;
  onState: (s: SocketState) => void;
  /** つながる（ready が来る）たびに呼ぶ。切れていた間の分を取りに行くのに使う */
  onReady?: () => void;
  WebSocketImpl?: typeof WebSocket;
  doc?: Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;
}

const NO_RETRY = new Set([4401, 4404]); // 認証の失敗・当事者でない（つなぎ直しても同じ）
const MAX_BACKOFF = 30_000;

/** API の URL（https://…）から WebSocket の URL（wss://…）を作る。 */
export function socketUrl(apiOrigin: string, conversationId: string): string {
  const u = new URL(apiOrigin);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  u.pathname = `/api/v1/conversations/${encodeURIComponent(conversationId)}/ws`;
  return u.toString();
}

/** 次につなぎ直すまでの待ち時間（1, 2, 4, … 秒、最大30秒。少しずらして一斉につながらないようにする）。 */
export function backoff(attempt: number, rand = Math.random): number {
  return Math.min(MAX_BACKOFF, 1000 * 2 ** attempt) * (0.8 + rand() * 0.4);
}

export function openChatSocket(o: ChatSocketOptions): { close(): void } {
  const WS = o.WebSocketImpl ?? WebSocket;
  const doc = o.doc ?? document;
  let ws: WebSocket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let closed = false;

  const retryLater = () => {
    if (closed || timer) return;
    o.onState("offline");
    if (doc.hidden) return; // 見ていない間はつなぎ直さない（戻ってきたらつなぐ）
    timer = setTimeout(() => {
      timer = undefined;
      connect();
    }, backoff(attempt++));
  };

  const connect = () => {
    if (closed) return;
    o.onState("connecting");
    let sock: WebSocket;
    try {
      sock = new WS(o.url);
    } catch {
      retryLater();
      return;
    }
    ws = sock;
    let giveUp = false;
    sock.onopen = async () => {
      const token = await o.token().catch(() => null);
      if (!token) {
        giveUp = true;
        sock.close();
        return;
      }
      if (sock.readyState === WS.OPEN) sock.send(JSON.stringify({ token }));
    };
    sock.onmessage = (ev) => {
      let msg: { type?: string; message?: Message; readAt?: string; online?: boolean; lastSeenAt?: string };
      try {
        msg = JSON.parse(String(ev.data)) as typeof msg;
      } catch {
        return;
      }
      if (msg.type === "ready") {
        attempt = 0;
        o.onState("live");
        o.onReady?.();
      } else if (msg.type === "message" && msg.message) {
        o.onMessage(msg.message);
      } else if (msg.type === "read" && msg.readAt) {
        o.onRead?.(msg.readAt);
      } else if (msg.type === "presence" && typeof msg.online === "boolean") {
        o.onPresence?.({ online: msg.online, lastSeenAt: msg.lastSeenAt });
      }
    };
    sock.onclose = (ev) => {
      if (ws === sock) ws = undefined;
      if (closed) return;
      if (giveUp || NO_RETRY.has(ev.code)) {
        o.onState("offline"); // 新着確認だけで続ける
        return;
      }
      retryLater();
    };
  };

  const onVisibility = () => {
    if (!doc.hidden && !ws && !timer && !closed) {
      attempt = 0;
      connect();
    }
  };
  doc.addEventListener("visibilitychange", onVisibility);
  connect();

  return {
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      doc.removeEventListener("visibilitychange", onVisibility);
      ws?.close(1000);
    },
  };
}
