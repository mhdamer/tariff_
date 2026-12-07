"use strict";

/* ===================== 1. أدوات عامة ===================== */

const $ = (id) => document.getElementById(id);

/** ينشئ عنصراً؛ الأبناء نصوص أو عقد DOM (النص يُدرج كنص لا كـ HTML). */
function el(tag, cls, ...kids) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  for (const kid of kids) {
    if (kid != null) node.append(kid);
  }
  return node;
}

/** خلية جدول متجاوب: data-label يظهر عنواناً للخلية في عرض البطاقات. */
function cell(cls, label, ...kids) {
  const td = el("td", cls, ...kids);
  if (label) td.dataset.label = label;
  return td;
}

const pct = (x) => Number((x * 100).toFixed(2)) + "%";

const num = (x, digits = 2) =>
  Number(x).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

/** قراءة رقم آمنة: غير المنتهي أو السالب يرجع للقيمة الافتراضية. */
function num0(x, fallback = 0) {
  const v = parseFloat(x);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
}

const val = (id, fallback = 0) => num0($(id).value, fallback);
const padCode = (c) => (/^\d{1,8}$/.test(c) ? c.padStart(8, "0") : c);
const prot = (x) => (x > 0 ? el("span", "b", pct(x)) : "—");

/* --- تطبيع النص العربي (مرور واحد): توحيد الحروف، حذف التشكيل والتطويل،
       تحويل الأرقام العربية --- */
const NORM_MAP = {
  "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا",
  "ة": "ه", "ى": "ي", "ئ": "ي", "ؤ": "و",
};
const NORM_RE = /[أإآٱةىئؤـً-ْ٠-٩]/g;

function normChar(c) {
  if (c in NORM_MAP) return NORM_MAP[c];
  if (c >= "٠" && c <= "٩") return String(c.charCodeAt(0) - 1632);
  return ""; /* تطويل أو تشكيل */
}

const norm = (s) =>
  String(s).toLowerCase().replace(NORM_RE, normChar)
    .split(/\s+/).filter(Boolean).join(" ");

/* صيغ الحرف المقبولة عند التظليل، مع السماح بتشكيل اختياري بعد كل حرف */
const CHAR_CLASS = { "ا": "[اأإآٱ]", "ه": "[هة]", "ي": "[يىئ]", "و": "[وؤ]" };
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\/]/g;

const termToRegex = (term) =>
  [...term]
    .map((ch) => (CHAR_CLASS[ch] || ch.replace(REGEX_SPECIAL, "\\$&"))
      + "[\\u064b-\\u0652]*")
    .join("");

function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

/** يغيّر نص الزر مؤقتاً ثم يعيده كما كان. */
function flash(button, doneText) {
  if (!button.dataset.idle) button.dataset.idle = button.textContent;
  button.textContent = doneText;
  setTimeout(() => { button.textContent = button.dataset.idle; }, 1600);
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    flash(button, "✔");
  } catch (e) {
    flash(button, "تعذّر النسخ");
  }
}

/** يبني جدولاً من رؤوس وصفوف: كل صف {c: [خلايا], cls}. */
function table(head, rows) {
  const t = el("table");
  const headRow = el("tr");
  head.forEach((h) => headRow.append(el("th", "", h)));
  t.append(headRow);
  for (const row of rows) {
    const tr = el("tr", row.cls);
    row.c.forEach((c) => tr.append(el("td", "", c)));
    t.append(tr);
  }
  return t;
}

/* الطباعة: الصنف printing يخفي الصفحة ويُظهر #rp فقط (انظر style.css) */
function printNode(node) {
  $("rp").replaceChildren(node);
  const classes = document.documentElement.classList;
  classes.add("printing");
  setTimeout(() => classes.remove("printing"), 60000);
  try {
    window.print();
  } catch (e) {
    classes.remove("printing");
  }
}
window.addEventListener("afterprint", () =>
  document.documentElement.classList.remove("printing"));
