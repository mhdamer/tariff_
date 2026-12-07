"use strict";

/* ===================== 2. البيانات (تحميل كسول) =====================
   data/index.json: { syn, pres, p, ch: { t|g|c: [[file, lo, hi, rows]] } }
   كل أسطر الرمز الواحد في جزء واحد وبترتيبها الأصلي، فيبقى «أول سطر»
   لكل رمز كما في الإكسل. */

const SCHEMA = {
  t: ["code", "type", "desc", "status", "prot", "det", "cust", "tax"],
  g: ["code", "item", "desc", "status", "prot", "det", "origin",
      "min", "max", "unit", "cust", "tax"],
  c: ["code", "brand", "type", "desc", "year", "origin",
      "min", "max", "unit", "cust", "tax"],
};
const PROTECTION_SCHEMA =
  ["no", "code", "desc", "decision", "rate", "start", "end", "note"];

/* الحقول النصية التي تُفهرس للبحث */
const SEARCH_FIELDS = {
  t: ["code", "type", "desc", "status"],
  g: ["code", "item", "desc", "status", "origin"],
  c: ["code", "brand", "type", "desc", "origin"],
};

const SAFE_FILE = /^[\w.-]+\.json$/;

const D = { t: [], g: [], c: [], p: [] };       /* صفوف ككائنات */
const IDX = { t: [], g: [], c: [] };            /* نص مُطبَّع لكل صف */
const BY = { t: new Map(), g: new Map(), c: new Map() }; /* رمز ← فهارس */
const loaded = new Set();
const inflight = new Map();                     /* ملف ← Promise */
let SYN, PRES, CH, RULES;                          /* من index.json */
const META = { ver: "v7", upd: "" };               /* النسخة وتاريخ التحديث */

function toRow(keys, raw) {
  const row = {};
  keys.forEach((key, i) => { row[key] = raw[i]; });
  return row;
}

async function fetchJson(file) {
  if (!SAFE_FILE.test(file)) throw new Error("bad file name");
  const res = await fetch("data/" + file, { credentials: "omit" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}

/** يتحقق من شكل الجزء كاملاً قبل إدراج أي صف فيه. */
function validateChunk(kind, rows) {
  if (!Array.isArray(rows)) throw new Error("bad chunk");
  const width = SCHEMA[kind].length;
  for (const r of rows) {
    if (!Array.isArray(r) || r.length !== width || typeof r[0] !== "string") {
      throw new Error("bad row");
    }
  }
}

function ingest(kind, rows) {
  validateChunk(kind, rows);
  const keys = SCHEMA[kind];
  const fields = SEARCH_FIELDS[kind];
  for (const raw of rows) {
    const row = toRow(keys, raw);
    const index = D[kind].length;
    D[kind].push(row);
    IDX[kind].push(norm(fields.map((f) => row[f]).join(" ")));
    let group = BY[kind].get(row.code);
    if (!group) {
      group = [];
      BY[kind].set(row.code, group);
    }
    group.push(index);
  }
}

/** الأجزاء التي يتقاطع نطاقها مع [lo, hi]. */
const overlap = (kind, lo, hi) =>
  CH[kind].filter((entry) => entry[1] <= hi && entry[2] >= lo);

/** يحمّل جزءاً مرة واحدة (ذاكرة مؤقتة + منع الطلبات المكررة). */
function loadChunk(kind, entry) {
  const file = entry[0];
  let promise = inflight.get(file);
  if (!promise) {
    promise = fetchJson(file).then((rows) => {
      ingest(kind, rows);
      loaded.add(file);
    });
    promise.catch(() => inflight.delete(file)); /* يسمح بإعادة المحاولة */
    inflight.set(file, promise);
  }
  return promise;
}

async function ensure(kind, lo, hi, onProgress) {
  const todo = overlap(kind, lo, hi).filter((e) => !loaded.has(e[0]));
  let done = 0;
  if (onProgress && todo.length) onProgress(0, todo.length);
  await Promise.all(todo.map((entry) =>
    loadChunk(kind, entry).then(() => {
      if (onProgress) onProgress(++done, todo.length);
    })));
}

function ensureCodes(codes, kinds) {
  const valid = codes.filter((c) => /^\d{8}$/.test(c));
  return Promise.all(valid.flatMap((c) => kinds.map((k) => ensure(k, c, c))));
}

async function boot() {
  try {
    const index = await fetchJson("index.json");
    SYN = index.syn;
    PRES = new Set(index.pres);
    CH = index.ch;
    if (/^v\d+$/.test(index.ver)) META.ver = index.ver;
    const upd = index.upd || index.v;
    if (/^\d{4}-\d{2}-\d{2}$/.test(upd)) META.upd = upd;
    RULES = await fetchJson(index.rules);
    if (typeof RULES.cap.rate !== "number" || !Array.isArray(RULES.exempt.codes)) {
      throw new Error("bad rules");
    }
    D.p = (await fetchJson(index.p)).map((raw) => toRow(PROTECTION_SCHEMA, raw));
    buildDecisionIndex();
  } catch (e) {
    $("lt").textContent = "تعذّر تحميل البيانات. تحقق من الاتصال وأعد تحميل الصفحة.";
    return;
  }
  $("ld").hidden = true;
  $("app").hidden = false;
  init();
}
