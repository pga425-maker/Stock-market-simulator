#!/usr/bin/env python3
"""2025~2026년 실제 시세를 한 번 받아서 data/real/ 에 JSON으로 저장한다.

게임은 실행될 때 이 파일만 읽고, 바깥 API는 부르지 않는다.
쓰는 곳 (모두 공개, 키 없음):
  - 네이버 금융 차트: 국내 주식, 국내 ETF, 코스피·코스닥 지수, 해외 주식, 미국 지수, 국내 금 시세
  - 업비트 공개 API: 코인 원화 시세
  - FRED (미국 세인트루이스 연준): 원·달러 환율, WTI 유가, 미국 기준금리, VIX, 미국 물가, 미국 10년 국채
  - 한국은행 ECOS (공개 sample 키): 한국 기준금리, 국고채 3년, 회사채 3년, 예금 금리, 한국 물가

실행: python3 scripts/fetch_real_data.py   (표준 라이브러리만 씀)
"""
import csv
import io
import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "real"
START = "20240701"  # 게임 시작 전 몇 달은 차트 앞부분용
TODAY = date.today().strftime("%Y%m%d")
FETCHED_AT = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

missing: list[str] = []


def get(url: str, retries: int = 3) -> bytes:
    last = None
    for i in range(retries):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                body = r.read()
            time.sleep(0.25)
            return body
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(1.5 * (i + 1))
    raise RuntimeError(f"{url}: {last}")


def r4(x: float) -> float:
    return float(f"{x:.6g}")


# ---------- 국내 (네이버 fchart) ----------
def naver_kr(code: str) -> list[list]:
    raw = get(f"https://fchart.stock.naver.com/sise.nhn?symbol={code}&timeframe=day&count=800&requestType=0")
    text = raw.decode("euc-kr", errors="replace")
    rows = []
    for part in text.split('data="')[1:]:
        d, o, h, l, c, v = part.split('"')[0].split("|")
        if d < START or d > TODAY:
            continue
        o, h, l, c = float(o), float(h), float(l), float(c)
        if o == 0:  # 거래 정지일 등은 시가가 0으로 옴 → 종가로 채움
            o = h = l = c
        rows.append([d, r4(o), r4(h), r4(l), r4(c), int(float(v))])
    return rows


def naver_kr_exchange(code: str) -> str | None:
    try:
        j = json.loads(get(f"https://m.stock.naver.com/api/stock/{code}/basic"))
        return j.get("stockExchangeType", {}).get("code")
    except Exception:  # noqa: BLE001
        return None


# ---------- 해외 (네이버 해외 차트) ----------
def naver_foreign(kind: str, code: str) -> list[list]:
    rows = []
    url = (f"https://api.stock.naver.com/chart/foreign/{kind}/{code}/day"
           f"?startDateTime={START}0000&endDateTime={TODAY}2359")
    for p in json.loads(get(url)):
        d = p["localDate"]
        o, h, l, c = p["openPrice"], p["highPrice"], p["lowPrice"], p["closePrice"]
        if not o:
            o = h = l = c
        rows.append([d, r4(o), r4(h), r4(l), r4(c), int(p.get("accumulatedTradingVolume") or 0)])
    return rows


# ---------- 코인 (업비트) ----------
def upbit(market: str) -> list[list]:
    rows: dict[str, list] = {}
    to = ""
    while True:
        url = f"https://api.upbit.com/v1/candles/days?market={market}&count=200" + (f"&to={urllib.parse.quote(to)}" if to else "")
        batch = json.loads(get(url))
        if not batch:
            break
        for b in batch:
            d = b["candle_date_time_kst"][:10].replace("-", "")
            if START <= d <= TODAY:
                rows[d] = [d, r4(b["opening_price"]), r4(b["high_price"]), r4(b["low_price"]),
                           r4(b["trade_price"]), int(b["candle_acc_trade_volume"])]
        oldest = batch[-1]["candle_date_time_utc"]
        if oldest[:10].replace("-", "") < START:
            break
        to = oldest.replace("T", " ")
        time.sleep(0.2)
    return [rows[k] for k in sorted(rows)]


# ---------- 국내 금 (네이버 시장지표) ----------
def naver_gold(code: str) -> list[list]:
    rows: dict[str, list] = {}
    page = 1
    while page < 80:
        url = f"https://m.stock.naver.com/front-api/marketIndex/prices?category=metals&reutersCode={code}&page={page}&pageSize=60"
        j = json.loads(get(url))
        items = j.get("result") if isinstance(j, dict) else j
        if not items:
            break
        for it in items:
            d = it["localTradedAt"][:10].replace("-", "")
            c = float(str(it["closePrice"]).replace(",", ""))
            if START <= d <= TODAY:
                rows[d] = [d, c, c, c, c, 0]
        if min(it["localTradedAt"][:10].replace("-", "") for it in items) < START:
            break
        page += 1
    return [rows[k] for k in sorted(rows)]


# ---------- FRED ----------
def fred(series: str) -> list[list]:
    s = f"{START[:4]}-{START[4:6]}-{START[6:]}"
    raw = get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}&cosd={s}").decode()
    out = []
    for row in csv.DictReader(io.StringIO(raw)):
        keys = list(row.keys())
        d, v = row[keys[0]], row[keys[1]]
        if v in ("", "."):
            continue
        out.append([d.replace("-", ""), float(v)])
    return out


# ---------- 한국은행 ECOS (sample 키는 한 번에 10줄까지) ----------
def ecos(stat: str, cycle: str, item: str) -> list[list]:
    out = []
    y, m = int(START[:4]), int(START[4:6])
    end = (int(TODAY[:4]), int(TODAY[4:6]))
    if cycle == "M":
        while (y, m) <= end:
            ey, em = y, m + 9
            while em > 12:
                ey, em = ey + 1, em - 12
            a, b = f"{y}{m:02d}", f"{ey}{em:02d}"
            j = json.loads(get(f"https://ecos.bok.or.kr/api/StatisticSearch/sample/json/kr/1/10/{stat}/M/{a}/{b}/{item}"))
            for r in j.get("StatisticSearch", {}).get("row", []):
                out.append([r["TIME"], float(r["DATA_VALUE"])])
            y, m = ey, em + 1
            if m > 12:
                y, m = y + 1, 1
    else:  # 일별: 10일씩
        d = datetime.strptime(START, "%Y%m%d").date()
        last = datetime.strptime(TODAY, "%Y%m%d").date()
        while d <= last:
            e = d + timedelta(days=13)  # 주말 빼면 10줄 이하
            j = json.loads(get(f"https://ecos.bok.or.kr/api/StatisticSearch/sample/json/kr/1/10/{stat}/D/{d:%Y%m%d}/{e:%Y%m%d}/{item}"))
            for r in j.get("StatisticSearch", {}).get("row", []):
                out.append([r["TIME"], float(r["DATA_VALUE"])])
            d = e + timedelta(days=1)
    seen = {}
    for k, v in out:
        seen[k] = v
    return [[k, seen[k]] for k in sorted(seen)]


def pack(rows: list[list]) -> dict:
    """[[날짜,o,h,l,c,v],...] → 칸별 배열 (파일 크기 줄이기)"""
    for r in rows:  # 수정주가 반올림 때문에 고가·저가가 시가·종가를 1원쯤 벗어나는 경우를 맞춘다
        r[2] = max(r[2], r[1], r[4])
        r[3] = min(r[3], r[1], r[4])
    return {
        "d": [r[0] for r in rows], "o": [r[1] for r in rows], "h": [r[2] for r in rows],
        "l": [r[3] for r in rows], "c": [r[4] for r in rows], "v": [r[5] for r in rows],
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    catalog = json.loads((ROOT / "data" / "catalog.json").read_text())
    prices: dict[str, dict] = {}
    info: dict[str, dict] = {}
    for a in catalog["assets"]:
        src = a["source"]
        if a.get("virtual"):
            continue
        try:
            if "naver_kr" in src:
                rows = naver_kr(src["naver_kr"])
                if a["kind"] == "kr_stock":
                    info[a["id"]] = {"exchange": naver_kr_exchange(src["naver_kr"])}
            elif "naver_us" in src:
                rows = naver_foreign("item", src["naver_us"])
            elif "upbit" in src:
                rows = upbit(src["upbit"])
            elif "naver_gold" in src:
                rows = naver_gold(src["naver_gold"])
            else:
                raise RuntimeError("소스 없음")
            if not rows or rows[0][0] > "20250110":
                raise RuntimeError(f"2025년 1월 초 데이터가 없음 (첫 날짜 {rows[0][0] if rows else '없음'})")
            prices[a["id"]] = pack(rows)
            print(f"ok  {a['id']:<12} {a['name']:<20} {len(rows):>4}일 {rows[0][0]}~{rows[-1][0]}", flush=True)
        except Exception as e:  # noqa: BLE001
            missing.append(f"{a['id']} {a['name']}: {e}")
            print(f"ERR {a['id']} {a['name']}: {e}", flush=True)

    indices: dict[str, dict] = {}
    for key, fn in [("KOSPI", lambda: naver_kr("KOSPI")), ("KOSDAQ", lambda: naver_kr("KOSDAQ")),
                    ("SP500", lambda: naver_foreign("index", ".INX")), ("NASDAQ", lambda: naver_foreign("index", ".IXIC"))]:
        try:
            rows = fn()
            indices[key] = pack(rows)
            print(f"ok  지수 {key} {len(rows)}일 {rows[0][0]}~{rows[-1][0]}", flush=True)
        except Exception as e:  # noqa: BLE001
            missing.append(f"지수 {key}: {e}")
            print(f"ERR 지수 {key}: {e}", flush=True)

    macro: dict[str, dict] = {}
    macro_src = {
        "USDKRW": ("FRED", "DEXKOUS", "원·달러 환율 (뉴욕 정오 기준, 원/달러)"),
        "WTI": ("FRED", "DCOILWTICO", "WTI 유가 (달러/배럴)"),
        "FED_UPPER": ("FRED", "DFEDTARU", "미국 기준금리 상단 (%)"),
        "FED_LOWER": ("FRED", "DFEDTARL", "미국 기준금리 하단 (%)"),
        "VIX": ("FRED", "VIXCLS", "VIX 변동성 지수"),
        "US_CPI": ("FRED", "CPIAUCSL", "미국 소비자물가지수 (월, 계절조정)"),
        "US10Y": ("FRED", "DGS10", "미국 10년 국채 금리 (%)"),
        "BOK_RATE": ("ECOS", ("722Y001", "M", "0101000"), "한국은행 기준금리 (%, 월)"),
        "KR_TB3Y": ("ECOS", ("817Y002", "D", "010200000"), "국고채 3년 금리 (%)"),
        "KR_CB3Y": ("ECOS", ("817Y002", "D", "010300000"), "회사채 3년 AA- 금리 (%)"),
        "KR_DEPOSIT": ("ECOS", ("121Y002", "M", "BEABAA2"), "예금은행 저축성수신 금리 신규취급액 (%, 월)"),
        "KR_CPI": ("ECOS", ("901Y009", "M", "0"), "한국 소비자물가지수 (월, 2020=100)"),
    }
    for key, (kind, sid, desc) in macro_src.items():
        try:
            rows = fred(sid) if kind == "FRED" else ecos(*sid)
            if not rows:
                raise RuntimeError("빈 결과")
            macro[key] = {"desc": desc, "src": f"{kind} {sid if isinstance(sid, str) else '/'.join(sid)}",
                          "d": [r[0] for r in rows], "v": [r[1] for r in rows]}
            print(f"ok  {key} {len(rows)}개 {rows[0][0]}~{rows[-1][0]}", flush=True)
        except Exception as e:  # noqa: BLE001
            missing.append(f"{key} ({desc}): {e}")
            print(f"ERR {key}: {e}", flush=True)

    meta = {"fetchedAt": FETCHED_AT, "start": START, "end": TODAY, "missing": missing}
    (OUT / "prices.json").write_text(json.dumps({"meta": meta, "info": info, "prices": prices}, ensure_ascii=False, separators=(",", ":")))
    (OUT / "indices.json").write_text(json.dumps({"meta": meta, "indices": indices}, ensure_ascii=False, separators=(",", ":")))
    (OUT / "macro.json").write_text(json.dumps({"meta": meta, "macro": macro}, ensure_ascii=False, separators=(",", ":")))
    print("\n빠진 것:", *missing, sep="\n  ") if missing else print("\n빠진 것 없음")


if __name__ == "__main__":
    sys.exit(main())
