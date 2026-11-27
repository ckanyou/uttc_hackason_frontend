// 速さの計測。この端末の値を画面に出し（/perf）、集計用にサーバーへも送る。
//
// - 送るのは「名前・ミリ秒・ルートの形（/items/$id）」だけ。実際の URL・商品 ID・ユーザーは送らない
// - まとめて、画面を閉じる・隠れる瞬間に navigator.sendBeacon で送る（操作の邪魔をしない）
// - 記録はどれも上限つき（行き来しても増え続けない）

export type MetricName = "nav" | "ttfb" | "fcp" | "lcp" | "api" | "ai_desc" | "ai_qa" | "ai_qa_hit" | "dm_deliver";

export interface Sample {
  name: MetricName;
  ms: number;
  path: string;
  at: number;
}

const MAX_LOCAL = 200; // この端末の表示用
const MAX_QUEUE = 50; // 送信待ち（サーバーの1回の上限と同じ）
const MAX_API_SAMPLES = 30; // API の処理時間は1回の訪問で30件まで送る

const local: Sample[] = [];
let queue: Omit<Sample, "at">[] = [];
let apiSent = 0;

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "http://localhost:8080";

export function record(name: MetricName, ms: number, path = "") {
  if (!Number.isFinite(ms) || ms < 0) return;
  const s = { name, ms: Math.round(ms), path };
  local.push({ ...s, at: Date.now() });
  if (local.length > MAX_LOCAL) local.splice(0, local.length - MAX_LOCAL);
  if (queue.length < MAX_QUEUE) queue.push(s);
  if (queue.length >= MAX_QUEUE) flush();
  if (import.meta.env.DEV) console.debug(`[perf] ${name} ${path} ${s.ms}ms`);
}

/** 画面遷移（クリック → 描画完了）。path はルートの形。 */
export function recordNavigation(path: string, ms: number) {
  record("nav", ms, path);
}

export function localSamples(): readonly Sample[] {
  return local;
}

/** 互換: 画面遷移だけ。 */
export function navigationSamples(): readonly Sample[] {
  return local.filter((s) => s.name === "nav");
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)]!;
}

/** 送信待ちをまとめて送る。sendBeacon は画面を閉じても送り切れる。 */
export function flush() {
  if (queue.length === 0) return;
  const body = JSON.stringify({ events: queue });
  queue = [];
  try {
    // text/plain にすると CORS の事前確認なしで送れる（application/json だと sendBeacon は送れない）
    const blob = new Blob([body], { type: "text/plain" });
    if (!navigator.sendBeacon?.(`${BASE}/api/v1/perf`, blob)) {
      void fetch(`${BASE}/api/v1/perf`, { method: "POST", body, headers: { "Content-Type": "text/plain" }, keepalive: true, credentials: "omit" });
    }
  } catch {
    /* 計測の送信に失敗しても、アプリの動きには影響させない */
  }
}

/** 起動時に1回。初回表示の指標・API の処理時間を集め、画面が隠れたら送る。 */
export function initPerf(routeOf: () => string) {
  if (typeof PerformanceObserver === "undefined") return;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (nav) record("ttfb", nav.responseStart, routeOf());

  observe("paint", (e) => {
    if (e.name === "first-contentful-paint") record("fcp", e.startTime, routeOf());
  });
  // LCP は操作やページが隠れるまで更新されうるので、最後の値を隠れたときに1回だけ記録する
  let lcp = 0;
  observe("largest-contentful-paint", (e) => (lcp = e.startTime));
  let lcpDone = false;
  const finishLcp = () => {
    if (!lcpDone && lcp > 0) record("lcp", lcp, routeOf());
    lcpDone = true;
  };
  addEventListener("pointerdown", finishLcp, { once: true, capture: true });
  addEventListener("keydown", finishLcp, { once: true, capture: true });

  // API の処理時間: サーバーが返す Server-Timing（app;dur=…）を読む
  const apiOrigin = new URL(BASE).origin;
  observe("resource", (e) => {
    const r = e as PerformanceResourceTiming;
    if (apiSent >= MAX_API_SAMPLES || !r.name.startsWith(apiOrigin) || r.name.includes("/api/v1/perf")) return;
    const app = r.serverTiming?.find((t) => t.name === "app");
    if (app) {
      apiSent++;
      record("api", app.duration, apiRoute(new URL(r.name).pathname));
    }
  });

  addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      finishLcp();
      flush();
    }
  });
  addEventListener("pagehide", () => {
    finishLcp();
    flush();
  });
}

function observe(type: string, cb: (e: PerformanceEntry) => void) {
  try {
    new PerformanceObserver((list) => list.getEntries().forEach(cb)).observe({ type, buffered: true });
  } catch {
    /* その種類に対応していないブラウザ */
  }
}

/** API の URL を形にする（ID を $id に置き換え、ID そのものは送らない）。 */
export function apiRoute(pathname: string): string {
  return pathname.replace(/[0-9A-HJKMNP-TV-Z]{26}/g, "$id").slice(0, 64).toLowerCase();
}
