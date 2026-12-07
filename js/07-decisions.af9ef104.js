"use strict";

/* ===================== 6. قرارات الحماية =====================
   الحالة تُحسب بتاريخ التخليص المختار (الافتراضي اليوم، كقاعدة TODAY() في الإكسل).
   يوم الانتهاء ما زال ساري المفعول. */

let decTab = "on";

/** [النص، الصنف، ساري؟] */
function decisionStatus(r, iso) {
  if (String(r.end).includes("دائم") || String(r.no).startsWith("دائم")) return ["دائم", "ok", true];
  const from = dashDate(r.start);
  const to = dashDate(r.end);
  if (!from) return ["—", "", true];
  if (from > iso) return ["لم يبدأ", "nt", true];
  if (!to) return ["مفتوح المدة", "ok", true];
  if (to < iso) return ["منتهي", "", false];
  const left = daysBetween(iso, to);
  if (left <= WARN_DAYS) return ["ينتهي بعد " + left + " يوماً", "", true];
  return ["ساري", "ok", true];
}

function drawDecisions() {
  const iso = clearanceDate();
  const q = norm($("pq").value);
  const rows = D.p.map((r) => ({ r, s: decisionStatus(r, iso) }));
  const on = rows.filter((x) => x.s[2]);
  const off = rows.filter((x) => !x.s[2]);
  const [bOn, bOff] = document.querySelectorAll("#ptab button");
  bOn.textContent = "السارية الآن (" + on.length + ")";
  bOff.textContent = "المنتهية (" + off.length + ")";
  document.querySelectorAll("#ptab button").forEach((b) =>
    b.setAttribute("aria-pressed", b.dataset.t === decTab));

  const list = (decTab === "on" ? on : off)
    .filter(({ r }) => !q || norm(Object.values(r).join(" ")).includes(q));
  $("pm").textContent = "الحالة بتاريخ " + slashDate(iso) + " · " + list.length + " قرار"
    + (decTab === "off" && !off.length ? " · لا توجد قرارات منتهية بهذا التاريخ." : "");

  const frag = document.createDocumentFragment();
  list.forEach(({ r, s }) => {
    const tr = el("tr");
    tr.append(
      cell("n", "الرمز", el("span", "c", r.code)),
      cell("", "السلعة", r.desc),
      cell("", "القرار", r.decision),
      cell("n", "الرسم", pct(r.rate)),
      cell("n", "النفاذ", r.start),
      cell("n", "الانتهاء", r.end),
      cell("n", "الحالة", el("span", "b " + s[1], s[0])),
    );
    frag.append(tr);
  });
  $("pb").replaceChildren(frag);
}

function drawRules() {
  const ex = RULES.exempt;
  $("rb").replaceChildren(table(
    ["القرار", "التاريخ", "الموضوع", "النفاذ", "الأثر على البيانات"],
    RULES.decisions.map((c) => ({ c }))));
  const rows = ex.codes.map((c) => ({
    c: [c[0], c[1], c[2] ? "نعم" : "لا (غير موجود بهذه الصيغة)"],
  }));
  ex.prefixes.forEach((p) => rows.push({ c: [p[0] + "…", p[1], "كل البنود"] }));
  $("eb").replaceChildren(table(["الرمز", "الوصف / المصدر", "في جدولنا؟"], rows));
}

function bindDecisions() {
  $("pq").addEventListener("input", drawDecisions);
  document.querySelectorAll("#ptab button").forEach((b) => b.addEventListener("click", () => {
    decTab = b.dataset.t;
    drawDecisions();
  }));
}
