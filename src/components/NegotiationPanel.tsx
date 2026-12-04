import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, type ChatTurn, type Item, type NegotiationPlan, type PlanOption } from "../lib/api";
import { formatPrice } from "../lib/format";
import { t } from "../lib/i18n";

const kindLabel = (k: PlanOption["kind"]) => (k === "bold" ? t("強気") : k === "balanced" ? t("バランス") : t("確実"));

/** 成功率の色（低い・中くらい・高い） */
const probColor = (p: number) => (p >= 0.7 ? "#16a34a" : p >= 0.4 ? "#ca8a04" : "#dc2626");

function errText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 409) return t("売れた商品は交渉できません。");
    if (e.status === 429) return t("短時間に相談しすぎです。少し待ってから再度お試しください。");
    if (e.status === 503) return t("いまは AI に相談できません。");
  }
  return t("相談できませんでした。時間をおいて再度お試しください。");
}

interface Props {
  convId: string;
  item: Item;
  isSeller: boolean;
  /** 下書きを入力欄に入れる（送るかどうかは本人が決める） */
  onDraft: (text: string) => void;
}

/**
 * 値下げ交渉の相談（DM の右側）。上が「相場と3つの案」、下が AI との相談。
 * 相談の内容は相手には見えず、保存もしない（この画面を閉じると消える）。
 */
export function NegotiationPanel({ convId, item, isSeller, onDraft }: Props) {
  const qc = useQueryClient();
  // 案は会話ごとに覚えておく（DM の一覧に戻って開き直しても、取り直さずに出す）
  const planKey = ["negoPlan", convId];
  const planQ = useQuery({ queryKey: planKey, queryFn: () => api.negotiationPlan(convId), enabled: false, staleTime: Infinity, gcTime: 30 * 60_000, retry: false });
  const plan = planQ.data ?? null;
  // 相談の履歴はサーバーに残してある（本人だけが見る）
  const histKey = ["negoChat", convId];
  const hist = useQuery({ queryKey: histKey, queryFn: ({ signal }) => api.negotiationHistory(convId, signal), staleTime: Infinity });
  const turns = hist.data ?? [];
  const [pending, setPending] = useState<string | null>(null); // 答えを待っている質問
  const [text, setText] = useState("");
  const [changed, setChanged] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const chat = useMutation({
    mutationFn: (q: string) => api.negotiationChat(convId, q, plan?.options.map(({ kind, price, probability }) => ({ kind, price, probability })) ?? []),
    onSuccess: (r) => qc.setQueryData<ChatTurn[]>(histKey, (cur = []) => [...cur, ...r.turns]),
    onSettled: () => setPending(null),
  });
  const clear = useMutation({
    mutationFn: () => api.clearNegotiationHistory(convId),
    onSuccess: () => qc.setQueryData<ChatTurn[]>(histKey, []),
  });
  const reprice = useMutation({
    mutationFn: (price: number) =>
      api.updateItem(item.id, {
        categoryId: item.categoryId, title: item.title, description: item.description, price,
        condition: item.condition as never, images: item.images, thumbnail: item.thumbnail ?? "",
        shippingPayer: item.shippingPayer ?? "seller", shippingMethod: item.shippingMethod ?? "undecided",
      }),
    onSuccess: (it) => {
      qc.setQueryData(["item", it.id], it);
      void qc.invalidateQueries({ queryKey: ["items"] });
      setChanged(it.price);
    },
  });

  // 新しい発言が来たら、相談の欄のいちばん下まで送る（欄の中だけが動く）。
  // 上の案が出て欄の高さが変わったときも、いちばん下に合わせ直す
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const toBottom = () => (el.scrollTop = el.scrollHeight);
    toBottom();
    const ro = new ResizeObserver(toBottom);
    ro.observe(el);
    return () => ro.disconnect();
  }, [turns.length, pending]);

  if (item.status !== "on_sale") return <p className="muted">{t("売れた商品は交渉できません。")}</p>;
  const auction = item.saleType === "auction";

  const send = (q: string) => {
    const v = q.trim();
    if (!v || chat.isPending || [...v].length > 500) return;
    setPending(v);
    setText("");
    chat.mutate(v);
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(text);
  };
  const quick = isSeller
    ? [t("この希望額は受けるべき？"), t("断るときの言い方は？"), t("いくらまでなら下げてもいい？")]
    : [t("いくらで頼むのがいい？"), t("この価格は相場より高い？"), t("丁寧な頼み方を考えて")];
  // AI が「」で示した送る文の下書き（短い引用は質問の言い直しなので対象にしない）
  const quote = (s: string) => s.match(/「([^」]{15,})」/)?.[1];

  return (
    <aside aria-label={t("値下げ交渉の相談")} className="nego-inner">
      <div className="nego-top">
        <h2 style={{ fontSize: 16, margin: "0 0 8px" }}>{t("AI に値下げ交渉を相談")}</h2>
        {auction ? (
          <p className="muted">{t("オークションの商品は値下げ交渉ではなく入札で決まります。")}</p>
        ) : (
          <>
            <button type="button" className="btn btn-ai" disabled={planQ.isFetching} onClick={() => void planQ.refetch()} style={{ width: "100%" }}>
              {planQ.isFetching ? t("相場を調べています…") : plan ? t("相場と案を取り直す") : t("相場と3つの案を見る")}
            </button>
            {planQ.isError && !planQ.isFetching && <p className="err-inline" role="alert">{errText(planQ.error)}</p>}
            {plan && <PlanView plan={plan} isSeller={isSeller} onDraft={onDraft} onReprice={(p) => reprice.mutate(p)} repricing={reprice.isPending} changed={changed} />}
            {reprice.isError && <p className="err-inline">{t("変更できませんでした。")}</p>}
          </>
        )}
      </div>

      <div className="nego-chat-head">
        <strong style={{ fontSize: 14 }}>{t("AI との相談")}</strong>
        {turns.length > 0 && (
          <button type="button" className="nego-link" onClick={() => clear.mutate()} disabled={clear.isPending}>
            {t("履歴を消す")}
          </button>
        )}
      </div>
      <div className="nego-chat" ref={listRef} aria-live="polite">
        {hist.isPending && <div className="skel" aria-busy="true" />}
        {!hist.isPending && turns.length === 0 && !pending && (
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            {t("相場や言い方を AI に聞けます。相談の内容は相手には見えません。")}
          </p>
        )}
        {turns.map((m, i) => (
          <div key={m.id ?? i} className={`nego-msg ${m.role === "user" ? "nego-me" : "nego-ai"}`}>
            <span style={{ whiteSpace: "pre-wrap" }}>{m.text}</span>
            {m.role === "ai" && quote(m.text) && (
              <button type="button" className="nego-link" onClick={() => onDraft(quote(m.text)!)}>
                {t("提案の文を入力欄に入れる")}
              </button>
            )}
          </div>
        ))}
        {pending && (
          <>
            <div className="nego-msg nego-me">
              <span style={{ whiteSpace: "pre-wrap" }}>{pending}</span>
            </div>
            <p className="muted" style={{ margin: 0 }}>{t("考えています…")}</p>
          </>
        )}
        {chat.isError && <p className="err-inline" role="alert">{errText(chat.error)}</p>}
      </div>
      <div className="nego-bottom">
        {turns.length === 0 && !pending && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
            {quick.map((q) => (
              <button key={q} type="button" className="chip" onClick={() => send(q)} disabled={chat.isPending}>
                {q}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={onSubmit} style={{ display: "flex", gap: 6 }}>
          <input aria-label={t("AI への質問")} value={text} maxLength={500} placeholder={t("AI に質問する")} onChange={(e) => setText(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button className="btn btn-sub" disabled={!text.trim() || chat.isPending}>
            {t("送る")}
          </button>
        </form>
      </div>
    </aside>
  );
}

function PlanView({ plan, isSeller, onDraft, onReprice, repricing, changed }: {
  plan: NegotiationPlan; isSeller: boolean; onDraft: (s: string) => void; onReprice: (p: number) => void; repricing: boolean; changed: number | null;
}) {
  const app = plan.appMarket;
  const m = plan.market;
  return (
    <div style={{ marginTop: 8 }}>
      <dl className="tx-terms" style={{ margin: "0 0 8px" }}>
        <dt>{t("このアプリの相場")}</dt>
        <dd>
          {app.median > 0 ? (
            <>
              {formatPrice(app.low)}〜{formatPrice(app.high)}
              <span className="muted">
                {" "}
                {t("（真ん中 {price}・{n}件中 売れた {sold}件）", { price: formatPrice(app.median), n: app.count, sold: app.soldCount })}
                {app.basis === "category" && t("・同じカテゴリ")}
              </span>
            </>
          ) : (
            <span className="muted">{t("似た商品が少なく、相場になりません")}</span>
          )}
        </dd>
        <dt>{t("ほかのサイトの相場")}</dt>
        <dd>
          {m && m.price > 0 ? (m.low > 0 ? `${formatPrice(m.low)}〜${formatPrice(m.high)}` : t("およそ {price}", { price: formatPrice(m.price) })) : <span className="muted">{t("調べられませんでした")}</span>}
          {m && m.sources.length > 0 && (
            <span className="muted" style={{ fontSize: 12 }}>
              {" "}
              {m.sources.slice(0, 2).map((s, i) => (
                <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer nofollow">
                  {i > 0 && "・"}
                  {s.title}
                </a>
              ))}
            </span>
          )}
        </dd>
        <dt>{t("出品価格")}</dt>
        <dd>
          {formatPrice(plan.listPrice)}
          {plan.offer > 0 && <span className="muted"> {t("・相手の希望 {price}", { price: formatPrice(plan.offer) })}</span>}
        </dd>
      </dl>
      {plan.reason && <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>{plan.reason}</p>}
      <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
        {plan.options.map((o) => (
          <li key={o.kind} className="tx-terms" style={{ display: "block", padding: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
              <strong>
                {kindLabel(o.kind)} {formatPrice(o.price)}
              </strong>
              <span style={{ color: probColor(o.probability), fontWeight: 600 }}>
                {t("成功率 {p}%", { p: Math.round(o.probability * 100) })}
              </span>
            </div>
            <div role="img" aria-label={t("成功率 {p}%", { p: Math.round(o.probability * 100) })} style={{ height: 6, borderRadius: 3, background: "var(--c-soft)", margin: "4px 0" }}>
              <div style={{ width: `${Math.round(o.probability * 100)}%`, height: "100%", borderRadius: 3, background: probColor(o.probability) }} />
            </div>
            <p style={{ margin: "4px 0", fontSize: 13, whiteSpace: "pre-wrap" }}>“{o.message}”</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="nego-link" onClick={() => onDraft(o.message)}>
                {t("この文を入力欄に入れる")}
              </button>
              {isSeller && o.price < plan.listPrice && changed === null && (
                <button type="button" className="nego-link" disabled={repricing} onClick={() => onReprice(o.price)}>
                  {t("出品価格を {price} に変更する", { price: formatPrice(o.price) })}
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>
      {changed !== null && <p role="status">{t("価格を {price} に変更しました。", { price: formatPrice(changed) })}</p>}
      <p className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>
        {plan.ai ? t("金額と文は AI、成功率は相場・日数・いいねから計算した目安です。") : t("AI を使わずに、相場の目安から計算した案です。成功率は目安です。")}
      </p>
    </div>
  );
}
