import { useEffect, useRef, useState } from "react";
import "./App.css";

// Relative URL — proxied to the backend by Vite (see vite.config.js).
const API_URL = import.meta.env.VITE_API_URL || "";

const PRIORITIES = [
  { key: "fastest", label: "Fastest", icon: "⚡", hint: "Shortest total journey" },
  { key: "safest", label: "Safest", icon: "🛡️", hint: "Lowest transfer risk" },
  { key: "cheapest", label: "Cheapest", icon: "💰", hint: "Lowest estimated fare" },
  { key: "leastTransfers", label: "Least Transfers", icon: "🔁", hint: "Fewest train changes" },
];

function fmtDuration(min) {
  if (min == null) return "—";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtClock(t) {
  return t ? String(t).slice(0, 5) : "—";
}

function safetyTone(score) {
  if (score >= 80) return "great";
  if (score >= 60) return "ok";
  if (score >= 40) return "warn";
  return "danger";
}

function sortRoutes(routes, priority) {
  const cmp = {
    fastest: (a, b) => a.totalDurationMinutes - b.totalDurationMinutes,
    safest: (a, b) => b.safetyScore - a.safetyScore || a.totalDurationMinutes - b.totalDurationMinutes,
    cheapest: (a, b) => a.costEstimate - b.costEstimate || a.totalDurationMinutes - b.totalDurationMinutes,
    leastTransfers: (a, b) => a.changes - b.changes || a.totalDurationMinutes - b.totalDurationMinutes,
  }[priority];
  return [...routes].sort(cmp);
}

/* ------------------------------------------------------------------------ */
/* Station autocomplete                                                      */
/* ------------------------------------------------------------------------ */

function StationInput({ label, value, selectedStation, onChange, onSelect, placeholder }) {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [show, setShow] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const query = value.trim();
    if (selectedStation && query === selectedStation.station_name) return;
    if (query.length < 2) return;

    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        const res = await fetch(`${API_URL}/api/stations/search?q=${encodeURIComponent(query)}`);
        const result = await res.json();
        if (result.success) {
          setSuggestions(result.stations);
          setShow(true);
        }
      } catch (err) {
        console.error("Station search failed:", err);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [value, selectedStation]);

  useEffect(() => {
    function onDocClick(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) setShow(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function pick(station) {
    onSelect(station);
    setSuggestions([]);
    setShow(false);
  }

  return (
    <div className="station-input" ref={containerRef}>
      <label>{label}</label>
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setSuggestions([]);
          setShow(false);
        }}
        onFocus={() => suggestions.length && setShow(true)}
        autoComplete="off"
      />
      {loading && <span className="search-loading">Searching…</span>}
      {show && suggestions.length > 0 && (
        <div className="suggestions">
          {suggestions.map((s) => (
            <button type="button" className="suggestion" key={s.station_code} onClick={() => pick(s)}>
              <div className="suggestion-main">
                <strong>{s.station_name}</strong>
                {s.renamed_from && <small>formerly {s.renamed_from}</small>}
              </div>
              <span className="suggestion-code">{s.station_code}</span>
            </button>
          ))}
        </div>
      )}
      {show && !loading && value.trim().length >= 2 && suggestions.length === 0 && (
        <div className="no-results">No station found — try a name or old code</div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Safety badge                                                              */
/* ------------------------------------------------------------------------ */

function SafetyBadge({ score }) {
  const tone = safetyTone(score);
  return (
    <span className={`safety-badge ${tone}`} title="Transfer safety score">
      🛡️ {score == null ? "—" : score}
      <small>/100</small>
    </span>
  );
}

/* ------------------------------------------------------------------------ */
/* Route card                                                                */
/* ------------------------------------------------------------------------ */

function ConnectionBox({ connection }) {
  const [open, setOpen] = useState(false);
  const fb = connection.fallbacks || [];
  return (
    <div className={`connection-box ${connection.safetyTone}`}>
      <div className="connection-box-row">
        <span className="connection-emoji">⏳</span>
        <div className="connection-box-info">
          <strong>{connection.bufferMinutes} min connection</strong>
          <small>
            {connection.stationName} ·{" "}
            <span className={`conn-label ${connection.safetyTone}`}>{connection.safetyLabel}</span>
          </small>
        </div>
        {fb.length > 0 ? (
          <button className="fallback-toggle" type="button" onClick={() => setOpen(!open)}>
            {open ? "Hide backups" : `Missed it? ${fb.length} backup${fb.length > 1 ? "s" : ""}`}
          </button>
        ) : (
          (connection.safetyTone === "warn" || connection.safetyTone === "danger") && (
            <span className="no-backup">⚠️ no backup train</span>
          )
        )}
      </div>

      {open && fb.length > 0 && (
        <div className="fallback-list">
          <p className="fallback-title">
            ⚡ If you miss this connection, catch one of these instead:
          </p>
          {fb.map((f) => (
            <div className="fallback-item" key={f.trainNumber}>
              <strong>{f.trainNumber}</strong> {f.trainName}
              <span className="fallback-times">
                dep {fmtClock(f.departureTime)} → arr {fmtClock(f.arrivalTime)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RouteCard({ route, best, onViewJourney }) {
  if (!route || !Array.isArray(route.legs) || route.legs.length === 0) {
    return null;
  }
  const legs = route.legs;
  const isDirect = route.routeType === "direct" || legs.length === 1;
  const days = route.arrivalDayOffset > 0 ? ` +${route.arrivalDayOffset}d` : "";
  const why = Array.isArray(route.why) ? route.why : [];

  return (
    <article className={`route-card ${best ? "best" : ""}`}>
      {best && <div className="best-label">🏆 BEST {route.routeType === "direct" ? "DIRECT" : "CONNECTION"}</div>}

      <header className="route-card-header">
        <div className="route-title">
          <span className={`route-type ${isDirect ? "direct" : ""}`}>
            {isDirect ? "DIRECT" : `${route.changes} CHANGE${route.changes > 1 ? "S" : ""}`}
          </span>
          <h3>
            {legs.map((l) => l.trainNumber).join(" → ")}
          </h3>
          <span className="train-names">{legs.map((l) => l.trainName).join(" → ")}</span>
        </div>
        <div className="route-stats">
          <SafetyBadge score={route.safetyScore} />
          <div className="duration">
            <strong>{fmtDuration(route.totalDurationMinutes)}</strong>
            <span>total journey</span>
          </div>
          <div className="fare">
            <strong>₹{route.costEstimate}</strong>
            <span>est. fare</span>
          </div>
        </div>
      </header>

      <div className="route-timeline">
        <div className="timeline-item">
          <div className="timeline-dot start" />
          <div className="timeline-text">
            <strong>{fmtClock(route.departTime)}</strong>
            <span>{route.fromCode}</span>
            <small>{route.fromName}</small>
          </div>
        </div>

        {legs.map((leg, i) => (
          <div key={`${leg.trainNumber}-${i}`}>
            <div className="timeline-line">
              <span>🚆 {leg.trainNumber} · {leg.trainName}</span>
              <em>{leg.distanceKm != null ? `${leg.distanceKm} km` : ""}</em>
            </div>

            {i < legs.length - 1 && (
              <>
                <div className="timeline-item">
                  <div className="timeline-dot transfer" />
                  <div className="timeline-text">
                    <strong>{fmtClock(leg.arriveTime)}</strong>
                    <span>{leg.toCode}</span>
                    <small>{leg.toName}</small>
                  </div>
                </div>
                {route.connections?.[i] && <ConnectionBox connection={route.connections[i]} />}
              </>
            )}
          </div>
        ))}

        <div className="timeline-item">
          <div className="timeline-dot end" />
          <div className="timeline-text">
            <strong>{fmtClock(route.arriveTime)}{days}</strong>
            <span>{route.toCode}</span>
            <small>{route.toName}</small>
          </div>
        </div>
      </div>

      {why.length > 0 && (
        <div className="route-why">
          <div className="why-heading">💡 Why this route</div>
          <ul>
            {why.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <footer className="route-card-footer">
        <span>🔄 {route.changes} change{route.changes !== 1 ? "s" : ""}</span>
        {route.waitingMinutes > 0 && <span>⏳ {fmtDuration(route.waitingMinutes)} waiting</span>}
        <span>📏 {legs.reduce((s, l) => s + (l.distanceKm || 0), 0)} km</span>
        <button className="view-button" type="button" onClick={() => onViewJourney(route)}>
          View full journey
        </button>
      </footer>
    </article>
  );
}

/* ------------------------------------------------------------------------ */
/* Journey modal                                                             */
/* ------------------------------------------------------------------------ */

function JourneyModal({ journey, loading, onClose }) {
  const formatDay = (d) => (d && d > 1 ? `Day ${d}` : "Day 1");

  return (
    <div className="journey-modal-overlay" onClick={onClose}>
      <div className="journey-modal" onClick={(e) => e.stopPropagation()}>
        <div className="journey-modal-header">
          <div>
            <span className="journey-modal-label">JOURNEY DETAILS</span>
            <h2>{journey.route.fromCode} → {journey.route.toCode}</h2>
          </div>
          <button className="journey-close" onClick={onClose} type="button">×</button>
        </div>

        <div className="journey-body">
          {loading && <div className="journey-loading">Loading stops…</div>}

          {journey.legs.map((leg, li) => (
            <div className="journey-train-section" key={li}>
              <div className="journey-train-header">
                <div>
                  <span className="journey-train-number">TRAIN {leg.trainNumber}</span>
                  <h3>{leg.trainName}</h3>
                </div>
                <span className="journey-train-badge">{leg.stops.length} stops</span>
              </div>

              <div className="journey-stops">
                {leg.stops.map((stop, i) => {
                  const isFirst = i === 0;
                  const isLast = i === leg.stops.length - 1;
                  return (
                    <div className="journey-stop" key={`${stop.station_code}-${i}`}>
                      <div className="journey-stop-marker">
                        <div className={`journey-dot ${isFirst ? "start" : isLast ? "end" : ""}`} />
                        {!isLast && <div className="journey-line" />}
                      </div>
                      <div className="journey-stop-content">
                        <div className="journey-stop-time">
                          {fmtClock(isFirst ? stop.departure : stop.arrival)}
                        </div>
                        <div className="journey-stop-info">
                          <strong>{stop.station_code}</strong>
                          <span>{stop.station_name}</span>
                          <small>{formatDay(stop.journey_day)}</small>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {li < journey.legs.length - 1 && journey.route.connections[li] && (
                <div className="journey-transfer">
                  <div className="journey-transfer-icon">↻</div>
                  <div>
                    <strong>Change trains at {journey.route.connections[li].stationName}</strong>
                    <span>
                      {journey.route.connections[li].bufferMinutes} min ·{" "}
                      {journey.route.connections[li].safetyLabel}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* App                                                                       */
/* ------------------------------------------------------------------------ */

export default function App() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [priority, setPriority] = useState("fastest");

  const [fromStation, setFromStation] = useState(null);
  const [toStation, setToStation] = useState(null);

  const [result, setResult] = useState(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  const [nlQuery, setNlQuery] = useState("");
  const [nlBusy, setNlBusy] = useState(false);
  const [nlNote, setNlNote] = useState("");

  const [journey, setJourney] = useState(null);
  const [journeyLoading, setJourneyLoading] = useState(false);
  const [dataset, setDataset] = useState(null);

  useEffect(() => {
    fetch(`${API_URL}/api/meta`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setDataset(d.dataset || null);
      })
      .catch(() => {});
  }, []);

  const sortedRoutes = result
    ? sortRoutes(result.routes, priority)
    : [];

  function swapStations() {
    setFrom(to);
    setTo(from);
    setFromStation(toStation);
    setToStation(fromStation);
  }

  async function runSearch(params) {
    const fromCode = params.fromCode ?? fromStation?.station_code;
    const toCode = params.toCode ?? toStation?.station_code;
    const travelDate = params.date ?? date;
    const usePriority = params.priority ?? priority;

    if (!fromCode || !toCode) {
      setError("Please select both departure and destination stations.");
      return;
    }
    if (!travelDate) {
      setError("Please select a date.");
      return;
    }
    if (fromCode === toCode) {
      setError("Departure and destination cannot be the same.");
      return;
    }

    setSearching(true);
    setError("");
    setResult(null);

    try {
      const q = new URLSearchParams({
        from: fromCode,
        to: toCode,
        date: travelDate,
        priority: usePriority,
        maxChanges: 2,
      });
      const res = await fetch(`${API_URL}/api/routes?${q.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || data.error || "Search failed");
      // Diagnostics — check the browser console (F12 → Console) if cards look empty.
      console.log("[RouteFind] result:", data);
      if (data.routes && data.routes.length) {
        console.log("[RouteFind] first route legs:", data.routes[0].legs);
      }
      setResult(data);
    } catch (err) {
      console.error(err);
      setError(err.message || "Unable to search routes. Please try again.");
    } finally {
      setSearching(false);
    }
  }

  async function handleNlSearch() {
    if (!nlQuery.trim()) return;
    setNlBusy(true);
    setNlNote("");
    try {
      const res = await fetch(`${API_URL}/api/nl-search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: nlQuery }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Couldn't understand that");

      const p = data.parsed;
      const msgs = [];
      if (p.from) {
        const st = await resolveToStation(p.from);
        if (st) {
          setFromStation(st);
          setFrom(st.station_name);
        }
      }
      if (p.to) {
        const st = await resolveToStation(p.to);
        if (st) {
          setToStation(st);
          setTo(st.station_name);
        }
      }
      if (p.date) setDate(p.date);
      if (p.priority) setPriority(p.priority);

      if (!p.from && !p.to) msgs.push("I couldn't identify the stations — please type them below.");
      else if (!p.from) msgs.push("Where are you starting from?");
      else if (!p.to) msgs.push("Where are you heading?");

      setNlNote(
        msgs.length
          ? msgs.join(" ")
          : `Got it${p.arriveBy ? ` · arrive by ${p.arriveBy}` : ""}${p.maxChanges != null ? ` · max ${p.maxChanges} change${p.maxChanges === 1 ? "" : "s"}` : ""}. Running your search…`
      );

      // auto-run when we have both endpoints
      if (data.parsed.from && data.parsed.to) {
        const fromSt = await resolveToStation(data.parsed.from);
        const toSt = await resolveToStation(data.parsed.to);
        if (fromSt && toSt) {
          const searchDate = data.parsed.date || date;
          await runSearch({
            fromCode: fromSt.station_code,
            toCode: toSt.station_code,
            date: searchDate,
            priority: data.parsed.priority || priority,
          });
        }
      }
    } catch (err) {
      console.error(err);
      setNlNote(err.message || "Sorry, I couldn't understand that.");
    } finally {
      setNlBusy(false);
    }
  }

  async function resolveToStation(code) {
    try {
      const res = await fetch(`${API_URL}/api/stations/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!data.success || !data.station) return null;
      const s = data.station;
      // normalize to the autocomplete shape
      return {
        station_code: s.code,
        station_name: s.name,
        city: s.city,
        state: s.state,
        renamed_from: s.renamed_from,
        old_codes: s.old_codes,
      };
    } catch {
      return null;
    }
  }

  async function handleViewJourney(route) {
    setJourneyLoading(true);
    setJourney({ route, legs: [] });
    try {
      const legs = await Promise.all(
        route.legs.map(async (leg) => {
          const q = new URLSearchParams({
            train: leg.trainNumber,
            from: leg.fromCode,
            to: leg.toCode,
          });
          const res = await fetch(`${API_URL}/api/journey?${q.toString()}`);
          const data = await res.json();
          return { trainNumber: leg.trainNumber, trainName: data.train_name, stops: data.stops || [] };
        })
      );
      setJourney({ route, legs });
    } catch (err) {
      console.error(err);
    } finally {
      setJourneyLoading(false);
    }
  }

  const comparison = result?.comparison;
  const alternatives = result?.alternativeOrigins?.filter((a) => a.directTrains > 0) || [];

  return (
    <div className="app">
      <header className="navbar">
        <div className="logo">🚆 <span>RouteFind</span></div>
        <nav>
          <a href="#search">Search</a>
          <a href="#results">Results</a>
          <a href="#about">About</a>
        </nav>
      </header>

      <main>
        <section className="hero" id="search">
          <div className="hero-content">
            <p className="eyebrow">SMART TRAIN ROUTES</p>
            <h1>
              Find the best way
              <br />
              <span>to your destination.</span>
            </h1>
            <p className="subtitle">
              Compare the fastest, safest and cheapest train routes — with smart
              transfers, transfer-risk scores and alternative stations.
            </p>

            <div className="nl-box">
              <div className="nl-input-wrap">
                <span className="nl-icon">🤖</span>
                <input
                  type="text"
                  placeholder='Try: "reach Bangalore before 8 AM with max 1 change"'
                  value={nlQuery}
                  onChange={(e) => setNlQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleNlSearch()}
                />
                <button className="nl-button" onClick={handleNlSearch} disabled={nlBusy}>
                  {nlBusy ? "Thinking…" : "Ask"}
                </button>
              </div>
              {nlNote && <p className="nl-note">{nlNote}</p>}
            </div>

            <div className="search-card">
              <StationInput
                label="FROM"
                value={from}
                selectedStation={fromStation}
                onChange={(v) => {
                  setFrom(v);
                  setFromStation(null);
                }}
                onSelect={(s) => {
                  setFromStation(s);
                  setFrom(s.station_name);
                }}
                placeholder="Departure station"
              />

              <button className="swap-button" onClick={swapStations} title="Swap stations" type="button">⇅</button>

              <StationInput
                label="TO"
                value={to}
                selectedStation={toStation}
                onChange={(v) => {
                  setTo(v);
                  setToStation(null);
                }}
                onSelect={(s) => {
                  setToStation(s);
                  setTo(s.station_name);
                }}
                placeholder="Destination station"
              />

              <div className="field date-field">
                <label>DATE</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  min={new Date().toISOString().slice(0, 10)}
                />
              </div>

              <button className="search-button" onClick={() => runSearch({})} disabled={searching} type="button">
                {searching ? "Searching…" : "Find Routes"}
              </button>
            </div>

            <div className="priority-row">
              <span className="priority-label">Optimise for</span>
              {PRIORITIES.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  className={`priority-pill ${priority === p.key ? "active" : ""}`}
                  onClick={() => setPriority(p.key)}
                >
                  {p.icon} {p.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {result && (
          <section className="results-section" id="results">
            <div className="results-container">
              <div className="results-header">
                <div>
                  <p className="results-eyebrow">ROUTE RESULTS</p>
                  <h2>
                    {result.from?.name || fromStation?.station_name}
                    <span> → </span>
                    {result.to?.name || toStation?.station_name}
                  </h2>
                  <p className="results-meta">
                    {result.day}, {result.date} · {result.count} route{result.count !== 1 ? "s" : ""}
                  </p>
                </div>
                {dataset && (
                  <span
                    className={`dataset-badge ${dataset.source === "supabase" ? "live" : ""}`}
                    title={
                      dataset.source === "supabase"
                        ? `${dataset.stationCount} stations, ${dataset.trainCount} trains from Supabase`
                        : "Running on the embedded sample dataset — add SUPABASE_URL to backend/.env for live data"
                    }
                  >
                    {dataset.source === "supabase" ? "● LIVE · Supabase" : "○ Sample data"}
                  </span>
                )}
              </div>

              {comparison && (
                <div className="comparison">
                  {Object.entries(comparison).map(([key, c]) =>
                    c ? (
                      <button
                        key={key}
                        type="button"
                        className={`comparison-tile ${priority === key ? "active" : ""}`}
                        onClick={() => setPriority(key)}
                      >
                        <span className="cmp-icon">{c.icon}</span>
                        <div className="cmp-body">
                          <strong>{c.label}</strong>
                          <span>
                            {fmtClock(c.departTime)} → {fmtClock(c.arriveTime)} · {fmtDuration(c.durationMinutes)}
                          </span>
                          <small>
                            ₹{c.costEstimate} · 🛡️ {c.safetyScore} · 🔁 {c.changes} change{c.changes !== 1 ? "s" : ""}
                          </small>
                        </div>
                      </button>
                    ) : null
                  )}
                </div>
              )}

              {alternatives.length > 0 && (
                <div className="alternatives-note">
                  <span className="alt-icon">🚉</span>
                  <p>
                    No great train from <strong>{result.from.code}</strong>? Nearby stations with direct service:
                  </p>
                  <div className="alt-chips">
                    {alternatives.map((a) => (
                      <button
                        key={a.code}
                        type="button"
                        className="alt-chip"
                        onClick={async () => {
                          const st = await resolveToStation(a.code);
                          if (st) {
                            setFromStation(st);
                            setFrom(st.station_name);
                            runSearch({ fromCode: st.station_code });
                          }
                        }}
                      >
                        {a.code} <small>{a.distanceKm} km · {a.directTrains} direct</small>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {error && <div className="error-message">{error}</div>}

              {sortedRoutes.length === 0 && !error && (
                <div className="empty-results">
                  <div className="empty-icon">🚆</div>
                  <h3>No routes found</h3>
                  <p>We couldn't find a route between these stations on this date. Try a nearby station or a different date.</p>
                </div>
              )}

              {sortedRoutes.length === 0 && result.routes?.length > 0 && (
                <pre className="debug-raw">
                  {JSON.stringify(result.routes.slice(0, 2), null, 2)}
                </pre>
              )}

              <div className="route-results">
                {sortedRoutes.map((route, i) => (
                  <RouteCard
                    key={i}
                    route={route}
                    best={i === 0}
                    onViewJourney={handleViewJourney}
                  />
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="features">
          <div className="feature">
            <div className="feature-icon">🛡️</div>
            <h3>Transfer safety score</h3>
            <p>Every connection is graded by buffer time and train punctuality — so you know if a change is risky.</p>
          </div>
          <div className="feature">
            <div className="feature-icon">🚉</div>
            <h3>Station intelligence</h3>
            <p>Handles old codes, renamed stations and suggests nearby terminals when a route is weak.</p>
          </div>
          <div className="feature">
            <div className="feature-icon">🤖</div>
            <h3>Natural-language search</h3>
            <p>“Reach Bangalore before 8 AM with max 1 change” — RouteFind understands plain English.</p>
          </div>
        </section>
      </main>

      {journey && (
        <JourneyModal journey={journey} loading={journeyLoading} onClose={() => setJourney(null)} />
      )}

      <footer id="about">
        <p>© 2026 RouteFind · Smarter railway journey planning</p>
      </footer>
    </div>
  );
}
