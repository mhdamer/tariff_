"use strict";

/* ===================== 7. التنقل وربط الأحداث والتشغيل ===================== */

function show(view) {
  document.querySelectorAll(".nv").forEach((b) => {
    if (b.dataset.v === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  document.querySelectorAll(".pn").forEach((p) => { p.hidden = p.id !== view; });
  window.scrollTo({ top: 0 });
  try {
    if (view === "p") history.replaceState(null, "", "#decisions");
    else saveHash();
  } catch (e) {
    /* تجاهل */
  }
}

/** سطر المصدر وتاريخ التخليص المختصر. */
function paintMeta() {
  $("ver").textContent = "النسخة " + META.ver
    + (META.upd ? " · محدّث " + slashDate(META.upd) : "") + " · استرشادي";
  const iso = clearanceDate();
  $("dts").textContent = iso === todayIso() ? "اليوم (" + slashDate(iso) + ")" : slashDate(iso);
}

/** تغيير التاريخ يعيد حساب كل شيء: النتائج والحاسبة والقرارات. */
function onDateChange() {
  paintMeta();
  draw();
  recompute();
  drawDecisions();
}

function bindSearch() {
  const delayedRun = debounce(() => { search.shown = 40; run(); }, 250);
  $("q").addEventListener("input", () => {
    search.text = $("q").value;
    delayedRun();
  });
  document.querySelectorAll("#kind button").forEach((b) => b.addEventListener("click", () => {
    setKind(b.dataset.k);
    search.shown = 40;
    run();
  }));
  $("po").addEventListener("click", () => {
    setProt(!search.prot);
    search.shown = 40;
    run();
  });
  $("more").addEventListener("click", () => { search.shown += 60; draw(); });
  $("cl").addEventListener("click", () => copyText(location.href, $("cl")));
}

/** اختصارات: / للبحث، Esc للمسح، الأسهم للتنقل، Enter للحساب. */
function onKeydown(e) {
  if ($("help").open) return;
  const tag = document.activeElement.tagName;
  const typing = /INPUT|SELECT|TEXTAREA/.test(tag);
  const inSearch = document.activeElement === $("q");
  if (e.key === "/" && !typing) {
    show("s");
    $("q").focus();
    e.preventDefault();
  } else if (inSearch && e.key === "Escape") {
    setQuery("");
  } else if (inSearch && e.key === "ArrowDown") {
    pick(1);
    e.preventDefault();
  } else if (inSearch && e.key === "ArrowUp") {
    pick(-1);
    e.preventDefault();
  } else if (inSearch && e.key === "Enter" && search.sel >= 0) {
    const button = $("sb").rows[search.sel]?.querySelector(".go button");
    if (button) button.click();
  }
}

function init() {
  $("dt").value = todayIso();
  paintMeta();
  document.querySelectorAll(".nv").forEach((b) => b.addEventListener("click", () => show(b.dataset.v)));
  $("dt").addEventListener("input", onDateChange);
  $("hlp").addEventListener("click", () => $("help").showModal());
  $("hc").addEventListener("click", () => $("help").close());
  renderHead();
  renderExamples();
  bindSearch();
  bindCalc();
  bindDecisions();
  drawDecisions();
  drawRules();
  const view = fromHash();
  if (view === "p") show("p");
  run();
  document.addEventListener("keydown", onKeydown);
}

document.addEventListener("DOMContentLoaded", boot);
