/**
 * Lightweight natural-language search.
 *
 * Parses free text like:
 *   "I need to reach Bangalore before 8 AM with max 1 change"
 *   "fastest train from Delhi to Mumbai tomorrow"
 *   "cheapest route NDLS to SBC on monday"
 *
 * into { from, to, date, arriveBy, maxChanges, priority }.
 * No external NLU dependency — keyword + station/city matching.
 */

const { resolveStation, getStations } = require("./engine");

const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

// Colloquial name -> canonical station code.
const CITY_TO_STATION = {
  delhi: "NDLS",
  newdelhi: "NDLS",
  nizamuddin: "NZM",
  anandvihar: "ANVT",
  mumbai: "CSMT",
  bombay: "CSMT",
  bangalore: "SBC",
  bengaluru: "SBC",
  chennai: "MAS",
  madras: "MAS",
  hyderabad: "HYB",
  secunderabad: "SC",
  bhopal: "BPL",
  nagpur: "NGP",
  pune: "PUNE",
  jaipur: "JP",
  ahmedabad: "ADI",
  surat: "ST",
  vadodara: "BRC",
  agra: "AGC",
  lucknow: "LKO",
  prayagraj: "PRYJ",
  allahabad: "PRYJ",
  kanpur: "CNB",
  solapur: "SUR",
  kota: "KOTA",
  ajmer: "AII",
  warangal: "WL",
  vijayawada: "BZA",
};

function normalize(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

// Build a list of every known key (station name, code, city alias) -> code,
// sorted longest-first so we match "new delhi" before "delhi". Rebuilt lazily
// so it reflects whatever dataset is currently loaded (Supabase or embedded).
let KNOWN_KEYS = [];
let knownCount = -1;

function buildKnownKeys(stations) {
  const map = new Map();
  const codes = new Set(stations.map((s) => s.code));

  for (const s of stations) {
    add(s.code, s.code);
    add(s.name, s.code);
    if (s.city) add(s.city, s.code);
    for (const old of s.oldCodes || []) add(old, s.code);
    if (s.renamedFrom) add(s.renamedFrom, s.code);
  }
  // only include colloquial aliases whose target station actually exists
  for (const [word, code] of Object.entries(CITY_TO_STATION)) {
    if (codes.has(code)) add(word, code);
  }

  return [...map.entries()].sort((a, b) => b[0].length - a[0].length);

  function add(key, code) {
    if (key && key.trim().length >= 2 && !map.has(key.toLowerCase())) {
      map.set(key.toLowerCase(), code);
    }
  }
}

function getKnownKeys() {
  const stations = getStations();
  if (stations.length !== knownCount) {
    KNOWN_KEYS = buildKnownKeys(stations);
    knownCount = stations.length;
  }
  return KNOWN_KEYS;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Match a key inside text at word boundaries (single-word keys) or as a
 * phrase (multi-word keys). Prevents short codes like "ST" matching inside
 * "cheapeST".
 */
function findKey(text, key) {
  if (key.includes(" ")) return text.includes(key);
  return new RegExp(`(^|[^a-z0-9])${escapeRe(key)}($|[^a-z0-9])`).test(text);
}

function matchStation(text) {
  for (const token of text.split(" ")) {
    const r = resolveStation(token);
    if (r) return r.code;
  }
  return null;
}

/**
 * Find the best station match inside a span of text.
 */
function matchSpan(text) {
  const t = text.toLowerCase();
  for (const [key, code] of getKnownKeys()) {
    if (findKey(t, key)) return code;
  }
  return matchStation(text);
}

/**
 * Find every station mention in order of appearance, with positions.
 */
function collectMentions(lower) {
  const mentions = [];
  const seen = new Set();
  let pos = 0;
  while (pos < lower.length) {
    let best = null;
    for (const [key, code] of getKnownKeys()) {
      const re = key.includes(" ")
        ? null
        : new RegExp(`(^|[^a-z0-9])${escapeRe(key)}($|[^a-z0-9])`, "g");
      const idx = re ? searchIdx(lower, re, pos) : lower.indexOf(key, pos);
      if (idx === -1) continue;
      if (!best || idx < best.idx) best = { idx, key, code };
    }
    if (!best) break;
    if (!seen.has(best.code)) {
      seen.add(best.code);
      mentions.push({ pos: best.idx, code: best.code });
    }
    pos = best.idx + best.key.length;
  }
  return mentions.sort((a, b) => a.pos - b.pos).map((m) => m.code);
}

function searchIdx(text, re, from) {
  re.lastIndex = 0;
  const m = text.slice(from).match(re);
  if (!m) return -1;
  const lead = m[0][0] === " " ? 1 : 0;
  return from + m.index + lead;
}

/**
 * Determine origin / destination from the text.
 */
function extractStations(lower) {
  const mentions = collectMentions(lower);

  const fromM = lower.match(/\bfrom\s+([a-z0-9 ]+?)\s+to\b/);
  const toM = lower.match(/\bto\s+([a-z0-9 ]+)/);
  const fromM2 = lower.match(/\bfrom\s+([a-z0-9 ]+)/);
  const reachM = lower.match(/\b(?:reach|arrive(?:\s+at)?|go(?:ing)?\s+to)\s+([a-z0-9 ]+)/);

  const fromText = fromM ? fromM[1] : fromM2 ? fromM2[1] : null;
  const toText = toM ? toM[1] : reachM ? reachM[1] : null;

  let from = fromText ? matchSpan(fromText) : null;
  let to = toText ? matchSpan(toText) : null;

  const remaining = mentions.filter((c) => c !== from && c !== to);
  if (!from) from = remaining.shift() || null;
  if (!to) to = remaining.shift() || null;

  return [from, to];
}

function parseTime(text) {
  const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const mm = m[2] ? parseInt(m[2], 10) : 0;
  const ap = m[3];
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  if (h > 23) h = h % 24;
  return `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function iso(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function parseDate(text, today = new Date()) {
  if (/\btoday\b/.test(text)) return iso(today);
  if (/\btomorrow\b/.test(text)) return iso(addDays(today, 1));
  if (/\bthis weekend\b/.test(text)) return iso(addDays(today, 6));

  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    if (text.includes(DAY_NAMES[d.getDay()])) return iso(d);
  }

  const dm = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (dm) return dm[0];

  return null;
}

/**
 * Parse a natural-language query.
 */
function parseQuery(text) {
  const lower = normalize(text);
  const result = {
    from: null,
    to: null,
    date: null,
    arriveBy: null,
    maxChanges: null,
    priority: null,
    raw: text,
  };

  // priority
  if (/\b(fastest|quickest|shortest|fast)\b/.test(lower)) result.priority = "fastest";
  else if (/\b(safest|safe|reliable|least risk)\b/.test(lower)) result.priority = "safest";
  else if (/\b(cheapest|cheap|budget|affordable)\b/.test(lower)) result.priority = "cheapest";
  else if (/\b(least transfers|fewest changes|direct only|no changes|non stop)\b/.test(lower)) result.priority = "leastTransfers";

  // max changes
  const mc = lower.match(/max(?:imum)?\s+(\d+)\s+(?:change|changes|transfer|transfers)/);
  if (mc) result.maxChanges = parseInt(mc[1], 10);
  if (/\bdirect(?: only)?\b/.test(lower) || /\bno changes?\b/.test(lower) || /\bnon.?stop\b/.test(lower)) {
    result.maxChanges = 0;
  }

  // arrive-by deadline
  if (/\b(before|by)\b/.test(lower)) result.arriveBy = parseTime(lower);

  // date
  result.date = parseDate(lower);

  // stations
  const found = extractStations(lower);
  result.from = found[0] || null;
  result.to = found[1] || null;

  return result;
}

module.exports = { parseQuery };
