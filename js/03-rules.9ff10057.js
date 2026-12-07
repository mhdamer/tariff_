"use strict";

/* ===================== قواعد الرسوم 2026 =====================
   data/rules.*.json: سقف 5% (677)، معفيات 0% (576/605)، مواد أولية 1% (433).
   الجدول الأصلي في البيانات يبقى كما هو، والقواعد تُطبَّق فوقه بحسب تاريخ التخليص. */

const pad2 = (n) => String(n).padStart(2, "0");

function todayIso() {
  const d = new Date();
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

function clearanceDate() {
  const v = $("dt").value;
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : todayIso();
}

const inRange = (iso, from, until) => iso >= from && (!until || iso <= until);
const slashDate = (iso) => iso.replace(/-/g, "/");

function isExemptCode(code) {
  const ex = RULES.exempt;
  return ex.codes.some((c) => c[0] === code)
    || ex.prefixes.some((p) => code.startsWith(p[0]));
}

/* ---------- قرارات الحماية والرسم الدائم حسب تاريخ التخليص ----------
   PD: رمز ← [{ type, rate, from, until }]
   type = "prot"  قرار حماية (قانون 11/2010): يؤخذ الأعلى عند تعدد القرارات الساريه
          "add"   رسم إضافي فوق الحماية (يُجمع)
          "perm"  زيادة دائمة بالرسم الكمركي: تحل محل الرسم العادي ثم يطبَّق السقف */

const PD = new Map();
const FAR_FUTURE = "9999-12-31";
const dashDate = (s) => {
  const m = /^(\d{4})\/(\d{2})\/(\d{2})/.exec(String(s));
  return m ? m[1] + "-" + m[2] + "-" + m[3] : null;
};

function buildDecisionIndex() {
  const addOn = new Set(RULES.permanent.addOn);
  PD.clear();
  D.p.forEach((row) => {
    const from = dashDate(row.start);
    if (!from) return;
    const isPerm = String(row.no).startsWith("دائم");
    const type = !isPerm ? "prot" : addOn.has(row.code) ? "add" : "perm";
    const until = type === "perm" || type === "add" ? FAR_FUTURE
      : dashDate(row.end) || FAR_FUTURE;
    const list = PD.get(row.code) || [];
    list.push({ type, rate: row.rate, from, until });
    PD.set(row.code, list);
  });
}

function activeDecisions(code, iso, type) {
  return (PD.get(code) || []).filter((d) =>
    d.type === type && d.from <= iso && iso <= d.until);
}

/** رسم حماية المنتج الساري بتاريخ التخليص: أعلى قرار حماية + الرسوم الإضافية. */
function protectionAt(code, iso) {
  const top = Math.max(0, ...activeDecisions(code, iso, "prot").map((d) => d.rate));
  const extra = activeDecisions(code, iso, "add").reduce((a, d) => a + d.rate, 0);
  return top + extra;
}

/** الرسم الدائم الساري (0 إن لم يوجد). */
function permanentAt(code, iso) {
  return Math.max(0, ...activeDecisions(code, iso, "perm").map((d) => d.rate));
}

/** الرسم الكمركي الفعّال بالترتيب: معفى، ثم مواد أولية، ثم السقف، ثم الأصلي
    (والرسم الدائم يحل محل الأصلي قبل تطبيق السقف). */
function effectiveCustoms(kind, code, tableBase, opts) {
  const { exempt, industrial, cap } = RULES;
  const goods = kind !== "c";
  const perm = goods ? permanentAt(code, opts.date) : 0;
  const base = perm > 0 ? perm : tableBase;
  if (goods && isExemptCode(code) && inRange(opts.date, exempt.from, exempt.until)) {
    return {
      rate: exempt.rate, base, rule: "exempt",
      label: "قرارا 576/605 (معفى حتى " + slashDate(exempt.until) + ")",
    };
  }
  if (goods && opts.industrial && inRange(opts.date, industrial.from)) {
    return { rate: industrial.rate, base, rule: "industrial",
      label: "قرار 433 (مواد أولية صناعية)" };
  }
  if (inRange(opts.date, cap.from)) {
    if (base > cap.rate) {
      return { rate: cap.rate, base, rule: "cap",
        label: (perm > 0 ? "رسم دائم " + pct(perm) + " ← " : "") + "قرار 677 (سقف " + pct(cap.rate) + ")" };
    }
    return { rate: base, base, rule: perm > 0 ? "perm" : null,
      label: perm > 0 ? "رسم دائم " + pct(perm) : "لم يتغير (أقل من " + pct(cap.rate) + ")" };
  }
  return { rate: base, base, rule: perm > 0 ? "perm" : null,
    label: perm > 0 ? "رسم دائم " + pct(perm) : "الجدول الأصلي (قبل القرار 677)" };
}
