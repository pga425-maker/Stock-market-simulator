// SVG 그래프: 선 그래프, 캔들 차트, 반원 게이지. 색은 style.css의 변수를 쓴다

import type { Bar } from '../engine/types';
import { esc } from './format';

/** 선 그래프. 그 기간에 올랐으면 빨강, 내렸으면 파랑 */
export function lineChart(values: number[], opts: { w?: number; h?: number; label: string; stroke?: number; dot?: boolean }): string {
  const w = opts.w ?? 640;
  const h = opts.h ?? 170;
  const pad = 8;
  if (values.length === 0) return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(opts.label)}" class="chart"></svg>`;
  const vs = values.length === 1 ? [values[0]!, values[0]!] : values;
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const span = max - min || 1;
  const pts = vs.map((v, i) => [pad + (i / (vs.length - 1)) * (w - pad * 2), h - pad - ((v - min) / span) * (h - pad * 2)] as const);
  const p = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = pts.at(-1)!;
  const color = vs.at(-1)! >= vs[0]! ? 'var(--up)' : 'var(--down)';
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(opts.label)}" class="chart">
<polyline fill="none" style="stroke:${color}" stroke-width="${opts.stroke ?? 3}" stroke-linejoin="round" stroke-linecap="round" points="${p}"/>
${opts.dot === false ? '' : `<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="5" style="fill:${color}"/>`}
</svg>`;
}

/** 하루 단위 캔들 차트. 상한가 날은 진한 빨강에 글자를 붙인다 */
export function candleChart(bars: Bar[], label: string, w = 700, h = 240): string {
  if (bars.length === 0) return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" class="chart"><text x="${w / 2}" y="${h / 2}" text-anchor="middle" style="fill:var(--sub)" font-size="16">아직 거래 기록이 없어요</text></svg>`;
  const lo = Math.min(...bars.map((b) => b.l));
  const hi = Math.max(...bars.map((b) => b.h));
  const span = hi - lo || hi * 0.01 || 1;
  const pad = 18;
  const y = (v: number) => pad + (1 - (v - lo) / span) * (h - pad * 2);
  const step = w / bars.length;
  const bw = Math.max(2, Math.min(22, step * 0.6));
  const items = bars
    .map((b, i) => {
      const x = step * (i + 0.5);
      const color = b.lim === 1 ? '#8E0F0A' : b.c >= b.o ? 'var(--up)' : 'var(--down)';
      const top = y(Math.max(b.o, b.c));
      const bot = y(Math.min(b.o, b.c));
      const tag = b.lim === 1 ? `<text x="${Math.min(w - 20, Math.max(20, x)).toFixed(1)}" y="${Math.max(12, y(b.h) - 5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="700" style="fill:#8E0F0A">상한가</text>` : '';
      return `<line x1="${x.toFixed(1)}" y1="${y(b.h).toFixed(1)}" x2="${x.toFixed(1)}" y2="${y(b.l).toFixed(1)}" style="stroke:${color}"/><rect x="${(x - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, bot - top).toFixed(1)}" rx="2" style="fill:${color}"/>${tag}`;
    })
    .join('');
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" class="chart"><g stroke-width="${bars.length > 40 ? 1 : 2}">${items}</g></svg>`;
}

/** 반원 게이지 (0~100) */
export function gauge(value: number, size: 'small' | 'big', label: string): string {
  const v = Math.max(0, Math.min(100, value));
  const big = size === 'big';
  const W = big ? 260 : 120;
  const H = big ? 150 : 70;
  const r = big ? 110 : 50;
  const cx = W / 2;
  const cy = big ? 135 : 62;
  const sw = big ? 22 : 12;
  const ang = Math.PI * (1 - v / 100);
  const ex = cx + r * Math.cos(ang);
  const ey = cy - r * Math.sin(ang);
  const fill = v <= 0 ? '' : `<path d="M${cx - r} ${cy} A${r} ${r} 0 0 1 ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" style="stroke:var(--brand)" stroke-width="${sw}" stroke-linecap="round"/>`;
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" class="gauge">
<path d="M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" style="stroke:var(--line)" stroke-width="${sw}" stroke-linecap="round"/>${fill}
<text x="${cx}" y="${big ? 122 : 60}" text-anchor="middle" font-weight="800" font-size="${big ? 64 : 26}" style="fill:var(--ink)">${Math.round(v)}</text>
</svg>`;
}
