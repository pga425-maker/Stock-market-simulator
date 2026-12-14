import { defineConfig } from 'vite';

// GitHub Pages 주소가 https://pga425-maker.github.io/Stock-market-simulator/ 이라서
// 모든 파일 경로 앞에 저장소 이름을 붙인다
export default defineConfig({
  base: '/Stock-market-simulator/',
  build: {
    outDir: 'dist',
    minify: true,
    sourcemap: false,
  },
});
