"""Generate sitemap.xml, rss.xml, robots.txt, IndexNow key file, and index.html SEO blocks from incidents.json."""

from __future__ import annotations

import datetime as dt
import html
import json
import re
from email.utils import format_datetime
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
INCIDENTS_PATH = ROOT / "src" / "data" / "incidents.json"
PUBLIC_DIR = ROOT / "public"
INDEX_HTML = ROOT / "index.html"

SITE_URL = "https://today-leaked.web.app"
INDEXNOW_KEY = "b4d9e8c3a71f42e695c0d8f31a6e2b74"
KST = dt.timezone(dt.timedelta(hours=9))


def parse_date(date_str: str | None) -> dt.datetime:
    if date_str:
        m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", date_str)
        if m:
            y, mo, d = map(int, m.groups())
            return dt.datetime(y, mo, d, 9, 0, 0, tzinfo=KST)
    return dt.datetime.now(KST)


def xml_escape(text: str) -> str:
    return html.escape(text or "", quote=True)


def main() -> None:
    incidents = json.loads(INCIDENTS_PATH.read_text(encoding="utf-8"))
    incidents_sorted = sorted(
        incidents,
        key=lambda x: (x.get("announcedDate") or "", x.get("occurredDate") or ""),
        reverse=True,
    )

    latest_date = max(
        (x.get("announcedDate") or x.get("occurredDate") or "2026-12-20" for x in incidents_sorted),
        default="2026-12-20",
    )
    now_kst = dt.datetime.now(KST)

    # 1. robots.txt
    robots_txt = (
        "User-agent: *\n"
        "Allow: /\n"
        "\n"
        f"Sitemap: {SITE_URL}/sitemap.xml\n"
    )
    (PUBLIC_DIR / "robots.txt").write_text(robots_txt, encoding="utf-8", newline="\n")

    # 2. IndexNow key file
    (PUBLIC_DIR / f"{INDEXNOW_KEY}.txt").write_text(INDEXNOW_KEY, encoding="utf-8", newline="\n")

    # 3. sitemap.xml
    sitemap_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <url>",
        f"    <loc>{SITE_URL}/</loc>",
        f"    <lastmod>{latest_date}</lastmod>",
        "    <changefreq>daily</changefreq>",
        "    <priority>1.0</priority>",
        "  </url>",
        "</urlset>",
        "",
    ]
    (PUBLIC_DIR / "sitemap.xml").write_text("\n".join(sitemap_lines), encoding="utf-8", newline="\n")

    # 4. rss.xml (for Naver Search Advisor & feed readers)
    rss_items: list[str] = []
    for inc in incidents_sorted:
        company = inc.get("company") or ""
        service = inc.get("service") or company
        scale = inc.get("affectedLabel") or "규모 확인 중"
        summary = inc.get("summary") or ""
        leaked = ", ".join(inc.get("leakedItems") or [])
        guide = inc.get("checkGuide") or ""
        pub_dt = parse_date(inc.get("announcedDate") or inc.get("occurredDate"))
        item_url = f"{SITE_URL}/?q={quote(company)}"
        title = f"[{company}] {service} 개인정보 유출 ({scale})"
        desc_parts = [summary]
        if leaked:
            desc_parts.append(f"유출 항목: {leaked}")
        if guide:
            desc_parts.append(f"확인 방법: {guide}")
        desc = " / ".join(p for p in desc_parts if p)

        rss_items.append(
            "    <item>\n"
            f"      <title>{xml_escape(title)}</title>\n"
            f"      <link>{xml_escape(item_url)}</link>\n"
            f"      <guid isPermaLink=\"false\">today-leaked:{xml_escape(inc.get('id', company))}</guid>\n"
            f"      <pubDate>{format_datetime(pub_dt)}</pubDate>\n"
            f"      <category>{xml_escape(inc.get('category', '개인정보 유출'))}</category>\n"
            f"      <description>{xml_escape(desc)}</description>\n"
            "    </item>"
        )

    rss_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n'
        "  <channel>\n"
        "    <title>오늘도 털렸어? — 국내 개인정보 유출 타임라인</title>\n"
        f"    <link>{SITE_URL}/</link>\n"
        f'    <atom:link href="{SITE_URL}/rss.xml" rel="self" type="application/rss+xml" />\n'
        "    <description>2025~2026 국내 주요 개인정보 유출 사건을 최신순으로 정리하고 기업 공식 유출 확인 페이지로 연결하는 허브</description>\n"
        "    <language>ko</language>\n"
        f"    <lastBuildDate>{format_datetime(now_kst)}</lastBuildDate>\n"
        + "\n".join(rss_items)
        + "\n  </channel>\n</rss>\n"
    )
    (PUBLIC_DIR / "rss.xml").write_text(rss_xml, encoding="utf-8", newline="\n")

    # 5. JSON-LD + <noscript> crawlable summary in index.html
    top_items = [
        {
            "@type": "ListItem",
            "position": idx,
            "name": f"{inc.get('company', '')} ({inc.get('service', '')}) 개인정보 유출 — {inc.get('affectedLabel', '')}",
            "url": f"{SITE_URL}/?q={quote(inc.get('company', ''))}",
        }
        for idx, inc in enumerate(incidents_sorted[:30], start=1)
    ]

    json_ld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "WebSite",
                "name": "오늘도 털렸어?",
                "alternateName": "Today Leaked",
                "url": f"{SITE_URL}/",
                "inLanguage": "ko-KR",
                "description": f"2025년부터 현재까지 국내 주요 개인정보 유출 사건 {len(incidents_sorted)}건을 최신순으로 정리하고 각 기업 공식 확인 페이지와 정부 통합 점검 서비스로 연결하는 웹서비스입니다.",
                "potentialAction": {
                    "@type": "SearchAction",
                    "target": f"{SITE_URL}/?q={{search_term_string}}",
                    "query-input": "required name=search_term_string",
                },
            },
            {
                "@type": "ItemList",
                "name": "국내 주요 개인정보 유출 최신 타임라인",
                "numberOfItems": len(incidents_sorted),
                "itemListElement": top_items,
            },
            {
                "@type": "FAQPage",
                "mainEntity": [
                    {
                        "@type": "Question",
                        "name": "내 개인정보가 유출되었는지 안전하게 확인하려면 어떻게 하나요?",
                        "acceptedAnswer": {
                            "@type": "Answer",
                            "text": "오늘도 털렸어?는 개인정보를 직접 입력받지 않고 각 기업의 공식 유출 여부 조회 페이지와 한국인터넷진흥원(KISA) 털린 내 정보 찾기, 엠세이퍼, 개인정보 포털 등 정부 공식 점검 서비스로 안전하게 연결합니다.",
                        },
                    },
                    {
                        "@type": "Question",
                        "name": "2025~2026년 국내 개인정보 유출 사건에는 어떤 기업들이 포함되나요?",
                        "acceptedAnswer": {
                            "@type": "Answer",
                            "text": f"SKT, 쿠팡, 롯데온, 페이코, 스마일게이트, 메이크샵, 티빙, 예스24 등 총 {len(incidents_sorted)}건의 국내 주요 기업·기관 개인정보 유출 사건의 발생일, 공지일, 유출 항목 및 대응 요령을 최신순으로 정리해 제공합니다.",
                        },
                    },
                ],
            },
        ],
    }

    head_block = (
        "    <!-- SEO_AUTO_HEAD_START -->\n"
        '    <script type="application/ld+json">\n'
        + json.dumps(json_ld, ensure_ascii=False, indent=2)
        + "\n    </script>\n"
        "    <!-- SEO_AUTO_HEAD_END -->"
    )

    li_html = "\n".join(
        f"          <li><strong>{html.escape(inc.get('company', ''))}</strong> ({html.escape(inc.get('service', ''))}) — "
        f"{html.escape(inc.get('announcedDate', ''))} · {html.escape(inc.get('affectedLabel') or '')}: "
        f"{html.escape(inc.get('summary', ''))}</li>"
        for inc in incidents_sorted
    )

    noscript_block = (
        "    <!-- SEO_AUTO_NOSCRIPT_START -->\n"
        "    <noscript>\n"
        "      <main style=\"max-width:760px;margin:2rem auto;padding:1rem;font-family:sans-serif;line-height:1.6;\">\n"
        "        <h1>오늘도 털렸어? — 2025~2026 국내 개인정보 유출 타임라인 &amp; 공식 확인 허브</h1>\n"
        f"        <p>국내 주요 개인정보 유출 사건 {len(incidents_sorted)}건을 최신순으로 정리하고, 개인정보 입력 없이 각 기업 공식 확인 페이지와 KISA 털린 내 정보 찾기·엠세이퍼로 바로 연결합니다.</p>\n"
        "        <ul>\n"
        f"{li_html}\n"
        "        </ul>\n"
        "      </main>\n"
        "    </noscript>\n"
        "    <!-- SEO_AUTO_NOSCRIPT_END -->"
    )

    index_text = INDEX_HTML.read_text(encoding="utf-8")
    index_text = re.sub(
        r"    <!-- SEO_AUTO_HEAD_START -->.*?<!-- SEO_AUTO_HEAD_END -->",
        lambda _: head_block,
        index_text,
        flags=re.DOTALL,
    )
    index_text = re.sub(
        r"    <!-- SEO_AUTO_NOSCRIPT_START -->.*?<!-- SEO_AUTO_NOSCRIPT_END -->",
        lambda _: noscript_block,
        index_text,
        flags=re.DOTALL,
    )
    INDEX_HTML.write_text(index_text, encoding="utf-8", newline="\n")

    print(f"Generated SEO artifacts for {len(incidents_sorted)} incidents (latest={latest_date}).")


if __name__ == "__main__":
    main()
