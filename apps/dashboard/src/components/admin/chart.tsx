"use client";

import { useId, useState } from "react";

export type ChartPoint = {
  key: string;
  gross_minor: number;
  net_retail_minor: number;
  refund_minor: number;
  orders: number;
  commission_minor: number;
};
export function MiniBars({
  values,
  blue = false,
}: {
  values: number[];
  blue?: boolean;
}) {
  const max = Math.max(1, ...values);
  return (
    <span
      className={`admin-mini-bars ${blue ? "blue" : ""}`}
      aria-hidden="true"
    >
      {values.map((value, index) => (
        <i
          key={index}
          style={{
            height: `${Math.max(3, (value / max) * 100)}%`,
            opacity: 0.3 + (index / Math.max(1, values.length)) * 0.7,
          }}
        />
      ))}
    </span>
  );
}
export function RevenueChart({
  points,
  currency,
  from,
  to,
}: {
  points: ChartPoint[];
  currency: string;
  from: string;
  to: string;
}) {
  const [group, setGroup] = useState("daily");
  const id = useId().replaceAll(":", "");
  const rows: ChartPoint[] = [];
  const last = new Date(to + "T00:00:00Z");
  for (
    const day = new Date(from + "T00:00:00Z");
    day <= last;
    day.setUTCDate(day.getUTCDate() + 1)
  ) {
    const key = day.toISOString().slice(0, 10);
    const point = points.find((row) => row.key === key);
    const bucket =
      group === "monthly"
        ? key.slice(0, 7)
        : group === "weekly"
          ? String(
              Math.floor(
                rows.length
                  ? (day.getTime() - new Date(from + "T00:00:00Z").getTime()) /
                      604800000
                  : 0,
              ),
            )
          : key;
    const previous = rows.at(-1);
    if (previous && previous.key === bucket) {
      previous.gross_minor += point?.gross_minor ?? 0;
      previous.net_retail_minor += point?.net_retail_minor ?? 0;
      previous.refund_minor += point?.refund_minor ?? 0;
      previous.orders += point?.orders ?? 0;
      previous.commission_minor += point?.commission_minor ?? 0;
    } else
      rows.push({
        key: bucket,
        gross_minor: point?.gross_minor ?? 0,
        net_retail_minor: point?.net_retail_minor ?? 0,
        refund_minor: point?.refund_minor ?? 0,
        orders: point?.orders ?? 0,
        commission_minor: point?.commission_minor ?? 0,
      });
  }
  const max = Math.max(100, ...rows.map((row) => row.gross_minor));
  const x = (index: number) =>
    42 + (index / Math.max(1, rows.length - 1)) * 410;
  const y = (value: number) => 177 - (value / max) * 149;
  const maxOrders = Math.max(1, ...rows.map((row) => row.orders));
  const line = (key: "gross_minor" | "orders" | "commission_minor") =>
    rows
      .map(
        (row, index) =>
          `${index ? "L" : "M"}${x(index)},${key === "orders" ? 177 - (row.orders / maxOrders) * 149 : y(row[key])}`,
      )
      .join(" ");
  return (
    <>
      <div className="admin-chart-toolbar">
        <div className="admin-chart-legend">
          <span>
            <i />
            Gross sales
          </span>
          <span>
            <i />
            Orders (right axis)
          </span>
          <span>
            <i />
            Marketplace revenue
          </span>
        </div>
        <select
          aria-label="Chart interval"
          value={group}
          onChange={(event) => setGroup(event.target.value)}
        >
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
      </div>
      <svg
        className="admin-sales-chart"
        viewBox="0 0 485 208"
        role="img"
        aria-label={`Sales and orders in ${currency}, ${from} to ${to}. ${points.length ? "Recorded captured sales. Orders use the right axis; revenue is recorded commission." : "No captured sales in this period."}`}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#309687" stopOpacity=".28" />
            <stop offset="1" stopColor="#DDF2EC" stopOpacity=".12" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((index) => (
          <g key={index}>
            <line
              x1="42"
              x2="452"
              y1={28 + index * 37.25}
              y2={28 + index * 37.25}
              stroke="#eaf0f3"
            />
            <text x="30" y={32 + index * 37.25} textAnchor="end">
              {new Intl.NumberFormat("en", {
                notation: "compact",
                maximumFractionDigits: 1,
              }).format((max / 100) * (1 - index / 4))}
            </text>
            <text x="463" y={32 + index * 37.25}>
              {Math.round(maxOrders * (1 - index / 4))}
            </text>
          </g>
        ))}
        {[0, 1, 2, 3, 4, 5, 6].map((index) => (
          <line
            key={index}
            x1={42 + (index * 410) / 6}
            x2={42 + (index * 410) / 6}
            y1="28"
            y2="177"
            stroke="#f0f4f5"
          />
        ))}
        <path
          d={`${line("gross_minor")} L${x(rows.length - 1)},177 L42,177Z`}
          fill={`url(#${id})`}
        />
        <path
          d={line("gross_minor")}
          fill="none"
          stroke="#005C53"
          strokeWidth="2"
        />
        <path
          d={line("orders")}
          fill="none"
          stroke="#00aa8d"
          strokeWidth="1.7"
        />
        <path
          d={line("commission_minor")}
          fill="none"
          stroke="#f3ad46"
          strokeWidth="1.5"
        />
        {rows
          .filter(
            (_, index) =>
              index % Math.max(1, Math.ceil(rows.length / 12)) === 0,
          )
          .map((row) => (
            <circle
              key={row.key}
              cx={x(rows.indexOf(row))}
              cy={y(row.gross_minor)}
              r="2.4"
              fill="#005C53"
            />
          ))}
        <text x="42" y="199">
          {from.slice(5)}
        </text>
        <text x="246" y="199" textAnchor="middle">
          {currency}
        </text>
        <text x="452" y="199" textAnchor="end">
          {to.slice(5)}
        </text>
        {!points.length ? (
          <text
            x="246"
            y="105"
            textAnchor="middle"
            className="admin-chart-empty"
          >
            No captured sales in this period
          </text>
        ) : null}
      </svg>
    </>
  );
}
