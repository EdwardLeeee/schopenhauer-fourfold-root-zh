// 從各課的名詞小卡產生兩個檔案，改過小卡之後要重跑：node build-terms.ts
//   terms.js          點正文裡的術語時，小視窗顯示的內容
//   名詞對照表.html    全部名詞的中、英、德對照
// 小卡的寫法：<div class="card" id="…"><b>中文、中文</b><span class="o"><span lang="en">英 · 英</span><span lang="de">德 · 德</span>
//   <small>英譯本用字不同時的說明</small></span><p>解釋</p></div>
// 標題沒有逐一寫出的詞，寫在 data-words。中文和英文的個數要一樣，否則會停下來報錯。
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const HERE = import.meta.dirname + "/";
interface Term { zh: string; en: string; de?: string; la?: string; note?: string; text: string; at: string; lesson: number }
interface Card { file: string; lesson: number; id: string; title: string; words: string[]; en: string; de: string; la: string; note: string; text: string }

const lessons = readdirSync(HERE)
  .filter((f) => /^第\d+[課章].*\.html$/.test(f))
  .map((file) => ({ file, lesson: Number(/\d+/.exec(file)![0]) }))
  .sort((a, b) => a.lesson - b.lesson);

const problems: string[] = [];
const plain = (s: string): string => s.replace(/<[^>]+>/g, "");
const inner = (html: string, open: string, close: string): string => {
  const from = html.indexOf(open);
  return from < 0 ? "" : html.slice(from + open.length, html.indexOf(close, from + open.length)).trim();
};

const cards: Card[] = [];
for (const { file, lesson } of lessons) {
  const html = readFileSync(HERE + file, "utf8");
  for (const m of html.matchAll(/<div class="card" id="([^"]+)"(?: data-words="([^"]+)")?>([\s\S]*?)<\/div>/g)) {
    const [, id, list, body] = m;
    const title = inner(body, "<b>", "</b>");
    cards.push({
      file, lesson, id, title,
      words: (list ?? title).split(/[、與]|（|）/).filter(Boolean),
      en: inner(body, '<span lang="en">', "</span>"),
      de: inner(body, '<span lang="de">', "</span>"),
      la: inner(body, '<span lang="la">', "</span>"),
      note: inner(body, "<small>", "</small>"),
      text: inner(body, "<p>", "</p>").replaceAll('href="#', `href="${file}#`),
    });
  }
  const count = html.split('<div class="card"').length - 1;
  const read = cards.filter((c) => c.lesson === lesson).length;
  if (count !== read) problems.push(`${file}：有 ${count} 張小卡，只讀到 ${read} 張`);
}

// 每個中文詞 → 各課的解釋（同一個詞可能在好幾課都有小卡）
const terms: Record<string, Term[]> = {};
for (const c of cards) {
  const en = c.en.split(" · ");
  const pick = (all: string, i: number): string | undefined => {
    const parts = all.split(" · ");
    return (parts.length === c.words.length ? parts[i] : i === 0 ? all : "") || undefined; // 個數對不上時，整串只算第一個詞的
  };
  // 英譯本的用字也一個詞一個，「英譯本用 conception · perception」拆給概念和直觀
  const PRE = "英譯本用 ";
  const theirs = c.note.startsWith(PRE) ? c.note.slice(PRE.length).split(" · ") : [];
  const noteFor = (i: number): string | undefined => {
    if (theirs.length !== c.words.length) return c.note || undefined;
    return theirs[i] === en[i] ? undefined : PRE + theirs[i]; // 用字和現在相同就不必說
  };
  // 「對應點（同名點）」這種標題是同一個詞的兩種叫法，共用一個英文
  if (en.length !== c.words.length && en.length !== 1) problems.push(`${c.file} ${c.id}「${c.title}」：中文 ${c.words.length} 個、英文 ${en.length} 個`);
  c.words.forEach((zh, i) => {
    (terms[zh] ??= []).push({
      zh, en: en.length === 1 ? en[0] : en[i], de: pick(c.de, i), la: pick(c.la, i), note: noteFor(i),
      text: c.text, at: `${c.file}#${c.id}`, lesson: c.lesson,
    });
  });
}

// 正文標了的詞都要有小卡
for (const { file } of lessons) {
  for (const m of readFileSync(HERE + file, "utf8").matchAll(/<span class="term"(?: data-k="([^"]+)")?>([^<]*)<\/span>/g)) {
    if (!terms[m[1] ?? m[2]]) problems.push(`${file}：正文標了「${m[2]}」，但沒有這張小卡`);
  }
}
if (problems.length) {
  console.error([...new Set(problems)].join("\n"));
  process.exit(1);
}

writeFileSync(HERE + "terms.js", `// 由 build-terms.ts 從各課的名詞小卡產生，不要直接改這個檔。\nwindow.fourfoldTerms = ${JSON.stringify(terms)};\n`);

const word = (lang: string, s: string): string => (s ? `<span lang="${lang}">${s}</span>` : "");
const rows = cards.map((c) => `      <tr>
        <th scope="row">${c.title}</th>
        <td>${word("en", c.en)}${c.note ? `<small>${c.note}</small>` : ""}</td>
        <td>${word("de", c.de)}${word("la", c.la)}</td>
        <td>${c.text}</td>
        <td><a href="${c.file}#${c.id}">第 ${c.lesson} 課</a></td>
      </tr>`);
writeFileSync(HERE + "名詞對照表.html", `<!doctype html>
<!-- 由 build-terms.ts 從各課的名詞小卡產生，不要直接改這個檔。 -->
<html lang="zh-Hant" data-page="terms">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>四重根導讀 · 名詞對照表</title>
<link rel="stylesheet" href="style.css">
<script src="reader.js"></script>
</head>
<body>
<div class="wrap">

<header class="top">
  <div class="eyebrow">叔本華《論充足理由律的四重根》逐節導讀</div>
  <h1>名詞對照表</h1>
  <p class="sub">${cards.length} 張名詞小卡 · 依各課出現的順序 · 中文、英文、德文或拉丁文</p>
  <div class="lessonnav"><a class="up" href="目錄.html">全書目錄</a></div>
</header>

<section>
  <details class="about"><summary>看英譯本時要注意</summary>
    <ul>
      <li>英文欄用現在通行的譯法。Hillebrand 的英譯本（1907 年）有些字不一樣，寫在英文下面。</li>
      <li>英譯本裡，大寫的 <span lang="en">Reason</span> 是「理性」（<span lang="de">Vernunft</span>），小寫的 <span lang="en">reason</span> 是「根據」或「理由」（<span lang="de">Grund</span>）。</li>
      <li>德文照叔本華當時的拼法，和現代德文有些不同，例如 <span lang="de">Urtheil</span> 現在寫成 <span lang="de">Urteil</span>。</li>
    </ul>
  </details>
  <input class="find" type="search" placeholder="找名詞：中文、英文、德文都可以" aria-label="找名詞">
  <table class="stack glossary">
    <thead><tr><th>中文</th><th>英文</th><th>德文、拉丁文</th><th>解釋</th><th>出處</th></tr></thead>
    <tbody>
${rows.join("\n")}
    </tbody>
  </table>
  <p class="none" hidden>沒有符合的名詞。</p>
</section>

</div>
</body>
</html>
`);
console.log(`${cards.length} 張小卡，${Object.keys(terms).length} 個詞`);
