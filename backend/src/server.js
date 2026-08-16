require("dotenv").config();

const express = require("express");
const cors = require("cors");

const {
  resolveStation,
  nearbyStations,
  buildResult,
  getTrainStops,
  getDatasetInfo,
  PRIORITIES,
  DAY_NAMES,
  stationByCode,
  trainByNumber,
} = require("./engine");
const { parseQuery } = require("./nlp");
const { initialize } = require("./dataProvider");

const app = express();

app.use(cors());
app.use(express.json());

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

app.get("/api/health", (req, res) => {
  res.json({ success: true, message: "RouteFind backend is running" });
});

// ---------------------------------------------------------------------------
// Stations
// ---------------------------------------------------------------------------

app.get("/api/stations/search", (req, res) => {
  const query = (req.query.q || "").trim();
  if (query.length < 2) {
    return res.status(400).json({
      success: false,
      message: "Please provide at least 2 characters",
    });
  }

  const q = query.toLowerCase();
  const results = [];

  for (const s of stationByCode.values()) {
    const haystack = [
      s.code,
      s.name,
      s.city,
      s.state,
      ...(s.oldCodes || []),
      s.renamedFrom,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    if (haystack.includes(q)) {
      results.push({
        station_code: s.code,
        station_name: s.name,
        city: s.city,
        state: s.state,
        renamed_from: s.renamedFrom,
        old_codes: s.oldCodes || [],
      });
    }
  }

  results.sort((a, b) => {
    const aExact = a.station_code.toLowerCase() === q || a.station_name.toLowerCase() === q;
    const bExact = b.station_code.toLowerCase() === q || b.station_name.toLowerCase() === q;
    if (aExact && !bExact) return -1;
    if (bExact && !aExact) return 1;
    return a.station_name.localeCompare(b.station_name);
  });

  res.json({ success: true, count: results.length, stations: results.slice(0, 20) });
});

app.get("/api/stations/:code", (req, res) => {
  const station = resolveStation(req.params.code);
  if (!station) {
    return res.status(404).json({ success: false, message: "Station not found" });
  }
  res.json({
    success: true,
    station: {
      code: station.code,
      name: station.name,
      city: station.city,
      state: station.state,
      renamed_from: station.renamedFrom,
      old_codes: station.oldCodes || [],
      nearby: nearbyStations(station.code).map((n) => ({
        code: n.code,
        name: n.name,
        distance_km: n.distanceKm,
      })),
    },
  });
});

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

app.get("/api/routes", (req, res) => {
  try {
    const { from, to, date, priority, maxChanges, arriveBy } = req.query;

    if (!from || !to || !date) {
      return res.status(400).json({
        success: false,
        message: "from, to, and date are required",
      });
    }

    const fromStation = resolveStation(from);
    const toStation = resolveStation(to);

    if (!fromStation || !toStation) {
      return res.status(404).json({
        success: false,
        message: "Could not resolve one of the stations. Try a full name or old code.",
        from: fromStation ? null : from,
        to: toStation ? null : to,
      });
    }

    if (fromStation.code === toStation.code) {
      return res.status(400).json({
        success: false,
        message: "Origin and destination cannot be the same",
      });
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ success: false, message: "Invalid date format (YYYY-MM-DD)" });
    }

    const max = maxChanges != null ? Math.max(0, Math.min(2, parseInt(maxChanges, 10) || 0)) : undefined;

    const result = buildResult(fromStation.code, toStation.code, date, {
      priority: priority || "fastest",
      maxChanges: max,
      arriveBy: arriveBy || undefined,
    });

    // Diagnostics: log the shape of the first route so data-shape issues in
    // the UI are quick to diagnose.
    if (result.routes && result.routes.length) {
      const r0 = result.routes[0];
      const l0 = r0.legs && r0.legs[0];
      console.log(
        `[routes] ${fromStation.code}->${toStation.code} count=${result.count} | ` +
          `route keys=${Object.keys(r0).join(",")} | ` +
          `leg0=${JSON.stringify(l0 && { trainNumber: l0.trainNumber, trainName: l0.trainName, fromCode: l0.fromCode, toCode: l0.toCode, departTime: l0.departTime, arriveTime: l0.arriveTime, distanceKm: l0.distanceKm })}`
      );
    } else {
      console.log(`[routes] ${fromStation.code}->${toStation.code} count=0`);
    }

    res.json({ success: true, ...result });
  } catch (error) {
    console.error("Route API error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// Natural-language search
// ---------------------------------------------------------------------------

app.post("/api/nl-search", (req, res) => {
  try {
    const { query } = req.body || {};
    if (!query || !query.trim()) {
      return res.status(400).json({ success: false, message: "query is required" });
    }

    const parsed = parseQuery(query);
    res.json({ success: true, parsed });
  } catch (error) {
    console.error("NL search error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// Journey (full stop list for one train between two stations)
// ---------------------------------------------------------------------------

app.get("/api/journey", (req, res) => {
  try {
    const { train, from, to } = req.query;
    if (!train || !from || !to) {
      return res.status(400).json({ success: false, message: "train, from and to are required" });
    }

    const t = trainByNumber.get(String(train).toUpperCase());
    if (!t) {
      return res.status(404).json({ success: false, message: "Train not found" });
    }

    const stops = getTrainStops(t.number);
    if (!stops) return res.json({ success: true, train: t.number, trainName: t.name, stops: [] });

    const fromIdx = stops.findIndex((s) => s.code === from.toUpperCase());
    const toIdx = stops.findIndex((s, i) => i > fromIdx && s.code === to.toUpperCase());

    if (fromIdx === -1 || toIdx === -1) {
      return res.status(404).json({ success: false, message: "Stations not on this train's route" });
    }

    const leg = stops.slice(fromIdx, toIdx + 1).map((s) => ({
      station_code: s.code,
      station_name: stationByCode.get(s.code)?.name || s.code,
      arrival: s.arr,
      departure: s.dep,
      journey_day: s.day,
      km: s.km,
    }));

    res.json({
      success: true,
      train: t.number,
      train_name: t.name,
      train_type: t.type,
      stops: leg,
    });
  } catch (error) {
    console.error("Journey API error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ---------------------------------------------------------------------------
// Metadata (useful for the UI)
// ---------------------------------------------------------------------------

app.get("/api/meta", (req, res) => {
  res.json({
    success: true,
    priorities: PRIORITIES,
    dayNames: DAY_NAMES,
    dataset: getDatasetInfo(),
  });
});

// ---------------------------------------------------------------------------
// Boot (load data first, then start serving)
// ---------------------------------------------------------------------------

const PORT = process.env.PORT || 5000;

initialize()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`RouteFind server running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Failed to initialize data:", err);
    app.listen(PORT, () => {
      console.log(`RouteFind server running on port ${PORT} (embedded fallback)`);
    });
  });
