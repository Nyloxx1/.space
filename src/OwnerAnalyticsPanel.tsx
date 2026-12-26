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
  const [days, setDays] = useState<14 | 30>(30);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(!isLocalHost);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const loadAnalytics = useCallback(async (windowDays: 14 | 30) => {
    if (isLocalHost) return;
    setLoading(true);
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

  const chartGeometry = useMemo(() => {
    const daily = data?.daily ?? [];
    if (daily.length === 0) return null;
    const width = 760;
    const height = 190;
    const padX = 12;
    const padTop = 18;
    const padBottom = 16;
    const innerWidth = width - padX * 2;
    const innerHeight = height - padTop - padBottom;
    const maxVisits = Math.max(4, ...daily.map((d) => Math.max(d.visits, d.uniqueVisitors)));

    const points = daily.map((item, index) => {
      const x = daily.length === 1
        ? padX + innerWidth / 2
        : padX + (index / (daily.length - 1)) * innerWidth;
      const yVisits = padTop + innerHeight - (item.visits / maxVisits) * innerHeight;
      const yUnique = padTop + innerHeight - (item.uniqueVisitors / maxVisits) * innerHeight;
      return { ...item, x, yVisits, yUnique };
    });

    const visitsLine = points
      .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.yVisits.toFixed(1)}`)
      .join(" ");
    const uniqueLine = points
      .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.yUnique.toFixed(1)}`)
      .join(" ");
    const areaPath = `${visitsLine} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + innerHeight).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + innerHeight).toFixed(1)} Z`;

    return { width, height, padTop, innerHeight, maxVisits, points, visitsLine, uniqueLine, areaPath };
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
          <div className="owner-analytics-range" role="group" aria-label="History range">
            <button
              type="button"
              className={days === 14 ? "is-active" : ""}
              onClick={() => setDays(14)}
            >
              14 days
            </button>
            <button
              type="button"
              className={days === 30 ? "is-active" : ""}
              onClick={() => setDays(30)}
            >
              30 days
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

          {chartGeometry && (
            <div className="owner-analytics-chart">
              <div className="owner-analytics-chart-meta">
                <span>
                  {activePoint
                    ? `${formatShortDay(activePoint.day)} · ${activePoint.visits} visits · ${activePoint.uniqueVisitors} unique`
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
                    <stop offset="0%" stopColor="#a99af7" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#5b7cfa" stopOpacity="0.02" />
                  </linearGradient>
                  <linearGradient id="ysVisitsStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#a99af7" />
                    <stop offset="100%" stopColor="#6c8cff" />
                  </linearGradient>
                </defs>
                <line x1="12" y1={chartGeometry.padTop + chartGeometry.innerHeight} x2={chartGeometry.width - 12} y2={chartGeometry.padTop + chartGeometry.innerHeight} stroke="rgba(255,255,255,0.08)" />
                <path d={chartGeometry.areaPath} fill="url(#ysVisitsFill)" />
                <path d={chartGeometry.visitsLine} fill="none" stroke="url(#ysVisitsStroke)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                <path d={chartGeometry.uniqueLine} fill="none" stroke="#6c8cff" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
                {chartGeometry.points.map((point, index) => (
                  <g key={point.day} onMouseEnter={() => setHoveredIndex(index)}>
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
