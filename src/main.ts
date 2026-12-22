import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './style.css';
import { formatYearMonth } from './core/calendar';
import { loadGame, browserStorage, deleteSave, MemoryStorage } from './core/save';
import { PRACTICE } from './practice';
import { currentAccount, signOutNow, type Account } from './net/account';
import { doneCommand, isBanned, myCommands } from './net/admin';
import { deleteCloud, forgetLocal, loadCloud, loadLocal, SaveSync, storeFromCloud } from './net/sync';
import { createNewGame, type GameState, type NewGameOptions } from './core/state';
import type { MarketSim } from './engine/market';
import type { RealData } from './engine/types';
import { App } from './ui/app';
import { mountAuth } from './ui/auth';
import { esc } from './ui/format';
import { mountOnboarding } from './ui/onboarding';
import { GAME_VERSION } from './version';

const root = document.querySelector<HTMLDivElement>('#app')!;
const storage = PRACTICE ? new MemoryStorage() : browserStorage();

if (PRACTICE) {
  document.title = '모의주식 연습판';
  document.body.insertAdjacentHTML('afterbegin', '<div class="practice-bar">연습판이에요. 아무것도 저장되지 않아요</div>');
}

function splash(text: string, frac: number | null, note = '', buttons = ''): void {
  root.onclick = null;
  root.onkeydown = null;
  root.oninput = null;
  root.onsubmit = (e) => e.preventDefault();
  root.innerHTML = `<main class="splash"${buttons ? '' : ' aria-busy="true"'}>
<h1>모의주식</h1><p>${esc(text)}</p>
${frac === null ? '' : `<div class="loadbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(frac * 100)}"><div style="width:${(frac * 100).toFixed(0)}%"></div></div>`}
${note ? `<small>${esc(note)}</small>` : ''}${buttons ? `<div class="splash-btns">${buttons}</div>` : ''}<small class="num">v${GAME_VERSION}</small></main>`;
}

/** 버튼이 있는 안내 화면. 누른 버튼의 data-go 값을 돌려준다 */
function choose(text: string, note: string, buttons: [go: string, label: string, cls: string][]): Promise<string> {
  splash(text, null, note, buttons.map(([go, label, cls]) => `<button type="button" class="${cls}" data-go="${go}">${esc(label)}</button>`).join(''));
  return new Promise((ok) => {
    root.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
      if (b) ok(b.dataset.go!);
    };
  });
}

let real: RealData | null = null;
async function loadData(): Promise<RealData> {
  if (real) return real;
  splash('실제 시세를 불러오는 중이에요', 0.05);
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
      splash('시장 흐름을 계산하는 중이에요', 0.2 + (0.8 * (m + 1)) / upto);
      await tick();
    }
  }
}

let account: Account | null = null;
let sync: SaveSync | null = null;

async function startGame(s: GameState, pushNow: boolean): Promise<void> {
  const acc = account!;
  const data = await loadData();
  splash('시장을 준비하는 중이에요', 0.15);
  await tick();
  const { MarketSim } = await import('./engine/market');
  const sim = new MarketSim(s.seed, data, s.flow ?? 1);
  await warmUp(sim, s.monthIndex);
  sync?.stop();
  const sy = new SaveSync(storage, acc.uid, (st) => app.onCloudStatus(st));
  sync = sy;
  if (pushNow) sy.save(s);
  const app: App = new App(root, sim, s, sy, acc, {
    newGame: async () => {
      splash('새 판을 준비하는 중이에요', null);
      await sy.discard();
      forgetLocal(storage, acc.uid);
      await deleteCloud(acc.uid);
      showOnboarding();
    },
    reset: async (notice) => {
      splash('판을 지우는 중이에요', null);
      await sy.discard();
      forgetLocal(storage, acc.uid);
      await deleteCloud(acc.uid);
      showOnboarding(notice);
    },
    logout: async (synced) => {
      splash('로그아웃하는 중이에요', null);
      sy.stop();
      sync = null;
      if (synced) forgetLocal(storage, acc.uid);
      await signOutNow().catch(() => undefined);
      account = null;
      showAuth('로그아웃했어요');
    },
  });
}

function showOnboarding(notice = ''): void {
  window.scrollTo(0, 0);
  mountOnboarding(
    root,
    (o: NewGameOptions) => void startGame(createNewGame(o), true).catch(fatal),
    {
      notice,
      onLogout: () => {
        void signOutNow().catch(() => undefined).then(() => {
          account = null;
          showAuth();
        });
      },
    },
  );
}

function showAuth(notice = ''): void {
  window.scrollTo(0, 0);
  mountAuth(root, (a) => void enter(a).catch(fatal), notice);
}

/**
 * 로그인한 계정의 판 찾기: 기기 저장과 계정 저장 중 맞는 것을 고른다.
 * resumed: 방금 로그인한 게 아니라, 로그인된 채로 다시 들어온 경우
 */
async function enter(acc: Account, resumed = false): Promise<void> {
  account = acc;
  splash('저장한 판을 찾는 중이에요', null);
  const [banned, cmds] = await Promise.all([isBanned(acc.uid), myCommands(acc.uid)]);
  if (banned) {
    await choose('관리자가 막은 계정이에요', '판 저장과 기록 올리기를 할 수 없어요. 만든 사람에게 물어보세요', [['logout', '로그아웃', 'btn-soft']]);
    await signOutNow().catch(() => undefined);
    account = null;
    return showAuth();
  }
  // 관리자가 판을 지웠으면 이 기기 판도 지우고 새로 시작
  if (cmds.some((c) => c.kind === 'reset')) {
    forgetLocal(storage, acc.uid);
    await deleteCloud(acc.uid);
    await Promise.all(cmds.filter((c) => c.kind === 'reset').map((c) => doneCommand(c.id)));
    return showOnboarding('관리자가 판을 지웠어요. 새로 시작해 주세요');
  }
  const local = loadLocal(storage, acc.uid);
  const cloud = await loadCloud(acc.uid);
  // 1) 기기에 아직 못 올린 변경이 있거나, 계정 저장을 못 받았으면 기기 것으로
  if (local && (local.unsynced || cloud.kind === 'error' || cloud.kind === 'broken')) return startGame(local.state, local.unsynced);
  // 2) 계정에 판이 있으면 그것으로 (다른 기기에서 더 했을 수 있음)
  if (cloud.kind === 'found') {
    storeFromCloud(storage, acc.uid, cloud.state);
    return startGame(cloud.state, false);
  }
  // 3) 기기에는 올린 판이 있는데 계정에 없으면 계정 쪽에서 지운 것 (새 판 시작 등)
  if (local) forgetLocal(storage, acc.uid);
  if (cloud.kind === 'error') {
    const go = await choose('계정 저장을 불러오지 못했어요', cloud.code === 'permission-denied'
      ? '계정 저장 권한이 아직 없어요. 만든 사람이 보안 규칙을 올려야 해요'
      : '인터넷 연결을 확인하고 다시 해 보세요', [['retry', '다시 시도', 'btn-big'], ['logout', '로그아웃', 'btn-soft']]);
    if (go === 'retry') return enter(acc, resumed);
    await signOutNow().catch(() => undefined);
    account = null;
    return showAuth();
  }
  // 4) 로그인 기능 전에 이 기기에서 하던 판이 있으면 가져올지 묻는다
  const legacy = storage ? loadGame(storage) : null;
  if (legacy?.ok) {
    const l = legacy.state;
    const go = await choose('이 기기에 하던 판이 있어요', `${l.profile.nickname}#${l.profile.tag} · ${formatYearMonth(l.monthIndex)}까지 했어요. 이 계정으로 가져올까요?`,
      [['take', '이 계정으로 가져오기', 'btn-big'], ['new', '가져오지 않고 새로 시작', 'btn-soft']]);
    if (go === 'take') {
      await startGame(l, true);
      if (storage) deleteSave(storage);
      return;
    }
  }
  // 닉네임을 정하기 전에 나갔다가 다시 들어오면 첫 화면부터
  if (resumed && cloud.kind === 'none') {
    await signOutNow().catch(() => undefined);
    account = null;
    return showAuth('닉네임을 정하기 전에 나갔어요. 같은 이메일로 로그인하면 이어서 정할 수 있어요');
  }
  showOnboarding(cloud.kind === 'broken' ? '계정에 있던 저장이 깨져서 새로 시작해요' : '');
}

function fatal(e: unknown): void {
  console.error(e);
  splash('문제가 생겨서 게임을 열지 못했어요', null, '새로고침해 보세요. 계속되면 만든 사람에게 알려 주세요');
}

async function boot(): Promise<void> {
  if (!storage) {
    splash('이 브라우저에서는 기기 저장이 막혀 있어요', null, '사생활 보호(시크릿) 모드에서는 계정에만 저장돼요. 인터넷이 끊기면 저장이 안 될 수 있어요');
    await new Promise((r) => setTimeout(r, 2500));
  }
  splash('접속하는 중이에요', null);
  let acc: Account | null;
  try {
    acc = await currentAccount();
  } catch {
    const go = await choose('접속하지 못했어요', '인터넷 연결을 확인하고 다시 해 보세요', [['retry', '다시 시도', 'btn-big']]);
    if (go === 'retry') return boot();
    return;
  }
  if (acc) await enter(acc, true);
  else showAuth();
}

boot().catch(fatal);
