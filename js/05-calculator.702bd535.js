"use strict";

/* ===================== 4. منطق الحاسبة (بلا واجهة) =====================
   resolve و computeDuties هما معادلات الإكسل v7 نفسها. لا تُعدَّل إلا بعد
   مطابقة الإكسل صفاً بصف (tests/compare_excel.py). */

const WARN_DAYS = 90;

/** عدد أسطر التسعيرة للرمز. أكثر من سطر ⇒ اختيار الصنف إلزامي (pos ≥ 0). */
const rowCount = (kind, c8) => (BY[kind].get(c8) || []).length;

/** مصدر واحد لحل الرمز إلى وصف ونسب: التعريفة ثم التسعيرة ثم قرارات الحماية. */
function resolve(c8, isCar, pos, ctx) {
  const kind = isCar ? "c" : "g";
  const group = BY[kind].get(c8);
  /* الرسوم والضرائب والحماية واحدة لكل أسطر الرمز، والسطر يحدد السعر المرجعي
     والوحدة والوصف فقط؛ لذلك لا احتساب قبل اختيار السطر. */
  const needSelect = !!group && group.length > 1 && !(pos >= 0);
  const G = group && !needSelect ? D[kind][group[Math.min(pos, group.length - 1)]]
    : group ? D[kind][group[0]] : null;
  const tIdx = BY.t.get(c8);
  const T = tIdx ? D.t[tIdx[0]] : null;
  const inDecisions = PD.has(c8);

  if (isCar) {
    const base = G ? G.cust : 0.15;
    const e = effectiveCustoms("c", c8, base, ctx);
    return {
      found: !!G, tariff: true, needSelect,
      desc: G ? G.desc : null, descT: G ? G.desc : null,
      unit: G ? G.unit : "عدد",
      ref: G && !needSelect ? [G.min, G.max] : null,
      cust: e.rate, baseCust: e.base, rule: e.rule, ruleLabel: e.label,
      tax: G ? G.tax : 0.03,
      pr: 0, status: "غير خاضع",
    };
  }

  const pr = protectionAt(c8, ctx.date);
  let status = "غير خاضع";
  if (pr > 0) {
    const top = D.p.find((r) => r.code === c8 && !String(r.no).startsWith("دائم"));
    status = "خاضع لحماية المنتج" + (top ? " — " + top.decision : "");
  } else if (T && !inDecisions) {
    status = T.det ? T.status + " — " + T.det : T.status;
  } else if (inDecisions && activeDecisions(c8, ctx.date, "perm").length === 0) {
    status = "لا قرار حماية ساري بتاريخ التخليص";
  }

  const tableBase = T ? T.cust : G ? G.cust : 0.15;
  const e = effectiveCustoms("g", c8, tableBase, ctx);
  const P = D.p.find((r) => r.code === c8);
  return {
    found: !!(T || G || P), tariff: !!T, needSelect,
    desc: G ? G.desc : T ? T.desc : P ? P.desc : null,
    descT: T ? T.desc : G ? G.desc : P ? P.desc : null,
    unit: G ? G.unit : "كيلو غرام",
    ref: G && !needSelect ? [G.min, G.max] : null,
    cust: e.rate, baseCust: tableBase, effBase: e.base,
    rule: e.rule, ruleLabel: e.label,
    tax: T ? T.tax : G ? G.tax : 0.03,
    pr, status,
  };
}

/** القيمة المعتمدة والرسوم.
    basis "max": الأعلى بين الفاتورة والسعر المرجعي بعد التخفيض (حاسبة الإكسل المفردة).
    basis "inv": سعر الفاتورة فقط (حاسبة الشحنة المتعددة في الإكسل). */
function computeDuties(R, input) {
  const avg = R.ref ? (R.ref[0] + R.ref[1]) / 2 : input.price;
  const after = avg * (1 - input.discount);
  const value = input.basis === "inv"
    ? input.qty * input.price
    : input.qty * Math.max(input.price, after);
  const dCust = value * R.cust;
  const dTax = value * R.tax;
  const dProt = value * R.pr;
  const dEx = value * input.exRate;
  const total = dCust + dTax + dProt + dEx;
  return { after, value, dCust, dTax, dProt, dEx, total, iqd: total * input.fx };
}

/* ===================== أسباب الرسوم بجملة واحدة ===================== */

const daysBetween = (fromIso, toIso) =>
  Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 864e5);

/** قرارات الحماية السارية للرمز بتاريخ التخليص، مع تاريخ انتهاء كل منها. */
function protectionInfo(code, iso) {
  const addOn = new Set(RULES.permanent.addOn);
  return D.p.filter((r) => r.code === code).map((r) => {
    const perm = String(r.no).startsWith("دائم");
    const from = dashDate(r.start);
    const until = perm ? FAR_FUTURE : dashDate(r.end) || FAR_FUTURE;
    return { rate: r.rate, decision: r.decision, from, until, perm, add: perm && addOn.has(code) };
  }).filter((d) => d.from && d.from <= iso && iso <= d.until && (!d.perm || d.add));
}

/** جمل قصيرة تشرح كل رسم، وتنبيه إن قرب انتهاء قرار. {t: نص، w: تنبيه؟} */
/** جملة الرسم الكمركي، مثل: «رسم دائم 30% ← سقف 5% (قرار 677، من 2026/12/01)». */
function customsLine(R) {
  const base = R.effBase ?? R.baseCust;
  const perm = String(R.ruleLabel).startsWith("رسم دائم");
  const head = perm ? "رسم دائم " : "الرسم الكمركي ";
  switch (R.rule) {
    case "cap":
      return head + pct(base) + " ← سقف " + pct(R.cust) + " (قرار 677، من " + slashDate(RULES.cap.from) + ")";
    case "perm":
      return "رسم دائم " + pct(R.cust) + " (يحل محل الرسم العادي، أقل من السقف)";
    case "exempt":
      return "معفى " + pct(R.cust) + " بدل " + pct(base) + " (" + R.ruleLabel + ")";
    case "industrial":
      return "مادة أولية " + pct(R.cust) + " بدل " + pct(base) + " (قرار 433، من " + slashDate(RULES.industrial.from) + ")";
    default:
      return "الرسم الكمركي " + pct(R.cust) + " (" + R.ruleLabel + ")";
  }
}

function whyLines(R, code, isCar, input) {
  const out = [{ t: customsLine(R) }];
  if (R.rule === "exempt") {
    const left = daysBetween(input.date, RULES.exempt.until);
    if (left <= WARN_DAYS) {
      out.push({ t: "⚠ الإعفاء ينتهي " + slashDate(RULES.exempt.until) + " (بعد " + left + " يوماً)", w: true });
    }
  }
  if (!isCar && R.pr > 0) {
    /* عند تعدد قرارات الحماية يُطبَّق الأعلى، والرسوم الإضافية تُجمع (كما في protectionAt) */
    const info = protectionInfo(code, input.date);
    const top = info.filter((d) => !d.perm).sort((a, b) => b.rate - a.rate).slice(0, 1);
    top.concat(info.filter((d) => d.add)).forEach((d) => {
      const end = d.until === FAR_FUTURE ? "دائم" : "ساري حتى " + slashDate(d.until);
      out.push({ t: (d.add ? "رسم إضافي " : "حماية المنتج ") + pct(d.rate) + " (" + d.decision + "، " + end + ")" });
      if (d.until !== FAR_FUTURE) {
        const left = daysBetween(input.date, d.until);
        if (left <= WARN_DAYS) {
          out.push({ t: "⚠ قرار الحماية ينتهي " + slashDate(d.until) + " (بعد " + left + " يوماً)", w: true });
        }
      }
    });
  }
  out.push({ t: "الأمانات الضريبية " + pct(R.tax) + (input.exRate ? " + دعم التصدير " + pct(input.exRate) : "") });
  return out;
}

/** جملة أساس القيمة لسطر محسوب. */
function basisLine(R, input, d) {
  if (input.basis === "inv") return "القيمة حسب سعر الفاتورة فقط";
  if (!R.ref) return "القيمة حسب الفاتورة (لا سعر مرجعي في التسعيرة)";
  return "القيمة = الأعلى بين الفاتورة (" + num(input.price) + " $) والتسعيرة بعد تخفيض "
    + pct(input.discount) + " (" + num(d.after) + " $) للوحدة";
}

/* ===================== منتقي الصنف / المنشأ =====================
   الرقم المعروض هو ترتيب السطر داخل الرمز (1، 2، 3…) كما في الإكسل. */

const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n) + "…" : String(s));

function orgLabel(kind, row, n) {
  const digits = kind === "c" ? 0 : 2;
  const name = kind === "c"
    ? cut(row.desc || [row.brand, row.type].join(" "), 70) + (row.year ? " · " + row.year : "")
    : row.item;
  return n + " · " + (name ? name + " — " : "") + (row.origin || "غير محدد") + " | "
    + num(row.min, digits) + " – " + num(row.max, digits);
}

let pickerSeq = 0;

/** يبني المنتقي: قائمة منسدلة حتى 10 أسطر، وبحث + قائمة لما فوقها. */
function buildPicker(kind, indices, pos, filter, onPick) {
  const id = "pk" + ++pickerSeq;
  const wrap = el("div", "pk");
  const label = el("label", "", "الصنف / المنشأ (إلزامي) · عدد الخيارات " + indices.length);
  label.htmlFor = id;
  const labels = indices.map((ri, i) => orgLabel(kind, D[kind][ri], i + 1));

  if (indices.length <= 10) {
    const select = el("select");
    select.id = id;
    const blank = el("option", "", "— اختر الصنف / المنشأ —");
    blank.value = "-1";
    select.append(blank);
    labels.forEach((text, i) => {
      const o = el("option", "", text);
      o.value = String(i);
      select.append(o);
    });
    select.value = String(pos);
    select.addEventListener("change", () => onPick(Number(select.value)));
    wrap.append(label, select);
    return wrap;
  }

  const input = el("input");
  input.id = id;
  input.type = "search";
  input.autocomplete = "off";
  input.placeholder = "رقم الصنف (1–" + indices.length + ") أو كلمة للبحث";
  const list = el("div", "pkl");
  list.setAttribute("role", "listbox");
  const chosen = el("div", "pks");
  const texts = indices.map((ri, i) => norm(labels[i] + " " + (D[kind][ri].desc || "")));
  let current = pos;

  const showChosen = () => {
    chosen.textContent = current >= 0 ? "✔ " + labels[current] : "";
  };
  const choose = (i) => {
    current = i;
    showChosen();
    render();
    onPick(i);
  };
  function render() {
    const q = norm(input.value);
    let matches;
    if (/^\d+$/.test(q)) {
      const n = Number(q);
      matches = n >= 1 && n <= indices.length ? [n - 1] : [];
    } else {
      const words = q.split(" ").filter(Boolean);
      matches = [];
      texts.forEach((t, i) => { if (words.every((w) => t.includes(w))) matches.push(i); });
    }
    const shown = matches.slice(0, 60).map((i) => {
      const b = el("button", "", labels[i]);
      b.type = "button";
      b.setAttribute("role", "option");
      b.setAttribute("aria-selected", i === current);
      b.addEventListener("click", () => choose(i));
      return b;
    });
    if (!matches.length) shown.push(el("span", "mu", "لا يوجد صنف مطابق. اكتب رقماً أو كلمة أخرى."));
    if (matches.length > 60) shown.push(el("span", "mu", "و " + (matches.length - 60) + " أخرى. ضيّق البحث."));
    list.replaceChildren(...shown);
  }
  input.addEventListener("input", () => {
    const q = norm(input.value);
    if (/^\d+$/.test(q) && Number(q) >= 1 && Number(q) <= indices.length) {
      choose(Number(q) - 1);
    } else {
      render();
    }
  });
  /* يبدأ مُرشَّحاً بكلمات البحث إن طابقت شيئاً */
  if (filter) {
    input.value = filter;
    const words = norm(filter).split(" ");
    if (!texts.some((t) => words.every((w) => t.includes(w)))) input.value = "";
  }
  if (current >= 0 && !input.value) input.value = String(current + 1);
  showChosen();
  render();
  wrap.append(label, input, chosen, list);
  return wrap;
}
