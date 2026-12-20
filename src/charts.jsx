import React from "react";

export const rupees = (x) => `${x < 0 ? "−" : ""}₹${Math.abs(Math.round(x)).toLocaleString("en-IN")}`;

// Small price history line for one market.
export function Sparkline({ history }) {
  const prices = history.map((x) => x.price);
  const min = Math.min(...prices);
  const span = Math.max(...prices) - min || 1;
  const x = (i) => (prices.length > 1 ? (i / (prices.length - 1)) * 76 + 2 : 40);
  const y = (v) => 22 - ((v - min) / span) * 20;
  return (
    <svg className="spark" viewBox="0 0 80 24" role="img" aria-label={`${prices.length} reported prices, ${rupees(min)} to ${rupees(min + span)}`}>
      <polyline points={prices.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
      <circle cx={x(prices.length - 1)} cy={y(prices.at(-1))} r="2.5" />
    </svg>
  );
}

// For each top market: what is kept, lost to spoilage and paid as freight.
export function Bars({ rows, labels }) {
  const whole = (r) => r.price * r.tonnesQ;
  const max = Math.max(...rows.map(whole));
  const pct = (v) => `${Math.max(0, (v / max) * 100)}%`;
  return (
    <div>
      <ul className="legend">
        <li><i className="k" />{labels.keptShort}</li>
        <li><i className="f" />{labels.freight}</li>
        <li><i className="s" />{labels.spoilage}</li>
      </ul>
      <ol className="bars">
        {rows.map((r) => (
          <li key={r.id}>
            <span className="name">{r.market}</span>
            <span className="track" aria-hidden="true">
              <i className="k" style={{ width: pct(r.net) }} />
              <i className="f" style={{ width: pct(r.freight) }} />
              <i className="s" style={{ width: pct(whole(r) - r.revenue) }} />
            </span>
            <b>{rupees(r.net)}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}

// Every mandi as a dot (together they outline India), with the route to the best one.
export function DotMap({ markets, origin, best, label }) {
  const x = (lon) => (lon - 67.5) * 10;
  const y = (lat) => (37 - lat) * 10.8;
  return (
    <svg className="map" viewBox="0 0 305 325" role="img" aria-label={label}>
      {markets.map((m) => <circle key={m.id} className="dot" cx={x(m.lon)} cy={y(m.lat)} r="1.6" />)}
      {best && (
        <g>
          <line x1={x(origin.lon)} y1={y(origin.lat)} x2={x(best.lon)} y2={y(best.lat)} />
          <circle className="from" cx={x(origin.lon)} cy={y(origin.lat)} r="4.5" />
          <circle className="to" cx={x(best.lon)} cy={y(best.lat)} r="5.5" />
        </g>
      )}
    </svg>
  );
}
