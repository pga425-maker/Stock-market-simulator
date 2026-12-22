// 게임 화면 전체를 다루는 곳: 화면 그리기, 버튼 처리, 다음 달 진행, 자동 저장

import { MARGIN } from '../core/config';
import { onAction, runMonth, toggleGoldenHand } from '../core/awards';
import { titleDef } from '../core/progress';
import { learnSkill } from '../core/skills';
import { applyAdminMoney, type GameState } from '../core/state';
import {
  buy, cancelOrder, depositIn, depositOut, displayQty, donate, placeOrder, repayLoan, sell, subscribeIpo, unitsOf,
} from '../core/trade';
import { openIpoOffers } from '../core/turn';
import type { MarketSim } from '../engine/market';
import { crashSpans } from '../engine/scenario';
import { changePassword, PASSWORD_MIN, passwordChangeErrorText, type Account } from '../net/account';
import {
  checkAdmin, claimAdmin, deleteRecord, doneCommand, leaveAdmin, loadAdminData, myCommands, resetPlayer, sendCommand, setBan,
} from '../net/admin';
import { clearRankingCache, loadRanking, type RankBy } from '../net/ranking';
import { buildRecord, newRecordId } from '../net/record';
import type { CloudStatus, SaveSync } from '../net/sync';
import { flushQueue, pendingCount, pendingIds, queueRecord, type FlushResult } from '../net/upload';
import { listAssets, summary, tabOf, unitName, viewNow, type ChartRange, type Ctx, type TradeTab } from './data';
import { esc, money, price, qtyText, won } from './format';
import { modalHtml } from './modals';
import { header, tabbar, type Route } from './parts';
import { mainScreen } from './screens/main';
import { indexScreen } from './screens/indexes';
import { adminEntry, adminScreen, type AdminView } from './screens/admin';
import { cloudText, profileScreen, skillsScreen } from './screens/others';
import { rankingScreen, type RankView } from './screens/ranking';
import { isSubPage, listRows, orderState, parseWon, qtyObject, quickQty, tradeScreen, typeKey, type Layout } from './screens/trade';
import { newUi, type Modal, type UiState } from './types';

export interface AppHooks {
  /** 지금 판을 지우고 새 판 만들기 화면으로 */
  newGame: () => Promise<void>;
  /** 로그아웃. synced = 계정에 다 올렸음 */
  logout: (synced: boolean) => Promise<void>;
  /** 관리자가 판을 지웠을 때: 이 기기 판도 지우고 새 판 만들기 화면으로 */
  reset: (notice: string) => Promise<void>;
}

export class App {
  ui: UiState = newUi();
  private toastTimer = 0;
  private loggingOut = false;
  private pulling = false;
  private admin = false;
  private adm: AdminView = { data: null, loading: false, error: '', inputs: {} };
  private rank: RankView = { by: 'assets', list: null, error: false };
  /** 767px 이하면 폰 배치 */
  private media = window.matchMedia('(max-width: 767px)');
  /** 1099px 이하면 사기·팔기를 따로 연다 */
  private mediaNarrow = window.matchMedia('(max-width: 1099px)');
  /** 마지막으로 그린 창 (새로 열린 창만 올라오는 움직임을 준다) */
  private shownModal: Modal | null = null;

  constructor(
    private root: HTMLElement,
    public sim: MarketSim,
    public s: GameState,
    private sync: SaveSync,
    private account: Account,
    private hooks: AppHooks,
  ) {
    root.onclick = (e) => this.onClick(e);
    root.oninput = (e) => this.onInput(e);
    root.onsubmit = (e) => e.preventDefault();
    root.onpointerdown = null;
    root.onpointermove = null;
    root.onpointerup = null;
    // 누른 버튼이 다시 그려지면 초점이 사라지므로 Esc는 문서 전체에서 받는다
    document.onkeydown = (e) => {
      if (e.key !== 'Escape' || !document.getElementById('page')) return;
      if (this.ui.modals.length) this.closeModal();
      else if (this.ui.route === 'trade' && this.ui.orderOpen && this.layout !== 'wide') {
        this.ui.orderOpen = false;
        this.render();
      }
    };
    root.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.target as HTMLElement).dataset.pw) {
        e.preventDefault();
        void this.submitPassword();
      }
    };
    if (s.phase === 'finished') this.ui.modals.push({ kind: 'final' });
    if (s.recordId) this.ui.upload = pendingIds().includes(s.recordId) ? 'waiting' : 'sent';
    this.render();
    // 결산 기록: 아직 대기열에 안 넣었으면 넣고, 지난번에 못 올린 게 있으면 다시 올린다
    if (s.phase === 'finished' && !s.recordId) this.submitRecord();
    else if (pendingCount() > 0) void flushQueue().then((r) => this.afterFlush(r, false));
    window.addEventListener('online', () => {
      if (pendingCount() > 0) void flushQueue().then((r) => this.afterFlush(r, false));
    });
    // 폰 폭과 PC 폭을 넘나들면 다시 그린다 (게임 화면이 떠 있을 때만)
    this.media.onchange = () => {
      if (document.getElementById('page')) this.render();
    };
    this.mediaNarrow.onchange = this.media.onchange;
    void this.pullCommands();
    void checkAdmin(account.uid).then((a) => {
      this.admin = a;
      if (this.ui.route === 'profile') this.render();
    });
  }

  /** 관리자가 보낸 명령 받기 (게임을 열 때와 다음 달로 넘길 때) */
  private async pullCommands(): Promise<void> {
    if (this.pulling) return;
    this.pulling = true;
    try {
      const cmds = await myCommands(this.account.uid);
      if (!cmds.length) return;
      if (cmds.some((c) => c.kind === 'reset')) {
        await Promise.all(cmds.map((c) => doneCommand(c.id)));
        await this.hooks.reset('관리자가 판을 지웠어요. 새로 시작해 주세요');
        return;
      }
      let total = 0;
      let changed = false;
      for (const c of cmds) {
        const d = applyAdminMoney(this.s, c.id, c.amount);
        if (d !== null) {
          total += d;
          changed = true;
        }
      }
      if (changed) {
        this.save();
        this.toast(total >= 0 ? `관리자가 ${money(total)}을 넣었어요` : `관리자가 ${money(-total)}을 뺐어요`);
        this.render();
      }
      // 계정 저장에 반영된 뒤에 명령을 지운다 (다른 기기에서 열어도 돈이 맞게)
      if (await this.sync.flush()) for (const c of cmds) await doneCommand(c.id);
    } finally {
      this.pulling = false;
    }
  }

  /** 최종 결산 기록을 대기열에 넣고 올린다 (한 판에 한 번) */
  private submitRecord(): void {
    const s = this.s;
    if (s.phase !== 'finished' || s.recordId) return;
    s.recordId = newRecordId(s);
    const rec = buildRecord(s, this.sim.scenario.track, summary(this.ctx).net, this.account.uid);
    this.save();
    this.ui.upload = 'sending';
    void queueRecord(s.recordId, rec).then((r) => this.afterFlush(r, true));
  }

  private afterFlush(r: FlushResult, mine: boolean): void {
    const id = this.s.recordId;
    if (id) this.ui.upload = pendingIds().includes(id) ? 'waiting' : 'sent';
    if (r.sent > 0) {
      clearRankingCache();
      this.toast('결산 기록을 올렸어요');
    }
    else if (mine && r.left > 0) this.toast('지금은 기록을 못 올려서 기기에 보관했어요. 다음에 자동으로 다시 올려요');
    this.render();
  }

  get ctx(): Ctx {
    return { s: this.s, sim: this.sim };
  }

  private get layout(): Layout {
    return this.media.matches ? 'phone' : this.mediaNarrow.matches ? 'narrow' : 'wide';
  }

  // ------------------------------------------------------------------ 그리기
  render(): void {
    const a = document.activeElement as HTMLInputElement | null;
    const focusId = a && a.id && this.root.contains(a) ? a.id : null;
    const sel = focusId && typeof a!.selectionStart === 'number' ? [a!.selectionStart, a!.selectionEnd] : null;

    const c = this.ctx;
    const r = this.ui.route;
    let body: string;
    switch (r) {
      case 'main': body = mainScreen(c, this.ui, this.media.matches); break;
      case 'trade': body = tradeScreen(c, this.ui, this.layout); break;
      case 'index': body = indexScreen(c); break;
      case 'skills': body = skillsScreen(c); break;
      case 'ranking': body = rankingScreen(this.rank, this.account.uid); break;
      case 'profile': body = profileScreen(c, { email: this.account.email, cloud: this.sync.status }) + adminEntry(this.admin, this.adm.inputs['adm-code'] ?? ''); break;
      case 'admin': body = this.admin ? adminScreen(this.adm) : adminEntry(false, ''); break;
    }
    const modal = this.ui.modals[0] ?? null;
    const opened = modal !== null && modal !== this.shownModal;
    this.shownModal = modal;
    const sub = r === 'trade' && isSubPage(this.ui, this.layout);
    // 옆으로·안에서 밀어 둔 자리는 다시 그려도 그대로
    const scrolled = new Map(Array.from(this.root.querySelectorAll<HTMLElement>('[data-scroll]'), (e) => [e.dataset.scroll!, [e.scrollLeft, e.scrollTop] as const]));
    this.root.innerHTML = `${header(this.s, r)}<main class="page page-${r}${sub ? ' page-sub' : ''}" id="page">${body}</main>${sub ? '' : tabbar(this.s, r)}${modalHtml(c, this.ui, opened)}${this.ui.toast ? `<div class="toast" role="status">${esc(this.ui.toast)}</div>` : ''}`;
    for (const e of this.root.querySelectorAll<HTMLElement>('[data-scroll]')) {
      const at = scrolled.get(e.dataset.scroll!);
      if (at) [e.scrollLeft, e.scrollTop] = at;
    }
    if (opened) this.countUp();

    if (focusId) {
      const el = document.getElementById(focusId) as HTMLInputElement | null;
      if (el) {
        el.focus();
        if (sel && sel[0] != null) try { el.setSelectionRange(sel[0], sel[1] ?? sel[0]); } catch { /* 지원 안 하는 입력칸 */ }
      }
    } else if (this.ui.modals.length) {
      this.root.querySelector<HTMLElement>('.modal input, .modal button')?.focus({ preventScroll: true });
    }
  }

  /** 결과 화면의 금액을 0부터 0.6초 동안 올린다 */
  private countUp(): void {
    const el = this.root.querySelector<HTMLElement>('.modal [data-count]');
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = Number(el.dataset.count);
    const final = el.textContent;
    const start = performance.now();
    el.textContent = money(0);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 600);
      el.textContent = t < 1 ? money(Math.round(to * (1 - (1 - t) ** 3))) : final;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** 순위표 읽기. 탭을 바꾸거나 다시 열 때마다 부르고, 잠깐은 캐시가 대신한다 */
  private async openRanking(by: RankBy): Promise<void> {
    const same = this.rank.by === by;
    this.rank = { by, list: same ? this.rank.list : null, error: false };
    let next: RankView;
    try {
      next = { by, list: await loadRanking(by), error: false };
    } catch {
      next = { by, list: null, error: true };
    }
    // 읽는 동안 다른 탭을 눌렀으면 버린다
    if (this.rank.by !== by) return;
    this.rank = next;
    if (this.ui.route === 'ranking') this.render();
  }

  toast(text: string): void {
    this.ui.toast = text;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.ui.toast = null;
      this.root.querySelector('.toast')?.remove();
    }, 2600);
  }

  save(): void {
    try {
      if (!this.sync.save(this.s)) this.toast('기기 저장 공간이 꽉 차서 계정에만 저장했어요');
    } catch {
      this.toast('저장하지 못했어요');
    }
  }

  /** 계정 저장 상태가 바뀌면 프로필 표시를 고치고, 문제가 생기면 한 번 알린다 */
  onCloudStatus(st: CloudStatus): void {
    const el = this.root.querySelector('#cloud-status');
    if (el) el.textContent = cloudText(st);
    const msg = st === 'offline' ? '인터넷이 끊겨서 기기에만 저장하고 있어요. 연결되면 자동으로 올려요'
      : st === 'denied' ? '계정 저장이 거절됐어요. 만든 사람에게 알려 주세요' : '';
    if (msg) {
      this.toast(msg);
      this.render();
    }
  }

  private async logout(): Promise<void> {
    if (this.loggingOut) return;
    this.loggingOut = true;
    this.toast('계정에 저장을 올리고 있어요');
    const ok = await this.sync.flush();
    this.loggingOut = false;
    if (!ok && !window.confirm('아직 계정에 못 올린 저장이 있어요. 지금 로그아웃하면 이 기기에만 남고, 다음에 이 기기에서 로그인할 때 올라가요. 로그아웃할까요?')) return;
    await this.hooks.logout(ok);
  }

  private closeModal(): void {
    const m = this.ui.modals[0];
    if (m?.kind === 'final' && this.s.phase === 'finished') return;
    // 샀다·팔았다 화면을 닫으면 종목으로 돌아간다
    if (m?.kind === 'done') {
      this.ui.orderOpen = false;
      this.resetOrder();
      window.scrollTo(0, 0);
    }
    this.ui.modals.shift();
    this.ui.amount = '';
    this.ui.msg = null;
    this.ui.pw = { cur: '', next: '', next2: '', busy: false };
    if (!this.ui.modals.length && this.s.phase === 'finished') this.ui.modals.push({ kind: 'final' });
    this.render();
  }

  private async submitPassword(): Promise<void> {
    const ui = this.ui;
    const pw = ui.pw;
    if (pw.busy || ui.modals[0]?.kind !== 'password') return;
    const problem = !pw.cur ? '지금 비밀번호를 넣어 주세요'
      : pw.next.length < PASSWORD_MIN ? `새 비밀번호는 ${PASSWORD_MIN}자 이상으로 해 주세요`
        : pw.next !== pw.next2 ? '새 비밀번호 두 개가 달라요'
          : pw.next === pw.cur ? '지금 비밀번호와 다른 것으로 해 주세요' : '';
    if (problem) {
      ui.msg = { ok: false, text: problem };
      this.render();
      return;
    }
    pw.busy = true;
    ui.msg = null;
    this.render();
    try {
      await changePassword(this.account.email, pw.cur, pw.next);
      // 그사이 창을 닫았어도 바뀐 것은 알려 준다
      if (ui.pw === pw && ui.modals[0]?.kind === 'password') this.closeModal();
      this.toast('비밀번호를 바꿨어요');
    } catch (e) {
      pw.busy = false;
      if (ui.pw === pw && ui.modals[0]?.kind === 'password') ui.msg = { ok: false, text: passwordChangeErrorText(e) };
      else this.toast('비밀번호를 바꾸지 못했어요');
    }
    this.render();
  }

  private openModal(kind: 'donate' | 'deposit' | 'loan' | 'newgame' | 'password'): void {
    this.ui.amount = '';
    this.ui.msg = null;
    this.ui.modals.unshift({ kind });
    this.render();
  }

  // ------------------------------------------------------------------ 입력
  private onInput(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t.id.startsWith('adm-')) {
      this.adm.inputs[t.id] = t.value;
      return;
    }
    // 비밀번호 칸은 값만 담고 다시 그리지 않는다 (비밀번호 저장 도우미가 헷갈리지 않게)
    if (t.dataset.pw) {
      this.ui.pw[t.dataset.pw as 'cur' | 'next' | 'next2'] = t.value;
      return;
    }
    const k = t.dataset.input;
    if (!k) return;
    if (k === 'search') {
      this.ui.search = t.value;
      // 검색칸은 그대로 두고 목록만 바꾼다 (한글을 치는 중에 글자가 끊기지 않게)
      const rows = this.root.querySelector('#stock-rows');
      if (rows) {
        rows.innerHTML = listRows(this.ctx, this.ui, this.layout === 'phone' ? null : this.ui.sel);
        return;
      }
    } else if (k === 'qty') this.ui.qty = t.value;
    else if (k === 'limit') this.ui.limit = t.value;
    else if (k === 'amount') this.ui.amount = t.value;
    this.ui.msg = null;
    this.render();
  }

  private onClick(e: MouseEvent): void {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!el) return;
    const act = el.dataset.action!;
    const arg = el.dataset.arg ?? '';
    if (act === 'backdrop') {
      if (e.target === el) this.closeModal();
      return;
    }
    if (!act) return;
    this.handle(act, arg);
  }

  handle(act: string, arg: string): void {
    const ui = this.ui;
    const s = this.s;
    switch (act) {
      case 'go':
        ui.route = arg as Route;
        ui.phoneDetail = false;
        ui.orderOpen = false;
        ui.msg = null;
        window.scrollTo(0, 0);
        if (ui.route === 'ranking') void this.openRanking(this.rank.by);
        break;
      case 'rank-by':
        void this.openRanking(arg === 'donated' ? 'donated' : 'assets');
        break;
      case 'rank-reload':
        void this.openRanking(this.rank.by);
        break;
      case 'tab':
        ui.tab = arg as TradeTab;
        ui.sector = '전체';
        ui.sel = null;
        ui.phoneDetail = false;
        ui.orderOpen = false;
        this.resetOrder();
        break;
      case 'sector':
        ui.sector = arg;
        break;
      case 'pick': {
        const d = this.sim.def(arg);
        if (!d) return;
        if (ui.route !== 'trade') ui.route = 'trade';
        ui.tab = tabOf(d);
        if (!listAssets(this.ctx, ui.tab).some((x) => x.id === arg)) return;
        if (ui.sel !== arg) this.resetOrder();
        ui.sel = arg;
        ui.phoneDetail = true;
        ui.orderOpen = false;
        if (this.media.matches) window.scrollTo(0, 0);
        break;
      }
      case 'asset-chart':
        ui.assetOpen = !ui.assetOpen;
        break;
      case 'news-open':
        ui.modals.unshift({ kind: 'news' });
        break;
      case 'back-list':
        ui.phoneDetail = false;
        window.scrollTo(0, 0);
        break;
      case 'order-back':
        ui.orderOpen = false;
        ui.msg = null;
        window.scrollTo(0, 0);
        break;
      case 'range':
        ui.range = arg as ChartRange;
        break;
      case 'side':
        ui.side = arg as 'buy' | 'sell';
        ui.qty = '';
        ui.msg = null;
        ui.pad = 'qty';
        if (!ui.orderOpen) {
          ui.orderOpen = true;
          if (this.layout !== 'wide') window.scrollTo(0, 0);
        }
        break;
      case 'mode':
        ui.mode = arg as 'now' | 'reserve';
        ui.msg = null;
        ui.pad = 'qty';
        if (ui.mode === 'reserve' && !ui.limit && ui.sel) ui.limit = String(Math.round(viewNow(this.ctx).priceKRW[ui.sel] ?? 0));
        break;
      case 'pad':
        ui.pad = arg as 'qty' | 'limit';
        ui.padFresh = arg === 'limit';
        break;
      case 'key': {
        const d = ui.sel ? this.sim.def(ui.sel) : undefined;
        if (!d) return;
        const onLimit = ui.mode === 'reserve' && ui.pad === 'limit';
        const current = onLimit ? ui.limit : ui.qty;
        // 가격 칸을 막 골랐으면 첫 숫자는 새로 쓴다
        const base = ui.padFresh && /^\d$/.test(arg) ? '' : current;
        const next = typeKey(base, arg, onLimit || unitsOf(d) === 1 ? 0 : 8);
        if (onLimit) ui.limit = next;
        else ui.qty = next;
        ui.padFresh = false;
        ui.msg = null;
        break;
      }
      case 'review':
        ui.msg = null;
        ui.modals.unshift({ kind: 'confirm' });
        break;
      case 'lev':
        ui.lev = Number(arg) as 1 | 2 | 3;
        break;
      case 'qfrac':
        if (ui.sel) ui.qty = quickQty(this.ctx, ui, ui.sel, Number(arg));
        ui.pad = 'qty';
        ui.msg = null;
        break;
      case 'exec':
        this.exec();
        break;
      case 'cancel-order':
        cancelOrder(s, Number(arg));
        this.save();
        this.toast('예약을 취소했어요');
        break;
      case 'next':
        this.next();
        return;
      case 'final':
        ui.modals = [{ kind: 'final' }];
        break;
      case 'infinite':
        s.phase = 'infinite';
        ui.modals = [];
        this.save();
        this.toast('무한 모드를 시작했어요. 이 기록은 순위표에 안 올라가요');
        break;
      case 'close':
        this.closeModal();
        return;
      case 'donate-open':
        this.openModal('donate');
        return;
      case 'deposit-open':
        this.openModal('deposit');
        return;
      case 'loan-open':
        this.openModal('loan');
        return;
      case 'pw-open':
        this.openModal('password');
        return;
      case 'newgame-open':
        this.openModal('newgame');
        return;
      case 'ipo-open':
        ui.amount = '';
        ui.msg = null;
        ui.modals.unshift({ kind: 'ipo', assetId: arg });
        break;
      case 'amount':
        ui.amount = arg;
        ui.msg = null;
        break;
      case 'donate': {
        const v = parseWon(ui.amount);
        const r = donate(s, v);
        if (!r.ok) ui.msg = { ok: false, text: v > s.cash ? '현금이 모자라요' : '금액을 넣어 주세요' };
        else {
          const t = onAction(s, { kind: 'donate' });
          this.save();
          ui.modals.shift();
          ui.amount = '';
          this.toast(`${money(v)}을 기부했어요. 고마워요${t.length ? `. 새 칭호: ${t.map((x) => titleDef(x)?.name ?? x).join(', ')}` : ''}`);
        }
        break;
      }
      case 'dep-in':
      case 'dep-out': {
        const v = parseWon(ui.amount);
        const r = act === 'dep-in' ? depositIn(s, v) : depositOut(s, v);
        if (!r.ok) ui.msg = { ok: false, text: '금액이 잘못됐거나 모자라요' };
        else {
          this.save();
          ui.amount = '';
          ui.msg = { ok: true, text: act === 'dep-in' ? `${money(v)}을 예금에 넣었어요` : `${money(v)}을 예금에서 뺐어요` };
        }
        break;
      }
      case 'repay': {
        const v = parseWon(ui.amount);
        const r = repayLoan(s, v);
        if (!r.ok) ui.msg = { ok: false, text: '금액이 잘못됐거나 현금이 모자라요' };
        else {
          this.save();
          ui.amount = '';
          ui.msg = { ok: true, text: `${money(v)}을 갚았어요` };
        }
        break;
      }
      case 'ipo-sub': {
        const o = openIpoOffers(this.sim, s.monthIndex).find((x) => x.assetId === arg);
        const q = Number(ui.amount.replace(/,/g, ''));
        if (!o) break;
        const r = subscribeIpo(s, o, q);
        if (!r.ok) ui.msg = { ok: false, text: r.reason };
        else {
          this.save();
          ui.modals.shift();
          ui.amount = '';
          this.toast(r.allocated > 0 ? `${r.allocated}주를 배정받고 ${money(r.paid)}을 냈어요. 상장하면 들어와요` : '경쟁이 심해서 한 주도 배정받지 못했어요');
        }
        break;
      }
      case 'learn': {
        const r = learnSkill(s, arg);
        if (!r.ok) this.toast(r.reason);
        else this.save();
        break;
      }
      case 'golden': {
        const r = toggleGoldenHand(s);
        if (!r.ok) this.toast(r.reason);
        else {
          this.save();
          this.toast(r.active ? '황금손을 켰어요' : '황금손을 껐어요. 횟수는 돌려받았어요');
        }
        break;
      }
      case 'feature':
        if (s.titles.includes(arg)) {
          s.featuredTitle = s.featuredTitle === arg ? null : arg;
          this.save();
        }
        break;
      case 'newgame':
        void this.hooks.newGame();
        return;
      case 'logout':
        void this.logout();
        return;
      case 'pw-change':
        void this.submitPassword();
        return;
      case 'admin-claim':
      case 'admin-leave':
      case 'admin-open':
      case 'adm-refresh':
      case 'adm-give':
      case 'adm-take':
      case 'adm-reset':
      case 'adm-ban':
      case 'adm-unban':
      case 'adm-delrec':
        void this.adminAction(act, arg);
        return;
      default:
        return;
    }
    this.render();
  }

  private resetOrder(): void {
    this.ui.qty = '';
    this.ui.limit = '';
    this.ui.msg = null;
    this.ui.mode = 'now';
    this.ui.lev = 1;
    this.ui.side = 'buy';
    this.ui.pad = 'qty';
    this.ui.padFresh = false;
  }

  /** 확인 창에서 누름: 주문을 넣고 '샀어요' 화면으로 */
  private exec(): void {
    const ui = this.ui;
    const s = this.s;
    const id = ui.sel;
    const d = id ? this.sim.def(id) : undefined;
    if (!id || !d || ui.modals[0]?.kind !== 'confirm') return;
    const v = viewNow(this.ctx);
    const o = orderState(this.ctx, ui, d);
    if (!o.canGo) return;
    const fail = (reason: string) => {
      ui.msg = { ok: false, text: reason };
    };
    const done = (title: string, lines: string[]) => {
      this.save();
      ui.msg = null;
      ui.modals[0] = { kind: 'done', title, lines };
    };
    const verb = o.side === 'buy' ? '구매' : '판매';
    const titles = (ids: string[]) => (ids.length ? [`새 칭호를 받았어요: ${ids.map((x) => titleDef(x)?.name ?? x).join(', ')}`] : []);
    if (o.reserve) {
      const r = placeOrder(s, v, { assetId: id, side: o.side, qty: o.qty, limit: o.limit, leverage: o.lev });
      if (!r.ok) return fail(r.reason);
      return done(`${d.name} ${qtyText(displayQty(d, o.qty), unitName(d))} ${verb}를 예약했어요`, [`${price(o.limit)}에 닿으면 체결돼요. 다음 달로 넘어가면 결과를 알 수 있어요`]);
    }
    if (o.side === 'buy') {
      const r = buy(s, v, id, o.qty, o.lev);
      if (!r.ok) return fail(r.reason);
      const got = onAction(s, { kind: 'buy', assetId: id, def: d });
      const lines = [`${won(r.amount)}어치예요`];
      if (o.lev > 1 && o.buy) lines.push(`빚투 ${o.lev}배로 샀어요. 빌린 돈은 ${won(o.buy.loan)}이에요`);
      return done(`${d.name} ${qtyObject(d, o.qty)} 샀어요`, [...lines, ...titles(got)]);
    }
    const net = o.sell?.net ?? 0;
    const r = sell(s, v, id, o.qty);
    if (!r.ok) return fail(r.reason);
    const got = onAction(s, { kind: 'sell', assetId: id, def: d, gain: r.gain ?? 0, cost: r.cost ?? 0 });
    const gain = r.gain ?? 0;
    const lines = [`받은 돈 ${won(net)}`, `손익 ${gain >= 0 ? '+' : ''}${won(gain)}`];
    if (r.bonus) lines.push(`수익 감각 스킬로 ${won(r.bonus)}을 더 받았어요`);
    return done(`${d.name} ${qtyObject(d, o.qty)} 팔았어요`, [...lines, ...titles(got)]);
  }

  // ------------------------------------------------------------------ 관리자
  private async loadAdmin(): Promise<void> {
    this.adm.loading = true;
    this.adm.error = '';
    this.render();
    try {
      this.adm.data = await loadAdminData();
    } catch {
      this.adm.error = '불러오지 못했어요. 인터넷 연결을 확인하거나, 보안 규칙이 최신인지 확인해 주세요';
    }
    this.adm.loading = false;
    if (this.ui.route === 'admin') this.render();
  }

  private async adminAction(act: string, arg: string): Promise<void> {
    const uid = this.account.uid;
    const who = this.adm.data?.players.find((p) => p.uid === arg);
    const name = who ? `${who.nickname}#${who.tag}` : arg.slice(0, 8);
    const run = async (job: () => Promise<void>, done: string) => {
      try {
        await job();
        this.toast(done);
        await this.loadAdmin();
      } catch {
        this.toast('실패했어요. 인터넷 연결이나 권한을 확인해 주세요');
        this.render();
      }
    };
    switch (act) {
      case 'admin-claim': {
        const code = (this.adm.inputs['adm-code'] ?? '').trim();
        if (!code) return;
        const r = await claimAdmin(uid, code);
        if (r === 'ok') {
          this.admin = true;
          this.adm.inputs['adm-code'] = '';
          this.toast('관리자가 됐어요');
        } else this.toast(r === 'wrong' ? '코드가 틀렸어요' : '인터넷 연결을 확인해 주세요');
        this.render();
        return;
      }
      case 'admin-leave':
        if (!window.confirm('이 계정의 관리자 권한을 내려놓을까요? 다시 하려면 코드를 또 넣어야 해요')) return;
        try {
          await leaveAdmin(uid);
          this.admin = false;
          this.ui.route = 'profile';
        } catch {
          this.toast('실패했어요');
        }
        this.render();
        return;
      case 'admin-open':
        this.ui.route = 'admin';
        window.scrollTo(0, 0);
        await this.loadAdmin();
        return;
      case 'adm-refresh':
        await this.loadAdmin();
        return;
      case 'adm-give':
      case 'adm-take': {
        const v = parseWon(this.adm.inputs[`adm-amt-${arg}`] ?? '');
        if (!(v > 0)) {
          this.toast('금액을 넣어 주세요');
          this.render();
          return;
        }
        const amt = act === 'adm-give' ? v : -v;
        if (!window.confirm(`${name}에게 ${money(v)}을 ${amt > 0 ? '넣을까요' : '뺄까요'}?`)) return;
        this.adm.inputs[`adm-amt-${arg}`] = '';
        await run(() => sendCommand(arg, 'money', amt), `${name}에게 ${money(v)} ${amt > 0 ? '넣기' : '빼기'} 명령을 보냈어요`);
        if (arg === uid) void this.pullCommands();
        return;
      }
      case 'adm-reset':
        if (!window.confirm(`${name}의 판을 지울까요? 되돌릴 수 없어요`)) return;
        await run(() => resetPlayer(arg), `${name}의 판을 지웠어요`);
        if (arg === uid) void this.pullCommands();
        return;
      case 'adm-ban':
        if (arg === uid) {
          this.toast('자기 계정은 막을 수 없어요');
          this.render();
          return;
        }
        if (!window.confirm(`${name}을 막을까요? 판 저장과 기록 올리기가 안 돼요`)) return;
        await run(() => setBan(arg, true, name), `${name}을 막았어요`);
        return;
      case 'adm-unban':
        await run(() => setBan(arg, false), '막기를 풀었어요');
        return;
      case 'adm-delrec':
        if (!window.confirm('이 결산 기록을 지울까요? 되돌릴 수 없어요')) return;
        await run(() => deleteRecord(arg), '기록을 지웠어요');
        clearRankingCache();
        return;
    }
  }

  // ------------------------------------------------------------------ 다음 달
  private busy = false;

  next(): void {
    if (this.busy || this.s.phase === 'finished') return;
    this.busy = true;
    try {
      const s = this.s;
      const res = runMonth(s, this.sim, crashSpans(this.sim.scenario));
      this.sim.dropOldBars(s.monthIndex - 4);
      this.save();
      this.ui.modals = [];
      this.ui.msg = null;
      this.ui.toast = null;
      this.ui.qty = '';
      this.ui.modals.push({ kind: 'month', log: res.log, newTitles: res.monthTitles, levelUp: res.levelUp });
      if (res.yearReport) this.ui.modals.push({ kind: 'year', report: res.yearReport, points: res.yearPoints, newTitles: res.yearTitles });
      if (s.phase === 'finished') {
        this.ui.modals.push({ kind: 'final' });
        this.submitRecord();
      }
      if (s.marginShort && s.loan > 0) this.toast(`담보가 모자라요. 담보 비율이 ${Math.round(MARGIN.maintenance * 100)}% 아래예요`);
      this.ui.route = 'main';
      window.scrollTo(0, 0);
      this.render();
      void this.pullCommands();
    } finally {
      this.busy = false;
    }
  }
}
