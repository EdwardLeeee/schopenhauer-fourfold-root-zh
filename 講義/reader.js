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
// ---- 本課目錄：導覽列的完整標題太長，收成一顆按鈕，點開才列出 ----
// 窄螢幕一律收起。寬螢幕在頁首整排列出，往下讀、導覽列黏到頂端之後才收起（nav.toc 加上 stuck）。
// 和 style.css 的窄螢幕規則同一個界線。
const NARROW = window.matchMedia("(max-width:860px)");
// 正在讀的那一節：開頭已經越過「閱讀線」的最後一節。閱讀線放在導覽列下方可見區域的三分之一處，
// 剛從目錄跳過去（標題停在導覽列下方一點）時也算在那一節。
function currentSection() {
    const navBottom = document.querySelector("nav.toc")?.getBoundingClientRect().bottom ?? 0;
    const line = navBottom + (window.innerHeight - navBottom) / 3;
    return [...document.querySelectorAll("section")]
        .filter((s) => s.getBoundingClientRect().top <= line)
        .pop();
}
// 跳到錨點時要讓出的高度（style.css 裡跳轉目標的 scroll-margin-top）：導覽列高度改變時跟著變。
// 寬螢幕在頁首整排展開的高度不算：一跳進正文，導覽列就收起了。
function trackNavHeight() {
    const nav = document.querySelector("nav.toc");
    if (!nav)
        return;
    const sync = () => {
        if (!NARROW.matches && !nav.classList.contains("stuck"))
            return;
        document.documentElement.style.setProperty("--nav-h", Math.ceil(nav.getBoundingClientRect().height) + "px");
    };
    sync();
    new ResizeObserver(sync).observe(nav);
}
function buildToc() {
    const nav = document.querySelector("nav.toc");
    if (!nav)
        return;
    const links = [...nav.querySelectorAll(':scope > a[href^="#"]')];
    if (links.length === 0)
        return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toc-btn";
    btn.textContent = "本課目錄";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", "toc-panel");
    const panel = document.createElement("div");
    panel.className = "toc-panel";
    panel.id = "toc-panel";
    panel.hidden = true;
    for (const a of links)
        panel.appendChild(a.cloneNode(true));
    // 清單高度不超過導覽列下方剩下的畫面；在頁首時導覽列還沒黏到頂端，位置比較低。
    const fit = () => {
        if (panel.hidden)
            return;
        const room = window.innerHeight - nav.getBoundingClientRect().bottom - 12;
        panel.style.maxHeight = Math.max(240, Math.min(room, window.innerHeight * 0.7)) + "px";
    };
    window.addEventListener("scroll", fit, { passive: true });
    window.addEventListener("resize", fit);
    const show = (open) => {
        if (open) {
            // 標出正在讀的那一節
            const cur = currentSection();
            for (const a of panel.querySelectorAll("a")) {
                const sec = document.getElementById(idFromHash(a.hash))?.closest("section");
                const here = !!cur && sec === cur;
                a.classList.toggle("cur", here);
                if (here)
                    a.setAttribute("aria-current", "location");
                else
                    a.removeAttribute("aria-current");
            }
        }
        panel.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
        fit();
    };
    btn.addEventListener("click", () => show(panel.hidden !== false));
    panel.addEventListener("click", (e) => {
        if (e.target?.closest("a"))
            show(false); // 跳過去之後收起清單
    });
    document.addEventListener("click", (e) => {
        if (!panel.hidden && !btn.contains(e.target) && !panel.contains(e.target))
            show(false);
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !panel.hidden) {
            show(false);
            btn.focus();
        }
    });
    nav.prepend(btn);
    nav.appendChild(panel);
    // 寬螢幕：導覽列黏到頂端就收起，捲回頁首再整排展開。
    // mark 留在導覽列原本的位置，它碰到畫面頂端時導覽列就黏住了。
    // 收起後少掉的高度由 spacer 補回來，正文位置不動，畫面不會跳。
    // 不能改用導覽列的下邊距來補：它會和下一塊的上邊距合併，正文還是會移動，導覽列就在界線上反覆收起又展開。
    const mark = document.createElement("div");
    nav.before(mark);
    const spacer = document.createElement("div");
    nav.after(spacer);
    const setStuck = (stuck) => {
        if (stuck === nav.classList.contains("stuck"))
            return;
        if (stuck) {
            const full = nav.getBoundingClientRect().height;
            nav.classList.add("stuck");
            spacer.style.height = full - nav.getBoundingClientRect().height + "px";
        }
        else {
            show(false);
            nav.classList.remove("stuck");
            spacer.style.height = "";
        }
    };
    const update = () => setStuck(!NARROW.matches && mark.getBoundingClientRect().top <= 0);
    update();
    window.addEventListener("scroll", update, { passive: true });
    // 換了寬度，整排的行數可能不同，補回的高度要重算；清單開著就讓它繼續開著。
    let width = window.innerWidth;
    window.addEventListener("resize", () => {
        if (window.innerWidth === width)
            return;
        width = window.innerWidth;
        const wasOpen = !panel.hidden;
        setStuck(false);
        update();
        if (wasOpen && (NARROW.matches || nav.classList.contains("stuck")))
            show(true);
    });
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
document.documentElement.classList.add("toc-js");
document.addEventListener("DOMContentLoaded", () => {
    buildFolds(!offPrefs.has(FOLD_KEY));
    buildToc();
    buildPrefs(offPrefs);
    trackNavHeight();
    buildEndNav();
    wireAnchors();
});
