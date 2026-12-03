import { useEffect, useId, useRef, useState } from "react";
import { api, ApiError, TAG_LIMITS, type TagCount } from "../lib/api";
import { t } from "../lib/i18n";

/** 見た目の違い（全角/半角・大小・カタカナ/ひらがな・記号）をそろえる。重なりの判定だけに使う（最終的な判定はサーバー） */
export function tagKey(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s#・\-_/.,、。'"!?！？()（）[\]「」]/g, "")
    .replace(/[ー〜~]+$/, "");
}

/** 入力を1つのタグに整える。使えなければ null */
export function cleanTag(s: string): string | null {
  const v = s.normalize("NFKC").trim().replace(/^#+/, "").replace(/\s+/g, " ").trim();
  if (!v || [...v].length > TAG_LIMITS.runes || /[<>]/.test(v) || !tagKey(v)) return null;
  return v;
}

/** 重なり（表記ゆれ込み）を除いて足す。上限を超える分は捨てる */
export function addTags(cur: string[], add: string[]): string[] {
  const seen = new Set(cur.map(tagKey));
  const out = [...cur];
  for (const a of add) {
    const v = cleanTag(a);
    if (!v || seen.has(tagKey(v)) || out.length >= TAG_LIMITS.max) continue;
    seen.add(tagKey(v));
    out.push(v);
  }
  return out;
}

interface Props {
  tags: string[];
  onChange: (tags: string[]) => void;
  /** AI に渡す商品の情報 */
  context: { title: string; description: string; categoryId: string; images: string[] };
  /** 増えたら（AI の下書きが終わったら）、タグが空のときだけ AI のタグを自動で付ける */
  autoKey?: number;
}

/** タグの入力欄。入力補完（ほかの出品者が使っているタグ）と、AI の提案つき */
export function TagEditor({ tags, onChange, context, autoKey = 0 }: Props) {
  const listId = useId();
  const [text, setText] = useState("");
  const [options, setOptions] = useState<TagCount[]>([]);
  const [sugs, setSugs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const latest = useRef({ tags, context, onChange });
  latest.current = { tags, context, onChange };

  // 入力補完: 打つのが止まって 250ms 後に、そのタグで始まる（表記ゆれ込み）よく使われるタグを引く
  useEffect(() => {
    const q = text.trim();
    const ctl = new AbortController();
    const h = setTimeout(() => {
      api.tags(q, ctl.signal).then(setOptions, () => {});
    }, q ? 250 : 0);
    return () => {
      clearTimeout(h);
      ctl.abort();
    };
  }, [text]);

  const suggest = async (auto: boolean) => {
    const { context: c, tags: cur } = latest.current;
    if (!c.title.trim() && c.images.length === 0) {
      setNote(t("商品名か写真を入れると、AI がタグを提案できます。"));
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const got = await api.aiTags({ ...c, tags: cur });
      if (auto) {
        const next = addTags(latest.current.tags, got.slice(0, 5));
        latest.current.onChange(next);
        setSugs(got.slice(5));
        if (next.length > cur.length) setNote(t("AI がタグを付けました。合わないものは × で外してください。"));
      } else {
        setSugs(got);
        if (got.length === 0) setNote(t("新しく提案できるタグはありませんでした。"));
      }
    } catch (e) {
      if (!auto) setNote(e instanceof ApiError && e.status === 429 ? t("操作が多すぎます。少し待ってから試してください。") : t("AI の提案を取得できませんでした。"));
    } finally {
      setBusy(false);
    }
  };

  // AI の下書きが終わったら、まだタグが無ければ自動で付ける
  useEffect(() => {
    if (autoKey > 0 && latest.current.tags.length === 0) void suggest(true);
  }, [autoKey]);

  const commit = (raw: string) => {
    const parts = raw.split(/[,、，\n]/);
    const next = addTags(tags, parts);
    if (parts.some((p) => p.trim() && !cleanTag(p))) setNote(t("タグは20文字までで、記号だけ・山かっこは使えません。"));
    else if (next.length === tags.length && parts.some((p) => p.trim())) setNote(tags.length >= TAG_LIMITS.max ? t("タグは10個までです。") : t("同じタグがすでにあります。"));
    else setNote(null);
    onChange(next);
    setText("");
  };

  const shown = sugs.filter((s) => !tags.some((x) => tagKey(x) === tagKey(s)));
  return (
    <div className="tag-editor">
      <label htmlFor={listId + "-in"}>
        {t("タグ")} <span className="muted">{t("（任意・10個まで。検索で見つかりやすくなります。表記ゆれ（全角/半角・カタカナ/ひらがな・英語/カタカナ）は自動でまとめます）")}</span>
      </label>
      {tags.length > 0 && (
        <ul className="chips" aria-label={t("付けたタグ")} style={{ listStyle: "none", padding: 0 }}>
          {tags.map((x) => (
            <li key={x} className="chip">
              #{x}{" "}
              <button type="button" className="linkish" aria-label={t("タグ「{tag}」を外す", { tag: x })} onClick={() => onChange(tags.filter((y) => y !== x))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input
          id={listId + "-in"}
          list={listId}
          value={text}
          enterKeyHint="done"
          placeholder={t("例: 線形代数、iPhone")}
          disabled={tags.length >= TAG_LIMITS.max}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,、，]/.test(v)) commit(v);
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault(); // フォームを送らない
              commit(text);
            }
          }}
          onBlur={() => text.trim() && commit(text)}
          style={{ flex: "1 1 200px" }}
        />
        <button type="button" className="btn btn-sub" onClick={() => void suggest(false)} disabled={busy || tags.length >= TAG_LIMITS.max}>
          {busy ? t("考えています…") : t("AI でタグを提案")}
        </button>
      </div>
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o.label} value={o.label}>
            {t("{n}件", { n: o.count })}
          </option>
        ))}
      </datalist>
      {shown.length > 0 && (
        <p>
          <span className="muted">{t("AI の提案")}: </span>
          {shown.map((s) => (
            <button key={s} type="button" className="chip" onClick={() => onChange(addTags(tags, [s]))}>
              + #{s}
            </button>
          ))}{" "}
          <button type="button" className="linkish" onClick={() => onChange(addTags(tags, shown))}>
            {t("すべて追加")}
          </button>
        </p>
      )}
      {note && <p role="status" className="muted">{note}</p>}
    </div>
  );
}
