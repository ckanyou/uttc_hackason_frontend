// 阿部寛のホームページと、このアプリの本番を同じ条件で測り比べる（手元の PC で実行する）。
//
//   npm ci
//   node e2e/compare.mjs
//
// Chrome の場所は OS から自動で探す（見つからなければ CHROME_PATH で指定。Windows では Edge でも可）。
// 結果は画面に出し、e2e/compare-result.json にも保存する。
//
// 測るもの（それぞれ5回の中央値）:
//   - 初回訪問（キャッシュなし）: TTFB・FCP・LCP・読み込み完了・転送量
//   - 2回目の訪問（キャッシュあり）: 同上
//   - 画面遷移: 阿部寛のページはリンクごとにページ全体を読み込み直すので「別ページの読み込み完了」、
//     このアプリは画面の一部だけを描き替えるので「リンクを押してから描画が終わるまで」
import { existsSync, writeFileSync } from "node:fs";
import os from "node:os";
import puppeteer from "puppeteer-core";

const candidates = {
  win32: [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ],
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"],
  linux: ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"],
}[process.platform] ?? [];
const CHROME = process.env.CHROME_PATH ?? candidates.find((p) => existsSync(p));
if (!CHROME) {
  console.error("Chrome が見つかりません。CHROME_PATH に chrome.exe の場所を指定してください。");
  process.exit(1);
}
const APP = process.env.APP_URL ?? "https://uttc-hackason-frontend.vercel.app";
const ABE = "https://abehiroshi.la.coocan.jp/";
// 画面遷移の比較に使う別ページ。指定がなければ、トップページ（フレームの中も含む）にあるリンクから自動で選ぶ
const ABE_SUB_ENV = process.env.ABE_SUB;
const RUNS = Number(process.env.RUNS ?? 5);

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

async function load(browser, url, { cache }) {
  const ctx = await browser.createBrowserContext(); // 毎回まっさらな状態から
  const page = await ctx.newPage();
  if (cache) await page.goto(url, { waitUntil: "networkidle0" }); // 1回目でキャッシュを作る
  let bytes = 0;
  const cdp = await page.createCDPSession();
  await cdp.send("Network.enable");
  cdp.on("Network.loadingFinished", (e) => (bytes += e.encodedDataLength));
  await page.evaluateOnNewDocument(() => {
    window.__lcp = 0;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__lcp = e.startTime))).observe({
      type: "largest-contentful-paint",
      buffered: true,
    });
  });
  await page.goto(url, { waitUntil: "networkidle0" });
  const m = await page.evaluate(() => {
    const n = performance.getEntriesByType("navigation")[0];
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
    return { ttfb: n.responseStart, fcp, lcp: window.__lcp, load: n.loadEventEnd };
  });
  await ctx.close();
  return { ...m, kb: bytes / 1024 };
}

async function appNavigation(browser) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.goto(APP, { waitUntil: "networkidle0" });
  const times = [];
  for (let i = 0; i < RUNS * 2; i++) {
    const cards = await page.$$("a.card");
    if (cards.length === 0) break;
    const card = cards[i % cards.length];
    await card.hover(); // 人が押す前にカーソルを乗せるのと同じ（先読みが始まる）
    await new Promise((r) => setTimeout(r, 150));
    const t0 = Date.now();
    await card.click();
    await page.waitForSelector("article h1");
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
    times.push(Date.now() - t0);
    await page.goBack();
    await page.waitForSelector("a.card");
    for (const c of cards) await c.dispose();
  }
  await ctx.close();
  return times;
}

/** 阿部寛のトップから、同じサイト内の別ページ（.htm/.html）へのリンクを1つ選ぶ。 */
async function findAbeSub(browser) {
  if (ABE_SUB_ENV) return ABE_SUB_ENV;
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.goto(ABE, { waitUntil: "networkidle0" });
  const urls = new Set();
  for (const f of page.frames()) {
    for (const u of await f.$$eval("a[href]", (as) => as.map((a) => a.href))) urls.add(u);
  }
  await ctx.close();
  const pick = [...urls].find((u) => u.startsWith(ABE) && /\.html?$/.test(u) && !/index\.html?$/.test(u));
  if (!pick) throw new Error("阿部寛のページで比較に使うリンクが見つかりません。ABE_SUB で指定してください");
  return pick;
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
try {
  const ABE_SUB = await findAbeSub(browser);
  const rows = [];
  for (const [name, url] of [["阿部寛", ABE], ["このアプリ", APP]]) {
    for (const cache of [false, true]) {
      const rs = [];
      for (let i = 0; i < RUNS; i++) rs.push(await load(browser, url, { cache }));
      const pick = (k) => median(rs.map((r) => r[k]));
      rows.push({
        サイト: name,
        訪問: cache ? "2回目" : "初回",
        "TTFB(ms)": Math.round(pick("ttfb")),
        "FCP(ms)": Math.round(pick("fcp")),
        "LCP(ms)": Math.round(pick("lcp")),
        "読込完了(ms)": Math.round(pick("load")),
        "転送量(KB)": +pick("kb").toFixed(1),
      });
    }
  }
  console.table(rows);

  const abeNav = [];
  for (let i = 0; i < RUNS; i++) abeNav.push((await load(browser, ABE_SUB, { cache: true })).load);
  const appNav = await appNavigation(browser);
  const nav = [
    { 画面遷移: "阿部寛（別ページの読み込み完了・キャッシュあり）", "中央値(ms)": Math.round(median(abeNav)), 対象: ABE_SUB },
    { 画面遷移: "このアプリ（一覧 → 詳細の描画完了）", "中央値(ms)": Math.round(median(appNav)), 対象: APP },
  ];
  console.table(nav);
  const meta = {
    測った日時: new Date().toISOString(), 回数: RUNS, OS: `${os.platform()} ${os.release()}`, CPU: os.cpus()[0]?.model,
    ブラウザ: await browser.version(), 注意: "回線と PC によって値は変わります",
  };
  console.log(meta);
  writeFileSync(new URL("./compare-result.json", import.meta.url), JSON.stringify({ meta, pages: rows, navigation: nav }, null, 2));
  console.log("e2e/compare-result.json に保存しました");
} finally {
  await browser.close();
}
