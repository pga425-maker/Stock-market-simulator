# 모의주식 디자인 가이드

화면은 docs/design 폴더의 시안 13개를 보고 최대한 똑같이 만든다. 시안은 디자인 도구용 파일(.dc.html)이라 `support.js`, `<x-dc>`, `<helmet>`, `data-props` 같은 부분은 무시하고, 안에 있는 HTML 구조와 인라인 스타일, `<helmet><style>` 안의 CSS만 참고한다. 시안의 `[가격]`, `[금액]`, `[값]`, `[수량]`, `[수익률]`은 실제 게임 데이터로 채울 자리다.

## 1. 분위기
- 남색 바탕에 금색 포인트. 고급스러운 게임 느낌
- 증권 앱처럼 딱딱하지 않게: 게임 상태바(레벨, 경험치, 스킬 포인트, 날짜 도장), 입체 금색 버튼, 도장, 반짝임 효과
- 한국 주식 앱 규칙: 오르면 빨강, 내리면 파랑

## 2. 색
| 이름 | 값 | 쓰는 곳 |
|---|---|---|
| bg | #070D24 | 가장 바깥 바탕 |
| bg-glow | radial-gradient(ellipse at 50% -10%, #1A2A66 0%, #0A1233 45%, #070D24 100%) | 페이지 바탕 |
| surface | #111B3D | 카드 |
| surface-2 | #18244D | 눌린 탭, 일반 칭호 바탕 |
| surface-hero | linear-gradient(160deg, #1B2A63, #111B3D) | 총자산 카드, AI 지수 카드, 프로필 카드 |
| inset | #0A1233 | 카드 안쪽 상자 |
| border | #2A3A6E | 카드 테두리 |
| border-strong | #3A4C8A | 강조 카드 테두리 |
| line | #1C2A5A | 표 줄, 게이지 바탕 |
| gold | #E8C26A | 강조, 선택된 메뉴, 버튼 |
| gold-light | #FFDC8A | 강조 글자 |
| gold-dark | #B8892F / #7A5A1C / #5E4414 | 금색 버튼 아래쪽, 테두리, 그림자 |
| text | #EEF1FA | 본문 글자 |
| text-2 | #C9D0E6 | 보조 글자 |
| muted | #A3ADCB | 설명 글자 |
| up (상승) | #FF6B6B | 오름, 매수 |
| down (하락) | #6FA8FF | 내림, 매도 |
| paper | #F1E9D6 | 신문 종이 |
| ink | #1C1A17 | 신문 글자 |
| stamp | #B3202A | 신문 "뉴스" 도장 |

## 3. 글꼴 (Google Fonts)
- 기본 글자: IBM Plex Sans KR (400, 500, 700)
- 큰 숫자, 제목, 게임 버튼: Black Han Sans
- 신문 제호와 기사 제목: Noto Serif KR (700, 900)
- 숫자에는 `font-variant-numeric: tabular-nums`를 줘서 자릿수가 흔들리지 않게 한다

## 4. 공통 부품
- 금색 글자: `background: linear-gradient(180deg,#FFF1C8,#E8C26A 60%,#C79A3E); -webkit-background-clip: text; color: transparent`
- 금색 입체 버튼 ("다음 달로", "게임 시작"): `background: linear-gradient(180deg,#FFE7A3 0%,#E8C26A 45%,#B8892F 100%); box-shadow: 0 0 0 2px #7A5A1C, 0 6px 0 #5E4414, 0 10px 28px rgba(232,194,106,.35)`, 글자 #2A1D05, Black Han Sans. 누르면 아래로 살짝 눌리는 효과
- 매수 버튼: 빨강 입체 `linear-gradient(180deg,#FF8A8A,#E5484D)` + `box-shadow: 0 5px 0 #8E2228`
- 매도 버튼: 파랑 입체 `linear-gradient(180deg,#9CC2FF,#4C86E0)` + `box-shadow: 0 4px 0 #234F92`
- 카드: surface 바탕, border 테두리, 둥근 모서리 16~22px
- 메뉴(PC): 알약 모양 링크, 선택된 것은 금색 바탕에 진한 글자
- 날짜 도장: 금색 원 테두리 안에 연도(작게)와 월(크게)
- 레벨 막대: "Lv.7 투자자"와 경험치 막대(금색)
- 신문: 종이 바탕, 이중선 아래 제호 "경제 일보", 큰 사건 달에는 빨간 테두리 "뉴스" 도장을 비스듬히(-8도) 찍는다. 소문 상자는 검은 바탕에 금색 "소문" 글자
- 상한가 도장: 차트 위에 빨간 테두리 "상한가" 글자를 -10도로 비스듬히
- 이벤트 카드(공모주 청약 등): 금색 테두리 카드, 선택 버튼 두 개
- AI 지수 게이지: 반원 게이지, 금색 채움, 가운데 큰 숫자
- 반짝임: 총자산 카드 오른쪽 위에 별 모양이 천천히 깜빡임(twinkle 애니메이션)
- 표: `<table>`로 만들고, 줄 사이에 line 색 구분선. 내 줄은 금색 반투명 바탕
- 아이콘: 인라인 SVG 선 아이콘. 이모지는 쓰지 않는다

## 5. 칭호 등급 디자인 (어려울수록 화려하게)
| 등급 | 모양 |
|---|---|
| 일반 | 회색 테두리 알약 `border:1px solid #56618A; background:#18244D; color:#C9D0E6` |
| 희귀 | 파란 테두리 알약 `border:1px solid #6FA8FF; background:#12305E; color:#D6E8FF`, 굵은 글자, 다이아 아이콘 |
| 영웅 | 보라 이중 테두리 `border:2px solid #B07CFF; background:#2A1748; color:#EBDDFF; box-shadow: inset 0 0 0 3px #2A1748, inset 0 0 0 4px #6B45A8, 0 0 16px rgba(176,124,255,.3)` |
| 전설 | 금색이 흐르는 바탕 `.gold` (linear-gradient 90deg #9C6B1E→#E8C26A→#FFF3C4→#E8C26A→#9C6B1E, background-size 200%, 3초 shine 애니메이션), 빛 번짐 `box-shadow: 0 0 22px rgba(232,194,106,.5)`, 왕관 아이콘 |
| 신화 | 무지개빛 테두리가 계속 돔 `.holo-ring` (FF7AD9→9B7BFF→5FD4FF→7CFFB2→FFE27A, 300%, 4초) + 빛이 커졌다 작아지는 pulse, 글자도 무지개 `.holo-text`, 별 아이콘 |

키프레임과 클래스는 docs/design/Profile.dc.html의 `<helmet><style>`에 그대로 있다. 프로필 사진 테두리도 대표 칭호 등급에 맞춘다. 움직임을 줄이고 싶은 사람(`prefers-reduced-motion`)에게는 애니메이션을 멈춘다.

## 6. PC와 폰 자동 전환
게임은 하나이고, 화면 너비를 보고 배치가 바뀐다.
- 768px 이상 (PC, 태블릿 가로): 위쪽 가로 메뉴. 내용 최대 너비 1376px, 좌우 여백 32px. 투자 화면은 종목 목록, 차트, 주문창이 나란히
- 767px 이하 (폰): 메뉴가 아래 탭바 6칸으로 내려간다 (메인, 투자, 지수, 스킬, 순위, 프로필). 탭바 높이 72px, 아이콘 위 글자 아래. 메인의 "다음 달로" 버튼은 탭바 바로 위에 붙어서 스크롤해도 늘 보인다. 투자 화면은 차트 아래 매수·매도 버튼이 크게 붙는다
- 모든 화면의 메뉴에 "순위표(순위)"가 들어간다. 일부 시안에는 아직 빠져 있으니 Ranking.dc.html 기준으로 통일한다
- 터치 목표는 최소 44px

## 7. 시안 파일 목록
| 파일 | 화면 |
|---|---|
| Main.dc.html | PC 메인: 상태바, 신문 1면, 총자산, AI 지수, 이벤트 카드, 황금손, 다음 달로, 총자산 그래프, 이번 달 성적, 보유 종목 표, 다가오는 일정, 진행 중인 칭호 |
| Trade.dc.html | PC 투자: 자산 탭, 섹터 필터, 검색, 종목 표, 하루 단위 캔들 차트와 상한가 도장, 주문창 |
| Index.dc.html | PC 지수: AI 지수 게이지와 12개월 흐름, 다음 FOMC 예상, 실제 지수 카드 |
| Profile.dc.html | PC 프로필: 대표 칭호, 기록, 칭호 도감(등급별, 못 얻은 것은 흐리게), 기부 칭호 |
| Ranking.dc.html | PC 순위표와 친구 프로필 (2단계) |
| Onboarding.dc.html | PC 처음 프로필 만들기: 닉네임, 색 12개와 직접 고르기, 무작위 판 또는 시드 번호 |
| MainPhone / TradePhone / IndexPhone / ProfilePhone / RankingPhone / FriendPhone / OnboardingPhone .dc.html | 같은 화면의 폰 배치 |

시안에 없는 화면(스킬트리, 연말 결산, 게임 끝 결산, 이벤트 팝업, 반대매매 경고 등)은 같은 색과 부품으로 만든다.
