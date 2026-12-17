#!/usr/bin/env python3
"""
오늘도 털렸어? — 공식 조회/공지 URL 응답 상태 점검 스크립트
사용법: python scripts/check_links.py
"""
import json
import ssl
import urllib.request
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parents[1] / "src" / "data" / "incidents.json"


def check_url(url: str) -> tuple[int | None, str]:
    ctx = ssl.create_default_context()
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=10, context=ctx) as resp:
            return resp.status, "OK"
    except urllib.error.HTTPError as err:
        return err.code, f"HTTP {err.code}"
    except Exception as exc:
        return None, str(exc)[:60]


def main() -> None:
    incidents = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    ok_cnt = 0
    warn_cnt = 0
    for item in incidents:
        code, msg = check_url(item["officialCheckUrl"])
        status_mark = "OK  " if code and code < 400 else "WARN"
        if status_mark == "OK  ":
            ok_cnt += 1
        else:
            warn_cnt += 1
        print(f"[{status_mark}] {item['announcedDate']} | {item['service']:<28} | {code or 'ERR'} | {item['officialCheckUrl']} ({msg})")
    print(f"\n총 {len(incidents)}건 점검 완료 — 정상 {ok_cnt}건 / 확인필요 {warn_cnt}건")


if __name__ == "__main__":
    main()
