// 初回表示で読む量の予算チェック（阿部寛基準）。
// Vite の manifest から「入口の JS と、それが静的に import する JS」だけを数える。
// 動的 import（ページ・Firebase・画像アップロード）は、必要になった人だけが読むので含めない。
// size-limit のファイル名パターン方式だと、遅延読み込みの塊の名前次第で数え漏れ・数えすぎが起きるため自作した。
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const BUDGET_JS = Number(process.env.BUDGET_JS_KB ?? 112) * 1024; // 当面 112KB（目標 100KB）。11/29 に日英切り替えと独自モデルの API で 110→112 に
const BUDGET_HTML = 4 * 1024;

const manifest = JSON.parse(readFileSync("dist/.vite/manifest.json", "utf8"));
const gz = (file) => gzipSync(readFileSync(`dist/${file}`), { level: 9 }).length;

const seen = new Set();
function walk(key) {
  if (seen.has(key)) return;
  seen.add(key);
  for (const k of manifest[key].imports ?? []) walk(k);
}
const entry = Object.keys(manifest).find((k) => manifest[k].isEntry);
walk(entry);

let js = 0;
for (const k of seen) {
  const size = gz(manifest[k].file);
  js += size;
  console.log(`  ${(size / 1024).toFixed(1).padStart(6)} KB  ${manifest[k].file}`);
}
const lazy = Object.keys(manifest).filter((k) => !seen.has(k) && manifest[k].file.endsWith(".js"));
const lazyTotal = lazy.reduce((s, k) => s + gz(manifest[k].file), 0);
const html = gz("index.html");

console.log(`初回の JS（gzip）: ${(js / 1024).toFixed(1)} KB / 予算 ${BUDGET_JS / 1024} KB`);
console.log(`初回の HTML（gzip, インラインCSS込み）: ${(html / 1024).toFixed(1)} KB / 予算 ${BUDGET_HTML / 1024} KB`);
console.log(`遅延読み込み（必要な人だけ）: ${lazy.length} ファイル, 計 ${(lazyTotal / 1024).toFixed(1)} KB`);

let ok = true;
if (js > BUDGET_JS) { console.error("✗ 初回の JS が予算を超えました"); ok = false; }
if (html > BUDGET_HTML) { console.error("✗ HTML が予算を超えました"); ok = false; }
process.exit(ok ? 0 : 1);
