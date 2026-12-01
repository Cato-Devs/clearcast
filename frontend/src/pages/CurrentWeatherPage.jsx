import L from "leaflet";
import { useMemo, useState } from "react";
import { GeoJSON, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import { Link } from "react-router";
import { useApp } from "../AppContext.jsx";
import { compass, displayBand, EVENTS, formatEat, isCurrent, kmh, liveSources, SOURCE_LABEL } from "../weather.js";

const round = (value, places = 0) => Number(value.toFixed(places)).toLocaleString("en-KE");

// Fixed temperature steps, so the same colour always means the same temperature
const TEMP_STEPS = [
  { upTo: 14, color: "#2f6db5", label: "Below 14°" },
  { upTo: 18, color: "#5b9bd5", label: "14–18°" },
  { upTo: 22, color: "#9cc8e6", label: "18–22°" },
  { upTo: 26, color: "#f6c177", label: "22–26°" },
  { upTo: 30, color: "#ee8a45", label: "26–30°" },
  { upTo: Infinity, color: "#d9534f", label: "30° and above" },
];
const NO_DATA_COLOR = "#9a998f";
const tempColor = (t) => (t == null ? NO_DATA_COLOR : TEMP_STEPS.find((s) => Math.round(t) < s.upTo).color);

// ---------- Icons (simple inline SVG, no extra library) ----------

function eatHour(row) {
  return Number(
    new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", hour: "numeric", hour12: false }).format(
      new Date(row.observed_at ?? row.issued_at),
    ),
  );
}

function sky(row) {
  const v = row.values;
  if ((v.rainfall ?? 0) >= 0.2) return "rain";
  const night = eatHour(row) >= 19 || eatHour(row) < 6;
  if ((v.cloud_cover ?? 0) >= 70) return "cloud";
  if ((v.cloud_cover ?? 0) >= 30) return night ? "cloud" : "partly";
  return night ? "moon" : "sun";
}

const SUN = (
  <g>
    <circle cx="24" cy="24" r="9" fill="#f6b73c" />
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
      <line key={a} x1="24" y1="7" x2="24" y2="11" stroke="#f6b73c" strokeWidth="3" strokeLinecap="round" transform={`rotate(${a} 24 24)`} />
    ))}
  </g>
);
const CLOUD = (fill) => (
  <path d="M15 38h20a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0 1 18z" fill={fill} stroke="#7d8da1" strokeWidth="1.5" />
);

function SkyIcon({ kind, size = 48 }) {
  return (
    <svg className="wx-icon" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {kind === "sun" && SUN}
      {kind === "moon" && <path d="M30 8a16 16 0 1 0 10 26A13 13 0 0 1 30 8z" fill="#c9d6ea" />}
      {kind === "partly" && (
        <>
          <g transform="translate(-6 -6) scale(0.8)">{SUN}</g>
          {CLOUD("#e8eef6")}
        </>
      )}
      {kind === "cloud" && CLOUD("#dfe6ef")}
      {kind === "rain" && (
        <>
          <g transform="translate(0 -6)">{CLOUD("#c9d3df")}</g>
          {[16, 24, 32].map((x) => (
            <line key={x} x1={x} y1="36" x2={x - 3} y2="44" stroke="#3e92cc" strokeWidth="2.5" strokeLinecap="round" />
          ))}
        </>
      )}
    </svg>
  );
}

// ---------- Values ----------

function Shown({ row, fields, children }) {
  if (fields.some((f) => row.values[f] == null)) return "—";
  const estimated = fields.some((f) => row.sources[f] === "open_meteo");
  return estimated ? <span title={SOURCE_LABEL.open_meteo}>≈ {children}</span> : children;
}

function WindArrow({ deg }) {
  if (deg == null) return null;
  // Wind direction is where it blows from; the arrow points where it is going
  return (
    <svg className="wx-arrow" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ transform: `rotate(${deg + 180}deg)` }}>
      <path d="M8 1l5 12-5-3-5 3z" fill="currentColor" />
    </svg>
  );
}

const capitalise = (text) => (text ? text[0].toUpperCase() + text.slice(1) : "");

// ---------- Map ----------

function WeatherMap({ boundaries, current, selected, onSelect }) {
  const bounds = useMemo(() => L.geoJSON(boundaries).getBounds(), [boundaries]);
  const temps = Object.fromEntries(
    boundaries.features.map((f) => {
      const row = current[f.properties.name];
      return [f.properties.name, row && isCurrent(row) ? row.values.temperature : null];
    }),
  );
  return (
    <MapContainer bounds={bounds} zoomSnap={0.25} scrollWheelZoom={false} className="leaflet-host">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors. Boundaries: geoBoundaries (IEBC, OCHA)'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {boundaries.features.map((feature) => {
        const name = feature.properties.name;
        const t = temps[name];
        const isSelected = name === selected;
        return (
          <GeoJSON
            key={`${name}-${t}-${isSelected}`}
            data={feature}
            style={{
              className: "wx-region",
              fillColor: tempColor(t),
              fillOpacity: 0.8,
              color: isSelected ? "#0b2545" : "#ffffff",
              weight: isSelected ? 3.5 : 1.5,
            }}
            eventHandlers={{ click: () => onSelect(name) }}
          >
            <Tooltip permanent direction="center" className="wx-temp-label" interactive={false}>
              {t == null ? "–" : `${Math.round(t)}°`}
            </Tooltip>
          </GeoJSON>
        );
      })}
    </MapContainer>
  );
}

function Legend() {
  return (
    <ul className="wx-legend" aria-label="Temperature colours">
      {TEMP_STEPS.map((s) => (
        <li key={s.label}>
          <span className="wx-swatch" style={{ background: s.color }} />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

// ---------- Selected location ----------

function Outlook({ run }) {
  if (!run) return null;
  return (
    <div className="wx-outlook">
      <h3>Next 6 hours</h3>
      <ul>
        {EVENTS.map((e) => {
          const band = displayBand(run, e.id);
          const high = band.id === "likely" || band.id === "very_likely";
          return (
            <li key={e.id} className={high ? "high" : undefined}>
              <span>{e.label}</span>
              <strong>{band.label}</strong>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The weather now for one place. Also used on each location's page, with its own heading and link. */
export function Hero({ name, row, run, heading = name, link }) {
  const target = link ?? { to: `/locations/${encodeURIComponent(name)}`, text: "Predictions →" };
  if (!row || !isCurrent(row)) {
    return (
      <section className="card wx-hero" aria-live="polite">
        <h2 className="wx-hero-name">{heading}</h2>
        <p className="hint">No recent data</p>
      </section>
    );
  }
  const v = row.values;
  const stats = [
    { label: "Humidity", fields: ["humidity"], text: `${round(v.humidity ?? 0)}%` },
    {
      label: "Wind",
      fields: ["wind_speed"],
      text: (
        <>
          {kmh(v.wind_speed ?? 0)} km/h {v.wind_deg != null && compass(v.wind_deg)} <WindArrow deg={v.wind_deg} />
        </>
      ),
    },
    { label: "Gusts", fields: ["wind_gust"], text: `${kmh(v.wind_gust ?? 0)} km/h` },
    { label: "Rain, last hour", fields: ["rainfall"], text: `${round(v.rainfall ?? 0, 1)} mm` },
    { label: "Cloud cover", fields: ["cloud_cover"], text: `${round(v.cloud_cover ?? 0)}%` },
    { label: "Pressure", fields: ["pressure"], text: `${round(v.pressure ?? 0)} hPa` },
  ];
  return (
    <section className="card wx-hero" aria-live="polite">
      <div className="wx-hero-head">
        <div>
          <h2 className="wx-hero-name">{heading}</h2>
          <p className="wx-hero-time">{formatEat(row.observed_at ?? row.issued_at)}</p>
          <p className="wx-hero-time">{liveSources(row)}</p>
        </div>
        <Link className="link" to={target.to}>
          {target.text}
        </Link>
      </div>
      <div className="wx-hero-main">
        <SkyIcon kind={sky(row)} size={88} />
        <div>
          <p className="wx-hero-temp">
            <Shown row={row} fields={["temperature"]}>
              {round(v.temperature ?? 0)}°C
            </Shown>
          </p>
          <p className="wx-hero-desc">{capitalise(row.description) || "—"}</p>
        </div>
      </div>
      <dl className="wx-stats">
        {stats.map((s) => (
          <div key={s.label} className="wx-stat">
            <dt>{s.label}</dt>
            <dd>
              <Shown row={row} fields={s.fields}>
                {s.text}
              </Shown>
            </dd>
          </div>
        ))}
      </dl>
      <Outlook run={run} />
    </section>
  );
}

// ---------- Tiles ----------

function Tile({ name, row, selected, onSelect }) {
  const fresh = row && isCurrent(row);
  const v = fresh ? row.values : null;
  return (
    <li>
      <button type="button" className={`wx-tile${selected ? " selected" : ""}`} aria-pressed={selected} onClick={() => onSelect(name)}>
        <span className="wx-tile-name">{name}</span>
        {fresh ? (
          <>
            <span className="wx-tile-main">
              <SkyIcon kind={sky(row)} size={40} />
              <span className="wx-tile-temp">
                {v.temperature == null ? "—" : `${Math.round(v.temperature)}°`}
              </span>
              <span className="wx-dot" style={{ background: tempColor(v.temperature) }} aria-hidden="true" />
            </span>
            <span className="wx-tile-desc">{capitalise(row.description) || "—"}</span>
            <span className="wx-tile-meta">
              {v.humidity != null && `${Math.round(v.humidity)}% humidity`}
              {v.wind_speed != null && ` · ${kmh(v.wind_speed)} km/h`}
            </span>
          </>
        ) : (
          <span className="hint">No recent data</span>
        )}
      </button>
    </li>
  );
}

function TileGrid({ title, names, current, selected, onSelect }) {
  return (
    <section aria-labelledby={`${title}-heading`} className="stack">
      <h2 id={`${title}-heading`} className="card-title">
        {title}
      </h2>
      <ul className="wx-tiles">
        {names.map((name) => (
          <Tile key={name} name={name} row={current[name]} selected={name === selected} onSelect={onSelect} />
        ))}
      </ul>
    </section>
  );
}

export default function CurrentWeatherPage() {
  const { weather, home } = useApp();
  const [chosen, setChosen] = useState(null);
  const loading = weather.currentList === null || !weather.boundaries;
  const fallback = home ?? (weather.nairobiNames.includes("Westlands") ? "Westlands" : weather.nairobiNames[0]);
  const selected = chosen ?? fallback;
  const updated = useMemo(() => {
    const times = (weather.currentList ?? []).map((r) => r.observed_at ?? r.issued_at).filter(Boolean);
    return times.length ? times.reduce((a, b) => (a > b ? a : b)) : null;
  }, [weather.currentList]);

  const select = (name) => setChosen(name);
  const selectFromTile = (name) => {
    setChosen(name);
    document.querySelector(".wx-hero")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  return (
    <div className="stack">
      <div className="wx-title-row">
        <h1 className="page-title">Current weather</h1>
        {updated && <p className="hint">Updated {formatEat(updated)}</p>}
      </div>
      {loading ? (
        <p className="hint">Loading…</p>
      ) : (
        <>
          <div className="wx-top">
            <section className="card map-card" aria-label="Temperature across Nairobi">
              <div className="map">
                <WeatherMap boundaries={weather.boundaries} current={weather.current} selected={selected} onSelect={select} />
              </div>
              <Legend />
            </section>
            <Hero name={selected} row={weather.current[selected]} run={weather.runs[selected]} />
          </div>
          <TileGrid title="Nairobi constituencies" names={weather.nairobiNames} current={weather.current} selected={selected} onSelect={selectFromTile} />
          <TileGrid title="Other towns" names={weather.townNames} current={weather.current} selected={selected} onSelect={selectFromTile} />
        </>
      )}
    </div>
  );
}
