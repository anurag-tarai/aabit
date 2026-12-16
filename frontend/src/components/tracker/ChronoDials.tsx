import React from 'react';

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcPath(cx: number, cy: number, r: number, s: number, e: number): string {
  const [x1, y1] = polar(cx, cy, r, s);
  const [x2, y2] = polar(cx, cy, r, e);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${Math.abs(e - s) > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export const HabitsMeterSvg: React.FC<{ done: number; total: number }> = ({ done, total }) => {
  const safeTotal = Math.max(total, 1);
  const start = -130;
  const span = 260;
  const gap = safeTotal > 8 ? 3 : 6;
  const segSpan = (span - gap * (safeTotal - 1)) / safeTotal;
  const [nx, ny] = polar(54, 54, 28, total > 0 ? start + (done / total) * span : start);
  const [lx0, ly0] = polar(54, 54, 46, -130);
  const [lxN, lyN] = polar(54, 54, 46, 130);

  return (
    <svg viewBox="0 0 108 108" className="w-24 h-24 flex-shrink-0">
      <circle cx="54" cy="54" r="50" fill="#101217" stroke="#2A2F3A" strokeWidth="1.25" />
      {total > 0 &&
        Array.from({ length: total }).map((_, i) => {
          const a1 = start + i * (segSpan + gap);
          return (
            <path
              key={i}
              d={arcPath(54, 54, 37, a1, a1 + segSpan)}
              fill="none"
              stroke={i < done ? '#4ADE80' : '#232833'}
              strokeWidth="7"
              strokeLinecap="round"
            />
          );
        })}
      <text x={lx0.toFixed(1)} y={(ly0 + 3).toFixed(1)} fill="#7E8594" fontSize="9" fontFamily="monospace" textAnchor="middle">0</text>
      <text x={lxN.toFixed(1)} y={(lyN + 3).toFixed(1)} fill="#4ADE80" fontSize="9" fontFamily="monospace" textAnchor="middle">{total}</text>
      <line x1="54" y1="54" x2={nx.toFixed(1)} y2={ny.toFixed(1)} stroke="#ECEFF4" strokeWidth="2" strokeLinecap="round" />
      <circle cx="54" cy="54" r="3.5" fill="#ECEFF4" />
      <text x="54" y="84" fill="#7E8594" fontSize="8" fontFamily="monospace" fontWeight="700" textAnchor="middle">DONE</text>
    </svg>
  );
};

export const ConsistencyMeterSvg: React.FC<{ pct: number }> = ({ pct }) => {
  const start = -130;
  const span = 260;
  const col = pct >= 75 ? '#4ADE80' : '#FF471A';
  const endDeg = start + (Math.min(100, Math.max(0, pct)) / 100) * span;
  const [nx, ny] = polar(54, 54, 29, endDeg);

  return (
    <svg viewBox="0 0 108 108" className="w-24 h-24 flex-shrink-0">
      <circle cx="54" cy="54" r="50" fill="#101217" stroke="#2A2F3A" strokeWidth="1.25" />
      <path d={arcPath(54, 54, 43, start + 0.75 * span, 130)} fill="none" stroke="rgba(74,222,128,0.35)" strokeWidth="2.5" strokeLinecap="round" />
      <path d={arcPath(54, 54, 36.5, start, 130)} fill="none" stroke="#232833" strokeWidth="6" strokeLinecap="round" />
      {pct > 0 && <path d={arcPath(54, 54, 36.5, start, endDeg)} fill="none" stroke={col} strokeWidth="6" strokeLinecap="round" />}
      {[0, 50, 75, 100].map(v => {
        const [tx, ty] = polar(54, 54, 24, start + (v / 100) * span);
        return (
          <text key={v} x={tx.toFixed(1)} y={(ty + 3).toFixed(1)} fill={v === 75 ? '#4ADE80' : '#7E8594'} fontSize="7.5" fontFamily="monospace" textAnchor="middle">
            {v}
          </text>
        );
      })}
      <line x1="54" y1="54" x2={nx.toFixed(1)} y2={ny.toFixed(1)} stroke={col} strokeWidth="2" strokeLinecap="round" />
      <circle cx="54" cy="54" r="3.5" fill="#ECEFF4" />
      <text x="54" y="84" fill="#7E8594" fontSize="8" fontFamily="monospace" fontWeight="700" textAnchor="middle">RATE</text>
    </svg>
  );
};

export const TimerMeterSvg: React.FC<{ secRem: number }> = ({ secRem }) => {
  const frac = secRem / 1500;
  const circ = 2 * Math.PI * 38;
  const deg = (1 - frac) * 360;
  const marks = [
    { l: '25', a: 0 },
    { l: '5', a: 72 },
    { l: '10', a: 144 },
    { l: '15', a: 216 },
    { l: '20', a: 288 },
  ];

  return (
    <svg viewBox="0 0 108 108" className="w-24 h-24 flex-shrink-0">
      <circle cx="54" cy="54" r="50" fill="#101217" stroke="#2A2F3A" strokeWidth="1.25" />
      <circle cx="54" cy="54" r="38" fill="none" stroke="#232833" strokeWidth="5.5" />
      <circle
        cx="54"
        cy="54"
        r="38"
        fill="none"
        stroke="#FF471A"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeDasharray={circ.toFixed(2)}
        strokeDashoffset={(circ * (1 - frac)).toFixed(2)}
        transform="rotate(-90 54 54)"
      />
      {marks.map(m => {
        const [tx, ty] = polar(54, 54, 26, m.a);
        return (
          <text key={m.l} x={tx.toFixed(1)} y={(ty + 3).toFixed(1)} fill="#7E8594" fontSize="8" fontFamily="monospace" textAnchor="middle">
            {m.l}
          </text>
        );
      })}
      <g transform={`rotate(${deg.toFixed(1)} 54 54)`}>
        <line x1="54" y1="57" x2="54" y2="17" stroke="#FF471A" strokeWidth="2" strokeLinecap="round" />
      </g>
      <circle cx="54" cy="54" r="3.5" fill="#ECEFF4" />
      <text x="54" y="71" fill="#7E8594" fontSize="7.5" fontFamily="monospace" fontWeight="700" textAnchor="middle">MIN</text>
    </svg>
  );
};
