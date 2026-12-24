import { useState } from 'react';
import { daysBetween, showDate } from './rules.js';

const W = 720;
const H = 240;

/** One measure over time. Hover or tap a point for its value. */
export function LineChart({ points, unit = '', target }) {
    const [on, setOn] = useState(null);
    const ys = [...points.map((p) => p.y), ...(target != null ? [target] : [])];
    const low = Math.min(...ys);
    const high = Math.max(...ys);
    const pad = (high - low || Math.abs(high) || 1) * 0.15;
    const span = Math.max(1, daysBetween(points[0].x, points.at(-1).x));
    const x = (p) => (points.length === 1 ? W / 2 : 50 + (daysBetween(points[0].x, p.x) / span) * (W - 80));
    const y = (v) => 15 + ((high + pad - v) / (high - low + pad * 2)) * (H - 50);
    const show = (n) => `${Math.round(n * 10) / 10}${unit ? ` ${unit}` : ''}`;
    const point = points[on] ?? points.at(-1);
    return (
        <div>
            <p className="text-sm" aria-live="polite"><b className="title">{show(point.y)}</b> <span className="muted">{showDate(point.x)}</span></p>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`From ${show(points[0].y)} to ${show(points.at(-1).y)}`}>
                {[low, (low + high) / 2, high].map((v, i) => <g key={i}><line x1="45" x2={W - 20} y1={y(v)} y2={y(v)} className="stroke-gray-200 dark:stroke-gray-700" /><text x="40" y={y(v) + 4} textAnchor="end" className="fill-gray-500 text-[11px]">{Math.round(v * 10) / 10}</text></g>)}
                {target != null && <g><line x1="45" x2={W - 20} y1={y(target)} y2={y(target)} strokeDasharray="5 4" className="stroke-green-600" /><text x={W - 22} y={y(target) - 5} textAnchor="end" className="fill-green-700 text-[11px] dark:fill-green-400">Target</text></g>}
                <polyline points={points.map((p) => `${x(p)},${y(p.y)}`).join(' ')} fill="none" strokeWidth="2" className="stroke-blue-600 dark:stroke-blue-400" />
                {points.map((p, i) => <g key={p.x} onMouseEnter={() => setOn(i)} onClick={() => setOn(i)}><circle cx={x(p)} cy={y(p.y)} r="16" fill="transparent" /><circle cx={x(p)} cy={y(p.y)} r={point === p ? 6 : 4} className="fill-blue-600 dark:fill-blue-400" /></g>)}
                <text x="50" y={H - 6} className="fill-gray-500 text-[11px]">{points.length > 1 ? showDate(points[0].x) : ''}</text>
                <text x={W - 20} y={H - 6} textAnchor="end" className="fill-gray-500 text-[11px]">{showDate(points.at(-1).x)}</text>
            </svg>
        </div>
    );
}

/** One bar per item. The number is above the bar. */
export function BarChart({ bars, show }) {
    const top = Math.max(...bars.map((b) => b.value), 1);
    const step = (W - 20) / bars.length;
    return (
        <div className="overflow-x-auto">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[560px]" role="img" aria-label={bars.map((b) => `${b.label} ${show(b.value)}`).join(', ')}>
                <line x1="10" x2={W - 10} y1={H - 25} y2={H - 25} className="stroke-gray-300 dark:stroke-gray-600" />
                {bars.map((b, i) => {
                    const h = (b.value / top) * (H - 65);
                    const left = 10 + i * step + step * 0.2;
                    return (
                        <g key={b.label}>
                            <title>{`${b.label}: ${show(b.value)}`}</title>
                            <rect x={left} y={H - 25 - h} width={step * 0.6} height={h} rx="3" className="fill-blue-600 hover:fill-blue-700 dark:fill-blue-500" />
                            {b.value > 0 && <text x={left + step * 0.3} y={H - 31 - h} textAnchor="middle" className="fill-gray-700 text-[10px] dark:fill-gray-200">{show(b.value)}</text>}
                            <text x={left + step * 0.3} y={H - 9} textAnchor="middle" className="fill-gray-500 text-[11px]">{b.label}</text>
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}
