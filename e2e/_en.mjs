import puppeteer from "puppeteer-core";
const [item, conv] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844 });
await p.evaluateOnNewDocument(() => { localStorage.setItem("lang", "en"); sessionStorage.setItem("devUid", "bob"); });
const titles = new Set(); // 利用者が入れた内容（商品名・ニックネーム・メッセージ）は日本語でよい
const leftovers = {};
for (const [name, url] of [["home", "/"], ["item", "/items/" + item], ["sell", "/sell"], ["purchase", "/items/" + item + "/purchase"], ["chat", "/messages/" + conv], ["mypage", "/login"], ["notifications", "/notifications"]]) {
  await p.goto("http://127.0.0.1:4173" + url, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 400));
  await p.screenshot({ path: `/tmp/en-${name}.png`, fullPage: true });
  leftovers[name] = await p.evaluate(() => {
    const out = [];
    const skip = (el) => el.closest(".card-title, .card h3, .detail h1, .conv-item, .bubble-body, .detail-desc, .desc, [data-user]");
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const s = w.currentNode.textContent.trim();
      if (/[぀-ヿ一-鿿]/.test(s) && !skip(w.currentNode.parentElement)) out.push(s.slice(0, 60));
    }
    for (const el of document.querySelectorAll("[aria-label],[placeholder],[alt],[title]"))
      for (const a of ["aria-label", "placeholder", "alt", "title"]) { const v = el.getAttribute(a); if (v && /[぀-ヿ一-鿿]/.test(v)) out.push(`@${a}=${v.slice(0, 50)}`); }
    return [...new Set(out)];
  });
}
console.log(JSON.stringify(leftovers, null, 1));
await b.close();
