#!/usr/bin/env python3
"""
오늘도 털렸어? — 고도화 개인정보 유출 뉴스 수집 & 미등록 사건 탐지기 v2
사용법: python scripts/fetch_news.py

수집 소스:
1. Google News RSS (확장 키워드 8종 × 최근 7일/30일/90일 분할 수집)
2. 보안뉴스 / 데일리시큐 RSS (보안 전문 매체)
3. 기존 src/data/incidents.json 과 자동 대조해 '미등록 의심 사건(unregistered)'만 별도 분류
"""
import json
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INCIDENTS_PATH = ROOT / "src" / "data" / "incidents.json"
OUT_PATH = Path(__file__).parent / "news_candidates.json"

GOOGLE_QUERIES = [
    ("개인정보 유출 공지 when:30d", 30),
    ("개인정보 유출 정황 when:30d", 30),
    ("개인정보 유출 가능성 when:30d", 30),
    ("랜섬웨어 개인정보 유출 when:90d", 30),
    ("개인신용정보 유출 when:90d", 25),
    ("해킹 개인정보 유출 신고 when:30d", 30),
    ("개인정보 유출 과징금 when:180d", 25),
    ("침해사고 개인정보 유출 when:30d", 30),
    ("제약 금융 유통 개인정보 유출 when:30d", 25),
]

DIRECT_FEEDS = [
    ("보안뉴스", "http://www.boannews.com/media/news_rss.xml?mkind=1"),
    ("데일리시큐", "https://www.dailysecu.com/rss/allArticle.xml"),
]

BREACH_KEYWORDS = ("유출", "해킹", "랜섬웨어", "침해사고", "개인정보", "신용정보")
EXCLUDE_KEYWORDS = ("모의훈련", "컨퍼런스", "세미나", "채용", "보안주", "주가", "신고가", "사설", "기자수첩", "칼럼")


def fetch_xml(url: str) -> ET.Element:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
        },
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return ET.fromstring(resp.read())


def fetch_google_rss(query: str, limit: int) -> list[dict]:
    encoded = urllib.parse.quote(query)
    url = f"https://news.google.com/rss/search?q={encoded}&hl=ko&gl=KR&ceid=KR:ko"
    root = fetch_xml(url)
    items = []
    for item in root.findall("./channel/item")[:limit]:
        raw_title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        src_el = item.find("source")
        source = src_el.text.strip() if src_el is not None and src_el.text else ""
        title = raw_title
        if source and title.endswith(f" - {source}"):
            title = title[: -(len(source) + 3)].strip()
        items.append(
            {
                "title": title,
                "link": link,
                "pubDate": pub_date,
                "source": source,
                "origin": f"google:{query}",
            }
        )
    return items


def fetch_direct_feed(name: str, url: str) -> list[dict]:
    root = fetch_xml(url)
    items = []
    for item in root.findall("./channel/item")[:80]:
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        if any(k in title for k in ("유출", "랜섬웨어", "해킹", "침해사고")):
            items.append(
                {
                    "title": title,
                    "link": link,
                    "pubDate": pub_date,
                    "source": name,
                    "origin": f"rss:{name}",
                }
            )
    return items


def build_known_tokens(incidents: list[dict]) -> list[str]:
    tokens = set()
    extra_aliases = [
        "롯데온", "페이코", "메이크샵", "풀무원", "스마일게이트", "스토브", "본그룹", "본죽",
        "CJ대한통운", "네슬레", "바이버", "아트박스", "한미약품", "LG CNS", "보이저엑스",
        "공주페이", "코웨이", "현대카드", "LF몰", "11번가", "메타엠", "코인원", "번개장터",
        "메가커피", "에어프레미아", "한국전력", "한전", "우체국", "빗썸", "대신증권", "신한은행",
        "락앤락", "BGF", "에스티유니타스", "영단기", "공단기", "티빙", "1365", "한국은행",
        "진학사", "캐치", "따릉이", "교원", "쿠팡", "KT", "롯데카드", "웰컴", "서울보증",
        "파파존스", "머스트잇", "예스24", "디올", "루이비통", "티파니", "아디다스", "알바몬",
        "SKT", "SK텔레콤", "GS리테일", "GS샵", "GS25",
        "텝스", "TEPS", "H1클럽", "상상인플러스", "사방넷", "다우기술", "포스코이앤씨", "더샵",
        "수자원공사", "웹젠", "뮤 모나크", "AI 정부 실험실", "우리은행", "SC제일은행",
        "겟스마트", "인천국제공항보안", "인천공항", "온통대전", "골프존클라우드", "아만다",
        "점포라인", "DHL코리아",
    ]
    for a in extra_aliases:
        tokens.add(a.lower())
    for inc in incidents:
        for field in (inc.get("company", ""), inc.get("service", "")):
            cleaned = re.sub(r"\([^)]*\)", "", field)
            for part in re.split(r"[·,/ ]+", cleaned):
                part = part.strip()
                if len(part) >= 2:
                    tokens.add(part.lower())
    return sorted(tokens, key=len, reverse=True)


def main() -> None:
    incidents = json.loads(INCIDENTS_PATH.read_text(encoding="utf-8"))
    known_tokens = build_known_tokens(incidents)

    seen_titles = set()
    all_items: list[dict] = []

    for q, limit in GOOGLE_QUERIES:
        try:
            rows = fetch_google_rss(q, limit)
            for r in rows:
                norm = re.sub(r"\s+", " ", r["title"])
                if norm in seen_titles:
                    continue
                if any(ex in norm for ex in EXCLUDE_KEYWORDS):
                    continue
                seen_titles.add(norm)
                all_items.append(r)
            time.sleep(0.35)
        except Exception as exc:
            print(f"[WARN] Google '{q}' 실패: {exc}")

    for name, url in DIRECT_FEEDS:
        try:
            rows = fetch_direct_feed(name, url)
            for r in rows:
                norm = re.sub(r"\s+", " ", r["title"])
                if norm in seen_titles:
                    continue
                if any(ex in norm for ex in EXCLUDE_KEYWORDS):
                    continue
                seen_titles.add(norm)
                all_items.append(r)
        except Exception as exc:
            print(f"[WARN] RSS '{name}' 실패: {exc}")

    unregistered = []
    registered = []
    for item in all_items:
        low_title = item["title"].lower()
        matched_token = next((tk for tk in known_tokens if tk in low_title), None)
        item["matchedKnown"] = matched_token
        if matched_token:
            registered.append(item)
        else:
            unregistered.append(item)

    payload = {
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "totalCount": len(all_items),
        "registeredCount": len(registered),
        "unregisteredCount": len(unregistered),
        "unregistered": unregistered,
        "registered": registered,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] 총 {len(all_items)}건 수집 (기존 매칭 {len(registered)}건 / 미등록 후보 {len(unregistered)}건)")
    print("\n=== 미등록 후보 상위 40건 ===")
    for idx, u in enumerate(unregistered[:40], 1):
        print(f"{idx:2d}. [{u['source']}] {u['title']}")


if __name__ == "__main__":
    main()
