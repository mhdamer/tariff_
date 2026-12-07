"use strict";

/* ===================== 5. لوحة الحاسبة: بند واحد أو شحنة كاملة =====================
   سطر واحد = حاسبة مفردة، و«أضف بنداً» = كشف شحنة. رسوم البيان تُضاف مرة واحدة. */

const MAXR = 15;
const LINES = [];
let lineSeq = 0;
let LAST = null; /* آخر احتساب مكتمل: يُستخدم للنسخ والمشاركة والطباعة */

function readInputs() {
  return {
    fx: val("fx"),
    discount: Math.min(val("dc"), 100) / 100,
    date: clearanceDate(),
    industrial: $("ind").checked,
    exRate: val("ex") / 100,
    fee: val("fe"),
    basis: $("vb").value === "inv" ? "inv" : "max",
  };
}

const validCode = (c) => /^\d{8}$/.test(c);

/* ===== بناء سطر ===== */

function field(labelText, input) {
  const box = el("div");
  const label = el("label", "", labelText);
  input.id = "f" + ++lineSeq;
  label.htmlFor = input.id;
  box.append(label, input);
  return box;
}

function numberInput(value) {
  const input = el("input");
  input.type = "number";
  input.inputMode = "decimal";
  input.min = "0";
  input.step = "any";
  input.value = value;
  return input;
}

function newLine({ code = "", kind = "", filter = "" } = {}) {
  const L = { code, kind, auto: !kind, pos: -1, filter, ready: false };
  L.codeIn = el("input", "c");
  L.codeIn.inputMode = "numeric";
  L.codeIn.maxLength = 8;
  L.codeIn.placeholder = "8 أرقام";
  L.codeIn.value = code;
  L.kd = el("span", "b nt kd", "سيارات");
  L.rm = el("button", "ico sm", "✕");
  L.rm.type = "button";
  L.rm.setAttribute("aria-label", "حذف البند");
  L.desc = el("div", "ld");
  L.pk = el("div");
  L.qty = numberInput("1");
  L.price = numberInput("");
  L.price.placeholder = "0.00";
  L.res = el("div", "lr");
  L.why = el("ul", "why");
  L.qtyBox = field("الكمية", L.qty);
  L.box = el("div", "ln",
    el("div", "lh", field("الرمز المنسق", L.codeIn), L.kd, L.rm),
    L.desc, L.pk,
    el("div", "g2", L.qtyBox, field("سعر الوحدة في الفاتورة ($)", L.price)),
    L.res, L.why);

  const onCode = debounce(() => {
    L.code = padCode(L.codeIn.value.replace(/\D/g, ""));
    L.kind = "";
    L.auto = true;
    L.pos = -1;
    L.filter = "";
    refreshLine(L);
  }, 300);
  L.codeIn.addEventListener("input", onCode);
  [L.qty, L.price].forEach((x) => x.addEventListener("input", recompute));
  L.rm.addEventListener("click", () => removeLine(L));
  return L;
}

/** يحمّل بيانات الرمز ويعيد بناء منتقي الصنف ثم يحسب. */
async function refreshLine(L) {
  L.ready = false;
  L.pk.replaceChildren();
  if (!validCode(L.code)) {
    recompute();
    return;
  }
  const kinds = L.auto ? ["t", "g", "c"] : L.kind === "c" ? ["c"] : ["t", "g"];
  const code = L.code;
  L.desc.replaceChildren(el("span", "sp mini"), "جارٍ التحميل…");
  try {
    await ensureCodes([code], kinds);
  } catch (e) {
    L.desc.textContent = "تعذّر تحميل البيانات. تحقق من الاتصال وأعد المحاولة.";
    return;
  }
  if (code !== L.code) return; /* تغيّر الرمز أثناء التحميل */
  if (L.auto) L.kind = BY.c.has(code) && !BY.g.has(code) ? "c" : "g";
  const indices = BY[L.kind].get(code) || [];
  if (indices.length > 1) {
    L.pk.append(buildPicker(L.kind, indices, L.pos, L.filter, (i) => {
      L.pos = i;
      recompute();
    }));
  }
  L.ready = true;
  recompute();
}

function addLine(opts) {
  if (LINES.length >= MAXR) return null;
  const L = newLine(opts);
  LINES.push(L);
  $("lines").append(L.box);
  refreshLine(L);
  return L;
}

function removeLine(L) {
  const i = LINES.indexOf(L);
  if (i < 0 || LINES.length < 2) return;
  LINES.splice(i, 1);
  L.box.remove();
  recompute();
}

/* ===== الاحتساب والعرض ===== */

function computeLine(L, input) {
  const isCar = L.kind === "c";
  const count = rowCount(isCar ? "c" : "g", L.code);
  const R = resolve(L.code, isCar, count > 1 ? L.pos : 0, { date: input.date, industrial: input.industrial });
  if (R.needSelect) return { L, R, pending: true, count };
  const lineInput = { ...input, qty: num0(L.qty.value), price: num0(L.price.value) };
  return { L, R, count, d: computeDuties(R, lineInput), input: lineInput };
}

function paintLine(x) {
  const { L, R } = x;
  const isCar = L.kind === "c";
  L.kd.hidden = !isCar;
  L.rm.hidden = LINES.length < 2;
  L.box.classList.toggle("pend", !!x.pending);
  L.qtyBox.querySelector("label").textContent = "الكمية (" + R.unit + ")";
  L.desc.textContent = R.desc ?? (isCar ? "غير موجود في السيارات" : "تأكد من الرمز المنسق");
  const why = [];
  if (!R.found) {
    why.push({ t: "⚠ الرمز غير موجود في الملف: النسب افتراضية (" + pct(R.cust) + " + " + pct(R.tax) + ")", w: true });
  }
  if (x.pending) {
    L.res.textContent = "⚠ اختر الصنف / المنشأ لاحتساب هذا البند";
    L.why.replaceChildren(...why.map((w) => el("li", "w", w.t)));
    return;
  }
  const { d, input } = x;
  L.res.textContent = "الرسوم " + num(d.iqd, 0) + " د.ع"
    + " (" + num(d.total) + " دولار، على قيمة " + num(d.value) + " دولار)";
  if (!d.value) why.push({ t: "⚠ أدخل سعر الوحدة في الفاتورة", w: true });
  why.push({ t: basisLine(R, input, d) }, ...whyLines(R, L.code, isCar, input));
  L.why.replaceChildren(...why.map((w) => el("li", w.w ? "w" : "", w.t)));
}

function recompute() {
  const input = readInputs();
  const done = [];
  let pending = 0;
  let empty = 0;
  for (const L of LINES) {
    if (!validCode(L.code)) {
      L.desc.textContent = L.code ? "⚠ الرمز يجب أن يكون 8 أرقام" : "اكتب الرمز المنسق";
      L.res.textContent = "";
      L.why.replaceChildren();
      L.kd.hidden = true;
      L.rm.hidden = LINES.length < 2;
      empty++;
      continue;
    }
    if (!L.ready) {
      pending++;
      continue;
    }
    const x = computeLine(L, input);
    paintLine(x);
    if (x.pending) pending++;
    else done.push(x);
  }
  const sumIqd = done.reduce((a, x) => a + x.d.iqd, 0);
  const complete = done.length > 0 && pending === 0;
  LAST = complete ? { lines: done, input, sumIqd } : null;

  $("tl").textContent = pending ? "الإجمالي المستحق (غير مكتمل)" : "الإجمالي المستحق";
  $("tt").textContent = done.length ? num(sumIqd + input.fee, 0) + " د.ع" : "—";
  $("td").textContent = "بتاريخ تخليص " + slashDate(input.date)
    + " · " + done.length + (done.length === 1 ? " بند" : " بنود")
    + " · شامل رسوم البيان " + num(input.fee, 0) + " د.ع"
    + (input.basis === "inv" ? " · على سعر الفاتورة" : "");
  $("cmsg").replaceChildren(...(pending && done.length
    ? [el("div", "msg w2", "⚠ " + pending + " بند بلا اختيار صنف لم يدخل الإجمالي.")]
    : []));
  $("lc").textContent = LINES.length + " / " + MAXR;
  $("add").hidden = LINES.length >= MAXR;
  ["cp", "wa", "pr"].forEach((id) => $(id).setAttribute("aria-disabled", !complete));
  $("wa").href = complete ? "https://wa.me/?text=" + encodeURIComponent(summaryText()) : "#";
  $("bd").replaceChildren(complete ? breakdown(LAST) : el("p", "mu", "يظهر التفصيل بعد اكتمال الاحتساب."));
}

/* ===== التفصيل والملخص والتقرير ===== */

function singleRows(x, fee) {
  const { R, d, input } = x;
  return [
    ["القيمة المعتمدة للتخليص", "—", num(d.value)],
    ["الرسم الكمركي", pct(R.cust), num(d.dCust)],
    ["الأمانات الضريبية", pct(R.tax), num(d.dTax)],
    ["رسم حماية المنتج", pct(R.pr), num(d.dProt)],
    ["رسم دعم التصدير", pct(input.exRate), num(d.dEx)],
    ["إجمالي الرسوم ($)", pct(R.cust + R.tax + R.pr + input.exRate), num(d.total)],
    ["بالدينار (سعر الصرف " + num(input.fx, 0) + ")", "", num(d.iqd, 0)],
    ["رسوم البيان المقطوعة", "", num(fee, 0)],
    ["الصافي الواجب دفعه (د.ع)", "", num(d.iqd + fee, 0)],
  ].map((c, i) => ({ c, cls: i >= 5 ? "t" : "" }));
}

function multiRows(res) {
  const rows = res.lines.map((x, i) => ({
    c: [i + 1, x.L.code, num(x.d.value), pct(x.R.cust), pct(x.R.tax + x.R.pr),
      num(x.d.total), num(x.d.iqd, 0)],
  }));
  const sumV = res.lines.reduce((a, x) => a + x.d.value, 0);
  const sumD = res.lines.reduce((a, x) => a + x.d.total, 0);
  rows.push(
    { cls: "t", c: ["", "الإجمالي", num(sumV), "", "", num(sumD), num(res.sumIqd, 0)] },
    { cls: "t", c: ["", "رسوم البيان", "", "", "", "", num(res.input.fee, 0)] },
    { cls: "t", c: ["", "الصافي (د.ع)", "", "", "", "", num(res.sumIqd + res.input.fee, 0)] },
  );
  return rows;
}

const MULTI_HEAD = ["#", "الرمز", "القيمة ($)", "الرسم", "أمانات+حماية", "الرسوم ($)", "الرسوم (د.ع)"];

function breakdown(res) {
  if (res.lines.length === 1) {
    return table(["البند", "النسبة", "المبلغ ($)"], singleRows(res.lines[0], res.input.fee));
  }
  return table(MULTI_HEAD, multiRows(res));
}

function summaryText() {
  const { lines, input, sumIqd } = LAST;
  const out = ["دليل التسعيرة والتعريفة 2026", "تاريخ التخليص: " + slashDate(input.date)];
  lines.forEach((x, i) => {
    out.push((lines.length > 1 ? i + 1 + ") " : "") + x.L.code + " — " + cut(x.R.desc || "", 60));
    out.push("   الرسم " + pct(x.R.cust) + (x.R.rule ? " (" + x.R.ruleLabel + ")" : "")
      + " · الرسوم " + num(x.d.iqd, 0) + " د.ع");
  });
  out.push("الإجمالي شامل رسوم البيان: " + num(sumIqd + input.fee, 0) + " د.ع");
  out.push("(استرشادي، ويُرجَع إلى الأسيكودا والقرارات الرسمية)");
  return out.join("\n");
}

function buildReport() {
  const { lines, input } = LAST;
  const single = lines.length === 1;
  const box = el("div");
  box.append(
    el("h2", "", single ? "تقرير احتساب الرسوم الكمركية" : "كشف الشحنة الكمركية"),
    el("div", "", "تاريخ التخليص المعتمد: " + slashDate(input.date)
      + " · تاريخ الطباعة: " + new Date().toLocaleDateString("en-GB")
      + " · " + META.ver + " (محدّث " + slashDate(META.upd) + ")"),
    el("div", "", "سعر الصرف " + num(input.fx, 0) + " · دعم التصدير " + pct(input.exRate)
      + " · " + (input.basis === "inv" ? "القيمة على سعر الفاتورة" : "القيمة: الأعلى بين الفاتورة والتسعيرة بعد تخفيض " + pct(input.discount))),
  );
  lines.forEach((x, i) => {
    const ref = x.R.ref ? num(x.R.ref[0]) + " – " + num(x.R.ref[1]) + " $" : "لا يوجد";
    box.append(table(["البند " + (single ? "" : i + 1), ""], [
      ["الرمز المنسق", x.L.code], ["الوصف", x.R.desc || "—"], ["الوحدة", x.R.unit],
      ["الكمية", num(x.input.qty)], ["سعر الوحدة بالفاتورة", num(x.input.price) + " $"],
      ["السعر المرجعي", ref], ["حالة الحماية", x.R.status],
      ["الأسباب", whyLines(x.R, x.L.code, x.L.kind === "c", x.input).map((w) => w.t).join(" · ")],
    ].map((c) => ({ c }))));
  });
  box.append(single
    ? table(["البند", "النسبة", "المبلغ ($)"], singleRows(lines[0], input.fee))
    : table(MULTI_HEAD, multiRows(LAST)));
  box.append(el("div", "disc", "الأرقام استرشادية، ويُرجَع إلى الأسيكودا والتعريفة والقرارات الرسمية قبل التخليص، ولا تترتب عليها أي مسؤولية قانونية."));
  return box;
}

/* ===== فتح اللوحة ووضعها ===== */

const wide = () => window.matchMedia("(min-width:1000px)").matches;

/** على الشاشة العريضة لوحة جانبية، وعلى الجوال تحت النتيجة مباشرة. */
function placeCalc(anchor) {
  const calc = $("calc");
  $("lay").classList.add("open");
  const old = document.querySelector("tr.cr");
  if (!wide() && anchor && anchor.isConnected) {
    const tr = el("tr", "cr");
    const td = el("td");
    td.colSpan = HEAD.length;
    tr.append(td);
    anchor.after(tr);
    td.append(calc);
  } else {
    $("lay").prepend(calc);
  }
  if (old && !old.contains(calc)) old.remove();
}

/** يعيد اللوحة إلى مكانها الثابت قبل إعادة رسم النتائج. */
function parkCalc() {
  const tr = document.querySelector("tr.cr");
  if (tr) {
    $("lay").prepend($("calc"));
    tr.remove();
  }
}

function openCalc({ code, kind, filter, anchor }) {
  const calc = $("calc");
  const wasOpen = !calc.hidden;
  calc.hidden = false;
  /* بند واحد: يُستبدل. شحنة (أكثر من بند): يُضاف بنداً جديداً */
  if (LINES.length > 1 && wasOpen) {
    addLine({ code, kind, filter });
  } else {
    LINES.forEach((L) => L.box.remove());
    LINES.length = 0;
    addLine({ code, kind, filter });
  }
  placeCalc(anchor);
  if (!wide()) calc.scrollIntoView({ block: "start", behavior: "smooth" });
}

function closeCalc() {
  parkCalc();
  $("calc").hidden = true;
  $("lay").classList.remove("open");
  [...$("sb").rows].forEach((r) => r.classList.remove("cur"));
}

function bindCalc() {
  $("add").addEventListener("click", () => {
    const L = addLine();
    if (L) L.codeIn.focus();
  });
  $("cx").addEventListener("click", closeCalc);
  ["fx", "dc", "ex", "fe", "vb", "ind"].forEach((id) => $(id).addEventListener("input", recompute));
  $("cp").addEventListener("click", () => { if (LAST) copyText(summaryText(), $("cp")); });
  $("pr").addEventListener("click", () => { if (LAST) printNode(buildReport()); });
  $("wa").addEventListener("click", (e) => { if (!LAST) e.preventDefault(); });
}
