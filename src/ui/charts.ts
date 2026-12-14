// SVG 그래프: 선 그래프, 캔들 차트, 반원 게이지

import type { Bar } from '../engine/types';
import { esc } from './format';

/** 선 그래프 (아래를 연하게 채움) */
export function lineChart(values: number[], opts: { w?: number; h?: number; label: string; stroke?: number; fill?: boolean; dot?: boolean }): string {
  const w = opts.w ?? 640;
  const h = opts.h ?? 170;
  const pad = 12;
  if (values.length === 0) return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(opts.label)}" class="chart"></svg>`;
  const vs = values.length === 1 ? [values[0]!, values[0]!] : values;
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const span = max - min || 1;
  const pts = vs.map((v, i) => [(i / (vs.length - 1)) * w, h - pad - ((v - min) / span) * (h - pad * 2)] as const);
  const p = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = pts.at(-1)!;
  const grid = [0.25, 0.55, 0.85].map((f) => `<line x1="0" y1="${(h * f).toFixed(0)}" x2="${w}" y2="${(h * f).toFixed(0)}"/>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(opts.label)}" class="chart">
<g stroke="#1C2A5A" stroke-width="1">${grid}</g>
${opts.fill === false ? '' : `<path d="M${p.replace(/ /g, ' L')} L${w},${h} L0,${h} Z" fill="#E8C26A" fill-opacity=".12"/>`}
<polyline fill="none" stroke="#E8C26A" stroke-width="${opts.stroke ?? 3}" stroke-linejoin="round" points="${p}"/>
${opts.dot === false ? '' : `<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="5" fill="#FFDC8A"/>`}
</svg>`;
}

/** 하루 단위 캔들 차트. 상한가 날은 금색 */
export function candleChart(bars: Bar[], label: string, w = 700, h = 240): string {
  if (bars.length === 0) return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" class="chart"><text x="${w / 2}" y="${h / 2}" text-anchor="middle" fill="#A3ADCB" font-size="16">아직 거래 기록이 없음</text></svg>`;
  const lo = Math.min(...bars.map((b) => b.l));
  const hi = Math.max(...bars.map((b) => b.h));
  const span = hi - lo || hi * 0.01 || 1;
  const pad = 14;
  const y = (v: number) => pad + (1 - (v - lo) / span) * (h - pad * 2);
  const step = w / bars.length;
  const bw = Math.max(2, Math.min(22, step * 0.6));
  const items = bars
    .map((b, i) => {
      const x = step * (i + 0.5);
      const color = b.lim === 1 ? '#FFDC8A' : b.c >= b.o ? '#FF6B6B' : '#6FA8FF';
      const top = y(Math.max(b.o, b.c));
      const bot = y(Math.min(b.o, b.c));
      return `<line x1="${x.toFixed(1)}" y1="${y(b.h).toFixed(1)}" x2="${x.toFixed(1)}" y2="${y(b.l).toFixed(1)}" stroke="${color}"/><rect x="${(x - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, bot - top).toFixed(1)}" rx="2" fill="${color}"/>`;
    })
    .join('');
  const grid = [0.25, 0.5, 0.75].map((f) => `<line x1="0" y1="${(h * f).toFixed(0)}" x2="${w}" y2="${(h * f).toFixed(0)}"/>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" class="chart"><g stroke="#1C2A5A" stroke-width="1">${grid}</g><g stroke-width="${bars.length > 40 ? 1 : 2}">${items}</g></svg>`;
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
  const fill = v <= 0 ? '' : `<path d="M${cx - r} ${cy} A${r} ${r} 0 0 1 ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="#E8C26A" stroke-width="${sw}" stroke-linecap="round"/>`;
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" class="gauge">
<path d="M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="#1C2A5A" stroke-width="${sw}" stroke-linecap="round"/>${fill}
<text x="${cx}" y="${big ? 122 : 60}" text-anchor="middle" font-family="Black Han Sans" font-size="${big ? 64 : 26}" fill="#FFDC8A">${Math.round(v)}</text>
</svg>`;
}
