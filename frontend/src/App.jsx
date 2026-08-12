import { useEffect, useRef, useState } from "react";
import "./App.css";

const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

function StationInput({
  label,
  value,
  selectedStation,
  onChange,
  onSelect,
  placeholder,
}) {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const containerRef = useRef(null);

  useEffect(() => {
    const query = value.trim();

    if (selectedStation && query === selectedStation.station_name) {
      setSuggestions([]);
      return;
    }

    if (query.length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setLoading(true);

        const response = await fetch(
          `${API_URL}/api/stations/search?q=${encodeURIComponent(query)}`
        );

        const result = await response.json();

        if (result.success) {
          setSuggestions(result.stations);
          setShowSuggestions(true);
        }
      } catch (error) {
        console.error("Station search failed:", error);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [value, selectedStation]);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setShowSuggestions(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  function handleInputChange(event) {
    onChange(event.target.value);
  }

  function handleSelect(station) {
    onSelect(station);
    setSuggestions([]);
    setShowSuggestions(false);
  }

  return (
    <div className="input-group station-input" ref={containerRef}>
      <label>{label}</label>

      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={handleInputChange}
        onFocus={() => {
          if (suggestions.length > 0) {
            setShowSuggestions(true);
          }
        }}
        autoComplete="off"
      />

      {loading && <div className="search-loading">Searching...</div>}

      {showSuggestions && suggestions.length > 0 && (
        <div className="suggestions">
          {suggestions.map((station) => (
            <button
              type="button"
              className="suggestion"
              key={station.station_code}
              onClick={() => handleSelect(station)}
            >
              <div>
                <strong>{station.station_name}</strong>
              </div>

              <span>{station.station_code}</span>
            </button>
          ))}
        </div>
      )}

      {showSuggestions &&
        !loading &&
        value.trim().length >= 2 &&
        suggestions.length === 0 && (
          <div className="no-results">
            No station found
          </div>
        )}
    </div>
  );
}

function TrainCard({ train, fromStation, toStation }) {
  const departure = train.departure?.slice(0, 5) || "--:--";
  const arrival = train.arrival?.slice(0, 5) || "--:--";

  const durationHours = Math.floor(
    (train.journey_days * 24 * 60) / 60
  );

  return (
    <div className="train-card">
      <div className="train-header">
        <div>
          <span className="train-number">
            {train.train_number}
          </span>

          <h3>{train.train_name}</h3>
        </div>

        <span className="direct-badge">
          DIRECT
        </span>
      </div>

      <div className="journey">
        <div className="journey-point">
          <strong>{departure}</strong>
          <span>
            {fromStation.station_code}
          </span>
          <small>
            {fromStation.station_name}
          </small>
        </div>

        <div className="journey-line">
          <span>🚆</span>
          <div></div>
        </div>

        <div className="journey-point destination">
          <strong>{arrival}</strong>
          <span>
            {toStation.station_code}
          </span>
          <small>
            {toStation.station_name}
          </small>
        </div>
      </div>

      <div className="train-footer">
        <span>
          ⏱ {train.total_time || `${durationHours}h`}
        </span>

        <span>
          📍 {train.distance} km
        </span>

        <button className="view-button">
          View Journey
        </button>
      </div>
    </div>
  );
}

function ConnectionCard({ route }) {
  const firstLeg = route.legs[0];
  const secondLeg = route.legs[1];

  const hours = Math.floor(
    route.total_duration_minutes / 60
  );

  const minutes =
    route.total_duration_minutes % 60;

  return (
    <div className="connection-card">

      <div className="connection-header">

        <div>
          <span className="connection-label">
            1 CHANGE
          </span>

          <h3>
            {firstLeg.train_number}
            {" → "}
            {secondLeg.train_number}
          </h3>
        </div>

        <span className="change-badge">
          🔄 1 Change
        </span>

      </div>

      <div className="connection-route">

        <div className="route-station">
          <div className="station-dot start"></div>

          <div>
            <strong>{firstLeg.from}</strong>

            <small>
              Departure {firstLeg.departure?.slice(0, 5)}
            </small>
          </div>
        </div>

        <div className="route-line">
          <span>
            🚆 {firstLeg.train_number}
          </span>
        </div>

        <div className="route-station">
          <div className="station-dot"></div>

          <div>
            <strong>{route.interchange.station_code}</strong>

            <small>
              {route.interchange.station_name}
            </small>
          </div>
        </div>

        <div className="wait-time">
          <span>⏳</span>

          <div>
            <strong>
              {Math.floor(
                route.waiting_minutes / 60
              )}
              h{" "}
              {route.waiting_minutes % 60}
              m
            </strong>

            <small>connection time</small>
          </div>
        </div>

        <div className="route-line">
          <span>
            🚆 {secondLeg.train_number}
          </span>
        </div>

        <div className="route-station">
          <div className="station-dot end"></div>

          <div>
            <strong>{secondLeg.to}</strong>

            <small>
              Arrival {secondLeg.arrival?.slice(0, 5)}
            </small>
          </div>
        </div>

      </div>

      <div className="connection-footer">

        <span>
          ⏱ {hours}h {minutes}m
        </span>

        <span>
          🔄 1 change
        </span>

        <button className="view-button">
          View Journey
        </button>

      </div>

    </div>
  );
}

function RouteCard({ route, best = false, onViewJourney }) {
  const hours = Math.floor(route.total_duration_minutes / 60);
  const minutes = route.total_duration_minutes % 60;

  const isDirect = route.route_type === "direct";
  const waitingHours = Math.floor((route.waiting_minutes || 0) / 60);
  const waitingMinutes = (route.waiting_minutes || 0) % 60;

  return (
    <div className={`route-card ${best ? "best" : ""}`}>

      {best && (
        <div className="best-label">
          🏆 BEST ROUTE
        </div>
      )}

      {/* HEADER */}
      <div className="route-card-header">
        <div>
          <span className="route-type">
            {isDirect ? "DIRECT" : `${route.changes} CHANGE`}
          </span>

          <h3>{route.train1?.name}</h3>

          <span className="train-number">
            Train {route.train1?.number}
          </span>
        </div>

        <div className="duration">
          <strong>
            {hours}h {minutes}m
          </strong>

          <span>total journey</span>
        </div>
      </div>

      {/* TIMELINE */}
      <div className="route-timeline">

        {/* FROM */}
        <div className="timeline-item">
          <div className="timeline-dot start"></div>

          <div>
            <strong>
              {route.departure?.slice(0, 5)}
            </strong>

            <span>
              {route.from?.code}
            </span>

            <small>
              {route.from?.name}
            </small>
          </div>
        </div>

        {/* FIRST TRAIN */}
        <div className="timeline-line">
          <span>
            🚆 {route.train1?.number}
          </span>
        </div>

        {/* TRANSFER */}
        {!isDirect && route.interchange && (
          <>
            <div className="timeline-item">
              <div className="timeline-dot"></div>

              <div>
                <strong>
                  {route.interchange.arrival?.slice(0, 5)}
                </strong>

                <span>
                  {route.interchange.code}
                </span>

                <small>
                  {route.interchange.name}
                </small>
              </div>
            </div>

            <div className="connection-box">
              <span>⏳</span>

              <div>
                <strong>
                  {waitingHours > 0 && `${waitingHours}h `}
                  {waitingMinutes}m
                </strong>

                <small>
                  connection time
                </small>
              </div>
            </div>

            <div className="timeline-line">
              <span>
                🚆 {route.train2?.number}
              </span>
            </div>

            {/* SECOND TRAIN NAME */}
            <div className="second-train">
              <strong>
                {route.train2?.name}
              </strong>

              <small>
                Train {route.train2?.number}
              </small>
            </div>
          </>
        )}

        {/* TO */}
        <div className="timeline-item">
          <div className="timeline-dot end"></div>

          <div>
            <strong>
              {route.arrival?.slice(0, 5)}
            </strong>

            <span>
              {route.to?.code}
            </span>

            <small>
              {route.to?.name}
            </small>
          </div>
        </div>

      </div>

      {/* FOOTER */}
      <div className="route-card-footer">

        <span>
          🔄 {route.changes} change
          {route.changes !== 1 ? "s" : ""}
        </span>

        {route.waiting_minutes > 0 && (
          <span>
            ⏳ {waitingHours > 0 && `${waitingHours}h `}
            {waitingMinutes}m wait
          </span>
        )}

        <button
          className="view-button"
          type="button"
          onClick={() => onViewJourney(route)}
        >
          View Journey
        </button>

      </div>

    </div>
  );
}

function JourneyModal({ journey, onClose }) {
  const route = journey.route;

  const formatTime = (time) => {
    if (!time) return "--";

    return time.slice(0, 5);
  };

  const formatDay = (day) => {
    if (!day) return "";

    if (day === 1) return "Day 1";
    if (day === 2) return "Day 2";
    if (day === 3) return "Day 3";

    return `Day ${day}`;
  };

  const renderStops = (stops) => {
    return stops.map((stop, index) => {
      const isFirst = index === 0;
      const isLast = index === stops.length - 1;

      return (
        <div
          className="journey-stop"
          key={`${stop.train_number}-${stop.sequence}`}
        >
          <div className="journey-stop-marker">
            <div
              className={`journey-dot ${
                isFirst
                  ? "start"
                  : isLast
                  ? "end"
                  : ""
              }`}
            />

            {!isLast && (
              <div className="journey-line" />
            )}
          </div>

          <div className="journey-stop-content">
            <div className="journey-stop-time">
              {formatTime(
                stop.departure || stop.arrival
              )}
            </div>

            <div className="journey-stop-info">
              <strong>
                {stop.station_code}
              </strong>

              <span>
                {stop.station_name}
              </span>

              <small>
                {formatDay(stop.journey_day)}
              </small>
            </div>
          </div>
        </div>
      );
    });
  };

  return (
    <div
      className="journey-modal-overlay"
      onClick={onClose}
    >
      <div
        className="journey-modal"
        onClick={(e) => e.stopPropagation()}
      >

        {/* HEADER */}

        <div className="journey-modal-header">
          <div>
            <span className="journey-modal-label">
              JOURNEY DETAILS
            </span>

            <h2>
              {route.from?.code} → {route.to?.code}
            </h2>
          </div>

          <button
            className="journey-close"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        {/* FIRST TRAIN */}

        <div className="journey-train-section">

          <div className="journey-train-header">
            <div>
              <span className="journey-train-number">
                TRAIN {journey.train1}
              </span>

              <h3>
                {route.train1?.name}
              </h3>
            </div>

            <span className="journey-train-badge">
              {journey.firstLeg.length} stops
            </span>
          </div>

          <div className="journey-stops">
            {renderStops(journey.firstLeg)}
          </div>

        </div>

        {/* CONNECTION */}

        {journey.secondLeg?.length > 0 && (
          <div className="journey-transfer">

            <div className="journey-transfer-icon">
              ↻
            </div>

            <div>
              <strong>
                Change trains at{" "}
                {route.interchange?.name}
              </strong>

              <span>
                {route.interchange?.waiting_minutes} minutes
                waiting time
              </span>
            </div>

          </div>
        )}

        {/* SECOND TRAIN */}

        {journey.secondLeg?.length > 0 && (
          <div className="journey-train-section">

            <div className="journey-train-header">
              <div>
                <span className="journey-train-number">
                  TRAIN {journey.train2}
                </span>

                <h3>
                  {route.train2?.name}
                </h3>
              </div>

              <span className="journey-train-badge">
                {journey.secondLeg.length} stops
              </span>
            </div>

            <div className="journey-stops">
              {renderStops(journey.secondLeg)}
            </div>

          </div>
        )}

      </div>
    </div>
  );
}

function App() {
  const [routes, setRoutes] = useState([]);
  const [searchPerformed, setSearchPerformed] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState("");

  const [fromStation, setFromStation] = useState(null);
  const [toStation, setToStation] = useState(null);

  const [searching, setSearching] = useState(false);
  const [journey, setJourney] = useState(null);
  const [journeyLoading, setJourneyLoading] = useState(false);

  function handleFromChange(value) {
    setFrom(value);
    setFromStation(null);
  }

  function handleToChange(value) {
    setTo(value);
    setToStation(null);
  }

  function swapStations() {
    const oldFrom = from;
    const oldFromStation = fromStation;

    setFrom(to);
    setFromStation(toStation);

    setTo(oldFrom);
    setToStation(oldFromStation);
  }

  async function handleViewJourney(route) {
  try {
    setJourneyLoading(true);

    const params = new URLSearchParams({
      train1: route.train1.number,
      from: route.from.code,
      to: route.to.code,
    });

    if (route.train2?.number) {
      params.set("train2", route.train2.number);
    }

    if (route.interchange?.code) {
      params.set("interchange", route.interchange.code);
    }

    const response = await fetch(
      `${API_URL}/api/journey?${params.toString()}`
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(
        result.message || "Failed to load journey"
      );
    }

    setJourney({
      ...result,
      route,
    });

  } catch (error) {
    console.error("Journey loading failed:", error);
    alert(error.message || "Failed to load journey");
  } finally {
    setJourneyLoading(false);
  }
}

  async function handleSearch() {
  if (!fromStation || !toStation) {
    alert("Please select both departure and destination stations.");
    return;
  }
  if (!date) {
    alert("Please select a date.");
    return;
  }


  if (fromStation.station_code === toStation.station_code) {
    alert("Departure and destination cannot be the same.");
    return;
  }

  try {
    setSearching(true);
    setSearchError("");
    setSearchPerformed(false);
    setRoutes([]);

    const fromCode = fromStation.station_code;
    const toCode = toStation.station_code;

    const response = await fetch(
      `${API_URL}/api/routes?from=${encodeURIComponent(
        fromCode
      )}&to=${encodeURIComponent(
        toCode
      )}&date=${encodeURIComponent(date)}`
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(
        result.error || "Route search failed"
      );
    }

    console.log("RouteFind result:", result);

    setRoutes(result.routes || []);
    setSearchPerformed(true);

  } catch (error) {
    console.error("Route search failed:", error);

    setSearchError(
      error.message ||
        "Unable to search routes. Please try again."
    );
  } finally {
    setSearching(false);
  }
}
  return (
    <div className="app">
      <header className="navbar">
        <div className="logo">
          🚆 <span>RouteFind</span>
        </div>

        <nav>
          <a href="#search">Search</a>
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
              Search direct trains or discover better routes with
              convenient connections.
            </p>

            <div className="search-card">
              <StationInput
                label="FROM"
                value={from}
                selectedStation={fromStation}
                onChange={handleFromChange}
                onSelect={(station) => {
                  setFromStation(station);
                  setFrom(station.station_name);
                }}
                placeholder="Departure station"
              />

              <button
                className="swap-button"
                onClick={swapStations}
                title="Swap stations"
                type="button"
              >
                ⇅
              </button>

              <StationInput
                label="TO"
                value={to}
                selectedStation={toStation}
                onChange={handleToChange}
                onSelect={(station) => {
                  setToStation(station);
                  setTo(station.station_name);
                }}
                placeholder="Destination station"
              />

              <div className="input-group date-input">
                <label>DATE</label>

                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  min={new Date().toISOString().split("T")[0]}
                />
              </div>

              <button
                className="search-button"
                onClick={handleSearch}
                disabled={searching}
                type="button"
              >
                {searching ? "Searching..." : "Find Routes"}
              </button>
            </div>
          </div>
        </section>

        {searchPerformed && (
  <section className="results-section">

    <div className="results-container">

      <div className="results-header">

        <div>
          <p className="results-eyebrow">
            ROUTE RESULTS
          </p>

          <h2>
            {fromStation.station_name}
            <span> → </span>
            {toStation.station_name}
          </h2>
        </div>

        <div className="result-count">
          {routes.length} routes
        </div>

      </div>


      {searchError && (
        <div className="error-message">
          {searchError}
        </div>
      )}


      {!searchError && routes.length === 0 && (
        <div className="empty-results">

          <div className="empty-icon">
            🚆
          </div>

          <h3>
            No routes found
          </h3>

          <p>
            We couldn't find a route between
            these stations.
          </p>

        </div>
      )}


      {routes.length > 0 && (

        <div className="route-results">

          {routes.map((route, index) => (

            <RouteCard
              key={`${route.train1?.number}-${route.train2?.number || "direct"}-${index}`}
              route={route}
              best={index === 0}
              onViewJourney={handleViewJourney}
            />

          ))}

        </div>

      )}

    </div>

  </section>
)}

        <section className="features">
          <div className="feature">
            <div className="feature-icon">🚆</div>
            <h3>Direct Trains</h3>
            <p>
              Find trains that take you directly to your destination.
            </p>
          </div>

          <div className="feature">
            <div className="feature-icon">🔄</div>
            <h3>Smart Connections</h3>
            <p>
              Discover routes with carefully calculated train
              connections.
            </p>
          </div>

          <div className="feature">
            <div className="feature-icon">⚡</div>
            <h3>Best Routes</h3>
            <p>
              Compare journey time, waiting time and number of
              changes.
            </p>
          </div>
        </section>
      </main>

      {journey && (
      <JourneyModal
        journey={journey}
        onClose={() => setJourney(null)}
      />
    )}

      <footer id="about">
        <p>
          © 2026 RouteFind · Smarter railway journey planning
        </p>
      </footer>
    </div>
  );
}

export default App;