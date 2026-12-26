import { useCallback, useEffect, useMemo, useState } from "react";

interface DailyPoint {
  day: string;
  visits: number;
  uniqueVisitors: number;
}

interface AnalyticsPayload {
  configured: boolean;
  username: string;
  isPublic: boolean;
  showVisitorCounter: boolean;
  totalVisits: number;
  uniqueVisitors: number;
  visitsToday: number;
  uniqueToday: number;
  visitsThisMonth: number;
  daily: DailyPoint[];
  privacyNote?: string;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat().format(value);
}

function formatShortDay(isoDay: string): string {
  const parts = isoDay.split("-");
  if (parts.length !== 3) return isoDay;
  const date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

export default function OwnerAnalyticsPanel({ isLocalHost }: { isLocalHost: boolean }) {
  const [days, setDays] = useState<7 | 14 | 30>(30);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(!isLocalHost);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const loadAnalytics = useCallback(async (windowDays: 7 | 14 | 30, isManualRefresh = false) => {
    if (isLocalHost) return;
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const response = await fetch(`/owner/analytics?days=${windowDays}`, { cache: "no-store" });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null &&
          "error" in payload && typeof payload.error === "string"
          ? payload.error
          : "Visitor analytics could not be loaded.";
        throw new Error(message);
      }
      if (typeof payload !== "object" || payload === null || !("totalVisits" in payload)) {
        throw new Error("Visitor analytics returned an unexpected format.");
      }
      setData(payload as AnalyticsPayload);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Visitor analytics could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isLocalHost]);

  useEffect(() => {
    void loadAnalytics(days);
  }, [days, loadAnalytics]);

  async function updateSettings(patch: { isPublic?: boolean; showVisitorCounter?: boolean }) {
    if (!data || saving) return;
    setSaving(true);
    setSaveMessage("");
    setError("");
    try {
      const response = await fetch("/owner/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const message = typeof result === "object" && result !== null &&
          "error" in result && typeof result.error === "string"
          ? result.error
          : "Settings could not be saved.";
        throw new Error(message);
      }
      setData((current) => current ? {
        ...current,
        isPublic: patch.isPublic ?? current.isPublic,
        showVisitorCounter: patch.showVisitorCounter ?? current.showVisitorCounter,
      } : current);
      setSaveMessage("Visibility settings saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Settings could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const insights = useMemo(() => {
    const daily = data?.daily ?? [];
    if (daily.length === 0) return null;
    const periodVisits = daily.reduce((sum, d) => sum + d.visits, 0);
    const avgPerDay = periodVisits / daily.length;
    const peak = daily.reduce((best, item) => (item.visits > best.visits ? item : best), daily[0]);
    return { periodVisits, avgPerDay, peak };
  }, [data]);

  const chartGeometry = useMemo(() => {
    const daily = data?.daily ?? [];
    if (daily.length === 0) return null;
    const width = 760;
    const height = 200;
    const padLeft = 36;
    const padRight = 14;
    const padTop = 18;
    const padBottom = 18;
    const innerWidth = width - padLeft - padRight;
    const innerHeight = height - padTop - padBottom;
    const maxVisits = Math.max(4, ...daily.map((d) => Math.max(d.visits, d.uniqueVisitors)));
    const niceMax = Math.ceil(maxVisits / 2) * 2;
    const midValue = Math.round(niceMax / 2);

    const points = daily.map((item, index) => {
      const x = daily.length === 1
        ? padLeft + innerWidth / 2
        : padLeft + (index / (daily.length - 1)) * innerWidth;
      const yVisits = padTop + innerHeight - (item.visits / niceMax) * innerHeight;
      const yUnique = padTop + innerHeight - (item.uniqueVisitors / niceMax) * innerHeight;
      return { ...item, x, yVisits, yUnique };
    });

    const visitsLine = points
      .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.yVisits.toFixed(1)}`)
      .join(" ");
    const uniqueLine = points
      .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.yUnique.toFixed(1)}`)
      .join(" ");
    const baselineY = padTop + innerHeight;
    const areaPath = `${visitsLine} L ${points[points.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`;

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      innerHeight,
      baselineY,
      niceMax,
      midValue,
      points,
      visitsLine,
      uniqueLine,
      areaPath,
    };
  }, [data]);

  const activePoint = hoveredIndex !== null && chartGeometry
    ? chartGeometry.points[hoveredIndex] ?? null
    : null;

  const recentTableRows = useMemo(() => {
    const daily = data?.daily ?? [];
    return [...daily].reverse().slice(0, 10);
  }, [data]);

  return (
    <section className="owner-analytics-panel" aria-label="Visitor analytics">
      <div className="owner-analytics-head">
        <div>
          <b>Visitor analytics &amp; visibility</b>
          <p>Private stats for your public profile. Owner visits and obvious bots are excluded automatically.</p>
        </div>
        {!isLocalHost && (
          <div className="owner-analytics-controls">
            <div className="owner-analytics-range" role="group" aria-label="History range">
              {([7, 14, 30] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={days === option ? "is-active" : ""}
                  aria-pressed={days === option}
                  onClick={() => setDays(option)}
                >
                  {option}d
                </button>
              ))}
            </div>
            <button
              type="button"
              className="owner-refresh-btn"
              disabled={refreshing || loading}
              onClick={() => void loadAnalytics(days, true)}
              aria-label="Refresh analytics"
            >
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        )}
      </div>

      {isLocalHost ? (
        <p className="owner-analytics-note">
          Analytics run on Cloudflare Pages with your <code>DB</code> D1 binding. Deploy the site and apply{" "}
          <code>migrations/0003_visitor_analytics.sql</code> to view live visitor history here.
        </p>
      ) : loading ? (
        <p className="owner-analytics-note" role="status">Loading visitor analytics…</p>
      ) : error && !data ? (
        <p className="owner-feedback owner-feedback-error" role="alert">{error}</p>
      ) : data ? (
        <>
          <div className="owner-analytics-toggles">
            <label className="owner-toggle">
              <input
                type="checkbox"
                checked={data.showVisitorCounter}
                disabled={saving}
                onChange={(event) => void updateSettings({ showVisitorCounter: event.target.checked })}
              />
              <span>
                <strong>Public visitor counter</strong>
                <small>Show total, daily, and monthly visits on your profile.</small>
              </span>
            </label>
            <label className="owner-toggle">
              <input
                type="checkbox"
                checked={data.isPublic}
                disabled={saving}
                onChange={(event) => void updateSettings({ isPublic: event.target.checked })}
              />
              <span>
                <strong>Public profile &amp; Discord preview</strong>
                <small>When off, metadata and preview cards hide your name, bio, and avatar.</small>
              </span>
            </label>
          </div>

          {saveMessage && <p className="owner-feedback" role="status">{saveMessage}</p>}
          {error && <p className="owner-feedback owner-feedback-error" role="alert">{error}</p>}

          <div className="owner-analytics-kpis">
            <article className="analytics-kpi">
              <span>Total visits</span>
              <strong>{formatNumber(data.totalVisits)}</strong>
            </article>
            <article className="analytics-kpi">
              <span>Unique visitors</span>
              <strong>{formatNumber(data.uniqueVisitors)}</strong>
            </article>
            <article className="analytics-kpi">
              <span>Visits today</span>
              <strong>{formatNumber(data.visitsToday)}</strong>
              <small>{formatNumber(data.uniqueToday)} unique</small>
            </article>
            <article className="analytics-kpi">
              <span>This month</span>
              <strong>{formatNumber(data.visitsThisMonth)}</strong>
            </article>
          </div>

          {insights && (
            <div className="owner-analytics-insights">
              <span>Last {days} days: <strong>{formatNumber(insights.periodVisits)}</strong> visits</span>
              <span className="insight-sep" aria-hidden="true">·</span>
              <span>Daily avg: <strong>{insights.avgPerDay.toFixed(1)}</strong></span>
              <span className="insight-sep" aria-hidden="true">·</span>
              <span>
                Peak day:{" "}
                <strong>
                  {insights.peak.visits > 0
                    ? `${formatShortDay(insights.peak.day)} (${formatNumber(insights.peak.visits)})`
                    : "No visits yet"}
                </strong>
              </span>
            </div>
          )}

          {chartGeometry && (
            <div className="owner-analytics-chart">
              <div className="owner-analytics-chart-meta">
                <span>
                  {activePoint
                    ? `${formatShortDay(activePoint.day)} · ${activePoint.visits} visits · ${activePoint.uniqueVisitors} unique`
                    : data.totalVisits === 0
                      ? `Waiting for your first visitor — share /${data.username} to start tracking`
                      : `Daily history (last ${days} days)`}
                </span>
                <span className="chart-legend">
                  <i><b className="dot-visits" />Visits</i>
                  <i><b className="dot-unique" />Unique</i>
                </span>
              </div>
              <svg
                viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                className="analytics-svg"
                role="img"
                aria-label={`Visitor history for the last ${days} days`}
                onMouseLeave={() => setHoveredIndex(null)}
              >
                <defs>
                  <linearGradient id="ysVisitsFill" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#a99af7" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="#5b7cfa" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="ysVisitsStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#a99af7" />
                    <stop offset="100%" stopColor="#6c8cff" />
                  </linearGradient>
                </defs>
                {/* Y-axis gridlines & labels */}
                <line x1={chartGeometry.padLeft} y1={chartGeometry.padTop} x2={chartGeometry.width - chartGeometry.padRight} y2={chartGeometry.padTop} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 4" />
                <text x={chartGeometry.padLeft - 8} y={chartGeometry.padTop + 4} textAnchor="end" fontSize="10" fill="rgba(255,255,255,0.38)">{chartGeometry.niceMax}</text>
                <line x1={chartGeometry.padLeft} y1={chartGeometry.padTop + chartGeometry.innerHeight / 2} x2={chartGeometry.width - chartGeometry.padRight} y2={chartGeometry.padTop + chartGeometry.innerHeight / 2} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 4" />
                <text x={chartGeometry.padLeft - 8} y={chartGeometry.padTop + chartGeometry.innerHeight / 2 + 4} textAnchor="end" fontSize="10" fill="rgba(255,255,255,0.38)">{chartGeometry.midValue}</text>
                <line x1={chartGeometry.padLeft} y1={chartGeometry.baselineY} x2={chartGeometry.width - chartGeometry.padRight} y2={chartGeometry.baselineY} stroke="rgba(255,255,255,0.09)" />
                <text x={chartGeometry.padLeft - 8} y={chartGeometry.baselineY + 4} textAnchor="end" fontSize="10" fill="rgba(255,255,255,0.38)">0</text>

                <path d={chartGeometry.areaPath} fill="url(#ysVisitsFill)" />
                <path d={chartGeometry.visitsLine} fill="none" stroke="url(#ysVisitsStroke)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                <path d={chartGeometry.uniqueLine} fill="none" stroke="#6c8cff" strokeWidth="1.75" strokeDasharray="4 4" strokeLinecap="round" strokeLinejoin="round" opacity="0.82" />
                {chartGeometry.points.map((point, index) => (
                  <g key={point.day} onMouseEnter={() => setHoveredIndex(index)}>
                    {hoveredIndex === index && (
                      <line
                        x1={point.x}
                        y1={chartGeometry.padTop}
                        x2={point.x}
                        y2={chartGeometry.baselineY}
                        stroke="rgba(169,154,247,0.35)"
                        strokeDasharray="2 3"
                      />
                    )}
                    <rect
                      x={point.x - 10}
                      y={0}
                      width="20"
                      height={chartGeometry.height}
                      fill="transparent"
                    />
                    <circle
                      cx={point.x}
                      cy={point.yVisits}
                      r={hoveredIndex === index ? 4.5 : 0}
                      fill="#a99af7"
                      stroke="#111114"
                      strokeWidth="2"
                    >
                      <title>{`${formatShortDay(point.day)}: ${point.visits} visits, ${point.uniqueVisitors} unique`}</title>
                    </circle>
                  </g>
                ))}
              </svg>
            </div>
          )}

          {recentTableRows.length > 0 && (
            <div className="owner-analytics-table-wrap">
              <table className="owner-analytics-table">
                <thead>
                  <tr>
                    <th>Day (UTC)</th>
                    <th>Visits</th>
                    <th>Unique</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTableRows.map((row) => (
                    <tr key={row.day}>
                      <td>{formatShortDay(row.day)}</td>
                      <td>{formatNumber(row.visits)}</td>
                      <td>{formatNumber(row.uniqueVisitors)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="owner-analytics-note">
            {data.privacyNote}
          </p>
        </>
      ) : null}
    </section>
  );
}
