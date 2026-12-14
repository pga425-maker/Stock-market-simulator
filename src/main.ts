import './style.css';
import { GAME_VERSION } from './version';

// 1단계 뼈대: 아직 게임 화면이 없어서 제목만 보여 준다
const app = document.querySelector<HTMLDivElement>('#app');
if (app) {
  app.innerHTML = `
    <main class="splash">
      <h1 class="disp goldtext">모의주식</h1>
      <p>2025년 1월, 1,000만 원으로 시작하는 11년의 투자</p>
      <small class="num">준비 중 · v${GAME_VERSION}</small>
    </main>
  `;
}
