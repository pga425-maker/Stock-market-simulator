// 화면에 보여 줄 숫자·글자 모양

/** HTML에 넣을 글자 (꺾쇠 등 막기) */
export function esc(s: unknown): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const nf = new Intl.NumberFormat('ko-KR');

/** 1,234 */
export const num = (n: number, digits = 0): string =>
  new Intl.NumberFormat('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

/** 12,345원 */
export const won = (n: number): string => `${nf.format(Math.round(n))}원`;

/**
 * 큰 돈은 만·억 단위로: 4,812만 원, 1억 2,345만 원, 5,000원
 * short=true면 "원"을 뺀다 (표 안)
 */
export function money(n: number, short = false): string {
  const neg = n < 0;
  let a = Math.abs(Math.round(n));
  const tail = short ? '' : ' 원';
  let out: string;
  if (a < 10_000) out = short ? nf.format(a) : `${nf.format(a)}원`;
  else {
    const jo = Math.floor(a / 1e12);
    a -= jo * 1e12;
    const eok = Math.floor(a / 1e8);
    const man = Math.floor((a - eok * 1e8) / 1e4);
    const parts: string[] = [];
    if (jo) parts.push(`${nf.format(jo)}조`);
    if (eok) parts.push(`${nf.format(eok)}억`);
    if (man && !jo) parts.push(`${nf.format(man)}만`);
    if (parts.length === 0) parts.push('0');
    out = parts.join(' ') + tail;
  }
  return (neg ? '-' : '') + out;
}

/** +6.9% / -3.1% */
export function pct(x: number, digits = 1): string {
  if (!Number.isFinite(x)) return '-';
  let v = x * 100;
  if (Math.abs(v) < 0.5 * 10 ** -digits) v = 0;
  const s = Math.abs(v) >= 1000 ? nf.format(Math.round(v)) : v.toFixed(digits);
  return `${v > 0 ? '+' : ''}${s}%`;
}

/** 오르면 빨강, 내리면 파랑 클래스 */
export const updown = (x: number): string => (x > 0 ? 'up' : x < 0 ? 'down' : 'flat');

/** 1주 가격: 1,000원 넘으면 정수, 아니면 소수 둘째 자리 */
export function price(p: number): string {
  if (p >= 1000) return won(p);
  return `${new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 }).format(p)}원`;
}

/** 수량 (코인은 소수 8자리까지) */
export function qtyText(q: number, unit: string): string {
  const s = Number.isInteger(q) ? nf.format(q) : new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 }).format(q);
  return `${s}${unit}`;
}

/** 20270315 → 3월 15일 */
export function dayText(d: string): string {
  return `${+d.slice(4, 6)}월 ${+d.slice(6, 8)}일`;
}
