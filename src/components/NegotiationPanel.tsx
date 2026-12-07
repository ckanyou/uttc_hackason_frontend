import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, type ChatTurn, type Item, type NegotiationPlan, type PlanOption } from "../lib/api";
import { formatPrice } from "../lib/format";
import { t } from "../lib/i18n";

const kindLabel = (k: PlanOption["kind"]) =>
  k === "bold" ? t("強気") : k === "balanced" ? t("バランス") : k === "safe" ? t("確実") : k === "keep" ? t("価格を守る") : k === "small" ? t("少しだけ譲る") : k === "final" ? t("最終ライン") : t("値上げ");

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
  const listRef = useRef<HTMLDivElement>(null);

  const chat = useMutation({
    mutationFn: (q: string) => api.negotiationChat(convId, q, plan?.options.map(({ kind, price, probability }) => ({ kind, price, probability })) ?? []),
    onSuccess: (r) => qc.setQueryData<ChatTurn[]>(histKey, (cur = []) => [...cur, ...r.turns]),
    onSettled: () => setPending(null),
  });
  // 出品者が価格を変える（値上げも値下げも）。画面に出していた価格も送り、ほかの画面で変わっていたら止める
  const [priceText, setPriceText] = useState("");
  const [priceNote, setPriceNote] = useState<string | null>(null);
  const setPrice = useMutation({
    mutationFn: (p: number) => api.changePrice(item.id, p, item.price),
    onSuccess: (it) => {
      setPriceNote(t("出品価格を {price} にしました。", { price: formatPrice(it.price) }));
      setPriceText("");
      void qc.invalidateQueries({ queryKey: ["item", item.id] });
    },
    onError: (e) => {
      setPriceNote(
        e instanceof ApiError && e.code === "price_changed"
          ? t("価格がほかの画面で変わっていました。最新の価格を読み込みました。")
          : e instanceof ApiError && e.status === 400
            ? t("300〜9,999,999円で入力してください")
            : t("価格を変えられませんでした。"),
      );
      void qc.invalidateQueries({ queryKey: ["item", item.id] });
    },
  });
  const changePrice = (p: number) => {
    if (setPrice.isPending || p === item.price) return;
    setPriceNote(null);
    setPrice.mutate(p);
  };

  const clear = useMutation({
    mutationFn: () => api.clearNegotiationHistory(convId),
    onSuccess: () => qc.setQueryData<ChatTurn[]>(histKey, []),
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
  // 売り手はなるべく値下げしない方向の質問、買い手は無理のない頼み方の質問
  const quick = isSeller
    ? [t("値下げせずに丁寧に断る言い方は？"), t("この価格が妥当だと伝えたい"), t("値上げしてもいい？")]
    : [t("いくらで頼むのがいい？"), t("ほかのサイトの最安値を根拠に頼みたい"), t("丁寧な頼み方を考えて")];
  // AI が「」で示した送る文の下書き（短い引用は質問の言い直しなので対象にしない）
  const quote = (s: string) => s.match(/「([^」]{15,})」/)?.[1];

  return (
    <aside aria-label={t("値下げ交渉の相談")} className="nego-inner">
      <div className="nego-top">
        <h2 style={{ fontSize: 16, margin: "0 0 8px" }}>{isSeller ? t("AI に返事の仕方を相談") : t("AI に値下げ交渉を相談")}</h2>
        {auction ? (
          <p className="muted">{t("オークションの商品は値下げ交渉ではなく入札で決まります。")}</p>
        ) : (
          <>
            <button type="button" className="btn btn-ai" disabled={planQ.isFetching} onClick={() => void planQ.refetch()} style={{ width: "100%" }}>
              {planQ.isFetching ? t("相場を調べています…") : plan ? t("相場と案を取り直す") : isSeller ? t("相場と返事の案を見る") : t("相場と3つの案を見る")}
            </button>
            {planQ.isError && !planQ.isFetching && <p className="err-inline" role="alert">{errText(planQ.error)}</p>}
            {plan && (
              <PlanView plan={plan} isSeller={isSeller} onDraft={onDraft} current={item.price} onSetPrice={isSeller ? changePrice : undefined} busy={setPrice.isPending} />
            )}
            {isSeller && (
              <form
                className="nego-price"
                onSubmit={(e) => {
                  e.preventDefault();
                  const p = Number(priceText);
                  if (Number.isInteger(p) && p > 0) changePrice(p);
                }}
              >
                <label>
                  {t("出品価格を変える（今 {price}）", { price: formatPrice(item.price) })}
                  <input type="number" inputMode="numeric" min={300} max={9999999} step={1} value={priceText} placeholder={String(item.price)} onChange={(e) => setPriceText(e.target.value)} />
                </label>
                <button className="btn btn-sub" disabled={!priceText || setPrice.isPending}>
                  {t("変える")}
                </button>
              </form>
            )}
            {priceNote && (
              <p className="muted" role="status" style={{ fontSize: 13, margin: "4px 0 0" }}>
                {priceNote}
              </p>
            )}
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

interface PlanViewProps {
  plan: NegotiationPlan;
  isSeller: boolean;
  onDraft: (s: string) => void;
  /** いまの出品価格（案を取った後に変えていることがある） */
  current: number;
  /** 売り手だけ: 出品価格をその金額に変える */
  onSetPrice?: (p: number) => void;
  busy: boolean;
}

function PlanView({ plan, isSeller, onDraft, current, onSetPrice, busy }: PlanViewProps) {
  const app = plan.appMarket;
  const m = plan.market;
  const sites = m?.sites ?? [];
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
        {m && m.price > 0 && (
          <>
            <dt>{t("ほかのサイトの最安値")}</dt>
            <dd>
              {sites.length > 0 ? (
                <>
                  {sites.map((x, i) => (
                    <span key={x.name} style={{ whiteSpace: "nowrap" }}>
                      {i > 0 && "・"}
                      {x.name} <strong style={{ color: i === 0 && x.min < current ? "#dc2626" : undefined }}>{formatPrice(x.min)}</strong>
                    </span>
                  ))}
                  <span className="muted" style={{ fontSize: 12 }}>
                    {" "}
                    {t("（送料別・検索で見つけた目安）")}
                  </span>
                </>
              ) : (
                <span className="muted">{t("見つかりませんでした")}</span>
              )}
            </dd>
          </>
        )}
        <dt>{t("出品価格")}</dt>
        <dd>
          {formatPrice(current)}
          {current !== plan.listPrice && <span className="muted"> {t("（案は {price} のときのもの）", { price: formatPrice(plan.listPrice) })}</span>}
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
              {onSetPrice && o.price !== current && (
                <button type="button" className="nego-link" disabled={busy} onClick={() => onSetPrice(o.price)}>
                  {o.price > current ? t("出品価格を {price} に上げる", { price: formatPrice(o.price) }) : t("出品価格を {price} に下げる", { price: formatPrice(o.price) })}
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>
        {isSeller && t("成功率は、その金額で買ってもらえる見込みです。値下げしなくても売れる見込みが高ければ、価格を守るのがおすすめです。")}{" "}
        {plan.options.some((o) => o.kind === "raise") && t("相場が出品価格より高いので、値上げの案も出しています。")}{" "}
        {plan.ai ? t("金額と文は AI、成功率は相場・日数・いいねから計算した目安です。") : t("AI を使わずに、相場の目安から計算した案です。成功率は目安です。")}
      </p>
    </div>
  );
}
