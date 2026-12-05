import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createLazyRoute, getRouteApi, Navigate, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, AUCTION_MINUTES, type Condition, type Item, type ItemCheck, type SaleType, type ShippingMethod, type ShippingPayer } from "../lib/api";
import { categoriesQuery } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { CONDITIONS, METHODS, PAYERS } from "../lib/labels";
import { charCount, LIMITS, toNewItem, validateSell, type SellErrors, type SellForm } from "../lib/sell";
import { formatPrice } from "../lib/format";
import { TagEditor } from "../components/TagEditor";
import { AIError, aiErrorMessage, streamDescription, type MarketPrice, type StreamStats, type Suggestion } from "../lib/ai";
import { conditionLabel } from "../lib/labels";
import { record } from "../lib/perf";
import { t } from "../lib/i18n";
import { SellEstimate } from "../components/SellEstimate";

export const Route = createLazyRoute("/sell")({ component: SellPage });
const sellApi = getRouteApi("/sell");

interface Slot {
  key: string;
  preview: string; // この端末の中だけの blob: URL（表示用）
  status: "uploading" | "done" | "error";
  url?: string;
  thumb?: string; // 一覧用の小さい画像（1枚目になったときに使う）
  error?: string;
}

function SellPage() {
  const { auth, me } = useMe();
  const { sale } = sellApi.useSearch();
  if (auth.status === "out" || (auth.status === "in" && me.data === null)) {
    // 未ログイン・未登録はログイン画面へ（終わったらここに戻る。売り方の指定も引き継ぐ）
    return <Navigate to="/login" search={{ next: sale ? `/sell?sale=${sale}` : "/sell" }} replace />;
  }
  if (auth.status === "loading" || !me.data) return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  return <SellFormView defaultSale={sale} />;
}

/** 出品と編集で共通のフォーム。initial があれば編集（出品中の商品だけ）。defaultSale は新しい出品の売り方の初期値。 */
export function SellFormView({ initial, defaultSale }: { initial?: Item; defaultSale?: SaleType }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const categories = useQuery(categoriesQuery);

  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [condition, setCondition] = useState<Condition | "">((initial?.condition as Condition | undefined) ?? "");
  const [price, setPrice] = useState(initial ? String(initial.price) : "");
  // 配送の取り決め（新しい出品の既定は送料込み・匿名配送）
  const [shippingPayer, setPayer] = useState<ShippingPayer>(initial?.shippingPayer ?? "seller");
  const [shippingMethod, setMethod] = useState<ShippingMethod>(initial?.shippingMethod ?? (initial ? "undecided" : "anonymous"));
  // 売り方（定額 / オークション）。オークションの価格欄は開始価格になる
  const [saleType, setSaleType] = useState<SaleType>(initial?.saleType ?? defaultSale ?? "fixed");
  const [auctionMinutes, setAuctionMinutes] = useState(1440);
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  // AI の下書きが終わるたびに増える（タグがまだ無ければ、TagEditor が AI のタグを自動で付ける）
  const [aiDone, setAIDone] = useState(0);
  // ほかのサイトの相場。届いたら価格の提案はこちらを優先する（このアプリの中の似た商品より広く参考にできる）
  const [market, setMarket] = useState<MarketPrice | null>(null);
  const marketRef = useRef<MarketPrice | null>(null);
  // AI の提案。空欄だった項目には自動で入れ、どれに入れたかを覚えて「AI の提案」と表示する。
  // 出品者が先に入れていた項目は上書きせず、「適用」ボタンで選べるようにする
  const [sug, setSug] = useState<Suggestion | null>(null);
  const [aiFilled, setAIFilled] = useState<Set<"categoryId" | "condition" | "price">>(new Set());
  const current = useRef({ categoryId, condition, price, aiPrice: false });
  current.current = { categoryId, condition, price, aiPrice: aiFilled.has("price") };
  // 編集のときは、いまの画像を「送信済み」として並べる（もう一度アップロードしない）
  const [slots, setSlots] = useState<Slot[]>(() =>
    (initial?.images ?? []).map((url, i) => ({
      key: url, preview: url, status: "done" as const, url,
      thumb: i === 0 ? initial?.thumbnail : undefined, // 並べ替えたら小さい画像は無し（一覧は元の画像を使う）
    })),
  );
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false); // 出品前チェック（写真と内容の確認）の最中
  // 出品前チェックで注意が出たときの内容と、「このまま出品する」を押した内容（同じ内容なら聞き直さない）
  const [check, setCheck] = useState<(ItemCheck & { sig: string }) | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [ai, setAI] = useState<{ running: boolean; error?: string; stats?: StreamStats; prev?: string }>({ running: false });
  const aiCtl = useRef<AbortController | null>(null);

  // アップロード中の通信と、プレビュー用 URL を画面を離れるときに必ず片付ける（行き来してもメモリが溜まらない）
  const controllers = useRef(new Map<string, AbortController>());
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const ctl = controllers.current;
    const pv = previews.current;
    return () => {
      aiCtl.current?.abort(); // 画面を離れたら生成も止める（サーバー側も止まり、無駄な課金をしない）
      ctl.forEach((c) => c.abort());
      pv.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const form: SellForm = {
    title, description, categoryId, condition, price, shippingPayer, shippingMethod, saleType, auctionMinutes, tags,
    images: slots.filter((s) => s.status === "done").map((s) => s.url!),
    thumbnail: slots.find((s) => s.status === "done")?.thumb,
  };
  const errors: SellErrors = validateSell(form);
  const uploading = slots.some((s) => s.status === "uploading");
  const canSubmit = Object.keys(errors).length === 0 && !uploading && !submitting;

  const canAI = (title.trim() !== "" || form.images.length > 0) && !uploading && !ai.running;

  async function runAI() {
    const prev = description;
    const ctl = new AbortController();
    aiCtl.current = ctl;
    setAI({ running: true, prev });
    setDescription("");
    setMarket(null);
    marketRef.current = null;
    let got = false;
    try {
      const stats = await streamDescription(
        {
          title, categoryId, condition,
          // 説明欄に書いてあるメモ（「書き込み少し」など）も材料にする
          notes: [...prev.trim()].slice(0, 500).join(""),
          images: form.images,
          autofill: true,
        },
        (chunk) => {
          got = true;
          setDescription((d) => d + chunk);
        },
        ctl.signal,
        applySuggestion,
        applyMarket,
      );
      setAI({ running: false, stats, prev });
      setAIDone((n) => n + 1);
      record("ai_desc", stats.firstMs, "/sell");
    } catch (e) {
      if (!got) setDescription(prev); // 何も出なかったら元の文に戻す
      if (ctl.signal.aborted) {
        setAI({ running: false, prev: got ? prev : undefined });
        return;
      }
      setAI({ running: false, error: t(aiErrorMessage[e instanceof AIError ? e.code : "failed"]), prev: got ? prev : undefined });
    } finally {
      if (aiCtl.current === ctl) aiCtl.current = null;
    }
  }

  function applySuggestion(s: Suggestion) {
    const m = marketRef.current; // 相場が先に届いていたら、価格はそちらのまま
    if (m) s = { ...s, price: m.price, priceReason: m.reason };
    setSug(s);
    const now = current.current;
    const filled = new Set<"categoryId" | "condition" | "price">();
    if (s.categoryId && !now.categoryId) {
      setCategoryId(s.categoryId);
      filled.add("categoryId");
    }
    if (s.condition && !now.condition) {
      setCondition(s.condition);
      filled.add("condition");
    }
    if (s.price && (!now.price.trim() || now.aiPrice)) {
      setPrice(String(s.price));
      filled.add("price");
    }
    // 前回 AI が入れて、出品者がまだ変えていない項目の印は残す
    setAIFilled((prev) => new Set([...prev, ...filled]));
  }

  function applyMarket(m: MarketPrice) {
    marketRef.current = m;
    setMarket(m);
    setSug((s) => ({ categoryId: s?.categoryId ?? "", condition: s?.condition ?? "", price: m.price, priceReason: m.reason }));
    // 空欄か、AI が入れたままの価格なら、相場からの提案に置き換える（出品者が入れた価格は変えない）
    const now = current.current;
    if (!now.price.trim() || now.aiPrice) {
      setPrice(String(m.price));
      setAIFilled((prev) => new Set(prev).add("price"));
    }
  }

  /** 項目の横に出す「AI の提案」の印、または（出品者の値と違うとき）提案を適用するボタン。 */
  function aiHint(field: "categoryId" | "condition" | "price") {
    if (!sug) return null;
    if (aiFilled.has(field)) {
      return (
        <span className="ai-badge">
          {t("AI の提案")}
          {field === "price" && sug.priceReason ? `（${sug.priceReason}）` : ""}。{t("確かめてください")}
        </span>
      );
    }
    const value = field === "price" ? (sug.price ? String(sug.price) : "") : sug[field];
    const mine = field === "price" ? price.normalize("NFKC").replace(/[,\s円¥]/g, "") : field === "categoryId" ? categoryId : condition;
    if (!value || value === mine) return null;
    const label =
      field === "categoryId"
        ? t(categories.data?.find((c) => c.id === value)?.name ?? "")
        : field === "condition"
          ? t(conditionLabel[value] ?? "")
          : formatPrice(Number(value));
    const apply = () => {
      if (field === "categoryId") setCategoryId(value);
      else if (field === "condition") setCondition(value as Condition);
      else setPrice(value);
      setAIFilled((s) => new Set(s).add(field));
    };
    return (
      <button type="button" className="linkish ai-apply" onClick={apply}>
        {t("AI の提案")}: {label}
        {field === "price" && sug.priceReason ? `（${sug.priceReason}）` : ""}・{t("適用")}
      </button>
    );
  }
  // 出品者が自分で変えたら「AI の提案」の印を外す
  const mark = (field: "categoryId" | "condition" | "price") =>
    setAIFilled((s) => {
      if (!s.has(field)) return s;
      const n = new Set(s);
      n.delete(field);
      return n;
    });

  function patchSlot(key: string, patch: Partial<Slot>) {
    setSlots((ss) => ss.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, LIMITS.maxImages - slots.length);
    e.target.value = ""; // 同じファイルをもう一度選べるようにする
    if (files.length === 0) return;
    const { uploadItemImageWithThumb } = await import("../lib/upload"); // 画像を選んだ人だけが読み込む
    for (const file of files) {
      const key = crypto.randomUUID();
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      const ctl = new AbortController();
      controllers.current.set(key, ctl);
      setSlots((ss) => [...ss, { key, preview, status: "uploading" }]);
      // 選んだ瞬間に並行してアップロードを始める
      uploadItemImageWithThumb(file, ctl.signal)
        .then(({ url, thumb }) => patchSlot(key, { status: "done", url, thumb }))
        .catch((err: unknown) => {
          if (ctl.signal.aborted) return;
          patchSlot(key, { status: "error", error: err instanceof Error && /[ぁ-ん]/.test(err.message) ? err.message : t("アップロードに失敗しました") });
        })
        .finally(() => controllers.current.delete(key));
    }
  }

  function removeSlot(key: string) {
    controllers.current.get(key)?.abort();
    setSlots((ss) => {
      const s = ss.find((x) => x.key === key);
      if (s) {
        URL.revokeObjectURL(s.preview);
        previews.current.delete(s.preview);
      }
      return ss.filter((x) => x.key !== key);
    });
  }

  /** okSig: 注意を確認して「このまま出品する」を押したときの内容（チェックを飛ばす） */
  async function onSubmit(e?: FormEvent, okSig?: string) {
    e?.preventDefault();
    setTouched(true);
    if (!canSubmit || ai.running) return;
    setSubmitting(true);
    setServerError(null);
    const body = toNewItem(form);
    // 出品前のチェック。内容が前回の確認から変わっていなければ聞き直さない。
    // チェックが失敗・時間切れでも出品は止めない（チェックは補助。写真も見るので最大8秒だけ待つ）
    const sig = JSON.stringify([body.title, body.description, body.categoryId, body.condition, body.price, body.images.slice(0, 2)]);
    if (confirmed !== sig && okSig !== sig) {
      setChecking(true);
      try {
        const c = await api.checkItem(
          {
            title: body.title, description: body.description, categoryId: body.categoryId,
            condition: body.condition, price: body.price, images: body.images.slice(0, 2),
          },
          AbortSignal.timeout(8000),
        );
        if (c.level !== "ok") {
          setCheck({ ...c, sig });
          setSubmitting(false);
          return;
        }
      } catch {
        /* チェックできなくても出品はできる */
      } finally {
        setChecking(false);
      }
    }
    try {
      const item = initial ? await api.updateItem(initial.id, body) : await api.createItem(body);
      qc.setQueryData(["item", item.id], item); // 詳細画面を通信なしで即表示
      void qc.invalidateQueries({ queryKey: ["items"] });
      void qc.invalidateQueries({ queryKey: ["myItems"] });
      await navigate({ to: "/items/$id", params: { id: item.id } });
    } catch (err) {
      setServerError(
        err instanceof ApiError && err.status === 400
          ? t("入力内容を確認してください。")
          : err instanceof ApiError && err.status === 429
            ? t("短時間に出品しすぎです。少し待ってから再度お試しください。")
            : err instanceof ApiError && err.status === 409
              ? t("購入または入札があったため、変更できなくなりました。")
              : t("保存できませんでした。時間をおいて再度お試しください。"),
      );
      setSubmitting(false);
    }
  }

  const show = (k: keyof SellForm) => (touched && errors[k] ? <span className="err-inline">{errors[k]}</span> : null);
  const priceNum = Number(price.normalize("NFKC").replace(/[,\s円¥]/g, ""));

  return (
    <form className="form sell" onSubmit={(e) => void onSubmit(e)} noValidate>
      <h1>{initial ? t("商品を編集") : t("出品する")}</h1>

      <fieldset>
        <legend>
          {t("商品の画像")}（{slots.length}/{LIMITS.maxImages}）
        </legend>
        <ul className="slots">
          {slots.map((s, i) => (
            <li key={s.key} className="slot">
              <img src={s.preview} alt={t("画像{i}", { i: i + 1 })} width={96} height={96} />
              {s.status === "uploading" && <span className="slot-badge">{t("送信中")}</span>}
              {s.status === "error" && <span className="slot-badge slot-err">{s.error}</span>}
              <button type="button" className="slot-del" aria-label={t("画像{i}を削除", { i: i + 1 })} onClick={() => removeSlot(s.key)}>
                ×
              </button>
            </li>
          ))}
          {slots.length < LIMITS.maxImages && (
            <li>
              <label className="slot slot-add">
                {t("＋ 追加")}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple onChange={(e) => void onPick(e)} hidden />
              </label>
            </li>
          )}
        </ul>
        <span className="muted">{t("1枚目が一覧に表示されます。送る前に自動で縮小し、位置情報は取り除きます。")}</span>
        {show("images")}
      </fieldset>

      <label htmlFor="title">{t("商品名")}</label>
      <input id="title" value={title} maxLength={LIMITS.maxTitle} onChange={(e) => setTitle(e.target.value)} />
      {show("title")}

      <label htmlFor="desc">
        {t("商品の説明")} <span className="muted">（{charCount(description)}/{LIMITS.maxDesc}）</span>
      </label>
      <div className="ai-row">
        {ai.running ? (
          <button type="button" className="btn btn-sub" onClick={() => aiCtl.current?.abort()}>
            {t("止める")}
          </button>
        ) : (
          <button type="button" className="btn btn-ai" onClick={() => void runAI()} disabled={!canAI}>
            {t("AI で説明文を作る")}
          </button>
        )}
        {ai.prev !== undefined && !ai.running && (
          <button
            type="button"
            className="btn btn-sub"
            onClick={() => {
              setDescription(ai.prev ?? "");
              setAI({ running: false });
            }}
          >
            {t("元に戻す")}
          </button>
        )}
        <span className="muted" role="status">
          {ai.running
            ? t("生成中…")
            : ai.stats
              ? t("最初の文字まで {first}秒・全体 {total}秒", { first: (ai.stats.firstMs / 1000).toFixed(1), total: (ai.stats.totalMs / 1000).toFixed(1) })
              : t("写真と商品名から、説明文・カテゴリ・状態・価格を提案します。説明欄のメモ（書き込みの有無など）も反映します")}
        </span>
      </div>
      {ai.error && <span className="err-inline">{ai.error}</span>}
      <textarea
        id="desc"
        rows={8}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        readOnly={ai.running}
        aria-busy={ai.running}
        className={ai.running ? "ai-writing" : undefined}
      />
      {description.includes("【要確認】") && !ai.running && (
        <span className="muted">{t("「【要確認】」の行は、内容を確かめて書き換えるか消してください。")}</span>
      )}
      {show("description")}

      <label htmlFor="cat">{t("カテゴリ")}</label>
      <select
        id="cat"
        value={categoryId}
        onChange={(e) => {
          setCategoryId(e.target.value);
          mark("categoryId");
        }}
      >
        <option value="">{t("選んでください")}</option>
        {categories.data?.map((c) => (
          <option key={c.id} value={c.id}>
            {t(c.name)}
          </option>
        ))}
      </select>
      {aiHint("categoryId")}
      {show("categoryId")}

      <label htmlFor="cond">{t("商品の状態")}</label>
      <select
        id="cond"
        value={condition}
        onChange={(e) => {
          setCondition(e.target.value as Condition | "");
          mark("condition");
        }}
      >
        <option value="">{t("選んでください")}</option>
        {CONDITIONS.map((c) => (
          <option key={c.value} value={c.value}>
            {t(c.label)}
          </option>
        ))}
      </select>
      {aiHint("condition")}
      {show("condition")}

      <TagEditor tags={tags} onChange={setTags} autoKey={aiDone} context={{ title, description, categoryId, images: form.images.slice(0, 2) }} />

      <fieldset className="sale-type" style={{ marginTop: 12 }}>
        <legend>{t("売り方")}</legend>
        {/* 支払い方法と同じ「カードの選択肢」（.choice）で並べる */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8, marginTop: 8 }}>
          <label className={`choice${saleType === "fixed" ? " on" : ""}`} style={{ marginTop: 0 }}>
            <input type="radio" name="saleType" checked={saleType === "fixed"} onChange={() => setSaleType("fixed")} />
            <span>
              {t("定額で売る")}
              <br />
              <span className="muted">{t("決めた価格で、最初に購入した人に売ります")}</span>
            </span>
          </label>
          <label className={`choice${saleType === "auction" ? " on" : ""}`} style={{ marginTop: 0 }}>
            <input type="radio" name="saleType" checked={saleType === "auction"} onChange={() => setSaleType("auction")} />
            <span>
              {t("オークション")}
              <br />
              <span className="muted">{t("期間内にいちばん高く入札した人に売ります")}</span>
            </span>
          </label>
        </div>
      </fieldset>
      {saleType === "auction" && (
        <>
          <label htmlFor="auction-minutes">{t("期間")}</label>
          <select id="auction-minutes" value={auctionMinutes} onChange={(e) => setAuctionMinutes(Number(e.target.value))}>
            {AUCTION_MINUTES.map((m) => (
              <option key={m} value={m}>
                {m === 10 ? t("10分") : m === 60 ? t("1時間") : m === 1440 ? t("1日") : m === 4320 ? t("3日") : t("7日")}
              </option>
            ))}
          </select>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {t("いちばん高く入札した人が、終了後に落札額で購入できます。入札が入ると編集・取り下げはできません。")}
          </p>
        </>
      )}

      <label htmlFor="price">
        {saleType === "auction" ? t("開始価格") : t("価格")} <span className="muted">{t("（300〜9,999,999円）")}</span>
      </label>
      <input
        id="price"
        inputMode="numeric"
        autoComplete="off"
        value={price}
        onChange={(e) => {
          setPrice(e.target.value);
          mark("price");
        }}
        placeholder="1500"
      />
      {!errors.price && priceNum > 0 && <span className="muted">{formatPrice(priceNum)}</span>}
      {aiHint("price")}
      {show("price")}
      {ai.running && !market && <span className="muted">{t("ほかのサイトの相場を調べています…")}</span>}
      {market && (
        <div className="market" role="status">
          {t("ほかのサイトの中古の相場")}
          {market.low > 0 && market.high > 0 ? `: ${formatPrice(market.low)}〜${formatPrice(market.high)}` : ""}
          {market.sources.length > 0 && (
            <span className="muted">
              {" "}
              {t("参考")}:{" "}
              {market.sources.map((s, i) => (
                <span key={s.url}>
                  {i > 0 && t("・")}
                  <a href={s.url} target="_blank" rel="noopener noreferrer nofollow">
                    {s.title}
                  </a>
                </span>
              ))}
            </span>
          )}
        </div>
      )}

      <SellEstimate
        categoryId={categoryId}
        condition={condition}
        price={Number(price.normalize("NFKC").replace(/[,\s円¥]/g, "")) || 0}
        shippingPayer={shippingPayer}
        onPrice={(p) => {
          setPrice(String(p));
          setAIFilled((s) => {
            const n = new Set(s);
            n.delete("price"); // 自分で選んだ価格なので、AI の提案の印は外す
            return n;
          });
        }}
      />

      <fieldset className="ship">
        <legend>{t("配送について")}</legend>
        <label htmlFor="payer">{t("配送料の負担")}</label>
        <select
          id="payer"
          value={shippingPayer}
          onChange={(e) => {
            const v = e.target.value as ShippingPayer;
            setPayer(v);
            if (v === "buyer" && shippingMethod === "anonymous") setMethod("undecided"); // 匿名配送は送料込みのときだけ
          }}
        >
          {PAYERS.map((p) => (
            <option key={p.value} value={p.value}>
              {t(p.label)}
            </option>
          ))}
        </select>
        <label htmlFor="method">{t("配送の方法")}</label>
        <select id="method" value={shippingMethod} onChange={(e) => setMethod(e.target.value as ShippingMethod)}>
          {METHODS.map((m) => (
            <option key={m.value} value={m.value} disabled={m.value === "anonymous" && shippingPayer === "buyer"}>
              {t(m.label)}
            </option>
          ))}
        </select>
        <span className="muted">{t(METHODS.find((m) => m.value === shippingMethod)?.note ?? "")}</span>
        {show("shippingMethod")}
      </fieldset>

      <button className="btn" type="submit" disabled={submitting || ai.running || (touched && !canSubmit)}>
        {checking ? t("写真と内容を確認中…") : submitting ? t("保存中…") : uploading ? t("画像を送信中…") : initial ? t("変更を保存") : t("出品する")}
      </button>
      {check && (
        <div className={`item-check item-check-${check.level}`} role="alert">
          <strong>{check.level === "ng" ? t("この商品は出品できない可能性があります") : t("出品の前に確認してください")}</strong>
          <ul>
            {check.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="muted">
            {check.ai ? t("AI と決まった語で確認しました。") : t("決まった語で確認しました。")}
            {initial ? t("内容を直すか、問題がなければこのまま保存できます。") : t("内容を直すか、問題がなければこのまま出品できます。")}
          </p>
          <button
            type="button"
            className="btn btn-sub"
            disabled={submitting}
            onClick={() => {
              setConfirmed(check.sig);
              setCheck(null);
              void onSubmit(undefined, check.sig);
            }}
          >
            {initial ? t("このまま保存する") : t("このまま出品する")}
          </button>
        </div>
      )}
      {serverError && <p className="err">{serverError}</p>}
    </form>
  );
}
