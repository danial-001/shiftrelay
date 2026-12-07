import { motion, useReducedMotion } from 'motion/react';
import type { Chart } from '../../lib/types';

const W = 700;
const H = 132;

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** A station reading over the last 48 hours, with the shifts behind it and the limit as a dashed line. */
export function TrendChart({ chart }: { chart: Chart }) {
  const reduce = useReducedMotion();
  const t0 = new Date(chart.from).getTime();
  const t1 = new Date(chart.to).getTime();
  const values = chart.points.map((p) => p.value);
  const lo = Math.min(...values, chart.threshold);
  const hi = Math.max(...values, chart.threshold);
  const pad = Math.max(1, (hi - lo) * 0.18);
  const [min, max] = [Math.max(0, lo - pad), hi + pad];
  const x = (iso: string) => ((new Date(iso).getTime() - t0) / (t1 - t0)) * W;
  const y = (v: number) => 8 + (1 - (v - min) / (max - min)) * (H - 16);
  const out = (v: number) => (chart.bad === 'below' ? v < chart.threshold : v > chart.threshold);
  const pts = chart.points.map((p) => ({ x: x(p.at), y: y(p.value), out: out(p.value) }));
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const firstOut = pts.findIndex((p) => p.out);
  const outPath =
    firstOut >= 0
      ? pts
          .slice(Math.max(0, firstOut - 1))
          .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' ')
      : '';
  const last = pts[pts.length - 1];
  const lastValue = values[values.length - 1] ?? 0;
  const goodTop = chart.bad === 'below' ? 0 : y(chart.threshold);
  const goodHeight = chart.bad === 'below' ? y(chart.threshold) : H - y(chart.threshold);
  const unit = chart.unit === 'stops' ? '' : ` ${chart.unit}`;
  const label = `${chart.label}, last 48 hours: from ${fmt(values[0] ?? 0)} to ${fmt(lastValue)}${unit}. Limit ${fmt(
    chart.threshold,
  )}${unit}${chart.out_for_shifts ? `, out of limit for the last ${chart.out_for_shifts} shifts` : ''}.`;

  return (
    <section className="box chart" aria-label={chart.label}>
      <div className="box-head">
        <span>
          {chart.label}, last 48 h · <b style={{ color: 'var(--text-1)' }}>limit {fmt(chart.threshold)}{unit}</b>
        </span>
        <span>
          Now{' '}
          <b style={{ color: out(lastValue) ? 'var(--stop-300)' : 'var(--text-1)' }}>
            {fmt(lastValue)}
            {unit}
          </b>
          {chart.out_for_shifts > 0 && (
            <span className="tag tag-stop" style={{ marginLeft: 8 }}>
              Out of limit {chart.out_for_shifts} shift{chart.out_for_shifts === 1 ? '' : 's'}
            </span>
          )}
        </span>
      </div>
      <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H + 16}`} preserveAspectRatio="none">
        {chart.shifts.map((s, i) => (
          <g key={s.start}>
            <rect x={x(s.start)} y={0} width={Math.max(0, x(s.end) - x(s.start))} height={H} fill={i % 2 ? 'var(--bg-band)' : 'var(--bg-1)'} />
            <text x={x(s.start) + 6} y={H + 13} fill="var(--text-3)" fontSize="10" fontFamily="var(--font-mono)">
              {s.label}
            </text>
          </g>
        ))}
        <rect x={0} y={goodTop} width={W} height={goodHeight} fill="var(--brand-900)" opacity={0.45} />
        <line x1={0} x2={W} y1={y(chart.threshold)} y2={y(chart.threshold)} stroke="var(--stop-500)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <motion.path
          d={path}
          fill="none"
          stroke="var(--signal-500)"
          strokeWidth={2.2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.9, ease: [0.2, 0.7, 0.2, 1] }}
        />
        {outPath && (
          <motion.path
            d={outPath}
            fill="none"
            stroke="var(--stop-500)"
            strokeWidth={2.8}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.8, duration: 0.3 }}
          />
        )}
        {last && (
          <motion.circle
            cx={last.x}
            cy={last.y}
            r={4.5}
            fill={last.out ? 'var(--stop-500)' : 'var(--signal-500)'}
            stroke="var(--bg-0)"
            strokeWidth={2}
            initial={reduce ? false : { scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.9, type: 'spring', stiffness: 500, damping: 18 }}
          />
        )}
      </svg>
    </section>
  );
}
