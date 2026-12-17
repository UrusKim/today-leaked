#!/usr/bin/env python3
"""
오늘도 털렸어? — 신규 개인정보 유출 뉴스 RSS 후보 수집기
사용법: python scripts/fetch_news.py
Google News RSS에서 최근 국내 개인정보 유출 기사를 수집해 scripts/news_candidates.json에 저장합니다.
"""
import json
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

QUERIES = [
    "개인정보 유출 공지",
    "개인정보 유출 조회",
    "해킹 개인정보 유출 신고",
]


def fetch_rss(query: str, limit: int = 15) -> list[dict]:
    encoded = urllib.parse.quote(query)
    url = f"https://news.google.com/rss/search?q={encoded}&hl=ko&gl=KR&ceid=KR:ko"
    req = urllib.request.Request(url, headers={"User-Agent": "today-leaked-bot/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        xml_bytes = resp.read()

    root = ET.fromstring(xml_bytes)
    items = []
    for item in root.findall("./channel/item")[:limit]:
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        source_el = item.find("source")
        source = source_el.text.strip() if source_el is not None and source_el.text else ""
        items.append(
            {
                "title": title,
                "link": link,
                "pubDate": pub_date,
                "source": source,
                "query": query,
            }
        )
    return items


def main() -> None:
    seen = set()
    candidates = []
    for q in QUERIES:
        try:
            for row in fetch_rss(q):
                if row["title"] not in seen:
                    seen.add(row["title"])
                    candidates.append(row)
        except Exception as exc:
            print(f"[WARN] '{q}' 수집 실패: {exc}")

    out_path = Path(__file__).parent / "news_candidates.json"
    payload = {
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "count": len(candidates),
        "items": candidates,
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] 뉴스 후보 {len(candidates)}건 저장 -> {out_path}")


if __name__ == "__main__":
    main()
