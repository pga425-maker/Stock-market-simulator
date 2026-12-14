# 실제 데이터 출처 (2025~2026년 구간)

게임은 실행될 때 바깥 API를 부르지 않고 이 폴더의 JSON만 읽는다.

## 받은 날
- 시세·지표: 2026-12-14 04:23 UTC (한국 시간 13:23) 에 `scripts/fetch_real_data.py`로 받음
- 받은 범위: 2024-07-01 ~ 받은 날까지 (2025년 1월 이전 6개월은 차트 앞부분용)
- 2026년 12월은 받은 날까지만 들어 있다 (국내·코인 12월 14일, 미국 12월 11일). 강민이 고른 대로(B) 다시 받지 않고, 실제 데이터가 끝난 다음 거래일부터 게임의 가상 시세가 이어진다
- 12월 14일 국내 값은 장중에 받은 값이라 실제 그날 종가와 조금 다를 수 있다

## 파일과 출처
| 파일 | 내용 | 출처 |
|---|---|---|
| `catalog.json` | 게임 종목 목록 (국내 40, 해외 40, 코인 10, ETF 9, 금 1) | 직접 고름 |
| `real/prices.json` 국내 주식·ETF | 일별 시가·고가·저가·종가·거래량 (수정주가) | 네이버 금융 차트 (fchart.stock.naver.com) |
| `real/prices.json` 해외 주식 | 일별 OHLCV, 달러 | 네이버 증권 해외 차트 (api.stock.naver.com) |
| `real/prices.json` 코인 | 일별 OHLCV, 원화 (한국 시간 9시 기준 하루) | 업비트 공개 API (api.upbit.com) |
| `real/prices.json` 금 | 국내 금 1g 원화 시세 (종가만) | 네이버 증권 시장지표 M04020000 |
| `real/indices.json` | 코스피, 코스닥, S&P500, 나스닥 일별 | 네이버 금융 |
| `real/macro.json` USDKRW | 원·달러 환율 (뉴욕 정오 기준) | FRED DEXKOUS |
| `real/macro.json` WTI | WTI 유가 | FRED DCOILWTICO |
| `real/macro.json` FED_UPPER/LOWER | 미국 기준금리 목표 범위 | FRED DFEDTARU, DFEDTARL |
| `real/macro.json` VIX | 변동성 지수 (공포·탐욕 지수 계산용) | FRED VIXCLS |
| `real/macro.json` US_CPI | 미국 소비자물가지수 | FRED CPIAUCSL |
| `real/macro.json` US10Y | 미국 10년 국채 금리 | FRED DGS10 |
| `real/macro.json` BOK_RATE | 한국은행 기준금리 (월) | 한국은행 ECOS 722Y001 |
| `real/macro.json` KR_TB3Y, KR_CB3Y | 국고채 3년, 회사채 3년 AA- | 한국은행 ECOS 817Y002 |
| `real/macro.json` KR_DEPOSIT | 예금은행 저축성수신 금리 (신규, 월) | 한국은행 ECOS 121Y002 |
| `real/macro.json` KR_CPI | 한국 소비자물가지수 (월) | 한국은행 ECOS 901Y009 |
| `real/events.json` rates | FOMC·한국은행 금리 결정 | 회의 날짜: federalreserve.gov FOMC 일정, 한국은행 통화정책방향 결정회의 일정 / 결과: 위 FRED·ECOS 금리에서 계산 |
| `real/events.json` news | 달별 신문 1면 | 여러 언론 보도를 확인한 뒤 직접 짧게 요약. 숫자는 위 시세와 맞춰 봄 |

## 확인한 것
- 모든 종목이 2025년 1월 첫 거래일부터 들어 있다 (빠진 종목 없음)
- 고가 ≥ 시가·종가 ≥ 저가 > 0 (반올림 때문에 1원 어긋난 3곳은 맞춤)
- 하루에 30% 넘게 움직인 날은 실제 뉴스로 확인함
  - 2026-07-31 코스피 +17.91% (사상 최대 상승). 그래서 레버리지 ETF +46.8%, 인버스2X −42.7%
  - 2025-03-02 에이다 +75% (미국 코인 비축 발표에 포함)
- 금리 결정은 언론 보도("6회 연속 동결" 등)와 맞음

## 확인 못 했거나 주의할 것
- 국내 금(M04020000)이 KRX 금시장 종가와 똑같은지는 확인하지 못했다. 네이버가 보여 주는 국내 금 1g 시세다
- 해외 GM은 네이버에서 데이터를 찾지 못해 목록에서 뺐다
- 업비트 코인 하루는 한국 시간 오전 9시에 바뀐다 (2025년 10월 11일 새벽 코인 급락은 10월 11일 캔들에 들어감)
- FOMC 회의 전 "시장 예상 확률"(CME FedWatch)은 공개 무료 기록을 구하지 못했다. 게임에서는 게임이 계산한 확률을 "게임 추정"이라고 표시해서 보여 준다 (강민이 고름)
