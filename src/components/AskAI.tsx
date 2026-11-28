import { useEffect, useRef, useState, type FormEvent } from "react";
import { record } from "../lib/perf";
import { AIError, aiErrorMessage, splitAnswer, streamAnswer, UNKNOWN_MARK } from "../lib/ai";
import { t } from "../lib/i18n";

const QUICK = ["書き込みや傷はありますか？", "付属品は何がありますか？", "使用期間はどのくらいですか？"];
const MAX_KEPT = 3; // 画面に残す質問と答えの数（行き来しても増え続けない）

interface QA {
  id: number;
  question: string;
  answer: string;
  running: boolean;
  error?: string;
  ms?: number;
  cached?: boolean;
}

/**
 * 商品への質問に AI が商品情報の範囲で答える。分からなければ「出品者に質問する」へつなぐ。
 * onAskSeller が無い（自分の商品・未ログイン）ときは DM の案内を出さない。
 */
export function AskAI({ itemId, onAskSeller }: { itemId: string; onAskSeller?: () => void }) {
  const [text, setText] = useState("");
  const [list, setList] = useState<QA[]>([]);
  const ctl = useRef<AbortController | null>(null);
  const seq = useRef(0);
  useEffect(() => () => ctl.current?.abort(), []); // 画面を離れたら通信を切る（サーバー側の生成も止まる）

  const running = list.some((q) => q.running);
  const patch = (id: number, p: Partial<QA>) => setList((l) => l.map((q) => (q.id === id ? { ...q, ...p } : q)));

  async function ask(question: string) {
    question = question.trim();
    if (!question || running) return;
    const id = ++seq.current;
    setList((l) => [{ id, question, answer: "", running: true }, ...l].slice(0, MAX_KEPT));
    setText("");
    const c = new AbortController();
    ctl.current = c;
    let answer = "";
    try {
      const r = await streamAnswer(itemId, question, (chunk) => {
        answer += chunk;
        patch(id, { answer });
      }, c.signal);
      patch(id, { running: false, ms: r.cached ? r.totalMs : r.firstMs, cached: r.cached });
      record(r.cached ? "ai_qa_hit" : "ai_qa", r.cached ? r.totalMs : r.firstMs, "/items/$id");
    } catch (e) {
      if (c.signal.aborted) return;
      patch(id, { running: false, error: e instanceof AIError ? qaError(e.code) : qaError("failed") });
    }
  }

  return (
    <section className="ask" aria-labelledby="ask-h">
      <h2 id="ask-h">{t("AI に質問する")}</h2>
      <p className="muted">{t("商品の説明と写真から、すぐに答えます。分からないことは出品者への質問をご案内します。")}</p>
      <div className="chips">
        {QUICK.map((q) => (
          <button key={q} type="button" className="chip" onClick={() => void ask(t(q))} disabled={running}>
            {t(q)}
          </button>
        ))}
      </div>
      <form
        className="searchbox"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <input
          aria-label={t("商品への質問")}
          placeholder={t("例: 第何版ですか？")}
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn" type="submit" disabled={running || !text.trim()}>
          {t("質問")}
        </button>
      </form>
      <ul className="qa-list" aria-live="polite">
        {list.map((q) => {
          // 届き始めの「【不」のような途中の印は出さない
          const partialMark = q.running && UNKNOWN_MARK.startsWith(q.answer.trimStart());
          const { text: shown, unknown } = splitAnswer(q.answer);
          return (
            <li key={q.id} className="qa">
              <p className="qa-q">Q. {q.question}</p>
              {q.error ? (
                <p className="err-inline">{q.error}</p>
              ) : (
                <p className={`qa-a${q.running ? " ai-writing" : ""}`}>
                  {partialMark || !shown ? (q.running ? t("考えています…") : "") : shown}
                </p>
              )}
              {!q.running && !q.error && q.ms !== undefined && (
                <span className="muted qa-meta">
                  <span className="ai-badge">AI</span>・
                  {q.cached
                    ? t("以前の同じ質問の答え（{s}秒）", { s: (q.ms / 1000).toFixed(1) })
                    : t("{s}秒で回答", { s: (q.ms / 1000).toFixed(1) })}
                  ・{t("AI の回答は誤りを含むことがあります")}
                </span>
              )}
              {!q.running && unknown && onAskSeller && (
                <button type="button" className="btn btn-sub" onClick={onAskSeller}>
                  {t("出品者に質問する")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function qaError(code: AIError["code"]): string {
  if (code === "blocked") return t("この質問には答えられませんでした。言い方を変えてみてください。");
  if (code === "failed") return t("答えを作れませんでした。時間をおいて再度お試しください。");
  if (code === "invalid") return t("質問は200文字までです。");
  return t(aiErrorMessage[code]);
}
