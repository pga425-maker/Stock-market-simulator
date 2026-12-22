// 인라인 SVG 선 아이콘 (이모지는 쓰지 않는다)

const svg = (d: string, size = 24) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const ICONS = {
  main: svg('<path d="M4 10.5L12 4l8 6.5V20h-5.5v-5h-5v5H4z"/>'),
  trade: svg('<path d="M4 17l5.5-5.5 3.5 3L20 7M14.5 7H20v5.5"/>'),
  index: svg('<path d="M4 18a8.5 8.5 0 1 1 16 0M12 15l4-4.5"/>'),
  skills: svg('<path d="M12 20v-8M12 12L6.5 6.5V4M12 12l5.5-5.5V4"/>'),
  ranking: svg('<path d="M4 20v-7h5v7M9.5 20V5h5v15M15 20v-5h5v5M3 20h18"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  warn: svg('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>', 20),
  news: svg('<path d="M5 5h11v14H6a1 1 0 0 1-1-1zM16 9h3v8.5a1.5 1.5 0 0 1-3 0M8 9h5M8 12h5M8 15h3"/>'),
  next: svg('<path d="M9 6l6 6-6 6"/>', 20),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  swap: svg('<path d="M7 7h11l-3-3M17 17H6l3 3"/>', 16),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 18),
};

/** 칭호 등급 아이콘 (배지 글자색을 따라감) */
export const CROWN = `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18l-2-11-5 5-2-7-2 7-5-5z" fill="currentColor"/></svg>`;
export const MYTH_STAR = `<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6z" fill="currentColor"/></svg>`;
