"use strict";

/* ===================== 3. البحث: خانة واحدة ذكية =====================
   أرقام في بداية النص = بداية الرمز المنسق، وباقي الكلمات = بحث بالاسم
   (كل الكلمات يجب أن تظهر). مثال: «6907 بلاط». */

const search = { kind: "all", prot: false, shown: 40, hits: [], re: null, sel: -1, seq: 0, text: "" };
const EXAMPLES = ["سيراميك", "جوال", "6907", "ثلاجة", "كرين", "طحين"];
const SOURCES = { all: ["t", "g", "c"], g: ["t", "g"], c: ["c"] };

/** المرادفات: الكلمة + ما يرادفها من الجدول. */
function alternatives(word) {
  const out = [word];
  for (const group of SYN) {
    if (!group.includes(word)) continue;
    for (const w of group) {
      if (!out.includes(w)) out.push(w);
    }
  }
  return out;
}

/** يفصل الرمز (الأرقام في البداية) عن كلمات البحث. */
function parseQuery(text) {
  const tokens = norm(text).split(" ").filter(Boolean);
  let prefix = "";
  while (tokens.length && /^[\d.\-]+$/.test(tokens[0]) && prefix.length < 8) {
    prefix += tokens.shift().replace(/\D/g, "");
  }
  prefix = prefix.slice(0, 8);
  const words = tokens;
  return { prefix, words, groups: words.map(alternatives) };
}

/** تظليل المطابقات: عناصر mark ونصوص فقط، بلا HTML. */
function hl(text) {
  text = String(text ?? "");
  const re = search.re;
  if (!re) return text;
  const frag = document.createDocumentFragment();
  let last = 0;
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(text))) {
    if (!m[0]) {
      re.lastIndex++;
      continue;
    }
    frag.append(text.slice(last, m.index), el("mark", "", m[0]));
    last = m.index + m[0].length;
  }
  frag.append(text.slice(last));
  return frag;
}

/** درجة المطابقة: 3 كلمة كاملة، 2 بداية كلمة، 1 احتواء، null لا مطابقة. */
function scoreText(text, groups) {
  let total = 0;
  let tokens = null;
  for (const alts of groups) {
    let best = 0;
    for (const term of alts) {
      if (!text.includes(term)) continue;
      tokens = tokens || text.split(" ");
      let level = 1;
      for (const token of tokens) {
        if (token === term) {
          level = 3;
          break;
        }
        if (token.startsWith(term)) level = 2;
      }
      best = Math.max(best, level);
    }
    if (!best) return null;
    total += best;
  }
  return total;
}

/** نتيجة واحدة لكل (رمز، فئة): البضائع تجمع التعريفة والتسعيرة، والسيارات وحدها. */
function collect(srcs, q, day) {
  const best = new Map();
  for (const src of srcs) {
    const rows = D[src];
    const kind = src === "c" ? "c" : "g";
    rows.forEach((row, index) => {
      if (q.prefix && !row.code.startsWith(q.prefix)) return;
      const score = scoreText(IDX[src][index], q.groups);
      if (score === null) return;
      const key = kind + row.code;
      const prev = best.get(key);
      /* عند التساوي تُفضَّل التسعيرة لأنها تحمل اسم الصنف */
      if (!prev || score > prev.score || (score === prev.score && src === "g" && prev.src === "t")) {
        best.set(key, { code: row.code, kind, score, src, index });
      }
    });
  }
  let hits = [...best.values()];
  /* رمز سيارات ظهر أيضاً من التعريفة فقط: تكفي نتيجة السيارات */
  hits = hits.filter((h) => !(h.kind === "g" && best.has("c" + h.code) && !BY.g.has(h.code)));
  if (search.prot) hits = hits.filter((h) => h.kind === "g" && protectionAt(h.code, day) > 0);
  /* عند تساوي الدرجة: الرمز الأكثر أسطراً في التسعيرة أولاً (السلعة الأشيع)، ثم الرمز */
  const lines = (h) => (BY[h.kind].get(h.code) || []).length;
  hits.sort((a, b) => b.score - a.score
    || lines(b) - lines(a)
    || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)
    || (a.kind < b.kind ? 1 : -1));
  return hits;
}

/** نص النتيجة: الوصف الأساسي وسطر ثانوي قصير. */
function hitText(h) {
  const row = D[h.src][h.index];
  const n = (BY[h.kind === "c" ? "c" : "g"].get(h.code) || []).length;
  if (h.kind === "c") {
    return [[row.brand, row.type].filter(Boolean).join(" — "), "سيارات وآليات · " + n + " سطراً في التسعيرة"];
  }
  if (h.src === "g") {
    const extra = n > 1 ? n + " أصناف / منشأ" : row.origin || "";
    return [row.desc, [row.item, extra].filter(Boolean).join(" · ")];
  }
  return [row.desc, n ? n + " أصناف / منشأ" : "تعريفة فقط (بلا سعر مرجعي)"];
}

const HEAD = ["الرمز", "الوصف", "الرسم المطبّق", "الحماية", "الإجمالي", ""];

function renderHead() {
  const tr = el("tr");
  HEAD.forEach((h) => tr.append(el("th", "", h)));
  $("sh").replaceChildren(tr);
}

function buildHit(h, day) {
  const R = resolve(h.code, h.kind === "c", 0, { date: day, industrial: false });
  const [main, sub] = hitText(h);
  const tr = el("tr");
  const copy = el("button", "ico cpy", "📋");
  copy.type = "button";
  copy.setAttribute("aria-label", "نسخ الرمز " + h.code);
  copy.addEventListener("click", () => copyText(h.code, copy));

  const rate = document.createDocumentFragment();
  rate.append(pct(R.cust));
  const base = R.effBase ?? R.baseCust;
  if (base !== R.cust) rate.append(" ", el("span", "old", pct(base)));

  const go = el("button", "pri", "احسب");
  go.type = "button";
  go.addEventListener("click", () => {
    markCurrent(tr);
    openCalc({ code: h.code, kind: h.kind, filter: parseQuery(search.text).words.join(" "), anchor: tr });
  });

  tr.append(
    cell("k n", "", el("span", "c", h.code), copy),
    cell("ds", "", el("div", "d1", hl(main)), el("div", "d2", hl(sub))),
    cell("r1 n", "الرسم", rate),
    cell("r2 n", "الحماية", prot(R.pr)),
    cell("r3 n", "الإجمالي", el("b", "", pct(R.cust + R.tax + R.pr))),
    cell("go n", "", go),
  );
  tr.classList.toggle("pr", R.pr > 0);
  return tr;
}

function markCurrent(tr) {
  [...$("sb").rows].forEach((r) => r.classList.toggle("cur", r === tr));
}

function draw() {
  const day = clearanceDate();
  const frag = document.createDocumentFragment();
  parkCalc();
  search.hits.slice(0, search.shown).forEach((h) => frag.append(buildHit(h, day)));
  $("sb").replaceChildren(frag);
  $("sh").hidden = !search.hits.length;
  $("more").hidden = search.hits.length <= search.shown;
  search.sel = -1;
}

function statusText(q, day) {
  const n = search.hits.length;
  const extra = q.groups
    .map((alts) => alts.slice(1).filter((w) => PRES.has(w)).join("، "))
    .filter(Boolean);
  const word = n >= 3 && n <= 10 ? " نتائج" : " نتيجة";
  return (n ? n + word + " · النسب بتاريخ " + slashDate(day)
    : "لا توجد نتائج. جرّب كلمة أقصر أو غيّر الفئة.")
    + (extra.length ? " · يشمل أيضاً: " + extra.join(" | ") : "");
}

async function run() {
  const seq = ++search.seq;
  const q = parseQuery(search.text);
  const day = clearanceDate();
  const status = $("sm");
  const terms = q.groups.flat();
  search.re = terms.length ? new RegExp(terms.map(termToRegex).join("|"), "g") : null;
  saveHash();
  $("cl").hidden = !search.text;

  if (!q.groups.length && !q.prefix) {
    search.hits = [];
    draw();
    status.textContent = "اكتب اسم البضاعة أو أول أرقام الرمز. للمساعدة اضغط «؟».";
    return;
  }

  const lo = q.prefix.padEnd(8, "0");
  const hi = q.prefix.padEnd(8, "9");
  const srcs = SOURCES[search.prot ? "g" : search.kind];
  /* البضائع أولاً ثم السيارات (أكبر حجماً) حتى تظهر النتائج بسرعة */
  const waves = srcs.includes("c") && srcs.length > 1 ? [["t", "g"], ["c"]] : [srcs];
  const spin = (text) => status.replaceChildren(el("span", "sp mini"), text);
  let done = [];
  for (const wave of waves) {
    const pending = wave.some((k) => overlap(k, lo, hi).some((e) => !loaded.has(e[0])));
    if (pending) spin(wave.includes("c") && done.length ? " جارٍ تحميل السيارات…" : " جارٍ تحميل البيانات…");
    try {
      await Promise.all(wave.map((k) => ensure(k, lo, hi)));
    } catch (e) {
      if (seq === search.seq) status.textContent = "تعذّر تحميل البيانات. تحقق من الاتصال وأعد المحاولة.";
      return;
    }
    if (seq !== search.seq) return;
    done = done.concat(wave);
    search.hits = collect(done, q, day);
    draw();
    status.textContent = statusText(q, day);
    if (done.length < srcs.length) spin(" " + statusText(q, day) + " · جارٍ تحميل السيارات…");
  }
}

function pick(delta) {
  const rows = [...$("sb").rows];
  if (!rows.length) return;
  if (rows[search.sel]) rows[search.sel].classList.remove("sel");
  search.sel = Math.max(0, Math.min(rows.length - 1, search.sel + delta));
  rows[search.sel].classList.add("sel");
  rows[search.sel].scrollIntoView({ block: "nearest" });
}

function renderExamples() {
  $("exs").replaceChildren(...EXAMPLES.map((text) => {
    const b = el("button", "bt", text);
    b.type = "button";
    b.addEventListener("click", () => {
      $("help").close();
      setQuery(text);
      $("q").focus();
    });
    return b;
  }));
}

function setQuery(text) {
  $("q").value = text;
  search.text = text;
  search.shown = 40;
  run();
}

function setKind(kind) {
  search.kind = SOURCES[kind] ? kind : "all";
  document.querySelectorAll("#kind button").forEach((b) =>
    b.setAttribute("aria-pressed", b.dataset.k === search.kind));
}

function setProt(on) {
  search.prot = !!on;
  $("po").setAttribute("aria-pressed", search.prot);
}

/* ===== حالة البحث في عنوان الصفحة (تُقرأ كقيم نصية فقط) ===== */
function saveHash() {
  if (!$("p").hidden) return;
  try {
    const params = new URLSearchParams();
    if (search.text) params.set("q", search.text);
    if (search.kind !== "all") params.set("k", search.kind);
    if (search.prot) params.set("pr", "1");
    const s = params.toString();
    history.replaceState(null, "", s ? "#" + s : location.pathname + location.search);
  } catch (e) {
    /* بيئات تمنع history */
  }
}

/** يقرأ العنوان، ويفهم أيضاً روابط النسخة السابقة (#search?q=..&p=..&src=..). */
function fromHash() {
  try {
    const raw = location.hash.slice(1);
    const [tab, query] = raw.includes("?") ? raw.split("?") : ["", raw];
    if ([tab, raw].some((x) => x === "decisions" || x === "p")) return "p";
    const params = new URLSearchParams(query);
    let text = params.get("q") || "";
    if (params.has("q2")) text += " " + params.get("q2");
    if (params.has("p")) text = params.get("p") + " " + text;
    $("q").value = search.text = text.trim().slice(0, 80);
    const src = params.get("k") || params.get("src");
    setKind(src === "t" ? "g" : src || "all");
    setProt(params.get("pr") === "1");
  } catch (e) {
    /* رابط غير صالح: نتجاهله */
  }
  return "s";
}
