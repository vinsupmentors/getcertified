// Lightweight, dependency-free charts (plain SVG) for the admin analytics
// section — avoids pulling in a charting library for two small visuals.

export function PassRateTrendChart({ data }) {
  if (!data || data.length === 0) {
    return <div className="text-gray-400 text-sm py-10 text-center">No submissions in the last 14 days yet.</div>;
  }
  const W = 640, H = 160, PAD = 24;
  const maxSubmissions = Math.max(1, ...data.map(d => d.submissions));
  const points = data.map((d, i) => {
    const x = PAD + (i / Math.max(1, data.length - 1)) * (W - PAD * 2);
    const y = H - PAD - (d.passRate / 100) * (H - PAD * 2);
    return { x, y, ...d };
  });
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
      {[0, 25, 50, 75, 100].map(v => {
        const y = H - PAD - (v / 100) * (H - PAD * 2);
        return <g key={v}>
          <line x1={PAD} y1={y} x2={W - PAD} y2={y} stroke="#E5E7EB" strokeWidth="1" />
          <text x={2} y={y + 3} fontSize="9" fill="#9CA3AF">{v}%</text>
        </g>;
      })}
      <path d={path} fill="none" stroke="#4F46E5" strokeWidth="2.5" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="3.5" fill="#4F46E5" />
          <title>{`${p.date}: ${p.passRate}% pass rate (${p.submissions} submissions)`}</title>
        </g>
      ))}
    </svg>
  );
}

export function SubjectDifficultyBars({ data }) {
  if (!data || data.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {data.map(s => (
        <div key={s.subject}>
          <div className="flex justify-between text-[12.5px] mb-1">
            <span className="font-semibold text-gray-700">{s.subject}</span>
            <span className="text-gray-400">
              {s.avgPercentage === null ? 'No submissions yet' : `avg ${s.avgPercentage}% · ${s.passRate}% pass rate`}
            </span>
          </div>
          <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${s.avgPercentage === null ? '' : s.avgPercentage >= 75 ? 'bg-green-600' : s.avgPercentage >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
              style={{ width: `${s.avgPercentage ?? 0}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
