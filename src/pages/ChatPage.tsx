import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createLazyRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiOrigin, ApiError, idToken, type Conversation, type Presence } from "../lib/api";
import { openChatSocket, socketUrl, type SocketState } from "../lib/chatSocket";
import { lastConfirmedId, mergeMessages, startPolling, type ChatMessage } from "../lib/chat";
import { itemQuery, userQuery } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { record } from "../lib/perf";
import { NegotiationPanel } from "../components/NegotiationPanel";
import { isRead, laterTime, presenceText } from "../lib/presence";
import { blockedMessage } from "../components/Block";
import { dateFmt, t } from "../lib/i18n";
import { itemTitle } from "../lib/format";

export const Route = createLazyRoute("/messages/$id")({ component: ChatPage });

const timeFmt = () => dateFmt({ hour: "2-digit", minute: "2-digit" });

// この画面だけの見た目（初回の HTML に入れないよう、ここに置く）。広い画面では右に AI の相談欄を並べる
const css = `
main:has(.chat-wrap){max-width:1240px}
.chat-wrap{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
.nego-panel{display:none}
.nego-panel.open{display:flex;flex-direction:column;position:fixed;inset:56px 0 0 0;z-index:20;background:var(--c-bg);padding:8px 16px calc(12px + env(safe-area-inset-bottom))}
.nego-close{align-self:flex-end;flex:0 0 auto;min-height:44px}
.nego-inner{display:flex;flex-direction:column;gap:8px;flex:1 1 auto;min-height:0}
.nego-top{flex:0 1 auto;max-height:48%;overflow-y:auto;min-height:0}
.nego-chat-head{display:flex;justify-content:space-between;align-items:center;flex:0 0 auto;border-top:1px solid var(--c-line);padding-top:8px}
.nego-chat{flex:1 1 0;min-height:120px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding-right:4px}
.nego-bottom{flex:0 0 auto}
.nego-msg{max-width:92%;padding:8px 12px;border-radius:14px;overflow-wrap:anywhere;font-size:14px}
.nego-me{align-self:flex-end;background:var(--c-main);color:#0b1220}
.nego-ai{align-self:flex-start;background:var(--c-soft)}
.nego-price{display:flex;gap:6px;align-items:flex-end;margin-top:8px}.nego-price label{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;font-size:13px}.nego-link{border:0;background:none;color:var(--c-main);text-decoration:underline;font:inherit;font-size:13px;padding:4px 0;cursor:pointer;display:block}
.nego-panel input{padding:8px;font:inherit;font-size:16px;border:1px solid var(--c-line);border-radius:8px;background:var(--c-bg);color:inherit}
.presence-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;vertical-align:middle}
@media (min-width:1000px){
  .chat-wrap{grid-template-columns:minmax(0,1fr) 380px}
  .nego-panel,.nego-panel.open{display:flex;flex-direction:column;position:sticky;inset:auto;top:72px;z-index:auto;align-self:start;height:calc(100dvh - 88px);padding:0 0 0 16px;border-left:1px solid var(--c-line)}
  .nego-toggle,.nego-close{display:none}
}`;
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
  const [partner, setPartner] = useState<Presence | null>(null);
  const [readAt, setReadAt] = useState<string | undefined>(undefined); // 相手が最後に読んだ時刻
  const [panelOpen, setPanelOpen] = useState(false); // 狭い画面での AI 相談欄（全画面で開く）
  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setPanelOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panelOpen]);
  const [, setNow] = useState(0);
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 60_000); // 「◯分前」を進める
    return () => clearInterval(h);
  }, []);

  // 最初の読み込みと、新着の確認。画面を離れたらすべて止める。
  useEffect(() => {
    const ctl = new AbortController();
    api
      .messages(id, undefined, ctl.signal)
      .then((v) => {
        setConv(v.conversation);
        setMessages((prev) => mergeMessages(prev, v.messages));
        if (v.partner) setPartner(v.partner);
        setReadAt((cur) => laterTime(cur, v.partnerReadAt));
        void qc.invalidateQueries({ queryKey: ["conversations"] }); // 一覧の未読を消す
        void qc.invalidateQueries({ queryKey: ["badges"] }); // ヘッダーの数も
        pollerRef.current = startPolling({
          tick: async (signal) => {
            const v = await api.messages(id, lastConfirmedId(messagesRef.current), signal);
            // 既読とオンライン表示は、WebSocket がつながっていないときもここで進める
            if (v.partner) setPartner(v.partner);
            setReadAt((cur) => laterTime(cur, v.partnerReadAt));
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
      onRead: (at) => setReadAt((cur) => laterTime(cur, at)),
      onPresence: (p) => setPartner(p),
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
    const tmp: ChatMessage = {
      id: tmpId,
      conversationId: id,
      senderId: myId,
      body,
      createdAt: new Date().toISOString(),
      pending: true,
    };
    stick.current = true;
    // 押した瞬間に自分の吹き出しを出す（サーバーの応答を待たない）
    setMessages((prev) => [...prev.filter((m) => m.id !== tmpId), tmp]);
    try {
      const t0 = performance.now();
      const saved = await api.sendMessage(id, body);
      record("dm_deliver", performance.now() - t0, "/messages/$id");
      setMessages((prev) =>
        mergeMessages(
          prev.filter((m) => m.id !== tmpId),
          [saved],
        ),
      );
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
  const draft = (d: string) => {
    setPanelOpen(false); // 狭い画面では相談の画面を閉じて、入力欄の下書きを見せる
    setText(d);
    inputRef.current?.focus();
  };
  return (
    <div className="chat-wrap">
      <style>{css}</style>
      <div className="chat">
        <div className="chat-head">
          <Link to="/messages" className="muted">
            {t("← 一覧")}
          </Link>
          <strong>{other.data?.nickname ?? "…"}</strong>
          {/* 相手がいまアプリを開いているか。新着の届き方（リアルタイムか数秒ごとか）は点にカーソルを合わせると分かる */}
          <span
            className="muted"
            role="status"
            title={live === "live" ? t("新着はすぐに届きます") : t("数秒ごとに新着を確認しています")}
            style={{
              fontSize: 12,
              color: partner?.online ? "#4ade80" : undefined,
            }}
          >
            <span
              className="presence-dot"
              aria-hidden="true"
              style={{
                background: partner?.online ? "#4ade80" : "var(--c-sub)",
              }}
            />
            {partner ? presenceText(partner) : "…"}
          </span>
          <Link to="/items/$id" params={{ id: conv.itemId }} className="chat-item muted">
            {item.data ? itemTitle(item.data) : t("商品を見る")}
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
                {m.pending ? (
                  t("送信中…")
                ) : m.failed ? (
                  <button type="button" className="linkish" onClick={() => void send(m.body, m.id)}>
                    {t("送信できませんでした・再送")}
                  </button>
                ) : (
                  <>
                    {m.senderId === myId && isRead(m.createdAt, readAt) && <span style={{ marginRight: 4 }}>{t("既読")}</span>}
                    {timeFmt().format(new Date(m.createdAt))}
                  </>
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
        <button type="button" className="btn btn-ai nego-toggle" onClick={() => setPanelOpen((o) => !o)} aria-expanded={panelOpen} style={{ margin: "8px 0" }}>
          {panelOpen ? t("AI の相談を閉じる") : conv.sellerId === myId ? t("AI に返事の仕方を相談") : t("AI に値下げ交渉を相談")}
        </button>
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
      {/* 狭い画面（スマホ）では、相談を全画面で開く。広い画面では右に並べる */}
      <div className={`nego-panel${panelOpen ? " open" : ""}`} role={panelOpen ? "dialog" : undefined} aria-modal={panelOpen || undefined} aria-label={t("値下げ交渉の相談")}>
        <button type="button" className="btn btn-sub nego-close" onClick={() => setPanelOpen(false)}>
          {t("← メッセージに戻る")}
        </button>
        {item.data ? (
          <NegotiationPanel convId={id} item={item.data} isSeller={conv.sellerId === myId} onDraft={draft} />
        ) : (
          <div className="skel" aria-busy="true" />
        )}
      </div>
    </div>
  );
}
