import { defineConfig } from 'vite';

// GitHub Pages 주소가 https://pga425-maker.github.io/Stock-market-simulator/ 이라서
// 모든 파일 경로 앞에 저장소 이름을 붙인다
// VITE_PRACTICE=1 로 빌드하면 연습판(/practice/)이 된다 (src/practice.ts)
export default defineConfig({
  base: process.env.VITE_PRACTICE === '1' ? '/Stock-market-simulator/practice/' : '/Stock-market-simulator/',
  // 시세 JSON이 커서 JS 객체 대신 JSON.parse로 읽게 한다 (더 빠름)
  json: { stringify: true },
  build: {
    outDir: 'dist',
    minify: true,
    sourcemap: false,
    // 실제 시세 데이터 묶음이 커서 경고 기준을 올림 (처음 한 번만 받음)
    chunkSizeWarningLimit: 4000,
  },
});
