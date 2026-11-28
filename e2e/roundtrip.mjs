// 「一覧 → 詳細 → 戻る」を何百回も繰り返し、重くならないこと（メモリ・DOM・遷移時間が増えないこと）を確かめる。
// 実際の Chrome を使い、API はこのスクリプト内のモックサーバーが返す（バックエンド不要で CI で動く）。
//
//   npm run build:e2e && npm run test:roundtrip
//
// 環境変数: CHROME_PATH（既定 /usr/bin/google-chrome）, ROUNDS（既定 200）
import http from "node:http";
import { spawn } from "node:child_process";
import puppeteer from "puppeteer-core";

const API_PORT = 18080;
const WEB_PORT = 4173;
const ROUNDS = Number(process.env.ROUNDS ?? 200);
const LIMITS = { heapGrowth: 0.1, nodeGrowth: 0.1, listenerGrowth: 0.1, slowdown: 1.2 };

// ---- モック API ----
const ids = Array.from({ length: 30 }, (_, i) => `01JD${String(i).padStart(22, "0")}`);
const items = ids.map((id, i) => ({
  id, title: `テスト商品 ${i}`, price: 1000 + i * 100, status: "on_sale", thumbnail: "",
  likeCount: 0, createdAt: new Date(Date.now() - i * 60_000).toISOString(),
}));
const api = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", `http://127.0.0.1:${WEB_PORT}`);
  res.setHeader("Content-Type", "application/json");
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/v1/items") return res.end(JSON.stringify({ items }));
  if (url.pathname === "/api/v1/categories") return res.end(JSON.stringify({ categories: [] }));
  // 商品ページが一緒に読むもの（出品者・コメント）も本物と同じ形で返す。404 にすると、本物では通らないエラーの経路だけを測ることになる
  if (/^\/api\/v1\/users\/[0-9A-Z]{26}$/.test(url.pathname)) {
    return res.end(JSON.stringify({ id: ids[0], nickname: "出品者", createdAt: items[0].createdAt,
      ratings: { good: 3, normal: 1, bad: 0 }, sold: 4, onSale: 30 }));
  }
  if (/^\/api\/v1\/items\/[0-9A-Z]{26}\/comments$/.test(url.pathname)) return res.end('{"comments":[]}');
  // さがすのおすすめと、商品ページの価格の確認（独自モデル）も本物と同じ形で返す
  if (url.pathname === "/api/v1/recommendations") {
    return res.end(JSON.stringify({ basis: "popular", items: items.slice(0, 8) }));
  }
  if (url.pathname === "/api/v1/ml/estimate") {
    return res.end(JSON.stringify({ available: true, category: "Other", probability: 0.03, prior: 0.03, auc: 0.61,
      curve: [], priceCheck: { anomaly: false, direction: "", tier: 1, tiers: 2, typicalJPY: [2000, 5000] } }));
  }
  const m = url.pathname.match(/^\/api\/v1\/items\/([0-9A-Z]{26})$/);
  const it = m && items.find((x) => x.id === m[1]);
  if (it) {
    return res.end(JSON.stringify({ ...it, sellerId: ids[0], categoryId: ids[0], description: "説明".repeat(50),
      condition: "good", images: [], updatedAt: it.createdAt }));
  }
  res.statusCode = 404;
  res.end('{"error":"not found"}');
});
await new Promise((r) => api.listen(API_PORT, "127.0.0.1", r));

// ---- 本番ビルドを配信 ----
const web = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(WEB_PORT), "--strictPort"], {
  stdio: "ignore",
});
await waitFor(`http://127.0.0.1:${WEB_PORT}/`);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
let failed = false;
try {
  const page = await browser.newPage();
  const cdp = await page.createCDPSession();
  await cdp.send("Performance.enable");
  await page.goto(`http://127.0.0.1:${WEB_PORT}/`, { waitUntil: "networkidle0" });
  await (await page.waitForSelector(".card")).dispose();

  const cycle = async (i) => {
    const sel = `a.card[href="/items/${ids[i % ids.length]}"]`;
    await page.hover(sel); // ホバーで先読み（実際の操作と同じ）
    await new Promise((r) => setTimeout(r, 60));
    const t0 = await page.evaluate(() => performance.now());
    await page.click(sel);
    // 待機が返すハンドルは必ず解放する（解放しないと検査側が古い DOM を握り続け、誤ってリークに見える）
    await (await page.waitForFunction(() => document.querySelector("article.detail h1"))).dispose();
    const ms = (await page.evaluate(() => performance.now())) - t0;
    await page.goBack();
    await (await page.waitForSelector(".card")).dispose();
    return ms;
  };
  // JS ヒープは「アプリのデータ」だけを見る。V8 の JIT が作るコンパイル済みコード（type=code や "system / …"）は
  // よく通る処理が最適化されるにつれて正常に増えるので除外する（含めるとリークと誤判定する）。
  const appHeap = async () => {
    const chunks = [];
    const onChunk = (e) => chunks.push(e.chunk);
    cdp.on("HeapProfiler.addHeapSnapshotChunk", onChunk);
    await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    cdp.off("HeapProfiler.addHeapSnapshotChunk", onChunk);
    const snap = JSON.parse(chunks.join(""));
    const f = snap.snapshot.meta.node_fields;
    const types = snap.snapshot.meta.node_types[0];
    const [ti, ni, si, n] = [f.indexOf("type"), f.indexOf("name"), f.indexOf("self_size"), f.length];
    let total = 0;
    for (let i = 0; i < snap.nodes.length; i += n) {
      if (types[snap.nodes[i + ti]] === "code") continue;
      if (String(snap.strings[snap.nodes[i + ni]]).startsWith("system / ")) continue;
      total += snap.nodes[i + si];
    }
    return total;
  };
  const metrics = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    await new Promise((r) => setTimeout(r, 200));
    const { metrics } = await cdp.send("Performance.getMetrics");
    const get = (n) => metrics.find((m) => m.name === n)?.value ?? 0;
    // スナップショットは取るたびに数％ぶれる（回収しきれていない一時オブジェクトの分）。
    // ぶれは「多め」にしか出ないので、3回取って最小値を使う（測定のぶれで CI が落ちないように）
    const heaps = [];
    for (let k = 0; k < 3; k++) heaps.push(await appHeap());
    return { heap: Math.min(...heaps), nodes: get("Nodes"), listeners: get("JSEventListeners") };
  };

  // 温め: JIT・遅延読み込み・上限つきキャッシュを満たした「定常状態」から測る。
  // 全商品の一巡だけだと、その後の数十往復で V8 の最適化に伴う一度きりの増加（約240KB）が起き、
  // ヒープ全体が 1.7MB と小さいため +14% に見えてしまう（後半は横ばい＝リークではない）。
  // 上限は変えずに、温めを100往復にしてこの増加が終わってから測る。
  const WARMUP = Number(process.env.WARMUP ?? 100);
  for (let i = 0; i < WARMUP; i++) await cycle(i);
  const before = await metrics();
  const times = [];
  let mid;
  for (let i = 0; i < ROUNDS; i++) {
    times.push(await cycle(i));
    if (i === Math.floor(ROUNDS / 2) - 1) mid = await metrics();
  }
  const after = await metrics();

  const p95 = (a) => [...a].sort((x, y) => x - y)[Math.ceil(a.length * 0.95) - 1];
  const head = times.slice(0, 20);
  const tail = times.slice(-20);
  const growth = (k) => (after[k] - before[k]) / before[k];
  // リークなら回数に比例して増え続ける。後半（mid→after）でも増えていればリーク。
  const lateGrowth = (after.heap - mid.heap) / mid.heap;
  const result = {
    rounds: ROUNDS,
    transitionMs: { p50: median(times), p95: p95(times), first20p95: p95(head), last20p95: p95(tail) },
    heapMB: { before: +(before.heap / 1e6).toFixed(2), mid: +(mid.heap / 1e6).toFixed(2), after: +(after.heap / 1e6).toFixed(2),
      growth: +growth("heap").toFixed(3), lateGrowth: +lateGrowth.toFixed(3) },
    domNodes: { before: before.nodes, after: after.nodes, growth: +growth("nodes").toFixed(3) },
    listeners: { before: before.listeners, after: after.listeners, growth: +growth("listeners").toFixed(3) },
  };
  console.log(JSON.stringify(result, null, 2));

  const checks = [
    [growth("heap") <= LIMITS.heapGrowth, `JSヒープが ${pct(growth("heap"))} 増えた（上限 ${pct(LIMITS.heapGrowth)}）`],
    [lateGrowth <= LIMITS.heapGrowth / 2, `後半でもJSヒープが ${pct(lateGrowth)} 増え続けている（リークの疑い）`],
    [growth("nodes") <= LIMITS.nodeGrowth, `DOM ノードが ${pct(growth("nodes"))} 増えた`],
    [growth("listeners") <= LIMITS.listenerGrowth, `イベントリスナーが ${pct(growth("listeners"))} 増えた`],
    // 1回あたり数msと小さいので、ばらつき対策として 5ms の余裕を持たせる
    [p95(tail) <= p95(head) * LIMITS.slowdown + 5, `遷移が遅くなった: 最初 ${p95(head).toFixed(1)}ms → 最後 ${p95(tail).toFixed(1)}ms`],
  ];
  for (const [ok, msg] of checks) {
    if (!ok) {
      failed = true;
      console.error("NG:", msg);
    }
  }
  if (!failed) console.log(`OK: ${ROUNDS}往復しても重くなっていません`);
} finally {
  await browser.close();
  web.kill();
  api.close();
}
process.exit(failed ? 1 : 0);

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}
function pct(x) {
  return `${(x * 100).toFixed(1)}%`;
}
async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* まだ起動していない */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timeout: ${url}`);
}
