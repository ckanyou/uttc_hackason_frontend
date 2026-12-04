import { useEffect, useState, type FormEvent } from "react";
import { createLazyRoute, getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { categoriesQuery, itemsQuery, myItemsQuery } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { getMyIdHint } from "../lib/myid";
import { api } from "../lib/api";
import { fromIntent, isFiltered, parseSearch, type SearchParams } from "../lib/search";
import { ItemCard } from "../components/ItemCard";
import { t } from "../lib/i18n";
import { Recommendations } from "../components/Recommendations";

export const Route = createLazyRoute("/")({ component: HomePage });
const routeApi = getRouteApi("/");

function HomePage() {
  const search = routeApi.useSearch({ select: parseSearch }); // router.tsx の注意を参照
  const { auth } = useMe();
  const signedIn = auth.status !== "out";
  const mine = signedIn && search.view === "mine";
  return (
    <>
      {signedIn && (
        <div className="tabs" role="tablist" aria-label={t("さがす")}>
          <Link to="/" search={{}} role="tab" aria-selected={!mine} className="tab">
            {t("ホーム")}
          </Link>
          <Link to="/" search={{ view: "mine" }} role="tab" aria-selected={mine} className="tab">
            {t("自分の出品")}
          </Link>
        </div>
      )}
      {mine ? <MyListings /> : <SearchView search={search} mode="home" />}
    </>
  );
}

/** 「自分の出品」タブ。出品中・取引中・売り切れを新しい順に（取り下げたものは出ない）。 */
function MyListings() {
  const { auth } = useMe();
  const uid = auth.status === "in" ? auth.uid : "";
  const q = useQuery({ ...myItemsQuery(uid), enabled: !!uid });
  if (!q.data) {
    if (q.isError) return <p className="err">{t("自分の出品を読み込めませんでした。")}</p>;
    return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  }
  return (
    <>
      <div className="mypage-head">
        <h1>{t("自分の出品（{n}）", { n: q.data.length })}</h1>
        <Link to="/sell" className="btn">
          {t("出品する")}
        </Link>
      </div>
      {q.data.length === 0 ? (
        <p className="muted">{t("まだ出品していません。")}</p>
      ) : (
        <ul className="grid">
          {q.data.map((it, i) => (
            <li key={it.id}>
              <ItemCard item={it} priority={i < 4} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * 商品の一覧。ほかの人の出品だけを出す（自分の出品は除く）。
 * home（ロゴの先「/」）: おすすめと新着。検索やカテゴリを選ぶと検索の画面（/search）へ移る
 * search（ヘッダーの「さがす」）: 検索欄・カテゴリ・人気のタグ・価格などの条件と結果
 */
export function SearchView({ search, mode }: { search: SearchParams; mode: "home" | "search" }) {
  const navigate = useNavigate();
  const base = mode === "home" ? "/" : "/search";
  const { me } = useMe();
  // 自分の ID は、登録情報が届く前でも端末の控えを使う（待たずに一覧を頼める）
  const exclude = me.data?.id ?? getMyIdHint();
  // 条件を変えている間は前の結果を薄く出したまま待つ（画面が空白でちらつかない）
  const q = useInfiniteQuery({ ...itemsQuery(search, exclude), placeholderData: keepPreviousData });
  const categories = useQuery(categoriesQuery);
  // 条件を変えるときは検索の画面で出す（ホームで検索したら /search に移る）
  const set = (patch: Partial<SearchParams>) =>
    navigate({ to: "/search", search: clean({ ...(mode === "search" ? search : {}), ...patch }) });
  const tags = useQuery({ queryKey: ["tags", ""], queryFn: ({ signal }) => api.tags("", signal), enabled: mode === "search", staleTime: 60_000 });

  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const catName = categories.data?.find((c) => c.id === search.category)?.name;
  const heading = search.q ? t("「{q}」の検索結果", { q: search.q }) : search.tag ? t("タグ「{tag}」の商品", { tag: search.tag }) : catName ? t(catName) : isFiltered(search) ? t("絞り込み結果") : t("新着の商品");

  return (
    <>
      <SearchBox
        initial={search.q ?? ""}
        autoFocus={mode === "search" && !isFiltered(search)}
        onSearch={(q) => set({ q: q || undefined })}
        // AI は文を「条件」に直すだけ。結果は条件付きの URL に移って、いつもの一覧で出す（戻る・共有が効く）
        onAI={(p) => navigate({ to: "/search", search: clean(p) })}
      />

      {/* カテゴリはリンクにしておくと、触れた時点でその一覧を先読みできる（router の preload） */}
      <nav className="chips" aria-label={t("カテゴリ")}>
        <Link to="/search" search={clean({ ...(mode === "search" ? search : {}), category: undefined })} className="chip" aria-current={mode === "search" && !search.category ? "true" : undefined}>
          {t("すべて")}
        </Link>
        {categories.data?.map((c) => (
          <Link key={c.id} to="/search" search={clean({ ...(mode === "search" ? search : {}), category: c.id })} className="chip" aria-current={search.category === c.id ? "true" : undefined}>
            {t(c.name)}
          </Link>
        ))}
      </nav>

      {mode === "search" && <Filters search={search} onChange={set} />}
      {mode === "search" && !isFiltered(search) && (tags.data?.length ?? 0) > 0 && (
        <nav className="chips" aria-label={t("人気のタグ")}>
          {tags.data!.slice(0, 12).map((x) => (
            <Link key={x.label} to="/search" search={{ tag: x.label }} className="chip">
              #{x.label}
            </Link>
          ))}
        </nav>
      )}

      {mode === "home" && !isFiltered(search) && <Recommendations />}

      <h1>
        {heading}
        {search.tag && (
          <>
            {" "}
            <button type="button" className="linkish" onClick={() => set({ tag: undefined })}>
              {t("タグを外す")}
            </button>
          </>
        )}
      </h1>
      {q.isPending ? (
        <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />
      ) : q.isError ? (
        <p className="err">{t("商品を読み込めませんでした。時間をおいて再度お試しください。")}</p>
      ) : items.length === 0 ? (
        <p className="muted">
          {isFiltered(search) ? t("条件に合う商品はありませんでした。言葉を短くするか、条件を外してみてください。") : t("まだ出品がありません。")}
          {isFiltered(search) && (
            <>
              {" "}
              <Link to={base} search={{}}>
                {t("条件をすべて外す")}
              </Link>
            </>
          )}
        </p>
      ) : (
        <ul className={`grid${q.isPlaceholderData ? " stale" : ""}`} aria-busy={q.isPlaceholderData}>
          {items.map((it, i) => (
            <li key={it.id}>
              <ItemCard item={it} priority={i < 4} />
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && (
        <div className="center">
          <button className="btn btn-sub" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>
            {q.isFetchingNextPage ? t("読み込み中…") : t("もっと見る")}
          </button>
        </div>
      )}
    </>
  );
}

/** 空の条件を URL に残さない（?q=&min= のような URL にしない）。 */
function clean(p: SearchParams): SearchParams {
  const out: SearchParams = {};
  for (const [k, v] of Object.entries(p) as [keyof SearchParams, SearchParams[keyof SearchParams]][]) {
    if (v !== undefined && v !== "" && v !== false) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

function SearchBox({ initial, autoFocus, onSearch, onAI }: { initial: string; autoFocus?: boolean; onSearch: (q: string) => void; onAI: (p: SearchParams) => void }) {
  const [text, setText] = useState(initial);
  const [aiState, setAiState] = useState<"idle" | "running" | "fallback" | "error">("idle");
  useEffect(() => setText(initial), [initial]); // 戻る・進むで URL が変わったら入力欄も合わせる

  const askAI = async () => {
    const q = text.trim();
    if (!q || aiState === "running") return;
    setAiState("running");
    try {
      const intent = await api.aiSearch(q);
      setAiState(intent.fallback ? "fallback" : "idle");
      onAI(fromIntent(intent));
    } catch {
      setAiState("error");
    }
  };

  return (
    <form
      role="search"
      className="searchbox"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        setAiState("idle");
        onSearch(text.trim());
      }}
    >
      <input
        type="search"
        aria-label={t("商品を検索")}
        placeholder={t("商品名で検索、または「3000円以下のワイヤレスイヤホン」")}
        value={text}
        autoFocus={autoFocus}
        maxLength={100}
        enterKeyHint="search"
        onChange={(e) => setText(e.target.value)}
      />
      <button className="btn" type="submit">
        {t("検索")}
      </button>
      <button className="btn btn-sub" type="button" onClick={() => void askAI()} disabled={!text.trim() || aiState === "running"}>
        {aiState === "running" ? t("読み取り中…") : t("AI で探す")}
      </button>
      {aiState === "fallback" && <span className="muted" role="status">{t("AI を使えなかったので、文をそのまま検索しました。")}</span>}
      {aiState === "error" && <span className="err-inline" role="status">{t("AI で探せませんでした。「検索」をお試しください。")}</span>}
    </form>
  );
}

function Filters({ search, onChange }: { search: SearchParams; onChange: (p: Partial<SearchParams>) => void }) {
  const [min, setMin] = useState(search.min ? String(search.min) : "");
  const [max, setMax] = useState(search.max ? String(search.max) : "");
  useEffect(() => {
    setMin(search.min ? String(search.min) : "");
    setMax(search.max ? String(search.max) : "");
  }, [search.min, search.max]);
  const toNum = (s: string) => {
    const n = Number(s.normalize("NFKC").replace(/[,円¥\s]/g, ""));
    return Number.isInteger(n) && n > 0 ? n : undefined;
  };

  return (
    <div className="filters">
      <label className="check">
        <input type="checkbox" checked={!!search.onSale} onChange={(e) => onChange({ onSale: e.target.checked || undefined })} />
        {t("販売中のみ")}
      </label>
      <form
        className="price-range"
        onSubmit={(e) => {
          e.preventDefault();
          onChange({ min: toNum(min), max: toNum(max) });
        }}
      >
        <input inputMode="numeric" aria-label={t("最低価格")} placeholder={t("下限")} value={min} onChange={(e) => setMin(e.target.value)} />
        <span>{t("〜")}</span>
        <input inputMode="numeric" aria-label={t("最高価格")} placeholder={t("上限")} value={max} onChange={(e) => setMax(e.target.value)} />
        <span>{t("円")}</span>
        <button className="btn btn-sub" type="submit">
          {t("適用")}
        </button>
      </form>
    </div>
  );
}
