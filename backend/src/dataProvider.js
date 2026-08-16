/**
 * Data provider.
 *
 * Loads the railway dataset from Supabase (stations / trains / train_stops)
 * and transforms it into the shape the routing engine expects. Falls back to
 * the embedded sample dataset (data.js) when Supabase isn't configured, when
 * it fails, or when it returns no rows — so the app always runs.
 *
 * Because the original schema only stores station_code / station_name (no
 * coordinates), we merge in a small static metadata table for known stations
 * so features like "nearby stations" and fare-by-distance still work where
 * possible, and degrade gracefully everywhere else.
 */

const { setDataset, getDatasetInfo } = require("./engine");
const { stations: STATIC_STATIONS, FARES: STATIC_FARES } = require("./data");

const DEFAULT_DELAY = {
  Rajdhani: 12,
  Shatabdi: 8,
  VandeBharat: 6,
  Duronto: 15,
  Superfast: 25,
  Express: 35,
  Mail: 40,
};

function deriveType(name) {
  const n = String(name || "").toLowerCase();
  if (n.includes("vande bharat") || n.includes("tejas")) return "VandeBharat";
  if (n.includes("rajdhani")) return "Rajdhani";
  if (n.includes("shatabdi")) return "Shatabdi";
  if (n.includes("duronto")) return "Duronto";
  if (n.includes("sampark kranti") || n.includes("superfast") || n.includes("sf express")) return "Superfast";
  if (n.includes("mail")) return "Mail";
  if (n.includes("express")) return "Express";
  return "Express";
}

function numOrUndef(v) {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function normTime(t) {
  if (t == null || t === "") return null;
  return String(t).slice(0, 5); // "HH:MM[:SS]" -> "HH:MM"
}

function parseDays(v) {
  if (v == null) return [0, 1, 2, 3, 4, 5, 6];
  if (Array.isArray(v)) {
    const nums = v.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    return nums.length ? [...new Set(nums)] : [0, 1, 2, 3, 4, 5, 6];
  }
  const s = String(v).trim();
  if (!s) return [0, 1, 2, 3, 4, 5, 6];
  if (s.includes(",")) {
    const nums = s.split(",").map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    return nums.length ? [...new Set(nums)] : [0, 1, 2, 3, 4, 5, 6];
  }
  if (/^[0-6]+$/.test(s) && s.length <= 7) {
    return [...new Set([...s].map(Number))];
  }
  return [0, 1, 2, 3, 4, 5, 6];
}

function hasCoords(s) {
  return !!(s && typeof s.lat === "number" && typeof s.lng === "number");
}

function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

async function fetchAllPages(supabase, from, select) {
  const rows = [];
  const PAGE = 1000;
  let start = 0;
  for (;;) {
    const { data, error } = await supabase.from(from).select(select).range(start, start + PAGE - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE) break;
    start += PAGE;
  }
  return rows;
}

function buildStations(stationsRows, stopsRows) {
  const meta = new Map(STATIC_STATIONS.map((s) => [s.code, s]));
  const out = [];

  for (const r of stationsRows) {
    const code = String(r.station_code || "").toUpperCase();
    if (!code) continue;
    const m = meta.get(code) || {};
    out.push({
      code,
      name: r.station_name || m.name || code,
      city: r.city || m.city || "",
      state: r.state || m.state || "",
      lat: numOrUndef(r.lat ?? r.latitude),
      lng: numOrUndef(r.lng ?? r.longitude ?? r.lon),
      oldCodes: m.oldCodes || (r.old_codes ? [r.old_codes] : []),
      renamedFrom: m.renamedFrom || r.renamed_from || null,
    });
  }

  // Ensure every station code appearing in train_stops resolves to a station.
  const seen = new Set(out.map((s) => s.code));
  for (const s of stopsRows) {
    const code = String(s.station_code || "").toUpperCase();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    const m = meta.get(code) || {};
    out.push({
      code,
      name: s.station_name || m.name || code,
      city: m.city || "",
      state: m.state || "",
      lat: m.lat,
      lng: m.lng,
      oldCodes: m.oldCodes || [],
      renamedFrom: m.renamedFrom || null,
    });
  }

  return out;
}

function buildTrains(trainsRows) {
  return trainsRows.map((r) => {
    const name = r.train_name || "";
    const type = r.type || r.train_type || deriveType(name);
    return {
      number: String(r.train_number),
      name,
      type,
      source: r.source ? String(r.source).toUpperCase() : null,
      destination: r.destination ? String(r.destination).toUpperCase() : null,
      distance: numOrUndef(r.distance),
      totalTime: r.total_time || null,
      days: parseDays(r.days ?? r.running_days ?? r.run_days ?? r.frequency ?? r.freq),
      avgDelayMin: numOrUndef(r.avg_delay_min ?? r.avg_delay ?? r.avgDelayMin) ?? DEFAULT_DELAY[type] ?? 30,
    };
  });
}

function buildSchedule(stopsRows) {
  const groups = new Map();

  for (const r of stopsRows) {
    const num = String(r.train_number);
    if (!groups.has(num)) groups.set(num, []);
    groups.get(num).push({
      code: String(r.station_code || "").toUpperCase(),
      arr: normTime(r.arrival),
      dep: normTime(r.departure),
      day: Number(r.journey_day) || 1,
      seq: Number(r.sequence) || 0,
    });
  }

  const schedule = {};
  for (const [num, stops] of groups) {
    stops.sort((a, b) => a.seq - b.seq);
    for (const s of stops) delete s.seq;
    schedule[num] = stops;
  }
  return schedule;
}

function transform(stationsRows, trainsRows, stopsRows) {
  const stations = buildStations(stationsRows, stopsRows);
  const trains = buildTrains(trainsRows);
  const schedule = buildSchedule(stopsRows);

  const coordByCode = new Map();
  for (const s of stations) if (hasCoords(s)) coordByCode.set(s.code, s);
  const distByNum = new Map(trains.map((t) => [t.number, t.distance]));

  // Cumulative distance per stop (km): haversine where coordinates are known,
  // otherwise prorated from the train's total distance.
  for (const [num, stops] of Object.entries(schedule)) {
    const total = distByNum.get(num);
    let cum = 0;
    stops.forEach((s, i) => {
      if (i === 0) {
        s.km = 0;
        return;
      }
      const prev = stops[i - 1];
      const pa = coordByCode.get(prev.code);
      const pb = coordByCode.get(s.code);
      const seg =
        hasCoords(pa) && hasCoords(pb)
          ? haversineKm(pa, pb)
          : total && stops.length > 1
          ? total / (stops.length - 1)
          : 0;
      cum += seg;
      s.km = Math.round(cum);
    });
  }

  return { stations, trains, schedule, source: "supabase" };
}

async function loadFromSupabase(supabase) {
  const stationsRows = await fetchAllPages(supabase, "stations", "*");
  const trainsRows = await fetchAllPages(supabase, "trains", "*");
  const stopsRows = await fetchAllPages(supabase, "train_stops", "*");

  if (!trainsRows.length || !stopsRows.length) {
    throw new Error("Supabase returned empty trains/train_stops");
  }

  return transform(stationsRows, trainsRows, stopsRows);
}

async function initialize() {
  const supabase = require("./db");
  if (supabase) {
    try {
      const dataset = await loadFromSupabase(supabase);
      if (dataset.trains.length) {
        setDataset(dataset);
        console.log(
          `[data] Loaded from Supabase: ${dataset.stations.length} stations, ${dataset.trains.length} trains`
        );
        return getDatasetInfo();
      }
    } catch (err) {
      console.error("[data] Supabase load failed — using embedded fallback:", err.message);
    }
  } else {
    console.log("[data] SUPABASE_URL not set — using embedded sample dataset");
  }

  // embedded fallback is already the engine default
  return getDatasetInfo();
}

module.exports = { initialize, transform };
