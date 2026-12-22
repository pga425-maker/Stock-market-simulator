// 연습판: 고친 화면을 친구들보다 먼저 눌러 보는 곳 (주소 끝이 /practice/).
// 로그인과 가입은 되지만 이 창 안에서만 흉내 낸다. 계정, 판, 순위표 어디에도 아무것도 남기지 않고
// 진짜 게임과 같은 도메인이라 기기 저장(localStorage)도 건드리지 않는다. 새로고침하면 전부 사라진다
export const PRACTICE = import.meta.env.VITE_PRACTICE === '1';
