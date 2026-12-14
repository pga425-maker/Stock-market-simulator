import './style.css';
import { loadGame, browserStorage, deleteSave } from './core/save';
import { createNewGame, type GameState, type NewGameOptions } from './core/state';
import type { MarketSim } from './engine/market';
import type { RealData } from './engine/types';
import { App } from './ui/app';
import { esc } from './ui/format';
import { mountOnboarding } from './ui/onboarding';
import { GAME_VERSION } from './version';

const root = document.querySelector<HTMLDivElement>('#app')!;
const storage = browserStorage();

function splash(text: string, frac: number | null, note = ''): void {
  root.innerHTML = `<main class="splash" aria-busy="true">
<h1 class="disp goldtext">모의주식</h1><p>${esc(text)}</p>
${frac === null ? '' : `<div class="loadbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(frac * 100)}"><div style="width:${(frac * 100).toFixed(0)}%"></div></div>`}
${note ? `<small>${esc(note)}</small>` : ''}<small class="num">v${GAME_VERSION}</small></main>`;
}

let real: RealData | null = null;
async function loadData(): Promise<RealData> {
  if (real) return real;
  splash('실제 시세 불러오는 중', 0.05);
  const [catalog, prices, indices, macro, events] = await Promise.all([
    import('../data/catalog.json'),
    import('../data/real/prices.json'),
    import('../data/real/indices.json'),
    import('../data/real/macro.json'),
    import('../data/real/events.json'),
  ]);
  real = {
    catalog: catalog.default, prices: prices.default, indices: indices.default, macro: macro.default, events: events.default,
  } as unknown as RealData;
  return real;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** 저장된 달까지 시장을 미리 계산 (화면이 멈추지 않게 조금씩) */
async function warmUp(sim: MarketSim, upto: number): Promise<void> {
  for (let m = 0; m < upto; m++) {
    sim.get(m);
    if (m % 4 === 3) {
      sim.dropOldBars(m - 4);
      splash('시장 흐름 계산하는 중', 0.2 + (0.8 * (m + 1)) / upto);
      await tick();
    }
  }
}

async function startGame(s: GameState): Promise<void> {
  const data = await loadData();
  splash('시장 준비 중', 0.15);
  await tick();
  const { MarketSim } = await import('./engine/market');
  const sim = new MarketSim(s.seed, data);
  await warmUp(sim, s.monthIndex);
  new App(root, sim, s, storage, () => {
    if (storage) deleteSave(storage);
    showOnboarding();
  });
}

function showOnboarding(): void {
  window.scrollTo(0, 0);
  mountOnboarding(root, (o: NewGameOptions) => {
    const s = createNewGame(o);
    void startGame(s);
  });
}

async function boot(): Promise<void> {
  if (!storage) {
    splash('이 브라우저에서는 저장이 막혀 있음', null, '사생활 보호(시크릿) 모드를 끄면 저장됨. 이대로 하면 창을 닫을 때 기록이 사라짐');
    await new Promise((r) => setTimeout(r, 2500));
  }
  const loaded = storage ? loadGame(storage) : { ok: false as const, reason: 'none' as const };
  if (loaded.ok) await startGame(loaded.state);
  else showOnboarding();
}

boot().catch((e: unknown) => {
  console.error(e);
  splash('문제가 생겨 게임을 열지 못함', null, '새로고침해 보세요. 계속되면 만든 사람에게 알려 주세요');
});
