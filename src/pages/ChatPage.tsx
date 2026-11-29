import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createLazyRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiOrigin, ApiError, idToken, type Conversation } from "../lib/api";
import { openChatSocket, socketUrl, type SocketState } from "../lib/chatSocket";
import { lastConfirmedId, mergeMessages, startPolling, type ChatMessage } from "../lib/chat";
import { itemQuery, userQuery } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { record } from "../lib/perf";
import { Negotiation } from "../components/Negotiation";
import { blockedMessage } from "../components/Block";
import { dateFmt, t } from "../lib/i18n";

export const Route = createLazyRoute("/messages/$id")({ component: ChatPage });

const timeFmt = () => dateFmt({ hour: "2-digit", minute: "2-digit" });
const MAX_LEN = 1000;

function ChatPage() {
  const { id } = Route.useParams();
  const { auth, me } = useMe();
  if (auth.status === "out" || me.data === null) return <Navigate to="/login" search={{ next: `/messages/${id}` }} replace />;
  if (!me.data) return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  return <Chat key={id} id={id} myId={me.data.id} />;
}

function Chat({ id, myId }: { id: string; myId: string }) {
  const qc = useQueryClient();
  const [conv, setConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null); // 送信できなかった理由（会話は表示したまま出す）
  const [text, setText] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true); // 一番下を見ているときだけ、新着で自動スクロールする
  const myIdRef = useRef(myId);
  myIdRef.current = myId;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const pollerRef = useRef<ReturnType<typeof startPolling> | null>(null);
  const [live, setLive] = useState<SocketState>("connecting");

  // 最初の読み込みと、新着の確認。画面を離れたらすべて止める。
  useEffect(() => {
    const ctl = new AbortController();
    api
      .messages(id, undefined, ctl.signal)
      .then((v) => {
        setConv(v.conversation);
        setMessages((prev) => mergeMessages(prev, v.messages));
        void qc.invalidateQueries({ queryKey: ["conversations"] }); // 一覧の未読を消す
        void qc.invalidateQueries({ queryKey: ["badges"] }); // ヘッダーの数も
        pollerRef.current = startPolling({
          tick: async (signal) => {
            const v = await api.messages(id, lastConfirmedId(messagesRef.current), signal);
            if (v.messages.length === 0) return false;
            setMessages((prev) => mergeMessages(prev, v.messages));
            void qc.invalidateQueries({ queryKey: ["badges"] }); // 開いている会話の新着は読んだことになる
            return true;
          },
        });
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return;
        setError(e instanceof ApiError && e.status === 404 ? t("この会話は見つかりません。") : t("読み込めませんでした。"));
      });
    // 新着は WebSocket で即座に受け取る。つながっている間、新着確認は30秒おきの保険になる
    const sock = openChatSocket({
      url: socketUrl(apiOrigin(), id),
      token: idToken,
      onMessage: (m) => {
        setMessages((prev) => mergeMessages(prev, [m]));
        // 相手からの新着は、すぐ1回取りに行って既読にする（ヘッダーの未読の数が残らないように）
        if (m.senderId !== myIdRef.current) pollerRef.current?.now();
      },
      onState: (s) => {
        setLive(s);
        pollerRef.current?.setLive(s === "live");
      },
      onReady: () => pollerRef.current?.now(), // 切れていた間の分を取る
    });
    return () => {
      ctl.abort();
      sock.close();
      pollerRef.current?.stop();
      pollerRef.current = null;
    };
  }, [id, qc]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const otherId = conv ? (conv.buyerId === myId ? conv.sellerId : conv.buyerId) : "";
  const other = useQuery({ ...userQuery(otherId), enabled: !!otherId });
  const item = useQuery({ ...itemQuery(conv?.itemId ?? ""), enabled: !!conv });

  async function send(body: string, retryOf?: string) {
    const tmpId = retryOf ?? `tmp-${crypto.randomUUID()}`;
    const tmp: ChatMessage = { id: tmpId, conversationId: id, senderId: myId, body, createdAt: new Date().toISOString(), pending: true };
    stick.current = true;
    // 押した瞬間に自分の吹き出しを出す（サーバーの応答を待たない）
    setMessages((prev) => [...prev.filter((m) => m.id !== tmpId), tmp]);
    try {
      const t0 = performance.now();
      const saved = await api.sendMessage(id, body);
      record("dm_deliver", performance.now() - t0, "/messages/$id");
      setMessages((prev) => mergeMessages(prev.filter((m) => m.id !== tmpId), [saved]));
      pollerRef.current?.poke();
    } catch (e) {
      setMessages((prev) => prev.map((m) => (m.id === tmpId ? { ...m, pending: false, failed: true } : m)));
      if (e instanceof ApiError && e.code === "blocked") setNotice(blockedMessage());
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || [...body].length > MAX_LEN) return;
    setText("");
    void send(body);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter で送信、Shift+Enter で改行。日本語の変換中（確定前の Enter）は送らない
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  }

  if (error) return <p className="err">{error}</p>;
  if (!conv) return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;

  const len = [...text.trim()].length;
  return (
    <div className="chat">
      <div className="chat-head">
        <Link to="/messages" className="muted">
          {t("← 一覧")}
        </Link>
        <strong>{other.data?.nickname ?? "…"}</strong>
        <span className="muted" title={live === "live" ? t("新着はすぐに届きます") : t("数秒ごとに新着を確認しています")} style={{ fontSize: 12, color: live === "live" ? "#4ade80" : undefined }}>
          {live === "live" ? t("● リアルタイム") : live === "connecting" ? t("○ 接続中") : t("○ 自動更新")}
        </span>
        <Link to="/items/$id" params={{ id: conv.itemId }} className="chat-item muted">
          {item.data?.title ?? t("商品を見る")}
        </Link>
      </div>
      <ol
        className="chat-list"
        ref={listRef}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {messages.length === 0 && <li className="muted chat-empty">{t("最初のメッセージを送りましょう。")}</li>}
        {messages.map((m) => (
          <li key={m.id} className={`bubble ${m.senderId === myId ? "bubble-me" : "bubble-other"}`}>
            {/* 本文はテキストとして描画する（HTML として解釈しない） */}
            <span className="bubble-body">{m.body}</span>
            <span className="bubble-meta">
              {m.pending ? t("送信中…") : m.failed ? (
                <button type="button" className="linkish" onClick={() => void send(m.body, m.id)}>
                  {t("送信できませんでした・再送")}
                </button>
              ) : (
                timeFmt().format(new Date(m.createdAt))
              )}
            </span>
          </li>
        ))}
      </ol>
      {notice && (
        <p role="alert" className="err-inline" style={{ margin: "8px 0" }}>
          {notice}
        </p>
      )}
      {item.data && (
        <Negotiation
          convId={id}
          item={item.data}
          isSeller={conv.sellerId === myId}
          onDraft={(draft) => {
            setText(draft);
            inputRef.current?.focus();
          }}
        />
      )}
      <form className="chat-form" onSubmit={onSubmit}>
        <textarea
          ref={inputRef}
          aria-label={t("メッセージ")}
          rows={2}
          value={text}
          maxLength={MAX_LEN + 100}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("メッセージ（Enter で送信、Shift+Enter で改行）")}
        />
        <button className="btn" type="submit" disabled={len === 0 || len > MAX_LEN}>
          {t("送信")}
        </button>
      </form>
      {len > MAX_LEN && <span className="err-inline">{t("1000文字までです（{n}文字）", { n: len })}</span>}
      <p className="muted chat-note">{t("連絡先の交換や、アプリの外での支払いはしないでください。")}</p>
    </div>
  );
}
