// 게임 화면 전체를 다루는 곳: 화면 그리기, 버튼 처리, 다음 달 진행, 자동 저장

import { MARGIN } from '../core/config';
import { onAction, runMonth, toggleGoldenHand } from '../core/awards';
import { titleDef } from '../core/progress';
import { learnSkill } from '../core/skills';
import type { GameState } from '../core/state';
import {
  buy, cancelOrder, depositIn, depositOut, donate, marginEligible, placeOrder, repayLoan, sell, subscribeIpo,
} from '../core/trade';
import { openIpoOffers } from '../core/turn';
import type { MarketSim } from '../engine/market';
import type { Account } from '../net/account';
import { buildRecord, newRecordId } from '../net/record';
import type { CloudStatus, SaveSync } from '../net/sync';
import { flushQueue, pendingCount, pendingIds, queueRecord, type FlushResult } from '../net/upload';
import { listAssets, summary, tabOf, viewNow, type Ctx, type TradeTab } from './data';
import { money } from './format';
import { modalHtml } from './modals';
import { header, tabbar, type Route } from './parts';
import { mainScreen } from './screens/main';
import { indexScreen } from './screens/indexes';
import { cloudText, profileScreen, rankingScreen, skillsScreen } from './screens/others';
import { parseQty, parseWon, quickQty, tradeScreen } from './screens/trade';
import { newUi, type UiState } from './types';

export interface AppHooks {
  /** 지금 판을 지우고 새 판 만들기 화면으로 */
  newGame: () => Promise<void>;
  /** 로그아웃. synced = 계정에 다 올렸음 */
  logout: (synced: boolean) => Promise<void>;
}

export class App {
  ui: UiState = newUi();
  private toastTimer = 0;
  private loggingOut = false;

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
    root.onkeydown = (e) => {
      if (e.key === 'Escape' && this.ui.modals.length) this.closeModal();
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
    if (r.sent > 0) this.toast('결산 기록을 올렸어요');
    else if (mine && r.left > 0) this.toast('지금은 기록을 못 올려서 기기에 보관함. 다음에 자동으로 다시 올림');
    this.render();
  }

  get ctx(): Ctx {
    return { s: this.s, sim: this.sim };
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
      case 'main': body = mainScreen(c); break;
      case 'trade': body = tradeScreen(c, this.ui); break;
      case 'index': body = indexScreen(c); break;
      case 'skills': body = skillsScreen(c); break;
      case 'ranking': body = rankingScreen(); break;
      case 'profile': body = profileScreen(c, { email: this.account.email, cloud: this.sync.status }); break;
    }
    this.root.innerHTML = `${header(this.s, r)}<main class="page${r === 'main' ? ' has-next' : ''}" id="page">${body}</main>${tabbar(r)}${modalHtml(c, this.ui)}${this.ui.toast ? `<div class="toast" role="status">${this.ui.toast}</div>` : ''}`;

    if (focusId) {
      const el = document.getElementById(focusId) as HTMLInputElement | null;
      if (el) {
        el.focus();
        if (sel && sel[0] != null) try { el.setSelectionRange(sel[0], sel[1] ?? sel[0]); } catch { /* 지원 안 하는 입력칸 */ }
      }
    } else if (this.ui.modals.length) {
      this.root.querySelector<HTMLElement>('.modal input, .modal button')?.focus();
    }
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
      if (!this.sync.save(this.s)) this.toast('기기 저장 공간이 꽉 차서 계정에만 저장함');
    } catch {
      this.toast('저장하지 못함');
    }
  }

  /** 계정 저장 상태가 바뀌면 프로필 표시를 고치고, 문제가 생기면 한 번 알린다 */
  onCloudStatus(st: CloudStatus): void {
    const el = this.root.querySelector('#cloud-status');
    if (el) el.textContent = cloudText(st);
    const msg = st === 'offline' ? '인터넷이 끊겨서 기기에만 저장 중. 연결되면 자동으로 올려요'
      : st === 'denied' ? '계정 저장이 거절됨. 만든 사람에게 알려 주세요' : '';
    if (msg) {
      this.toast(msg);
      this.render();
    }
  }

  private async logout(): Promise<void> {
    if (this.loggingOut) return;
    this.loggingOut = true;
    this.toast('계정에 저장 올리는 중');
    const ok = await this.sync.flush();
    this.loggingOut = false;
    if (!ok && !window.confirm('아직 계정에 못 올린 저장이 있어요. 지금 로그아웃하면 이 기기에만 남고, 다음에 이 기기에서 로그인할 때 올라가요. 로그아웃할까요?')) return;
    await this.hooks.logout(ok);
  }

  private closeModal(): void {
    const m = this.ui.modals[0];
    if (m?.kind === 'final' && this.s.phase === 'finished') return;
    this.ui.modals.shift();
    this.ui.amount = '';
    this.ui.msg = null;
    if (!this.ui.modals.length && this.s.phase === 'finished') this.ui.modals.push({ kind: 'final' });
    this.render();
  }

  private openModal(kind: 'donate' | 'deposit' | 'loan' | 'newgame'): void {
    this.ui.amount = '';
    this.ui.msg = null;
    this.ui.modals.unshift({ kind });
    this.render();
  }

  // ------------------------------------------------------------------ 입력
  private onInput(e: Event): void {
    const t = e.target as HTMLInputElement;
    const k = t.dataset.input;
    if (!k) return;
    if (k === 'search') this.ui.search = t.value;
    else if (k === 'qty') this.ui.qty = t.value;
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
        ui.msg = null;
        window.scrollTo(0, 0);
        break;
      case 'tab':
        ui.tab = arg as TradeTab;
        ui.sector = '전체';
        ui.sel = null;
        ui.phoneDetail = false;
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
        if (window.matchMedia('(max-width: 767px)').matches) window.scrollTo(0, 0);
        break;
      }
      case 'back-list':
        ui.phoneDetail = false;
        break;
      case 'side':
        ui.side = arg as 'buy' | 'sell';
        ui.qty = '';
        ui.msg = null;
        break;
      case 'mode':
        ui.mode = arg as 'now' | 'reserve';
        ui.msg = null;
        if (ui.mode === 'reserve' && !ui.limit && ui.sel) ui.limit = String(Math.round(viewNow(this.ctx).priceKRW[ui.sel] ?? 0));
        break;
      case 'lev':
        ui.lev = Number(arg) as 1 | 2 | 3;
        break;
      case 'qfrac':
        if (ui.sel) ui.qty = quickQty(this.ctx, ui, ui.sel, Number(arg));
        ui.msg = null;
        break;
      case 'exec':
        this.exec();
        break;
      case 'cancel-order':
        cancelOrder(s, Number(arg));
        this.save();
        this.toast('예약 주문을 취소함');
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
        this.toast('무한 모드 시작. 이 기록은 순위표에 올라가지 않음');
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
        if (!r.ok) ui.msg = { ok: false, text: v > s.cash ? '현금이 모자람' : '금액을 넣어 주세요' };
        else {
          const t = onAction(s, { kind: 'donate' });
          this.save();
          ui.modals.shift();
          ui.amount = '';
          this.toast(`${money(v)} 기부함. 고마워요${t.length ? ` · 새 칭호: ${t.map((x) => titleDef(x)?.name ?? x).join(', ')}` : ''}`);
        }
        break;
      }
      case 'dep-in':
      case 'dep-out': {
        const v = parseWon(ui.amount);
        const r = act === 'dep-in' ? depositIn(s, v) : depositOut(s, v);
        if (!r.ok) ui.msg = { ok: false, text: '금액이 잘못됐거나 모자람' };
        else {
          this.save();
          ui.amount = '';
          ui.msg = { ok: true, text: act === 'dep-in' ? `${money(v)} 예금에 넣음` : `${money(v)} 예금에서 뺌` };
        }
        break;
      }
      case 'repay': {
        const v = parseWon(ui.amount);
        const r = repayLoan(s, v);
        if (!r.ok) ui.msg = { ok: false, text: '금액이 잘못됐거나 현금이 모자람' };
        else {
          this.save();
          ui.amount = '';
          ui.msg = { ok: true, text: `${money(v)} 갚음` };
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
          this.toast(r.allocated > 0 ? `${r.allocated}주 배정! ${money(r.paid)} 냄. 상장하면 들어옴` : '경쟁이 심해서 한 주도 배정받지 못함');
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
          this.toast(r.active ? '황금손 켜짐! 이번 달 수익 1.5배, 손실 0.8배' : '황금손 끔 (횟수 돌려받음)');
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
      default:
        return;
    }
    this.render();
  }

  private titleToast(ids: string[]): void {
    if (ids.length) this.toast(`새 칭호: ${ids.map((x) => titleDef(x)?.name ?? x).join(', ')}`);
  }

  private resetOrder(): void {
    this.ui.qty = '';
    this.ui.limit = '';
    this.ui.msg = null;
    this.ui.mode = 'now';
    this.ui.lev = 1;
  }

  private exec(): void {
    const ui = this.ui;
    const s = this.s;
    const id = ui.sel;
    if (!id) return;
    const d = this.sim.def(id);
    if (!d) return;
    const v = viewNow(this.ctx);
    const qty = parseQty(d, ui.qty);
    const lev = marginEligible(d) ? ui.lev : 1;
    if (ui.mode === 'reserve') {
      const r = placeOrder(s, v, { assetId: id, side: ui.side, qty, limit: parseWon(ui.limit), leverage: lev });
      if (!r.ok) ui.msg = { ok: false, text: r.reason };
      else {
        ui.msg = { ok: true, text: '예약함. 다음 달로를 누르면 그 달 안에 가격이 닿을 때 체결됨' };
        ui.qty = '';
        this.save();
      }
      return;
    }
    if (ui.side === 'buy') {
      const r = buy(s, v, id, qty, lev);
      if (!r.ok) { ui.msg = { ok: false, text: r.reason }; return; }
      this.titleToast(onAction(s, { kind: 'buy', assetId: id, def: d }));
      ui.msg = { ok: true, text: `${money(r.amount)}어치 삼${lev > 1 ? ` (빚투 ${lev}배)` : ''}` };
    } else {
      const r = sell(s, v, id, qty);
      if (!r.ok) { ui.msg = { ok: false, text: r.reason }; return; }
      this.titleToast(onAction(s, { kind: 'sell', assetId: id, def: d, gain: r.gain ?? 0, cost: r.cost ?? 0 }));
      ui.msg = { ok: true, text: `${money(r.amount)}어치 팜 · 손익 ${(r.gain ?? 0) >= 0 ? '+' : ''}${money(r.gain ?? 0)}${r.bonus ? ` · 수익 감각 +${money(r.bonus)}` : ''}` };
    }
    ui.qty = '';
    this.save();
  }

  // ------------------------------------------------------------------ 다음 달
  private busy = false;

  next(): void {
    if (this.busy || this.s.phase === 'finished') return;
    this.busy = true;
    try {
      const s = this.s;
      const spans = this.sim.scenario.acts.filter((a) => a.act === 'act3').map((a) => ({ start: a.start, end: a.end }));
      const res = runMonth(s, this.sim, spans);
      this.sim.dropOldBars(s.monthIndex - 4);
      this.save();
      this.ui.modals = [];
      this.ui.msg = null;
      this.ui.qty = '';
      this.ui.modals.push({ kind: 'month', log: res.log, newTitles: res.monthTitles, levelUp: res.levelUp });
      if (res.yearReport) this.ui.modals.push({ kind: 'year', report: res.yearReport, points: res.yearPoints, newTitles: res.yearTitles });
      if (s.phase === 'finished') {
        this.ui.modals.push({ kind: 'final' });
        this.submitRecord();
      }
      if (s.marginShort && s.loan > 0) this.toast(`담보 부족! 담보 비율이 ${Math.round(MARGIN.maintenance * 100)}% 아래`);
      this.ui.route = 'main';
      window.scrollTo(0, 0);
      this.render();
    } finally {
      this.busy = false;
    }
  }
}
