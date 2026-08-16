/**
 * RouteFind routing engine.
 *
 * Pure-JS, self-contained and date-aware. Works against the embedded dataset
 * (see data.js) but is written so a live data feed can be dropped in later.
 *
 * Feature set implemented here:
 *   - Direct + multi-transfer (2+ changes) routing
 *   - Date / journey-day aware reasoning (train run-days + absolute datetimes)
 *   - Priority-aware scoring & ranking (fastest / safest / cheapest / least transfers)
 *   - Transfer safety score (connection buffer vs. train punctuality)
 *   - Missed-connection protection (fallback trains at each interchange)
 *   - Station intelligence (old codes, renamed stations, aliases, nearby stations)
 *   - Alternative-station routing (e.g. NDLS -> NZM / ANVT / DEC)
 *   - Explainable routing (human-readable "why" for every recommendation)
 */

const { stations: STATIC_STATIONS, trains: STATIC_TRAINS, schedule: STATIC_SCHEDULE, FARES } = require("./data");

const MIN_CONNECTION_MINUTES = 20; // hard floor for a legal transfer
const MAX_CONNECTION_MINUTES = 12 * 60; // ignore absurd overnight/multi-day waits
const MAX_RESULTS = 40; // routes returned per search
const MAX_ROUTES = 3000; // hard cap on candidate routes collected (keeps pruning O(n^2) bounded)
const MAX_STATES = 250000; // hard cap on BFS states explored (keeps real-world data responsive)
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// The active dataset. Starts as the embedded sample; `setDataset()` swaps it
// for data loaded from Supabase (or any other feed) without touching the
// routing logic.
let stations = STATIC_STATIONS;
let trains = STATIC_TRAINS;
let schedule = STATIC_SCHEDULE;
let datasetSource = "embedded";

// ---------------------------------------------------------------------------
// Lookups (rebuilt whenever the dataset changes)
// ---------------------------------------------------------------------------

const stationByCode = new Map();
const aliasMap = new Map();
const trainByNumber = new Map();
const stopsByStation = new Map();

// Colloquial / city-level names that map to a representative station.
const COLLOQUIAL = {
  delhi: "NDLS",
  newdelhi: "NDLS",
  nizamuddin: "NZM",
  anandvihar: "ANVT",
  bombay: "CSMT",
  bangalore: "SBC",
  bengaluru: "SBC",
  madras: "MAS",
  allahabad: "PRYJ",
  prayagraj: "PRYJ",
  secunderabad: "SC",
  mumbai: "CSMT",
  chennai: "MAS",
  hyderabad: "HYB",
};

function rebuildLookups() {
  stationByCode.clear();
  aliasMap.clear();
  trainByNumber.clear();
  stopsByStation.clear();

  for (const s of stations) stationByCode.set(s.code, s);

  for (const s of stations) {
    const keys = [s.code, s.name, s.city, s.state, ...(s.oldCodes || [])];
    if (s.renamedFrom) keys.push(s.renamedFrom);
    for (const k of keys) {
      if (k && !aliasMap.has(normalize(k))) aliasMap.set(normalize(k), s.code);
    }
  }

  for (const [word, code] of Object.entries(COLLOQUIAL)) {
    if (!aliasMap.has(normalize(word))) aliasMap.set(normalize(word), code);
  }

  for (const t of trains) trainByNumber.set(t.number, t);

  for (const [number, stops] of Object.entries(schedule)) {
    stops.forEach((stop, index) => {
      if (!stopsByStation.has(stop.code)) stopsByStation.set(stop.code, []);
      stopsByStation.get(stop.code).push({ trainNumber: number, stopIndex: index });
    });
  }
}
rebuildLookups();

/**
 * Replace the active dataset. `dataset` should be
 * { stations: [...], trains: [...], schedule: { number: [stops] }, source: string }
 */
function setDataset(dataset) {
  stations = dataset.stations || STATIC_STATIONS;
  trains = dataset.trains || STATIC_TRAINS;
  schedule = dataset.schedule || STATIC_SCHEDULE;
  datasetSource = dataset.source || "custom";
  rebuildLookups();
}

function getStations() {
  return stations;
}

function getTrainStops(trainNumber) {
  return schedule[trainNumber] || null;
}

function getDatasetInfo() {
  return {
    source: datasetSource,
    stationCount: stations.length,
    trainCount: trains.length,
  };
}

function normalize(str) {
  return String(str || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function toMinutes(time) {
  if (!time) return null;
  const m = String(time).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

function weekdayOf(dateStr) {
  return new Date(dateStr + "T00:00:00").getDay(); // 0 = Sunday
}

function addDays(dateStr, days) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function hasCoords(s) {
  return !!(s && typeof s.lat === "number" && typeof s.lng === "number");
}

function haversineKm(a, b) {
  if (!hasCoords(a) || !hasCoords(b)) return null;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

function nearbyStations(code) {
  const s = stationByCode.get(code);
  if (!s || !s.city || !hasCoords(s)) return [];
  return stations
    .filter((o) => o.code !== code && o.city === s.city && hasCoords(o))
    .map((o) => ({ ...o, distanceKm: haversineKm(s, o) }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

function resolveStation(input) {
  if (!input) return null;
  const code = aliasMap.get(normalize(input));
  return code ? stationByCode.get(code) : null;
}

// ---------------------------------------------------------------------------
// Date-aware train availability
// ---------------------------------------------------------------------------

/**
 * Does `train` run such that its stop at `stopIndex` (journey day `stopDay`)
 * occurs on `dateStr`?
 */
function trainRunsOnDate(train, stopDay, dateStr) {
  const sourceDate = addDays(dateStr, -(stopDay - 1));
  return train.days.includes(weekdayOf(sourceDate));
}

/**
 * Absolute datetime (Date) when `train` departs `stopIndex` on/after
 * `earliest` Date. Returns null if the train never departs within the window.
 */
function nextDeparture(train, stopIndex, earliest) {
  const stop = schedule[train.number][stopIndex];
  if (!stop.dep) return null;
  const depMin = toMinutes(stop.dep);
  const WINDOW_DAYS = 7;

  const earliestDate = earliest.toISOString().slice(0, 10);

  for (let offset = 0; offset < WINDOW_DAYS; offset++) {
    const candidateDate = addDays(earliestDate, offset);
    const sourceDate = addDays(candidateDate, -(stop.day - 1));
    if (!train.days.includes(weekdayOf(sourceDate))) continue;

    const candidate = new Date(candidateDate + "T00:00:00");
    candidate.setMinutes(candidate.getMinutes() + depMin);
    if (candidate >= earliest) return candidate;
  }
  return null;
}

function dtToDate(dt) {
  return dt.toISOString().slice(0, 10);
}

function fmtTime(dt) {
  return dt.toISOString().slice(11, 16);
}

// ---------------------------------------------------------------------------
// Scoring helpers
// ---------------------------------------------------------------------------

function fareFor(train, distanceKm) {
  const rate = FARES[train.type] || 0.5;
  return Math.max(20, Math.round((distanceKm * rate) / 10) * 10);
}

function reliabilityOf(train) {
  // 1.0 = perfectly on time, decays with average delay
  return Math.max(0.35, 1 - (train.avgDelayMin || 0) / 120);
}

function safetyLabelFor(effectiveBuffer) {
  if (effectiveBuffer < 15) return { label: "Very Risky", tone: "danger" };
  if (effectiveBuffer < 30) return { label: "Risky", tone: "danger" };
  if (effectiveBuffer < 60) return { label: "Moderate", tone: "warn" };
  if (effectiveBuffer < 90) return { label: "Safe", tone: "ok" };
  return { label: "Very Safe", tone: "great" };
}

// ---------------------------------------------------------------------------
// Route search
// ---------------------------------------------------------------------------

/**
 * Find routes from `from` to `to` on `travelDate`.
 *
 * options:
 *   maxChanges     (default 2) - max transfers allowed
 *   minConnection  (default 20)
 *   priority       used only for the "why" explanation
 *   arriveBy       "HH:MM" (optional) - filter/annotate arrival constraint
 */
function findRoutes(fromCode, toCode, travelDate, options = {}) {
  const maxChanges = options.maxChanges ?? 2;
  const minConnection = options.minConnection ?? MIN_CONNECTION_MINUTES;
  const arriveBy = options.arriveBy ? toMinutes(options.arriveBy) : null;
  const priority = options.priority || "fastest";

  const from = stationByCode.get(fromCode);
  const to = stationByCode.get(toCode);
  if (!from || !to) return { routes: [], from: null, to: null };

  const travelDateMidnight = new Date(travelDate + "T00:00:00");

  const routes = [];

  // A "leg" = { trainNumber, train, fromIdx, toIdx, depart (Date), arrive (Date),
  //             distanceKm, fromCode, toCode, fare }
  const makeLeg = (train, fromIdx, toIdx, departDate) => {
    const stops = schedule[train.number];
    const a = stops[fromIdx];
    const b = stops[toIdx];
    const arrMin = toMinutes(b.arr);
    const depMin = toMinutes(a.dep);
    if (arrMin == null || depMin == null) return null; // malformed time -> skip
    const travelMin = (b.day - a.day) * 1440 + (arrMin - depMin);
    if (travelMin < 0) return null; // data ordering error -> skip
    const arrive = new Date(departDate.getTime() + travelMin * 60000);
    const distanceKm = b.km - a.km;
    return {
      trainNumber: train.number,
      trainName: train.name,
      trainType: train.type,
      avgDelayMin: train.avgDelayMin,
      fromCode: a.code,
      fromName: stationByCode.get(a.code)?.name || a.code,
      toCode: b.code,
      toName: stationByCode.get(b.code)?.name || b.code,
      depart: departDate,
      arrive,
      departTime: fmtTime(departDate),
      arriveTime: fmtTime(arrive),
      distanceKm,
      fare: fareFor(train, distanceKm),
    };
  };

  // BFS over (station, arrivalDate, legs). Each state expands to any train that
  // departs that station after the previous arrival + minConnection. Bounded so
  // a full national timetable stays responsive.
  const startState = { station: fromCode, time: travelDateMidnight, legs: [] };
  const queue = [startState];
  let statesExplored = 0;

  while (queue.length) {
    const state = queue.shift();
    statesExplored++;
    if (statesExplored > MAX_STATES) break;

    const usedTrains = new Set(state.legs.map((l) => l.trainNumber));
    const visitedStations = new Set(state.legs.map((l) => l.fromCode));

    // We've reached the destination -> record a route.
    if (state.station === toCode && state.legs.length > 0) {
      routes.push(buildRoute(state, from, to, priority, arriveBy));
      if (routes.length >= MAX_ROUTES) break;
      continue;
    }
    if (state.legs.length > maxChanges) continue; // transfers = legs - 1

    const departuresHere = stopsByStation.get(state.station) || [];
    for (const { trainNumber, stopIndex } of departuresHere) {
      if (usedTrains.has(trainNumber)) continue;
      const train = trainByNumber.get(trainNumber);
      if (!train) continue;

      const isFirstLeg = state.legs.length === 0;
      const earliest =
        isFirstLeg ? state.time : new Date(state.time.getTime() + minConnection * 60000);

      const boardTime = nextDeparture(train, stopIndex, earliest);
      if (!boardTime) continue;

      // On the first leg, force departure on the travel date itself.
      if (isFirstLeg && dtToDate(boardTime) !== travelDate) continue;

      // Don't allow absurdly long waits between trains.
      if (!isFirstLeg && boardTime - state.time > MAX_CONNECTION_MINUTES * 60000) continue;

      // Skip "shuttle" transfers that only hop within the origin/destination city.
      if (!isFirstLeg) {
        const s = stationByCode.get(state.station);
        if (s && (s.city === from.city || s.city === to.city)) continue;
      }

      const stops = schedule[trainNumber];
      for (let j = stopIndex + 1; j < stops.length; j++) {
        if (!stops[j].arr) continue; // must be a stop the train actually arrives at
        // Skip within-city shuttle hops (e.g. NDLS -> NZM) — those belong to the
        // "alternative station" feature, not a transfer.
        const aSt = stationByCode.get(state.station);
        const bSt = stationByCode.get(stops[j].code);
        if (aSt && bSt && aSt.city === bSt.city && aSt.code !== bSt.code) continue;

        // Avoid cycles (revisiting a station already passed through).
        if (!isFirstLeg && visitedStations.has(stops[j].code)) continue;

        const leg = makeLeg(train, stopIndex, j, boardTime);
        if (!leg) continue;

        queue.push({
          station: leg.toCode,
          time: leg.arrive,
          legs: [...state.legs, leg],
        });
      }
    }
  }

  // Score, annotate and dedupe.
  const annotated = routes
    .map((r) => annotate(r, priority, arriveBy))
    .filter((r) => (arriveBy == null ? true : r.arrivalMinutes <= arriveBy));

  const unique = dedupe(annotated);

  return { routes: unique, from, to };
}

function buildRoute(state, from, to, priority, arriveBy) {
  const legs = state.legs;
  const first = legs[0];
  const last = legs[legs.length - 1];

  const waiting = legs
    .slice(1)
    .reduce((sum, leg, i) => sum + Math.round((leg.depart - legs[i].arrive) / 60000), 0);

  const duration = Math.round((last.arrive - first.depart) / 60000);
  const cost = legs.reduce((sum, l) => sum + l.fare, 0);

  const connections = legs.slice(1).map((leg, i) => {
    const prev = legs[i];
    const buffer = Math.round((leg.depart - prev.arrive) / 60000);
    const effectiveBuffer = buffer - Math.round(prev.avgDelayMin * 0.6);
    const { label, tone } = safetyLabelFor(effectiveBuffer);
    return {
      stationCode: leg.fromCode,
      stationName: leg.fromName,
      trainNumber: leg.trainNumber,
      arrivalTime: prev.arriveTime,
      departureTime: leg.departTime,
      bufferMinutes: buffer,
      effectiveBufferMinutes: effectiveBuffer,
      safetyLabel: label,
      safetyTone: tone,
    };
  });

  return {
    routeType: legs.length === 1 ? "direct" : "connection",
    changes: legs.length - 1,
    legs,
    connections,
    waitingMinutes: waiting,
    totalDurationMinutes: duration,
    costEstimate: cost,
    departTime: first.departTime,
    arriveTime: last.arriveTime,
    departDate: dtToDate(first.depart),
    arriveDate: dtToDate(last.arrive),
    arrivalDayOffset: Math.round((last.arrive - first.depart) / 86400000),
    arrivalMinutes: toMinutes(last.arriveTime), // time-of-day on arrival
    fromCode: from.code,
    fromName: from.name,
    toCode: to.code,
    toName: to.name,
  };
}

function annotate(route, priority, arriveBy) {
  const changes = route.changes;
  let safety = 100;

  if (changes > 0) safety -= changes * 9;

  for (const c of route.connections) {
    const eb = c.effectiveBufferMinutes;
    if (eb < 15) safety -= 30;
    else if (eb < 30) safety -= 20;
    else if (eb < 60) safety -= 10;
    else if (eb < 90) safety -= 4;
  }

  for (const leg of route.legs) {
    const rel = reliabilityOf(trainByNumber.get(leg.trainNumber));
    safety -= (1 - rel) * 30;
  }

  route.safetyScore = Math.max(0, Math.min(100, Math.round(safety)));

  // Missed-connection protection: fallback trains at each interchange.
  for (const c of route.connections) {
    c.fallbacks = findFallbacks(c.stationCode, route.toCode, c.departureTime, c.trainNumber);
  }

  route.why = explain(route, priority, arriveBy);
  return route;
}

/**
 * Alternative trains from `station` to `dest` departing after `departureTime`,
 * used to recover when the incoming train is missed / delayed.
 */
function findFallbacks(stationCode, destCode, departureTime, excludeTrain) {
  const candidates = [];
  const fromDep = toMinutes(departureTime);
  const departuresHere = stopsByStation.get(stationCode) || [];

  for (const { trainNumber, stopIndex } of departuresHere) {
    if (trainNumber === excludeTrain) continue;
    const train = trainByNumber.get(trainNumber);
    const stops = schedule[trainNumber];
    const destIdx = stops.findIndex((s) => s.code === destCode && s.day >= stops[stopIndex].day);
    const stop = stops[stopIndex];

    if (destIdx === -1 || !stop.dep) continue;

    // absolute minutes since the interchange departure day
    const depMin = (stop.day - 1) * 1440 + toMinutes(stop.dep);
    const arr = stops[destIdx];
    const arrMin = (arr.day - 1) * 1440 + toMinutes(arr.arr);

    // only trains departing within 6h after the primary connection
    if (depMin < fromDep || depMin > fromDep + 360) continue;

    candidates.push({
      trainNumber,
      trainName: train.name,
      trainType: train.type,
      departureTime: stop.dep,
      arrivalTime: arr.arr,
      avgDelayMin: train.avgDelayMin,
    });
  }

  candidates.sort((a, b) => toMinutes(a.departureTime) - toMinutes(b.departureTime));
  return candidates.slice(0, 3);
}

/**
 * Remove routes that are strictly dominated: another route with fewer (or equal)
 * changes that arrives no later and departs no earlier.
 */
function pruneDominated(routes) {
  return routes.filter((r) => {
    return !routes.some(
      (o) =>
        o !== r &&
        o.changes <= r.changes &&
        o.totalDurationMinutes <= r.totalDurationMinutes &&
        o.arriveTime <= r.arriveTime &&
        (o.changes < r.changes || o.totalDurationMinutes < r.totalDurationMinutes)
    );
  });
}

/**
 * Multiple interchanges on the *same* set of trains produce identical timings.
 * Collapse them to a single representative (best safety buffer, then cheapest).
 */
function collapseSameTrains(routes) {
  const groups = new Map();
  for (const r of routes) {
    const key = `${r.legs.map((l) => l.trainNumber).join("+")}|${r.departTime}|${r.arriveTime}`;
    if (!groups.has(key)) {
      groups.set(key, r);
    } else {
      const prev = groups.get(key);
      if (
        r.safetyScore > prev.safetyScore ||
        (r.safetyScore === prev.safetyScore && r.costEstimate < prev.costEstimate)
      ) {
        groups.set(key, r);
      }
    }
  }
  return [...groups.values()];
}

/**
 * Drop routes that travel away from the destination (backtracking), e.g.
 * Solapur -> Bengaluru -> Delhi when the destination is north of the origin.
 */
function pruneBacktracking(routes, dest) {
  if (!dest) return routes;
  return routes.filter((r) => {
    return r.legs.every((leg) => {
      const a = stationByCode.get(leg.fromCode);
      const b = stationByCode.get(leg.toCode);
      if (!a || !b || !hasCoords(a) || !hasCoords(b) || !hasCoords(dest)) return true;
      // Tolerance allows legitimate hub detours (e.g. Jaipur -> Delhi) while
      // rejecting true backtracking (e.g. Solapur -> Bengaluru en route to Delhi).
      return haversineKm(b, dest) <= haversineKm(a, dest) + 250;
    });
  });
}

function dedupe(routes) {
  const seen = new Set();
  const out = [];
  for (const r of routes) {
    const key = r.legs.map((l) => `${l.trainNumber}:${l.fromCode}>${l.toCode}`).join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Explainability
// ---------------------------------------------------------------------------

function explain(route, priority, arriveBy) {
  const why = [];
  const dur = fmtDuration(route.totalDurationMinutes);

  if (route.routeType === "direct") {
    why.push("Direct train with no transfers — the lowest-risk option.");
  } else {
    why.push(`${route.changes} transfer${route.changes > 1 ? "s" : ""} — ${dur} total travel time.`);
  }

  if (route.connections.length) {
    for (const c of route.connections) {
      const tone = c.safetyTone;
      const desc =
        tone === "great" || tone === "ok"
          ? `comfortable ${c.bufferMinutes} min buffer at ${c.stationName} (${c.safetyLabel.toLowerCase()})`
          : `tight ${c.bufferMinutes} min buffer at ${c.stationName} (${c.safetyLabel.toLowerCase()})`;
      why.push(`Transfer at ${c.stationName}: ${desc}.`);
    }
  }

  const label = route.safetyScore >= 80 ? "low risk" : route.safetyScore >= 55 ? "moderate risk" : "higher risk";
  why.push(`Transfer safety ${route.safetyScore}/100 — ${label}.`);

  if (arriveBy != null) {
    if (route.arrivalMinutes <= arriveBy) {
      why.push(`Arrives before your ${fmtClock(arriveBy)} deadline.`);
    } else {
      why.push(`Arrives after your ${fmtClock(arriveBy)} deadline — consider an earlier departure.`);
    }
  }

  why.push(`Estimated fare ₹${route.costEstimate}.`);

  return why;
}

// ---------------------------------------------------------------------------
// Ranking & comparison
// ---------------------------------------------------------------------------

const PRIORITIES = {
  fastest: {
    label: "Fastest",
    icon: "⚡",
    compare: (a, b) => a.totalDurationMinutes - b.totalDurationMinutes,
  },
  safest: {
    label: "Safest",
    icon: "🛡️",
    compare: (a, b) => b.safetyScore - a.safetyScore || a.totalDurationMinutes - b.totalDurationMinutes,
  },
  cheapest: {
    label: "Cheapest",
    icon: "💰",
    compare: (a, b) => a.costEstimate - b.costEstimate || a.totalDurationMinutes - b.totalDurationMinutes,
  },
  leastTransfers: {
    label: "Least Transfers",
    icon: "🔁",
    compare: (a, b) => a.changes - b.changes || a.totalDurationMinutes - b.totalDurationMinutes,
  },
};

function sortRoutes(routes, priority) {
  const key = PRIORITIES[priority] ? priority : "fastest";
  return [...routes].sort(PRIORITIES[key].compare);
}

/**
 * Build a full result payload (comparison + ranked routes + station intel).
 */
function buildResult(fromCode, toCode, travelDate, options = {}) {
  const priority = options.priority || "fastest";
  const { routes, from, to } = findRoutes(fromCode, toCode, travelDate, options);
  const ranked = sortRoutes(
    collapseSameTrains(pruneDominated(pruneBacktracking(routes, to))),
    priority
  ).slice(0, MAX_RESULTS);

  const comparison = {};
  for (const [key, meta] of Object.entries(PRIORITIES)) {
    const winner = sortRoutes(routes, key)[0];
    comparison[key] = winner
      ? {
          label: meta.label,
          icon: meta.icon,
          routeId: routeId(winner),
          durationMinutes: winner.totalDurationMinutes,
          costEstimate: winner.costEstimate,
          safetyScore: winner.safetyScore,
          changes: winner.changes,
          departTime: winner.departTime,
          arriveTime: winner.arriveTime,
        }
      : null;
  }

  // Station intelligence + alternative stations (both endpoints).
  const alternativeOrigins = nearbyStations(fromCode).map((s) => ({
    ...s,
    directTrains: countDirectTrains(s.code, toCode, travelDate),
  }));
  const alternativeDestinations = nearbyStations(toCode).map((s) => ({
    ...s,
    directTrains: countDirectTrains(fromCode, s.code, travelDate),
  }));

  return {
    from: stationSummary(from),
    to: stationSummary(to),
    date: travelDate,
    day: DAY_NAMES[weekdayOf(travelDate)],
    priority,
    count: ranked.length,
    routes: ranked,
    comparison,
    alternativeOrigins,
    alternativeDestinations,
  };
}

function countDirectTrains(a, b, dateStr) {
  const departures = stopsByStation.get(a) || [];
  let n = 0;
  for (const { trainNumber, stopIndex } of departures) {
    const train = trainByNumber.get(trainNumber);
    const stops = schedule[trainNumber];
    if (!trainRunsOnDate(train, stops[stopIndex].day, dateStr)) continue;
    if (stops.findIndex((s, i) => i > stopIndex && s.code === b) !== -1) n++;
  }
  return n;
}

function routeId(route) {
  return route.legs.map((l) => `${l.trainNumber}:${l.fromCode}>${l.toCode}`).join("|");
}

function stationSummary(s) {
  if (!s) return null;
  return {
    code: s.code,
    name: s.name,
    city: s.city,
    state: s.state,
    oldCodes: s.oldCodes || [],
    renamedFrom: s.renamedFrom,
    nearby: nearbyStations(s.code).map((n) => ({ code: n.code, name: n.name, distanceKm: n.distanceKm })),
  };
}

function fmtDuration(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtClock(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

module.exports = {
  resolveStation,
  nearbyStations,
  findRoutes,
  buildResult,
  sortRoutes,
  setDataset,
  getStations,
  getTrainStops,
  getDatasetInfo,
  PRIORITIES,
  DAY_NAMES,
  stationByCode,
  trainByNumber,
};
