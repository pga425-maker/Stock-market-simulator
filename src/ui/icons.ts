// 인라인 SVG 선 아이콘 (이모지는 쓰지 않는다)

const svg = (d: string, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${d}</svg>`;

export const ICONS = {
  main: svg('<path d="M3 11l9-7 9 7v9H3z"/>'),
  trade: svg('<path d="M3 20h18M6 16v-5M11 16V6M16 16v-8M21 16v-3"/>'),
  index: svg('<path d="M4 17a8 8 0 1 1 16 0M12 17l4-5"/>'),
  skills: svg('<path d="M12 21V11M12 11L6 6M12 11l6-5M6 6V3M18 6V3"/>'),
  ranking: svg('<path d="M4 21V12h5v9M10 21V5h5v16M16 21v-6h5v6"/>'),
  profile: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 20),
  warn: svg('<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>', 20),
};

export const STAR = (size: number, cls = '', style = '') =>
  `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="${style}"><path d="M12 0l2.5 9.5L24 12l-9.5 2.5L12 24l-2.5-9.5L0 12l9.5-2.5z" fill="#FFDC8A"/></svg>`;

/** 칭호 등급 아이콘 */
export const DIAMOND = `<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 10-8 10-8-10z" fill="#9CC8FF"/></svg>`;
export const CROWN = `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18l-2-11-5 5-2-7-2 7-5-5z" fill="#1A1405"/></svg>`;
export const MYTH_STAR = `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6z" fill="#E9D8FF"/></svg>`;
