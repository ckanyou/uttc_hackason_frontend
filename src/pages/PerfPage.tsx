import { useEffect, useState } from "react";
import { createLazyRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { perfSummary, type PerfStat } from "../lib/api";
import { flush, localSamples, percentile, type MetricName } from "../lib/perf";
import { t } from "../lib/i18n";

export const Route = createLazyRoute("/perf")({ component: PerfPage });

// 目標は、初回表示が Google の Core Web Vitals の「良好」の基準、それ以外は自分たちで決めた値
const METRICS: { name: MetricName; label: string; target: number; note: string }[] = [
  { name: "nav", label: "画面遷移（クリック → 描画）", target: 100, note: "先読み・一覧の情報の流用・ページごとの分割" },
  { name: "ttfb", label: "初回: 最初のバイト（TTFB）", target: 800, note: "Vercel の配信網から HTML を返す" },
  { name: "fcp", label: "初回: 最初の描画（FCP）", target: 1800, note: "必要な CSS を HTML に埋め込み、追加の読み込みなしで描く" },
  { name: "lcp", label: "初回: 主な内容の描画（LCP）", target: 2500, note: "最初の4枚の画像だけ優先して読む" },
  { name: "api", label: "API のサーバー処理時間", target: 50, note: "索引の効く SQL・トップの10秒キャッシュ・ETag で 304" },
  { name: "ai_desc", label: "AI 説明文: 最初の文字まで", target: 1500, note: "Flash-Lite・思考は最小・できた文字から流す" },
  { name: "ai_qa", label: "AI 回答: 最初の文字まで", target: 1500, note: "同上" },
  { name: "ai_qa_hit", label: "AI 回答: 以前と同じ質問", target: 100, note: "同じ商品への同じ質問は覚えておいて即答" },
  { name: "dm_deliver", label: "DM: 送信の往復", target: 300, note: "押した瞬間に吹き出しを出し、裏で送る" },
];

const fmt = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} 秒` : `${Math.round(ms)} ms`);

function PerfPage() {
  // 開いた時点までのこの端末の計測を送ってから集計を取る（自分の操作が反映されやすいように）
  useEffect(() => flush(), []);
  const all = useQuery({ queryKey: ["perf"], queryFn: ({ signal }) => perfSummary(signal), staleTime: 60_000 });
  const [, tick] = useState(0); // 「この端末の値を更新」用
  const mine = localSamples();
  const byName = new Map<string, PerfStat>((all.data?.stats ?? []).map((s) => [s.name, s]));

  return (
    <div className="perf">
      <h1>{t("速さの計測")}</h1>
      <p>
        このアプリの強みは<strong>{t("速さ")}</strong>です。下の表は、実際に使った人のブラウザで測った値です（左はいま使っている端末、右は全員の直近
        {all.data?.windowDays ?? 7}日）。
      </p>
      <Transfer />

      <table className="perf-table">
        <thead>
          <tr>
            <th>{t("指標")}</th>
            <th>{t("この端末（中央値）")}</th>
            <th>{t("全員（中央値 / p95）")}</th>
            <th>{t("目標")}</th>
          </tr>
        </thead>
        <tbody>
          {METRICS.map((m) => {
            const vs = mine.filter((s) => s.name === m.name).map((s) => s.ms);
            const me = vs.length ? percentile(vs, 50) : undefined;
            const st = byName.get(m.name);
            const v = me ?? (st?.count ? st.p50 : undefined);
            return (
              <tr key={m.name}>
                <th scope="row">
                  {t(m.label)}
                  <span className="perf-note">{t(m.note)}</span>
                  {v !== undefined && <Bar value={v} target={m.target} />}
                </th>
                <td>{me !== undefined ? `${fmt(me)}（${vs.length}回）` : "—"}</td>
                <td>{st && st.count > 0 ? `${fmt(st.p50)} / ${fmt(st.p95)}（${st.count}回）` : all.isPending ? "…" : "—"}</td>
                <td>{fmt(m.target)} 未満</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        <button className="btn btn-sub" onClick={() => tick((n) => n + 1)}>
          {t("この端末の値を更新")}
        </button>{" "}
        <span className="muted">{t("ほかの画面を何度か行き来してから押すと、画面遷移の回数が増えます。")}</span>
      </p>
      <p className="muted perf-method">
        {t("測り方: 画面遷移はリンクを押してから次の画面の描画が終わるまで。初回表示の3つはブラウザの Performance API。API は応答の")}
        {t("Server-Timing。全員の値は名前・ミリ秒・画面の種類だけを送って集計しており、URL・商品・利用者は送っていません。")}
      </p>
    </div>
  );
}

/** 目標を真ん中に置いた棒。目標以内なら緑、超えたら赤。 */
function Bar({ value, target }: { value: number; target: number }) {
  const ratio = Math.min(1, value / (target * 2));
  const ok = value <= target;
  return (
    <span className="perf-bar" role="img" aria-label={`目標の${Math.round((value / target) * 100)}%`}>
      <span className={ok ? "ok" : "ng"} style={{ width: `${Math.max(2, ratio * 100)}%` }} />
      <span className="perf-target" />
    </span>
  );
}

/** このページを開いたときに実際に転送した量（ブラウザの記録から）。 */
function Transfer() {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  const js = res.filter((r) => r.initiatorType === "script" || r.name.endsWith(".js"));
  const kb = (b: number) => `${(b / 1024).toFixed(1)} KB`;
  const html = nav?.transferSize ?? 0;
  const jsBytes = js.reduce((s, r) => s + (r.transferSize || 0), 0);
  if (!html && !jsBytes) return null;
  return (
    <p className="perf-transfer">
      このページを開くのに転送した量: <strong>HTML {kb(html)}</strong>・JS {kb(jsBytes)}（{js.length}ファイル）
      <span className="muted">{t("（2回目以降はキャッシュから読むので、ほぼ 0）")}</span>
    </p>
  );
}
