import { Records } from "./records";
export type SalesData = {
  currency: string;
  daily: { day: string; orders: number; gross: string }[];
};
export function SalesChart({ data }: { data: SalesData }) {
  const max = Math.max(1, ...data.daily.map((point) => Number(point.gross)));
  return (
    <section className="panel">
      <div className="bar">
        <h2>Sales over time</h2>
        <span className="badge">{data.currency} · Last 30 days</span>
      </div>
      {data.daily.length ? (
        <>
          <div
            role="img"
            aria-label={"Daily gross sales in " + data.currency}
            style={{
              display: "flex",
              alignItems: "end",
              gap: 8,
              height: 180,
              padding: 16,
              borderBottom: "1px solid var(--line)",
            }}
          >
            {data.daily.map((point) => (
              <div
                key={point.day}
                title={point.day + ": " + data.currency + " " + point.gross}
                style={{
                  height: Math.max(2, (Number(point.gross) / max) * 100) + "%",
                  background: "var(--accent)",
                  flex: 1,
                  borderRadius: "4px 4px 0 0",
                }}
              />
            ))}
          </div>
          <Records value={data.daily} />
        </>
      ) : (
        <p className="muted">
          Your sales history will appear here after paid orders are recorded.
        </p>
      )}
    </section>
  );
}
