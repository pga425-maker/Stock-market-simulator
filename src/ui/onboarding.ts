// 시작 화면: 닉네임(#번호 자동), 프로필 색 12개 + 직접 고르기, 무작위 판 / 시드 번호로 시작

import { isValidSeed, makeRandomSeed, makeRandomTag, SEED_MAX } from '../core/rng';
import { isValidNickname, NICKNAME_MAX, PROFILE_COLORS, type NewGameOptions } from '../core/state';
import { esc } from './format';
import { avatar } from './parts';

interface OnbState {
  nickname: string;
  tag: string;
  color: string;
  custom: boolean;
  h: number;
  sat: number;
  val: number;
  seedMode: 'random' | 'chosen';
  seedText: string;
  err: string;
}

export function hsvToHex(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  const to = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${to(f(5))}${to(f(3))}${to(f(1))}`.toUpperCase();
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  return { h: (h + 360) % 360, s: max ? d / max : 0, v: max };
}

export function mountOnboarding(root: HTMLElement, onStart: (o: NewGameOptions) => void): void {
  const st: OnbState = {
    nickname: '', tag: makeRandomTag(), color: PROFILE_COLORS[0].hex, custom: false,
    h: 40, sat: 0.55, val: 0.91, seedMode: 'random', seedText: '', err: '',
  };

  const render = () => {
    const sw = PROFILE_COLORS.map((c) => `<button type="button" class="swatch" style="background:${c.hex}" data-color="${c.hex}" aria-label="${c.name}" aria-pressed="${!st.custom && st.color === c.hex}"></button>`).join('');
    root.innerHTML = `<main class="onb">
<div style="text-align:center;display:flex;flex-direction:column;gap:8px"><h1 class="disp goldtext" style="font-size:52px">모의주식</h1><p style="margin:0;color:var(--text-2)">2025년 1월, 1,000만 원으로 시작하는 11년의 투자</p></div>
<form class="onb-card" id="onb" novalidate>
<div style="flex:1 1 320px;display:flex;flex-direction:column;gap:18px;min-width:0">
<div style="display:flex;gap:14px;align-items:center" id="preview">${avatar(st.color, st.nickname || '?', 64)}<div><div style="font-size:20px;font-weight:700" id="pv-name">${esc(st.nickname || '닉네임')} <span class="muted num">#${st.tag}</span></div><span class="muted" style="font-size:13px">번호는 자동으로 붙음</span></div></div>
<label class="field">닉네임 (${NICKNAME_MAX}자까지)<input id="nick" maxlength="${NICKNAME_MAX}" autocomplete="off" value="${esc(st.nickname)}" placeholder="친구들이 알아볼 이름"></label>
<span class="muted" style="font-size:12px">실명이나 연락처는 쓰지 마세요. 닉네임과 게임 기록만 순위표에 올라감</span>
<div class="field">프로필 색<div class="swatches">${sw}<button type="button" class="swatch custom" data-color="custom" aria-label="직접 고르기" aria-pressed="${st.custom}">+</button></div></div>
${st.custom ? `<div class="picker"><div style="flex:1 1 auto;display:flex;flex-direction:column;gap:10px">
<div class="sv" id="sv" style="background:linear-gradient(to top,#000,transparent),linear-gradient(to right,#FFF,${hsvToHex(st.h, 1, 1)})" aria-label="밝기와 진하기"><span class="knob" id="sv-k" style="left:${st.sat * 100}%;top:${(1 - st.val) * 100}%"></span></div>
<div class="hue" id="hue" aria-label="색상"><span class="knob" id="hue-k" style="left:${(st.h / 360) * 100}%"></span></div></div>
<label class="field" style="width:110px">색 코드<input id="hex" maxlength="7" value="${st.color}" autocomplete="off"></label></div>` : ''}
</div>
<div style="flex:1 1 280px;display:flex;flex-direction:column;gap:16px">
<div class="field">어떤 판으로 할까요?<div class="modechoice"><button type="button" data-mode="random" aria-pressed="${st.seedMode === 'random'}">무작위 판<small>판마다 시장 흐름이 다름</small></button><button type="button" data-mode="chosen" aria-pressed="${st.seedMode === 'chosen'}">시드 번호로<small>친구와 같은 판 대결</small></button></div></div>
${st.seedMode === 'chosen' ? `<label class="field">시드 번호 (1 ~ ${SEED_MAX.toLocaleString('ko-KR')})<input id="seed" inputmode="numeric" autocomplete="off" value="${esc(st.seedText)}" placeholder="예: 20250101"></label>` : ''}
<div class="err" role="status" id="err">${esc(st.err)}</div>
<button type="submit" class="btn-gold" style="width:100%">시작하기</button>
<span class="muted" style="font-size:12px;text-align:center">게임은 이 기기에 저장됨. 2026년 12월까지는 실제 시세, 그 뒤는 가상 시세</span>
</div></form></main>`;
  };

  const updatePreview = () => {
    const pv = root.querySelector('#preview .avatar') as HTMLElement | null;
    if (pv) pv.outerHTML = avatar(st.color, st.nickname || '?', 64);
    const nm = root.querySelector('#pv-name');
    if (nm) nm.innerHTML = `${esc(st.nickname || '닉네임')} <span class="muted num">#${st.tag}</span>`;
  };

  const updatePicker = () => {
    st.color = hsvToHex(st.h, st.sat, st.val);
    const sv = root.querySelector<HTMLElement>('#sv');
    if (sv) sv.style.background = `linear-gradient(to top,#000,transparent),linear-gradient(to right,#FFF,${hsvToHex(st.h, 1, 1)})`;
    const k = root.querySelector<HTMLElement>('#sv-k');
    if (k) { k.style.left = `${st.sat * 100}%`; k.style.top = `${(1 - st.val) * 100}%`; }
    const hk = root.querySelector<HTMLElement>('#hue-k');
    if (hk) hk.style.left = `${(st.h / 360) * 100}%`;
    const hex = root.querySelector<HTMLInputElement>('#hex');
    if (hex && document.activeElement !== hex) hex.value = st.color;
    updatePreview();
  };

  render();

  root.onclick = (e) => {
    const t = e.target as HTMLElement;
    const sw = t.closest<HTMLElement>('[data-color]');
    if (sw) {
      const c = sw.dataset.color!;
      if (c === 'custom') {
        st.custom = true;
        const hsv = hexToHsv(st.color);
        st.h = hsv.h; st.sat = hsv.s; st.val = hsv.v;
      } else { st.custom = false; st.color = c; }
      render();
      return;
    }
    const md = t.closest<HTMLElement>('[data-mode]');
    if (md) {
      st.seedMode = md.dataset.mode as 'random' | 'chosen';
      st.err = '';
      render();
    }
  };

  root.oninput = (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'nick') { st.nickname = t.value; updatePreview(); }
    else if (t.id === 'seed') st.seedText = t.value;
    else if (t.id === 'hex') {
      const v = t.value.trim().toUpperCase();
      if (/^#[0-9A-F]{6}$/.test(v)) {
        st.color = v;
        const hsv = hexToHsv(v);
        st.h = hsv.h; st.sat = hsv.s; st.val = hsv.v;
        updatePicker();
      }
    }
  };

  // 색판·색상 막대 끌기
  let drag: 'sv' | 'hue' | null = null;
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const el = root.querySelector<HTMLElement>(drag === 'sv' ? '#sv' : '#hue');
    if (!el) return;
    const b = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width));
    if (drag === 'hue') st.h = x * 359.9;
    else { st.sat = x; st.val = 1 - Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)); }
    updatePicker();
  };
  root.onpointerdown = (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('#sv, #hue');
    if (!t) return;
    drag = t.id === 'sv' ? 'sv' : 'hue';
    t.setPointerCapture(e.pointerId);
    move(e);
  };
  root.onpointermove = move;
  root.onpointerup = () => { drag = null; };

  root.onsubmit = (e) => {
    e.preventDefault();
    const nick = st.nickname.trim();
    if (!isValidNickname(nick)) {
      st.err = nick ? '닉네임에 쓸 수 없는 글자가 있음' : '닉네임을 넣어 주세요';
      render();
      root.querySelector<HTMLInputElement>('#nick')?.focus();
      return;
    }
    st.nickname = nick;
    let seed = makeRandomSeed();
    if (st.seedMode === 'chosen') {
      const n = Number(st.seedText.replace(/[,\s]/g, ''));
      if (!isValidSeed(n)) {
        st.err = `시드 번호는 1부터 ${SEED_MAX.toLocaleString('ko-KR')}까지의 정수`;
        render();
        root.querySelector<HTMLInputElement>('#seed')?.focus();
        return;
      }
      seed = n;
    }
    onStart({ nickname: nick, tag: st.tag, color: st.color.toUpperCase(), seed, seedMode: st.seedMode });
  };
}
