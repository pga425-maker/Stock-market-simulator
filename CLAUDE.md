# 모의주식 (저장소: Stock-market-simulator)

강민(고1)이 친구들과 하려고 만드는 1인용 월 단위 주식 투자 웹게임이다. 강민은 코드를 잘 모르니 설명은 쉬운 한국어로 짧게 한다.

## 먼저 읽을 파일
- docs/PROMPT_STEP1.md : 1단계 작업 지시 (게임 본체)
- docs/PROMPT_STEP2.md : 2단계 작업 지시 (순위표, 친구 프로필, 관리자 모드, App Check). 1단계가 끝나고 강민이 시킬 때만 한다
- docs/DESIGN_GUIDE.md : 디자인 규칙 (2026-12-22부터 흰 바탕의 간편 투자 앱 느낌)
- docs/design-old/ : 남색·금색 시절의 옛 시안. 무효라서 따라 만들지 않는다
- docs/FIREBASE_CONFIG.js : Firebase 웹 설정

## 늘 지킬 것
- 배포 주소: https://pga425-maker.github.io/Stock-market-simulator/ (GitHub Pages)
- 답과 설명은 한국어로 한다
- 사실(실제 시세, 세율, 날짜)은 지어내지 않는다. 확인 못 한 값은 확인 못 했다고 강민에게 말한다
- 큰 기능 하나가 끝날 때마다 테스트를 돌리고, 통과하면 커밋한다
- 강민이 Firebase 콘솔이나 GitHub에서 직접 해야 하는 일은 버튼 이름까지 적어서 한 단계씩 안내하고, 끝났는지 확인받은 뒤 넘어간다
- 비밀 키(reCAPTCHA 비밀 키, 서비스 계정 키 등)는 저장소에 절대 넣지 않는다. Firebase 웹 설정(firebaseConfig)과 reCAPTCHA 사이트 키는 공개 정보라 넣어도 된다
- 개인 정보는 닉네임, 게임 기록, 로그인용 이메일 말고는 받지 않는다. 이메일은 Firebase Authentication에만 두고 Firestore 문서, 순위표, 관리자 화면에 넣지 않는다 (2026-12-18 강민이 이메일+비밀번호 로그인으로 정함)
