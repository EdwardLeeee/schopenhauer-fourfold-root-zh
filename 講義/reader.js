"use strict";
// 講義的閱讀控制：各節收合、顯示設定（記在 localStorage，各課共用）、課末的上一課／下一課連結。
// 原始碼是這個檔；reader.js 由它編譯，不要直接改 reader.js：
//   npx -p typescript tsc --strict --target es2020 --lib es2020,dom reader.ts
// 每一課在 <head> 裡、style.css 之後載入 reader.js（不加 defer），
// 讓顯示設定在畫面出現之前就生效。
// 存的是「關掉的項目」：設定面板裡沒勾的那些。
const PREFS_KEY = "fourfold-reader-hidden";
// 關掉 = 開頁時各節展開。
const FOLD_KEY = "fold";
// 每一項都可以關掉；勾選 = 顯示。關掉時 <html> 加上 hide-<key>，樣式在 style.css。
const OPTIONS = [
    ["notes", "白話註解（右欄）"],
    ["n", "正文裡的註解編號"],
    ["mark", "螢光標記"],
    ["bold", "粗體強調"],
    ["tags", "小標籤（一句話、生活例子、第三版新增）"],
    ["eg", "生活例子"],
    ["en", "英譯對照"],
];
function loadOff() {
    try {
        const raw = localStorage.getItem(PREFS_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(list) ? list.filter((x) => typeof x === "string") : []);
    }
    catch {
        return new Set();
    }
}
function saveOff(off) {
    try {
        localStorage.setItem(PREFS_KEY, JSON.stringify([...off]));
    }
    catch {
        // 瀏覽器不讓存就算了，這一頁照樣生效。
    }
}
function applyHidden(off) {
    const root = document.documentElement;
    for (const [key] of OPTIONS)
        root.classList.toggle("hide-" + key, off.has(key));
}
// ---- 收合 ----
function setOpen(sec, open) {
    const body = sec.querySelector(":scope > .fold-body");
    const btn = sec.querySelector(":scope > h2 > .fold-btn");
    if (!body || !btn)
        return;
    sec.classList.toggle("open", open);
    if (open)
        body.removeAttribute("hidden");
    else
        body.setAttribute("hidden", "until-found"); // 瀏覽器的頁內搜尋仍找得到，找到就展開
    btn.setAttribute("aria-expanded", String(open));
}
// 有 h2 的 section 都可收合：收合時只留標題和緊接在後的「一句話」。
function buildFolds(startClosed) {
    let n = 0;
    for (const sec of document.querySelectorAll("section")) {
        const h2 = sec.firstElementChild;
        if (!(h2 instanceof HTMLHeadingElement) || h2.tagName !== "H2")
            continue;
        const gist = h2.nextElementSibling;
        const keepUntil = gist && gist.classList.contains("gist") ? gist : h2;
        const body = document.createElement("div");
        body.className = "fold-body";
        body.id = "fold-" + ++n;
        while (keepUntil.nextSibling)
            body.appendChild(keepUntil.nextSibling);
        sec.appendChild(body);
        body.addEventListener("beforematch", () => setOpen(sec, true));
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fold-btn";
        btn.setAttribute("aria-controls", body.id);
        while (h2.firstChild)
            btn.appendChild(h2.firstChild);
        h2.appendChild(btn);
        btn.addEventListener("click", () => setOpen(sec, !sec.classList.contains("open")));
        sec.classList.add("fold");
        setOpen(sec, !startClosed);
    }
    document.documentElement.classList.remove("fold-pending");
}
// 全部展開或收合，並讓讀者正在讀的那一節留在原位，畫面不跳走。
function setAllOpen(open) {
    const navBottom = document.querySelector("nav.toc")?.getBoundingClientRect().bottom ?? 0;
    const secs = [...document.querySelectorAll("section.fold")];
    const current = secs.filter((s) => s.getBoundingClientRect().top <= navBottom + 1).pop();
    const h2 = current?.querySelector(":scope > h2");
    const before = h2?.getBoundingClientRect().top;
    for (const sec of secs)
        setOpen(sec, open);
    if (h2 && before !== undefined) {
        // 收合時，標題若已捲出畫面，就把標題放回頂端。
        const want = open ? before : Math.max(before, navBottom);
        window.scrollBy({ top: h2.getBoundingClientRect().top - want, behavior: "instant" });
    }
}
// 連到收合區裡的錨點（目錄、本章地圖、註解編號、別課的連結）時，先展開那一節。
function reveal(id, scroll) {
    const target = document.getElementById(id);
    if (!target)
        return;
    const sec = target.closest("section.fold");
    if (sec && !sec.classList.contains("open"))
        setOpen(sec, true);
    if (scroll)
        target.scrollIntoView({ behavior: "instant" }); // 頁面設了 smooth，載入時的平滑捲動會被打斷
}
function idFromHash(hash) {
    try {
        return decodeURIComponent(hash.slice(1));
    }
    catch {
        return hash.slice(1);
    }
}
function wireAnchors() {
    document.addEventListener("click", (e) => {
        const a = e.target?.closest('a[href^="#"]');
        if (a)
            reveal(idFromHash(a.hash), false); // 展開後交給瀏覽器照常捲動
    }, true);
    window.addEventListener("hashchange", () => reveal(idFromHash(location.hash), true));
    if (location.hash)
        reveal(idFromHash(location.hash), true);
}
// ---- 顯示設定 ----
function buildPrefs(off) {
    const toc = document.querySelector("nav.toc");
    if (!toc)
        return;
    const wrap = document.createElement("div");
    wrap.className = "prefs";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "prefs-btn";
    btn.textContent = "顯示設定";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", "prefs-panel");
    const panel = document.createElement("div");
    panel.className = "prefs-panel";
    panel.id = "prefs-panel";
    panel.hidden = true;
    const foldRow = document.createElement("label");
    const foldBox = document.createElement("input");
    foldBox.type = "checkbox";
    foldBox.checked = !off.has(FOLD_KEY);
    foldBox.addEventListener("change", () => {
        if (foldBox.checked)
            off.delete(FOLD_KEY);
        else
            off.add(FOLD_KEY);
        saveOff(off);
    });
    foldRow.append(foldBox, "開頁時各節收合");
    const allRow = document.createElement("div");
    allRow.className = "prefs-all";
    for (const [label, open] of [["全部展開", true], ["全部收合", false]]) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.addEventListener("click", () => setAllOpen(open));
        allRow.appendChild(b);
    }
    panel.append(foldRow, allRow, document.createElement("hr"));
    const boxes = new Map();
    const syncDisabled = () => {
        const n = boxes.get("n");
        if (n)
            n.disabled = off.has("notes"); // 註解欄關掉時，編號跟著隱藏
    };
    for (const [key, label] of OPTIONS) {
        const row = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = !off.has(key);
        box.addEventListener("change", () => {
            if (box.checked)
                off.delete(key);
            else
                off.add(key);
            applyHidden(off);
            saveOff(off);
            syncDisabled();
        });
        boxes.set(key, box);
        row.append(box, label);
        panel.appendChild(row);
    }
    syncDisabled();
    const show = (open) => {
        panel.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
    };
    btn.addEventListener("click", () => show(panel.hidden !== false));
    document.addEventListener("click", (e) => {
        if (!panel.hidden && !wrap.contains(e.target))
            show(false);
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !panel.hidden) {
            show(false);
            btn.focus();
        }
    });
    wrap.append(btn, panel);
    toc.appendChild(wrap);
}
// ---- 課末導覽：複製頁首那一排，放在頁尾之前 ----
function buildEndNav() {
    const nav = document.querySelector("header.top .lessonnav");
    const footer = document.querySelector("footer");
    if (!nav || !footer)
        return;
    const copy = nav.cloneNode(true);
    copy.classList.add("end");
    footer.before(copy);
}
// ---- 啟動 ----
const offPrefs = loadOff();
applyHidden(offPrefs);
if (!offPrefs.has(FOLD_KEY))
    document.documentElement.classList.add("fold-pending");
document.addEventListener("DOMContentLoaded", () => {
    buildFolds(!offPrefs.has(FOLD_KEY));
    buildPrefs(offPrefs);
    buildEndNav();
    wireAnchors();
});
