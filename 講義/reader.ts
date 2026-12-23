// 講義的閱讀控制：各節收合、顯示設定、點術語或註解編號浮出的小視窗、課末的上一課／下一課連結。
// 設定只記在這台裝置的瀏覽器裡（localStorage），各課共用。
// 原始碼是這個檔；reader.js 由它編譯，不要直接改 reader.js：
//   npx -p typescript tsc --strict --target es2020 --lib es2020,dom reader.ts
// 每一課和目錄都在 <head> 裡、style.css 之後載入 reader.js（不加 defer），
// 讓顯示設定在畫面出現之前就生效。術語的解釋在 terms.js，由 build-terms.ts 從各課的名詞小卡產生。

// 存的是「關掉的項目」：設定面板裡沒勾的那些。
const PREFS_KEY = "fourfold-reader-hidden";

// 關掉 = 開頁時各節展開。
const FOLD_KEY = "fold";

// 每一項都可以關掉；勾選 = 顯示。關掉時 <html> 加上 hide-<key>，樣式在 style.css。
const OPTIONS: ReadonlyArray<readonly [key: string, label: string]> = [
  ["notes", "白話註解（右欄）"],
  ["n", "正文裡的註解編號"],
  ["mark", "螢光標記"],
  ["bold", "粗體強調"],
  ["tags", "小標籤（一句話、生活例子、第三版新增）"],
  ["eg", "生活例子"],
  ["en", "英譯對照"],
  ["diff", "英譯校對（英譯不同）"],
];

// ---- 字級、外觀、註解和術語的顯示方式：每一項選一個 ----

const LOOK_KEY = "fourfold-reader-look";
type Theme = "auto" | "light" | "dark";
type NoteMode = "show" | "tap";
type TermMode = "tap" | "write" | "none";
interface Look { size: number; theme: Theme; notes: NoteMode; terms: TermMode }
const SIZES: ReadonlyArray<readonly [label: string, value: number]> = [["小", 0.9], ["標準", 1], ["大", 1.15], ["特大", 1.3]];
const THEMES: ReadonlyArray<readonly [label: string, value: Theme]> = [["跟系統", "auto"], ["淺色", "light"], ["深色", "dark"]];
const NOTE_MODES: ReadonlyArray<readonly [label: string, value: NoteMode]> = [["直接顯示", "show"], ["點編號才看", "tap"]];
const TERM_MODES: ReadonlyArray<readonly [label: string, value: TermMode]> = [["點了看", "tap"], ["加寫英文", "write"], ["不標", "none"]];
const DARK = window.matchMedia("(prefers-color-scheme: dark)");

// 讀 localStorage 裡的一份 JSON；沒有、壞掉或瀏覽器不給讀，都當作沒有。
function readStore(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function writeStore(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 瀏覽器不讓存就算了，這一頁照樣生效。
  }
}

function loadLook(): Look {
  const raw = (readStore(LOOK_KEY) ?? {}) as Partial<Look>;
  const known = <T>(list: ReadonlyArray<readonly [string, T]>, v: unknown, other: T): T => list.find(([, x]) => x === v)?.[1] ?? other;
  return {
    size: known(SIZES, raw.size, 1),
    theme: known(THEMES, raw.theme, "auto"),
    notes: known(NOTE_MODES, raw.notes, "show"),
    terms: known(TERM_MODES, raw.terms, "tap"),
  };
}

function applyLook(look: Look): void {
  const root = document.documentElement;
  root.style.setProperty("--fs", String(look.size));
  root.dataset.theme = look.theme !== "auto" ? look.theme : DARK.matches ? "dark" : "light";
  root.classList.toggle("notes-tap", look.notes === "tap");
  root.classList.toggle("terms-write", look.terms === "write");
  root.classList.toggle("terms-none", look.terms === "none");
  for (const mark of document.querySelectorAll<HTMLElement>(".term")) mark.tabIndex = look.terms === "none" ? -1 : 0;
}

function loadOff(): Set<string> {
  const list = readStore(PREFS_KEY);
  return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : []);
}

function saveOff(off: Set<string>): void {
  writeStore(PREFS_KEY, [...off]);
}

function applyHidden(off: Set<string>): void {
  const root = document.documentElement;
  for (const [key] of OPTIONS) root.classList.toggle("hide-" + key, off.has(key));
}

// ---- 收合 ----

function setOpen(sec: HTMLElement, open: boolean): void {
  const body = sec.querySelector<HTMLElement>(":scope > .fold-body");
  const btn = sec.querySelector<HTMLButtonElement>(":scope > h2 > .fold-btn");
  if (!body || !btn) return;
  sec.classList.toggle("open", open);
  if (open) body.removeAttribute("hidden");
  else body.setAttribute("hidden", "until-found"); // 瀏覽器的頁內搜尋仍找得到，找到就展開
  btn.setAttribute("aria-expanded", String(open));
}

// 有 h2 的 section 都可收合：收合時只留標題和緊接在後的「一句話」。
function buildFolds(startClosed: boolean): void {
  let n = 0;
  for (const sec of document.querySelectorAll<HTMLElement>("section")) {
    const h2 = sec.firstElementChild;
    if (!(h2 instanceof HTMLHeadingElement) || h2.tagName !== "H2") continue;

    const gist = h2.nextElementSibling;
    const keepUntil: Element = gist && gist.classList.contains("gist") ? gist : h2;
    const body = document.createElement("div");
    body.className = "fold-body";
    body.id = "fold-" + ++n;
    while (keepUntil.nextSibling) body.appendChild(keepUntil.nextSibling);
    sec.appendChild(body);
    body.addEventListener("beforematch", () => setOpen(sec, true));

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fold-btn";
    btn.setAttribute("aria-controls", body.id);
    while (h2.firstChild) btn.appendChild(h2.firstChild);
    h2.appendChild(btn);
    btn.addEventListener("click", () => setOpen(sec, !sec.classList.contains("open")));

    sec.classList.add("fold");
    setOpen(sec, !startClosed);
  }
  document.documentElement.classList.remove("fold-pending");
}

// 全部展開或收合，並讓讀者正在讀的那一節留在原位，畫面不跳走。
function setAllOpen(open: boolean): void {
  const navBottom = document.querySelector("nav.toc")?.getBoundingClientRect().bottom ?? 0;
  const secs = [...document.querySelectorAll<HTMLElement>("section.fold")];
  const current = secs.filter((s) => s.getBoundingClientRect().top <= navBottom + 1).pop();
  const h2 = current?.querySelector(":scope > h2");
  const before = h2?.getBoundingClientRect().top;
  for (const sec of secs) setOpen(sec, open);
  if (h2 && before !== undefined) {
    // 收合時，標題若已捲出畫面，就把標題放回頂端。
    const want = open ? before : Math.max(before, navBottom);
    window.scrollBy({ top: h2.getBoundingClientRect().top - want, behavior: "instant" });
  }
}

// 連到收合區裡的錨點（目錄、本章地圖、註解編號、別課的連結）時，先展開那一節。
function reveal(id: string, scroll: boolean): void {
  const target = document.getElementById(id);
  if (!target) return;
  const sec = target.closest<HTMLElement>("section.fold");
  if (sec && !sec.classList.contains("open")) setOpen(sec, true);
  if (scroll) target.scrollIntoView({ behavior: "instant" }); // 頁面設了 smooth，載入時的平滑捲動會被打斷
}

function idFromHash(hash: string): string {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return hash.slice(1);
  }
}

function wireAnchors(): void {
  document.addEventListener(
    "click",
    (e) => {
      const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
      if (a) reveal(idFromHash(a.hash), false); // 展開後交給瀏覽器照常捲動
    },
    true,
  );
  window.addEventListener("hashchange", () => reveal(idFromHash(location.hash), true));
  if (location.hash) reveal(idFromHash(location.hash), true);
}

// ---- 顯示設定 ----

// 打開的面板不超過 bar 下方剩下的畫面；在頁首時導覽列還沒黏到頂端，位置比較低。
function fitPanel(panel: HTMLElement, bar: Element, most = 1): () => void {
  const fit = (): void => {
    if (panel.hidden) return;
    const room = window.innerHeight - bar.getBoundingClientRect().bottom - 20;
    panel.style.maxHeight = Math.max(240, Math.min(room, window.innerHeight * most)) + "px";
  };
  window.addEventListener("scroll", fit, { passive: true });
  window.addEventListener("resize", fit);
  return fit;
}

// 一排互斥的按鈕，選中的那顆 aria-pressed="true"。
function segment<T>(name: string, choices: ReadonlyArray<readonly [string, T]>, current: T, pick: (value: T) => void): HTMLElement {
  const row = document.createElement("div");
  row.className = "seg";
  const title = document.createElement("span");
  title.textContent = name;
  const group = document.createElement("div");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", name);
  for (const [label, value] of choices) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.setAttribute("aria-pressed", String(value === current));
    b.addEventListener("click", () => {
      for (const x of group.children) x.setAttribute("aria-pressed", String(x === b));
      pick(value);
    });
    group.appendChild(b);
  }
  row.append(title, group);
  return row;
}

// 放在課文的導覽列；名詞對照表沒有導覽列，放在頁首，只留字級和深淺色。
function buildPrefs(off: Set<string>, look: Look): void {
  const lesson = document.querySelector("nav.toc");
  const toc = lesson ?? document.querySelector("header.top");
  if (!toc) return;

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

  const change = (part: Partial<Look>): void => {
    Object.assign(look, part);
    applyLook(look);
    writeStore(LOOK_KEY, look);
  };
  panel.append(
    segment("字級", SIZES, look.size, (size) => change({ size })),
    segment("外觀", THEMES, look.theme, (theme) => change({ theme })),
  );
  if (lesson) {
    panel.append(
      segment("註解", NOTE_MODES, look.notes, (notes) => change({ notes })),
      segment("術語", TERM_MODES, look.terms, (terms) => change({ terms })),
      document.createElement("hr"),
    );
    buildLessonPrefs(panel, off);
  }

  const fit = fitPanel(panel, wrap);
  const show = (open: boolean): void => {
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    fit();
  };
  btn.addEventListener("click", () => show(panel.hidden !== false));
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !wrap.contains(e.target as Node)) show(false);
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

// 只有課文才有的設定：收合，和每一項要不要顯示。
function buildLessonPrefs(panel: HTMLElement, off: Set<string>): void {
  const foldRow = document.createElement("label");
  const foldBox = document.createElement("input");
  foldBox.type = "checkbox";
  foldBox.checked = !off.has(FOLD_KEY);
  foldBox.addEventListener("change", () => {
    if (foldBox.checked) off.delete(FOLD_KEY);
    else off.add(FOLD_KEY);
    saveOff(off);
  });
  foldRow.append(foldBox, "開頁時各節收合");
  const allRow = document.createElement("div");
  allRow.className = "prefs-all";
  for (const [label, open] of [["全部展開", true], ["全部收合", false]] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", () => setAllOpen(open));
    allRow.appendChild(b);
  }
  panel.append(foldRow, allRow, document.createElement("hr"));

  const boxes = new Map<string, HTMLInputElement>();
  const syncDisabled = (): void => {
    const n = boxes.get("n");
    if (n) n.disabled = off.has("notes"); // 註解欄關掉時，編號跟著隱藏
  };
  for (const [key, label] of OPTIONS) {
    const row = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = !off.has(key);
    box.addEventListener("change", () => {
      if (box.checked) off.delete(key);
      else off.add(key);
      applyHidden(off);
      saveOff(off);
      syncDisabled();
    });
    boxes.set(key, box);
    row.append(box, label);
    panel.appendChild(row);
  }
  syncDisabled();
}

// ---- 本課目錄：導覽列的完整標題太長，收成一顆按鈕，點開才列出 ----
// 窄螢幕一律收起。寬螢幕在頁首整排列出，往下讀、導覽列黏到頂端之後才收起（nav.toc 加上 stuck）。

// 和 style.css 的窄螢幕規則同一個界線。
const NARROW = window.matchMedia("(max-width:860px)");

// 正在讀的那一節：開頭已經越過「閱讀線」的最後一節。閱讀線放在導覽列下方可見區域的三分之一處，
// 剛從目錄跳過去（標題停在導覽列下方一點）時也算在那一節。
function currentSection(): HTMLElement | undefined {
  const navBottom = document.querySelector("nav.toc")?.getBoundingClientRect().bottom ?? 0;
  const line = navBottom + (window.innerHeight - navBottom) / 3;
  return [...document.querySelectorAll<HTMLElement>("section")]
    .filter((s) => s.getBoundingClientRect().top <= line)
    .pop();
}

// 跳到錨點時要讓出的高度（style.css 裡跳轉目標的 scroll-margin-top）：導覽列高度改變時跟著變。
// 寬螢幕在頁首整排展開的高度不算：一跳進正文，導覽列就收起了。
function trackNavHeight(): void {
  const nav = document.querySelector<HTMLElement>("nav.toc");
  if (!nav) return;
  const sync = (): void => {
    if (!NARROW.matches && !nav.classList.contains("stuck")) return;
    document.documentElement.style.setProperty("--nav-h", Math.ceil(nav.getBoundingClientRect().height) + "px");
  };
  sync();
  new ResizeObserver(sync).observe(nav);
}

function buildToc(): void {
  const nav = document.querySelector<HTMLElement>("nav.toc");
  if (!nav) return;
  const links = [...nav.querySelectorAll<HTMLAnchorElement>(':scope > a[href^="#"]')];
  if (links.length === 0) return;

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
  for (const a of links) panel.appendChild(a.cloneNode(true));

  const fit = fitPanel(panel, nav, 0.7);
  const show = (open: boolean): void => {
    if (open) {
      // 標出正在讀的那一節
      const cur = currentSection();
      for (const a of panel.querySelectorAll<HTMLAnchorElement>("a")) {
        const sec = document.getElementById(idFromHash(a.hash))?.closest("section");
        const here = !!cur && sec === cur;
        a.classList.toggle("cur", here);
        if (here) a.setAttribute("aria-current", "location");
        else a.removeAttribute("aria-current");
      }
    }
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    fit();
  };
  btn.addEventListener("click", () => show(panel.hidden !== false));
  panel.addEventListener("click", (e) => {
    if ((e.target as Element | null)?.closest("a")) show(false); // 跳過去之後收起清單
  });
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !btn.contains(e.target as Node) && !panel.contains(e.target as Node)) show(false);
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
  const setStuck = (stuck: boolean): void => {
    if (stuck === nav.classList.contains("stuck")) return;
    if (stuck) {
      const full = nav.getBoundingClientRect().height;
      nav.classList.add("stuck");
      spacer.style.height = full - nav.getBoundingClientRect().height + "px";
    } else {
      show(false);
      nav.classList.remove("stuck");
      spacer.style.height = "";
    }
  };
  const update = (): void => setStuck(!NARROW.matches && mark.getBoundingClientRect().top <= 0);
  update();
  window.addEventListener("scroll", update, { passive: true });
  // 換了寬度，整排的行數可能不同，補回的高度要重算；清單開著就讓它繼續開著。
  let width = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    const wasOpen = !panel.hidden;
    setStuck(false);
    update();
    if (wasOpen && (NARROW.matches || nav.classList.contains("stuck"))) show(true);
  });
}

// ---- 浮出的小視窗：點術語看解釋，點註解編號看註解 ----
// 寬螢幕開在點的位置旁邊；窄螢幕固定在畫面底部，正文留在原地。

interface Term { zh: string; en: string; de?: string; la?: string; note?: string; text: string; at: string; lesson: number }
interface Window { fourfoldTerms?: Record<string, Term[]> } // 同一個詞可能在好幾課都有小卡，照課的順序

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

type OpenPeek = (from: HTMLElement, title: string, content: Node[]) => void;

function buildPeek(): OpenPeek {
  const title = el("div", "peek-title");
  const shut = el("button", "peek-close", "×");
  shut.type = "button";
  shut.setAttribute("aria-label", "關閉");
  const body = el("div", "peek-body");
  const box = el("div", "peek", el("div", "peek-head", title, shut), body);
  box.hidden = true;
  box.tabIndex = -1;
  box.setAttribute("role", "dialog");
  document.body.appendChild(box);

  let from: HTMLElement | undefined;
  const close = (): void => {
    if (box.hidden) return;
    const inside = box.contains(document.activeElement);
    box.hidden = true;
    from?.classList.remove("on");
    if (inside) from?.focus({ preventScroll: true }); // 鍵盤使用者回到剛才點的地方
    from = undefined;
  };
  const place = (): void => {
    if (!from || box.hidden) return;
    const a = from.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (NARROW.matches) {
      // 視窗在底部：點的字若會被蓋住，就把頁面往上推到剛好露出來
      const hidden = a.bottom + 16 - (window.innerHeight - b.height);
      if (hidden > 0) window.scrollBy({ top: hidden, behavior: "smooth" });
      return;
    }
    const below = a.bottom + 8 + b.height <= window.innerHeight;
    const top = below || a.top < b.height + 8 ? a.bottom + 8 : a.top - b.height - 8;
    const left = Math.max(12, Math.min(a.left, document.documentElement.clientWidth - b.width - 12));
    box.style.setProperty("--x", left + window.scrollX + "px");
    box.style.setProperty("--y", top + window.scrollY + "px");
  };
  const open: OpenPeek = (target, heading, content) => {
    if (from === target) return close(); // 再點一次就收起
    from?.classList.remove("on");
    from = target;
    target.classList.add("on");
    title.textContent = heading;
    box.setAttribute("aria-label", heading);
    body.replaceChildren(...content);
    body.scrollTop = 0;
    box.hidden = false;
    place();
    box.focus({ preventScroll: true });
  };
  shut.addEventListener("click", close);
  document.addEventListener("click", (e) => {
    const t = e.target as Element;
    if (box.hidden || !document.contains(t)) return;
    if (box.contains(t) ? t.closest("a") : !from?.contains(t)) close(); // 點旁邊，或點了小視窗裡的連結
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  // 手機：在標題列往下滑也能關
  let startY = 0;
  box.addEventListener("touchstart", (e) => { startY = e.touches[0].clientY; }, { passive: true });
  box.addEventListener("touchend", (e) => {
    if (NARROW.matches && body.scrollTop <= 0 && e.changedTouches[0].clientY - startY > 60) close();
  }, { passive: true });
  NARROW.addEventListener("change", close);
  return open;
}

function buildTerms(openPeek: OpenPeek): void {
  const show = (mark: HTMLElement): void => {
    const found = window.fourfoldTerms?.[mark.dataset.k ?? mark.textContent ?? ""];
    if (!found || document.documentElement.classList.contains("terms-none")) return;
    // 有好幾張小卡時，用離這一課最近、已經讀過的那張；都在後面就用最早的。
    const lesson = Number(/第(\d+)[課章]/.exec(decodeURI(location.pathname))?.[1]); // 檔名是「第4課-….html」
    const term = found.filter((t) => t.lesson <= lesson).pop() ?? found[0];
    const words = el("p", "peek-words");
    for (const [lang, word] of [["en", term.en], ["de", term.de], ["la", term.la]] as const) {
      if (!word) continue;
      const w = el("span", "", word);
      w.lang = lang;
      words.appendChild(w);
    }
    const text = el("p");
    text.innerHTML = term.text; // 內容來自自己的名詞小卡
    const more = el("p", "peek-more");
    const card = el("a", "", `第 ${term.lesson} 課小卡`);
    card.href = term.at;
    const all = el("a", "", "名詞對照表");
    all.href = "名詞對照表.html";
    more.append(card, all);
    const parts = [words, text];
    if (term.note) parts.splice(1, 0, el("p", "peek-note", term.note));
    openPeek(mark, term.zh, [...parts, more]);
  };
  for (const mark of document.querySelectorAll<HTMLElement>(".term")) {
    mark.setAttribute("role", "button");
    mark.setAttribute("aria-haspopup", "dialog");
  }
  document.addEventListener("click", (e) => {
    const mark = (e.target as Element).closest<HTMLElement>(".term");
    if (mark) show(mark);
  });
  document.addEventListener("keydown", (e) => {
    const mark = (e.target as Element).closest?.<HTMLElement>(".term");
    if (!mark || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    show(mark);
  });
}

// 註解編號：寬螢幕的註解就在右邊，標亮它、必要時才捲動；
// 窄螢幕，或設定成「點編號才看」時，在小視窗裡看，正文不動。
function buildNotes(openPeek: OpenPeek): void {
  const copy = (note: Element): Node[] => {
    const inner = note.classList.contains("nt") ? note.lastElementChild ?? note : note;
    const box = inner.cloneNode(true) as HTMLElement;
    box.removeAttribute("id");
    box.classList.add("peek-text");
    for (const x of box.querySelectorAll("[id]")) x.removeAttribute("id");
    return [box];
  };
  const inPeek = (): boolean => NARROW.matches || document.documentElement.classList.contains("notes-tap");

  document.addEventListener("click", (e) => {
    const num = (e.target as Element).closest<HTMLAnchorElement>('a.n[href^="#"]');
    const note = num && document.getElementById(idFromHash(num.hash));
    if (!num || !note) return;
    if (inPeek()) {
      e.preventDefault();
      openPeek(num, /^\d+$/.test(num.textContent ?? "") ? `註解 ${num.textContent}` : num.textContent ?? "", copy(note));
      return;
    }
    e.preventDefault();
    note.scrollIntoView({ block: "nearest", behavior: "smooth" });
    note.classList.remove("hit");
    requestAnimationFrame(() => note.classList.add("hit"));
  });
  document.addEventListener("animationend", (e) => (e.target as Element).classList.remove("hit"));

  // 整條都在講英譯差異的註解：關掉「英譯校對」時，連同正文裡的編號一起收起
  for (const note of document.querySelectorAll(".nt")) {
    const parts = [...note.querySelectorAll("p")];
    if (!parts.every((p) => p.querySelector(":scope > .diff"))) continue;
    note.classList.add("diff-only");
    if (note.id) document.querySelector(`a.n[href="#${note.id}"]`)?.classList.add("diff-only");
  }

  // 沒有編號的補充註解：「點編號才看」時，在那一段的最後放一顆按鈕
  for (const row of document.querySelectorAll(".row")) {
    const extra = [...row.querySelectorAll(".nt")].filter((n) => n.querySelector(":scope > .k.t"));
    const last = row.querySelector(".src > p:not(.fn-orig):last-of-type, .src > blockquote:last-child > p:last-child");
    if (extra.length === 0 || !last) continue;
    const btn = el("button", "n-more", "＋補充");
    btn.type = "button";
    btn.addEventListener("click", () => openPeek(btn, "補充", extra.flatMap(copy)));
    last.appendChild(btn);
  }
}

// ---- 名詞對照表：輸入什麼，就只留下中、英、德文裡有那個字的列 ----

function buildFind(): void {
  const input = document.querySelector<HTMLInputElement>(".find");
  const none = document.querySelector<HTMLElement>(".none");
  if (!input || !none) return;
  const rows = [...document.querySelectorAll<HTMLTableRowElement>(".glossary tbody tr")];
  const words = rows.map((r) => [...r.cells].slice(0, 3).map((c) => c.textContent).join(" ").toLowerCase());
  const find = (): void => {
    const want = input.value.trim().toLowerCase();
    rows.forEach((r, i) => { r.hidden = !words[i].includes(want); });
    none.hidden = rows.some((r) => !r.hidden);
  };
  input.addEventListener("input", find);
  find(); // 按上一頁回來時，瀏覽器會留著剛才輸入的字
}

// ---- 課末導覽：複製頁首那一排，放在頁尾之前 ----

function buildEndNav(): void {
  const nav = document.querySelector("header.top .lessonnav");
  const footer = document.querySelector("footer");
  if (!nav || !footer) return;
  const copy = nav.cloneNode(true) as HTMLElement;
  copy.classList.add("end");
  footer.before(copy);
}

// ---- 啟動 ----

const offPrefs = loadOff();
const look = loadLook();
applyHidden(offPrefs);
applyLook(look);
DARK.addEventListener("change", () => applyLook(look));
// 目錄和名詞對照表在 <html> 上有 data-page；它們沒有要收合的節，也沒有導覽列。
const isLesson = !document.documentElement.dataset.page;
if (isLesson) {
  if (!offPrefs.has(FOLD_KEY)) document.documentElement.classList.add("fold-pending");
  document.documentElement.classList.add("toc-js");
}

document.addEventListener("DOMContentLoaded", () => {
  if (!isLesson) {
    if (document.documentElement.dataset.page === "terms") {
      buildPrefs(offPrefs, look);
      buildFind();
    }
    return; // 目錄只跟著字級和深淺色變，沒有別的功能
  }
  buildFolds(!offPrefs.has(FOLD_KEY));
  buildToc();
  buildPrefs(offPrefs, look);
  trackNavHeight();
  buildEndNav();
  const openPeek = buildPeek();
  buildTerms(openPeek);
  buildNotes(openPeek);
  applyLook(look); // 頁面內容出現之後再套一次，術語才能用鍵盤選到
  wireAnchors();
});
