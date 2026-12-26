import { useEffect, useRef, useState } from "react";

interface VisitorStatsPayload {
  enabled: boolean;
  totalVisits?: number;
  visitsToday?: number;
  visitsThisMonth?: number;
}

function formatCount(value: number): string {
  return new Intl.NumberFormat(undefined, { notation: value >= 100_000 ? "compact" : "standard" }).format(value);
}

export default function VisitorCounter({
  username,
  disabled,
}: {
  username: string;
  disabled?: boolean;
}) {
  const [stats, setStats] = useState<{
    totalVisits: number;
    visitsToday: number;
    visitsThisMonth: number;
  } | null>(null);
  const trackedForRef = useRef<string | null>(null);

  useEffect(() => {
    if (disabled) return;
    const normalized = username.trim().toLowerCase();
    if (!normalized) return;
    if (trackedForRef.current === normalized) return;
    trackedForRef.current = normalized;

    let active = true;
    const controller = new AbortController();

    const recordVisit = async () => {
      try {
        const response = await fetch(normalized === "alex" ? "/api/visitors" : "/api/account/visitors", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: normalized }),
          signal: controller.signal,
        });
        if (!response.ok) return;
        const payload: unknown = await response.json();
        if (!active || typeof payload !== "object" || payload === null) return;
        const data = payload as VisitorStatsPayload;
        if (!data.enabled || typeof data.totalVisits !== "number") {
          setStats(null);
          return;
        }
        setStats({
          totalVisits: data.totalVisits,
          visitsToday: typeof data.visitsToday === "number" ? data.visitsToday : 0,
          visitsThisMonth: typeof data.visitsThisMonth === "number" ? data.visitsThisMonth : 0,
        });
      } catch {
        // Silently ignore offline/local errors so the profile always renders cleanly.
      }
    };

    void recordVisit();
    return () => {
      active = false;
      controller.abort();
    };
  }, [username, disabled]);

  if (!stats) return null;

  return (
    <div className="visitor-counter" aria-label="Profile visit statistics">
      <span className="visitor-counter-dot" aria-hidden="true" />
      <span className="visitor-counter-item">
        <strong>{formatCount(stats.totalVisits)}</strong>
        <small>{stats.totalVisits === 1 ? "visit" : "visits"}</small>
      </span>
      <span className="visitor-counter-sep" aria-hidden="true" />
      <span className="visitor-counter-item">
        <strong>{formatCount(stats.visitsToday)}</strong>
        <small>today</small>
      </span>
      <span className="visitor-counter-sep" aria-hidden="true" />
      <span className="visitor-counter-item">
        <strong>{formatCount(stats.visitsThisMonth)}</strong>
        <small>this month</small>
      </span>
    </div>
  );
}
