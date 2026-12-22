#!/usr/bin/env python3
"""
오늘도 털렸어? — 고도화 개인정보 유출 뉴스·공식 공지 수집 & 미등록 사건 탐지기 v4
사용법: python scripts/fetch_news.py

수집 소스:
1. 보안 전문 매체 직접 RSS (보안뉴스 · 데일리시큐)
2. 개인정보보호위원회(pipc.go.kr) 보도자료 직접 수집 (제재·처분·유출 발표)
3. 기업 법정 공지 상용구 웹문서 탐색 (네이버 웹문서 최신순 — 기사 보도 전 공식 공지 포착)
4. Google News RSS (최근 48시간·7일 속보 쿼리 + 30~180일 확장 키워드)
5. 기존 src/data/incidents.json 과 정밀 대조(불용어 제거 + 영문 단어 경계 매칭)
"""
from __future__ import annotations

import email.utils
import html as html_lib
import json
import re
import ssl
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INCIDENTS_PATH = ROOT / "src" / "data" / "incidents.json"
OUT_PATH = Path(__file__).parent / "news_candidates.json"

KST = timezone(timedelta(hours=9))

GOOGLE_QUERIES = [
    ("개인정보 유출 when:2d", 30),
    ("정보유출 해킹 OR 침해사고 when:7d", 30),
    ("고객정보 OR 가맹점정보 유출 when:7d", 30),
    ("개인정보 유출 사과문 OR 공지 when:7d", 30),
    ("해킹 개인정보 유출 when:7d", 30),
    ("개인정보 유출 공지 when:30d", 30),
    ("개인정보 유출 정황 OR 가능성 when:30d", 30),
    ("침해사고 OR 해킹 개인정보 유출 신고 when:30d", 30),
    ("랜섬웨어 OR 개인신용정보 유출 when:90d", 30),
    ("개인정보 유출 과징금 when:180d", 25),
]

DIRECT_FEEDS = [
    ("보안뉴스", "https://www.boannews.com/rss/allArticle.xml"),
    ("데일리시큐", "https://www.dailysecu.com/rss/allArticle.xml"),
    ("내외경제TV", "https://www.nbntv.co.kr/rss/allArticle.xml"),
]

PIPC_PRESS_URL = "https://www.pipc.go.kr/np/cop/bbs/selectBoardList.do?bbsId=BS074&mCode=C020010000"
PIPC_KEYWORDS = ("유출", "해킹", "과징금", "과태료", "침해", "시정명령", "처분", "제재")

WEB_NOTICE_QUERIES = [
    '"개인정보 유출 사실 안내"',
    '"개인정보 유출 사고에 대해 진심으로 사과드립니다"',
    '"개인정보 유출 여부 조회"',
    '"개인정보 유출 가능성 안내"',
]

WEB_NOISE_DOMAINS = (
    "search.naver.com", "help.naver.com", "nid.naver.com", "www.naver.com", "m.naver.com",
    "tv.naver.com", "policy.naver.com", "s.pstatic.net", "ssl.pstatic.net", "adcr.naver.com",
    "ader.naver.com", "cr.shopping.naver.com", "namu.wiki", "ko.wikipedia.org", "leakedtoday.com",
    "today-leaked.web.app", "youtube.com", "youtu.be", "gall.dcinside.com", "m.dcinside.com",
    "fmkorea.com", "www.fmkorea.com", "m.fmkorea.com",
)

BREACH_KEYWORDS = ("유출", "해킹", "랜섬웨어", "침해사고", "개인정보", "신용정보")
EXCLUDE_KEYWORDS = ("모의훈련", "컨퍼런스", "세미나", "채용", "보안주", "주가", "신고가", "사설", "기자수첩", "칼럼", "부업사기", "팀미션사기")

# 기업·서비스명 분할 시 다른 사건을 오탐(false positive)시키는 일반어/약어 제외 목록
STOPWORD_TOKENS = {
    "ai", "global", "lms", "srm", "e강의실", "인포21",
    "정부", "서울대", "대전", "한국", "서울", "대학", "학교",
    "계열사", "자회사", "고객센터", "골프장", "명품", "연쇄",
    "온라인", "온라인몰", "자사몰", "포털", "홈페이지", "전산망",
    "이동통신", "전자조달", "주문", "챗봇", "실험실", "학술논문",
    "복지사이트", "상시평가시스템", "상장공시시스템", "전자신청시스템",
    "광고심의시스템", "자원봉사포털", "고객", "회원", "정보", "보안",
    "서비스", "플랫폼", "시스템", "클라우드", "그룹", "은행", "카드",
    "모나크", "오네", "캐치", "미소", "더샵",
}
NUMERIC_UNIT_RE = re.compile(r"^\d+[개곳사건명원년월일차회종]$")
ASCII_TOKEN_RE = re.compile(r"^[a-z0-9._-]+$")


def fetch_xml(url: str) -> ET.Element:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
        },
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return ET.fromstring(resp.read())


def parse_pub_date(raw: str) -> datetime | None:
    s = (raw or "").strip()
    if not s:
        return None
    # 1. RFC 2822 (Google News RSS 등)
    try:
        dt_obj = email.utils.parsedate_to_datetime(s)
        if dt_obj is not None:
            if dt_obj.tzinfo is None:
                dt_obj = dt_obj.replace(tzinfo=KST)
            return dt_obj.astimezone(KST)
    except Exception:
        pass
    # 2. YYYY-MM-DD HH:MM:SS / YYYY.MM.DD HH:MM (데일리시큐·보안뉴스 RSS 등, KST 기준)
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y.%m.%d %H:%M:%S", "%Y.%m.%d %H:%M", "%Y-%m-%d"):
        try:
            return datetime.strptime(s, fmt).replace(tzinfo=KST)
        except ValueError:
            continue
    return None


def make_item(title: str, link: str, pub_date: str, source: str, origin: str) -> dict:
    parsed = parse_pub_date(pub_date)
    return {
        "title": title,
        "link": link,
        "pubDate": pub_date,
        "publishedAt": parsed.isoformat() if parsed else "",
        "_ts": parsed.timestamp() if parsed else 0.0,
        "source": source,
        "origin": origin,
    }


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
        items.append(make_item(title, link, pub_date, source, f"google:{query}"))
    return items


def fetch_direct_feed(name: str, url: str, limit: int = 120) -> list[dict]:
    root = fetch_xml(url)
    items = []
    for item in root.findall("./channel/item")[:limit]:
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        if any(k in title for k in ("유출", "랜섬웨어", "해킹", "침해사고", "공격 당해", "정보 노출", "회원 정보")):
            items.append(make_item(title, link, pub_date, name, f"rss:{name}"))
    return items


def fetch_text(url: str) -> str:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
            "Accept-Language": "ko-KR,ko;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=20, context=ctx) as resp:
        return resp.read().decode("utf-8", errors="replace")


def fetch_pipc_press(pages: int = 2) -> list[dict]:
    """개인정보보호위원회 보도자료(BS074)에서 유출·과징금·처분 관련 발표 수집."""
    items: list[dict] = []
    seen_ids: set[str] = set()
    for page in range(1, pages + 1):
        url = f"{PIPC_PRESS_URL}&pageIndex={page}"
        html_text = fetch_text(url)
        for m in re.finditer(r"<tr[^>]*>(.*?)</tr>", html_text, re.S):
            tr = m.group(1)
            nm = re.search(r"nttId=(\d+)[^>]*>(.*?)</a>", tr, re.S)
            if not nm:
                continue
            ntt_id = nm.group(1)
            if ntt_id in seen_ids:
                continue
            seen_ids.add(ntt_id)
            title = re.sub(r"<[^>]+>|\s+", " ", html_lib.unescape(nm.group(2))).strip()
            title = re.sub(r"\s+N$", "", title).strip()
            if not title or not any(k in title for k in PIPC_KEYWORDS):
                continue
            dm = re.search(r"(20\d{2}-\d{2}-\d{2})", tr)
            pub_date = dm.group(1) if dm else ""
            link = (
                f"https://www.pipc.go.kr/np/cop/bbs/selectBoardArticle.do"
                f"?nttId={ntt_id}&bbsId=BS074&mCode=C020010000"
            )
            items.append(make_item(title, link, pub_date, "개인정보보호위원회", "pipc:press"))
        time.sleep(0.3)
    return items


def fetch_naver_web_notices(limit_per_query: int = 12) -> list[dict]:
    """네이버 웹문서 최신순(1주)에서 기업 공식 유출 공지·조회 페이지 상용구 탐색."""
    items: list[dict] = []
    seen_urls: set[str] = set()
    now_str = datetime.now(KST).strftime("%Y-%m-%d")

    for phrase in WEB_NOTICE_QUERIES:
        url = (
            "https://search.naver.com/search.naver?where=web&query="
            + urllib.parse.quote(phrase)
            + "&nso=so:dd,p:1w"
        )
        try:
            html_text = fetch_text(url)
        except Exception as exc:
            print(f"[WARN] Naver Web '{phrase}' 실패: {exc}")
            continue

        count = 0
        for m in re.finditer(r'<a[^>]+href="(https?://[^"]+)"[^>]*>(.*?)</a>', html_text, re.S):
            href = html_lib.unescape(m.group(1)).strip()
            host = urllib.parse.urlparse(href).netloc.lower()
            if not host or any(nd in host for nd in WEB_NOISE_DOMAINS):
                continue
            if href in seen_urls:
                continue
            raw_inner = m.group(2)
            if "<img" in raw_inner.lower():
                continue
            title = re.sub(r"<[^>]+>|\s+", " ", html_lib.unescape(raw_inner)).strip()
            title = re.sub(r"\s*새 창 열림$", "", title).strip()
            if len(title) < 10 or len(title) > 160:
                continue
            # 개인정보/유출 관련 공지·조회 문구가 실제 포함된 링크만 통과
            if "유출" not in title and "침해" not in title:
                continue
            # 블로그/카페 일반 잡글 노이즈 필터: 공지·사과·조회 키워드 없으면 제외
            if ("blog.naver.com" in host or "cafe.naver.com" in host or "tistory.com" in host) and not any(
                k in title for k in ("공지", "사과", "유출 사실", "유출 안내", "유출 여부")
            ):
                continue
            seen_urls.add(href)
            items.append(make_item(title, href, now_str, f"웹공지({host})", f"web_notice:{phrase}"))
            count += 1
            if count >= limit_per_query:
                break
        time.sleep(0.5)
    return items


def build_known_tokens(incidents: list[dict]) -> list[tuple[str, re.Pattern[str] | None]]:
    tokens: set[str] = set()
    extra_aliases = [
        "롯데온", "롯데on", "페이코", "메이크샵", "풀무원", "스마일게이트", "스토브", "본그룹", "본죽",
        "CJ대한통운", "네슬레", "바이버", "아트박스", "한미약품", "한미그룹", "LG CNS", "보이저엑스",
        "공주페이", "코웨이", "현대카드", "LF몰", "11번가", "메타엠", "코인원", "번개장터",
        "메가커피", "에어프레미아", "한국전력", "한전", "우체국", "빗썸", "대신증권", "신한은행",
        "락앤락", "BGF", "에스티유니타스", "영단기", "공단기", "티빙", "1365", "한국은행",
        "진학사", "따릉이", "교원", "쿠팡", "KT", "롯데카드", "웰컴금융", "서울보증",
        "파파존스", "머스트잇", "예스24", "디올", "루이비통", "티파니", "아디다스", "알바몬",
        "SKT", "SK텔레콤", "GS리테일", "GS샵", "GS25",
        "텝스", "TEPS", "H1클럽", "H1 클럽", "상상인플러스", "사방넷", "다우기술", "포스코이앤씨",
        "수자원공사", "웹젠", "뮤 모나크", "AI 정부 실험실", "우리은행", "SC제일은행",
        "겟스마트", "인천국제공항보안", "인천공항", "온통대전", "골프존클라우드", "골프존카운티",
        "아만다", "점포라인", "DHL코리아", "예탁결제원", "산업은행", "수협은행", "대웅제약",
        "KED Global", "KED 글로벌", "농협몰", "NH싱씽몰", "한컴위드", "교보문고",
        "저축은행중앙회", "경희대", "동성제약", "페이소프트", "에듀클릭",
        "장로회신학대", "자이닉스", "한칸", "유원대", "모비릭스",
        "한수원", "산업인력공단", "나이스정보통신", "한미사이언스",
        "기아샵", "티딜", "인크로스", "법무부", "행복ICT", "세종로컬푸드",
        "엠로클라우드", "SOOP", "순천제일대", "극동대", "아이스크림미디어",
        "팸텍", "NHN KCP", "웰컴페이먼츠", "KIS정보통신", "보람상조",
        "삼양그룹", "OK저축은행", "KB국민은행", "국민은행", "하나은행", "예가람저축은행",
        "스마트카라", "크릭앤리버", "투어비스", "에어스메디컬", "현대차증권", "호스팅케이알", "한경닷컴", "마통",
        "업스테이지", "다나와", "CJ올리브영", "올리브영",
        "NH투자증권", "NH증권", "나무증권", "미래에셋증권", "한양증권", "GS건설", "자이", "태광네트웍정보",
        "에스큐아이소프트", "엘리가오더", "더존비즈온", "퀀티파이드이에스지", "QESG",
        "국민건강보험공단", "건보공단", "KT스카이라이프", "스카이라이프", "LG에너지솔루션", "LG전자", "LG화학",
        "마캉스", "뷰리드", "리드앤톡", "이민정책연구원", "H&M", "에이치앤엠", "하이타이", "앱튜브",
        "사랑의열매", "사회복지공동모금회", "식품의약품안전처", "식약처", "식의약 데이터포털", "의약품안전나라", "법원행정처", "사법정보공개포털",
        "부산디자인진흥원", "아시아디자인플랫폼", "부산시설공단", "스펙트라",
        "국기원", "진에어", "BNK부산은행", "부산은행",
        "한국생산성본부", "ONKPC", "에듀테크센터", "다크에덴", "소프톤엔터테인먼트", "소프톤",
    ]
    for a in extra_aliases:
        tokens.add(a.lower())
    for inc in incidents:
        for field in (inc.get("company", ""), inc.get("service", "")):
            cleaned = re.sub(r"\([^)]*\)", "", field)
            for part in re.split(r"[·,/ ]+", cleaned):
                part = part.strip().lower()
                if len(part) < 2:
                    continue
                if part in STOPWORD_TOKENS or NUMERIC_UNIT_RE.match(part):
                    continue
                tokens.add(part)

    compiled: list[tuple[str, re.Pattern[str] | None]] = []
    for tk in sorted(tokens, key=len, reverse=True):
        if ASCII_TOKEN_RE.match(tk):
            compiled.append((tk, re.compile(rf"(?<![a-z0-9]){re.escape(tk)}(?![a-z0-9])")))
        else:
            compiled.append((tk, None))
    return compiled


def match_known_token(title: str, compiled_tokens: list[tuple[str, re.Pattern[str] | None]]) -> str | None:
    low_title = title.lower()
    for tk, pat in compiled_tokens:
        if pat is not None:
            if pat.search(low_title):
                return tk
        elif tk in low_title:
            return tk
    return None


def main() -> None:
    incidents = json.loads(INCIDENTS_PATH.read_text(encoding="utf-8"))
    compiled_tokens = build_known_tokens(incidents)

    seen_titles: set[str] = set()
    all_items: list[dict] = []

    # 1. 보안 전문 매체 직접 RSS 우선 수집 (직접 기사 링크 확보)
    for name, url in DIRECT_FEEDS:
        try:
            rows = fetch_direct_feed(name, url)
            for r in rows:
                norm = re.sub(r"\s+", " ", r["title"])
                if norm in seen_titles or any(ex in norm for ex in EXCLUDE_KEYWORDS):
                    continue
                seen_titles.add(norm)
                all_items.append(r)
        except Exception as exc:
            print(f"[WARN] RSS '{name}' 실패: {exc}")

    # 2. 개인정보보호위원회(pipc.go.kr) 보도자료 수집
    pipc_items: list[dict] = []
    try:
        for r in fetch_pipc_press(pages=2):
            norm = re.sub(r"\s+", " ", r["title"])
            if norm in seen_titles or any(ex in norm for ex in EXCLUDE_KEYWORDS):
                continue
            seen_titles.add(norm)
            all_items.append(r)
            pipc_items.append(r)
    except Exception as exc:
        print(f"[WARN] PIPC 보도자료 수집 실패: {exc}")

    # 3. 기업 법정 공지 상용구 웹문서 탐색 (기사 보도 전 공식 공지 포착)
    web_notice_items: list[dict] = []
    try:
        for r in fetch_naver_web_notices(limit_per_query=12):
            norm = re.sub(r"\s+", " ", r["title"])
            if norm in seen_titles or any(ex in norm for ex in EXCLUDE_KEYWORDS):
                continue
            seen_titles.add(norm)
            all_items.append(r)
            web_notice_items.append(r)
    except Exception as exc:
        print(f"[WARN] 웹문서 공지 탐색 실패: {exc}")

    # 4. Google News RSS 확장 수집 (429 방지 딜레이·재시도 포함)
    for q, limit in GOOGLE_QUERIES:
        for attempt in range(2):
            try:
                rows = fetch_google_rss(q, limit)
                for r in rows:
                    norm = re.sub(r"\s+", " ", r["title"])
                    if norm in seen_titles or any(ex in norm for ex in EXCLUDE_KEYWORDS):
                        continue
                    seen_titles.add(norm)
                    all_items.append(r)
                break
            except Exception as exc:
                if "429" in str(exc) and attempt == 0:
                    time.sleep(2.0)
                    continue
                print(f"[WARN] Google '{q}' 실패: {exc}")
        time.sleep(0.6)

    # 최신순 정렬 (발행 시각 내림차순)
    all_items.sort(key=lambda x: x["_ts"], reverse=True)

    now_kst = datetime.now(KST)
    cutoff_72h = (now_kst - timedelta(hours=72)).timestamp()
    cutoff_48h = (now_kst - timedelta(hours=48)).timestamp()

    unregistered: list[dict] = []
    registered: list[dict] = []
    recent_72h_unregistered: list[dict] = []
    recent_48h_registered: list[dict] = []

    for item in all_items:
        ts = item.pop("_ts")
        matched_token = match_known_token(item["title"], compiled_tokens)
        item["matchedKnown"] = matched_token
        if matched_token:
            registered.append(item)
            if ts >= cutoff_48h:
                recent_48h_registered.append(item)
        else:
            unregistered.append(item)
            if ts >= cutoff_72h:
                recent_72h_unregistered.append(item)

    official_non_news = [
        it for it in unregistered if it.get("origin", "").startswith(("pipc:", "web_notice:"))
    ]

    payload = {
        "fetchedAt": now_kst.isoformat(),
        "totalCount": len(all_items),
        "registeredCount": len(registered),
        "unregisteredCount": len(unregistered),
        "recent72hUnregisteredCount": len(recent_72h_unregistered),
        "officialNonNewsCount": len(official_non_news),
        "officialNonNews": official_non_news,
        "recent72hUnregistered": recent_72h_unregistered,
        "recent48hRegistered": recent_48h_registered,
        "unregistered": unregistered,
        "registered": registered,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"[OK] 총 {len(all_items)}건 수집 "
        f"(기존 매칭 {len(registered)}건 / 미등록 후보 {len(unregistered)}건 / "
        f"최근 72시간 미등록 {len(recent_72h_unregistered)}건 / 개보위·웹공지 미등록 {len(official_non_news)}건)"
    )

    if official_non_news:
        print(f"\n=== 개보위 보도자료 · 기업 웹공지 미등록 후보 ({len(official_non_news)}건) ===")
        for idx, u in enumerate(official_non_news, 1):
            ts_str = u["publishedAt"][:10] if u["publishedAt"] else u["pubDate"]
            print(f"{idx:2d}. [{ts_str}] [{u['source']}] {u['title']} -> {u['link']}")

    print(f"\n=== 최근 72시간 미등록 후보 전량 ({len(recent_72h_unregistered)}건, 최신순) ===")
    for idx, u in enumerate(recent_72h_unregistered, 1):
        ts_str = u["publishedAt"][:16].replace("T", " ") if u["publishedAt"] else u["pubDate"]
        print(f"{idx:2d}. [{ts_str}] [{u['source']}] {u['title']}")

    print(f"\n=== 최근 48시간 기등록 매칭 ({len(recent_48h_registered)}건 — 복합 사건·오탐 교차확인용) ===")
    for idx, r in enumerate(recent_48h_registered, 1):
        ts_str = r["publishedAt"][:16].replace("T", " ") if r["publishedAt"] else r["pubDate"]
        print(f"{idx:2d}. [{ts_str}] ({r['matchedKnown']}) [{r['source']}] {r['title']}")

    older_unreg = [u for u in unregistered if u not in recent_72h_unregistered][:30]
    if older_unreg:
        print(f"\n=== 72시간 이전 미등록 후보 상위 {len(older_unreg)}건 (최신순) ===")
        for idx, u in enumerate(older_unreg, 1):
            ts_str = u["publishedAt"][:16].replace("T", " ") if u["publishedAt"] else u["pubDate"]
            print(f"{idx:2d}. [{ts_str}] [{u['source']}] {u['title']}")


if __name__ == "__main__":
    main()
