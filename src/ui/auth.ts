// 로그인 화면: 로그인 / 가입 / 비밀번호 찾기

import { authErrorText, isSchoolEmail, looksLikeEmail, PASSWORD_MIN, sendReset, signIn, signUp, type Account } from '../net/account';
import { errCode } from '../net/firebase';
import { esc } from './format';

type Mode = 'login' | 'signup' | 'reset';

/** 가입하다 만 사람이 같은 비밀번호로 다시 가입을 누르면 로그인해서 이어 간다 */
async function signUpOrContinue(email: string, password: string): Promise<Account> {
  try {
    return await signUp(email, password);
  } catch (e) {
    if (errCode(e) !== 'auth/email-already-in-use') throw e;
    return await signIn(email, password).catch(() => Promise.reject(e));
  }
}

export function mountAuth(root: HTMLElement, onDone: (a: Account) => void, notice = ''): void {
  const st = { mode: 'login' as Mode, email: '', pw: '', pw2: '', err: '', info: notice, busy: false };

  const render = () => {
    const tab = (m: Mode, label: string) => `<button type="button" data-mode="${m}" aria-pressed="${st.mode === m}">${label}</button>`;
    const pwField = st.mode === 'reset' ? '' : `<label class="field">비밀번호${st.mode === 'signup' ? ` (${PASSWORD_MIN}자 이상)` : ''}<input id="pw" type="password" autocomplete="${st.mode === 'signup' ? 'new-password' : 'current-password'}" value="${esc(st.pw)}"></label>`;
    const pw2Field = st.mode === 'signup' ? `<label class="field">비밀번호 한 번 더<input id="pw2" type="password" autocomplete="new-password" value="${esc(st.pw2)}"></label>` : '';
    const submit = { login: '로그인', signup: '가입하고 시작', reset: '재설정 메일 보내기' }[st.mode];
    const guide = {
      login: '',
      signup: '<span class="muted" style="font-size:12px"><b>학교 이메일</b>로만 가입할 수 있어요 (grhs + 24·25·26 + 학번 4자리 @sc.gyo6.net). 비밀번호는 학교 계정과 <b>다른 것</b>을 쓰세요. 이메일은 로그인과 비밀번호 찾기에만 쓰고 순위표나 다른 사람 화면에는 안 나와요</span>',
      reset: '<span class="muted" style="font-size:12px">가입한 이메일을 넣으면 비밀번호를 다시 정하는 메일이 가요. 안 보이면 스팸함도 확인해 주세요</span>',
    }[st.mode];
    root.innerHTML = `<main class="onb">
<div style="text-align:center;display:flex;flex-direction:column;gap:8px"><h1 class="disp goldtext" style="font-size:52px">모의주식</h1><p style="margin:0;color:var(--text-2)">2025년 1월, 1,000만 원으로 시작하는 11년의 투자</p></div>
<form class="onb-card auth-card" id="auth" novalidate>
<div class="seg auth-tabs">${tab('login', '로그인')}${tab('signup', '가입')}${tab('reset', '비밀번호 찾기')}</div>
<label class="field">이메일<input id="email" type="email" inputmode="email" autocomplete="username" value="${esc(st.email)}" placeholder="${st.mode === 'signup' ? 'grhs260000@sc.gyo6.net' : 'name@example.com'}"></label>
${pwField}${pw2Field}${guide}
${st.info ? `<div class="auth-info" role="status">${esc(st.info)}</div>` : ''}
<div class="err" role="alert" id="err">${esc(st.err)}</div>
<button type="submit" class="btn-gold" style="width:100%"${st.busy ? ' disabled aria-busy="true"' : ''}>${st.busy ? '잠시만요' : submit}</button>
<span class="muted" style="font-size:12px;text-align:center">판은 계정에 저장돼서 다른 기기에서 로그인해도 이어서 할 수 있어요</span>
</form></main>`;
  };

  const focus = (id: string) => root.querySelector<HTMLInputElement>(`#${id}`)?.focus();
  const fail = (msg: string, id?: string) => {
    st.err = msg;
    st.busy = false;
    render();
    if (id) focus(id);
  };

  render();
  root.onpointerdown = null;
  root.onpointermove = null;
  root.onpointerup = null;
  root.onkeydown = null;

  root.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
    if (!b || st.busy) return;
    st.mode = b.dataset.mode as Mode;
    st.err = '';
    st.info = '';
    st.pw = '';
    st.pw2 = '';
    render();
    focus('email');
  };

  root.oninput = (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'email') st.email = t.value;
    else if (t.id === 'pw') st.pw = t.value;
    else if (t.id === 'pw2') st.pw2 = t.value;
  };

  root.onsubmit = async (e) => {
    e.preventDefault();
    if (st.busy) return;
    st.err = '';
    st.info = '';
    if (!looksLikeEmail(st.email)) return fail('이메일을 바르게 넣어 주세요', 'email');
    if (st.mode !== 'reset' && !st.pw) return fail('비밀번호를 넣어 주세요', 'pw');
    if (st.mode === 'signup') {
      if (!isSchoolEmail(st.email)) return fail('학교 이메일로만 가입할 수 있어요 (예: grhs260000@sc.gyo6.net)', 'email');
      if (st.pw.length < PASSWORD_MIN) return fail(`비밀번호는 ${PASSWORD_MIN}자 이상으로 해 주세요`, 'pw');
      if (st.pw !== st.pw2) return fail('두 비밀번호가 달라요', 'pw2');
    }
    st.busy = true;
    render();
    try {
      if (st.mode === 'reset') {
        // 없는 이메일이어도 똑같이 안내한다 (가입 여부를 남이 알아내지 못하게)
        await sendReset(st.email).catch((er: unknown) => {
          if (errCode(er) !== 'auth/user-not-found') throw er;
        });
        st.busy = false;
        st.mode = 'login';
        st.info = '그 이메일로 가입한 계정이 있으면 비밀번호 재설정 메일을 보냈어요. 메일의 링크에서 새 비밀번호를 정한 뒤 로그인하세요';
        render();
        return;
      }
      const acc = st.mode === 'signup' ? await signUpOrContinue(st.email, st.pw) : await signIn(st.email, st.pw);
      st.pw = '';
      st.pw2 = '';
      onDone(acc);
    } catch (err) {
      fail(authErrorText(err));
    }
  };
}
