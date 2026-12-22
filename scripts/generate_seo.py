"""Generate static SEO landing pages (/breach/<id>/), sitemap.xml, rss.xml, robots.txt, IndexNow key, and index.html JSON-LD."""

from __future__ import annotations

import datetime as dt
import html
import json
import re
from email.utils import format_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INCIDENTS_PATH = ROOT / "src" / "data" / "incidents.json"
PUBLIC_DIR = ROOT / "public"
BREACH_DIR = PUBLIC_DIR / "breach"
INDEX_HTML = ROOT / "index.html"

SITE_URL = "https://leakedtoday.com"
INDEXNOW_KEY = "b4d9e8c3a71f42e695c0d8f31a6e2b74"
KST = dt.timezone(dt.timedelta(hours=9))

DANGER_KEYWORDS = [
    "공동현관", "주민등록번호", "카드번호", "CVC", "계좌",
    "비밀번호", "인증키", "신분증", "여권", "통관", "CI", "소액결제",
]


def is_danger(item: str) -> bool:
    return any(kw in item for kw in DANGER_KEYWORDS)


def parse_date(date_str: str | None) -> dt.datetime:
    if date_str:
        m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", date_str)
        if m:
            y, mo, d = map(int, m.groups())
            return dt.datetime(y, mo, d, 9, 0, 0, tzinfo=KST)
    return dt.datetime.now(KST)


def xml_escape(text: str) -> str:
    return html.escape(text or "", quote=True)


CLAUSE_BREAK_RE = re.compile(
    r"(?:했으며|였으며|됐으며|었으며|았으며|했으나|였으나|됐으나|었으나|았으나|됐고|였고|했고|었고|았고),\s+"
)


def split_summary_paragraphs(text: str) -> list[str]:
    normalized = (text or "").strip()
    if not normalized:
        return []
    blocks: list[str] = []
    for raw_block in re.split(r"\n+", normalized):
        parts = re.split(r"(?<=[다요음함됨임중]\.)\s+", raw_block.strip())
        for part in parts:
            s = part.strip()
            if not s:
                continue
            if len(s) > 165:
                mid = len(s) / 2
                best_idx = -1
                best_dist = float("inf")
                for m in CLAUSE_BREAK_RE.finditer(s):
                    pos = m.end()
                    if pos >= 55 and (len(s) - pos) >= 55:
                        dist = abs(pos - mid)
                        if dist < best_dist:
                            best_dist = dist
                            best_idx = pos
                if best_idx != -1:
                    left = s[:best_idx].strip()
                    right = s[best_idx:].strip()
                    if left:
                        blocks.append(left)
                    if right:
                        blocks.append(right)
                    continue
            blocks.append(s)
    return blocks


def render_breach_page(inc: dict, related: list[dict], total_count: int) -> str:
    inc_id = inc["id"]
    company = inc.get("company") or ""
    service = inc.get("service") or company
    scale = inc.get("affectedLabel") or "규모 확인 중"
    occ = inc.get("occurredDate") or ""
    ann = inc.get("announcedDate") or occ
    cat = inc.get("category") or "개인정보 유출"
    summary = inc.get("summary") or ""
    cause = inc.get("cause") or ""
    guide = inc.get("checkGuide") or ""
    official_url = inc.get("officialCheckUrl") or SITE_URL
    official_label = inc.get("officialCheckLabel") or f"{company} 공식 확인 페이지"
    article_url = inc.get("articleUrl") or ""
    article_title = inc.get("articleTitle") or ""
    article_source = inc.get("articleSource") or "원문 기사"
    hotline = inc.get("hotline") or ""
    penalty = inc.get("penalty") or ""
    items = inc.get("leakedItems") or []
    tips = inc.get("actionTips") or []
    risk_tags = inc.get("riskTags") or []

    page_url = f"{SITE_URL}/breach/{inc_id}/"
    page_title = f"{service} 개인정보 유출 확인·조회 방법 ({scale}) — 오늘도 털렸어?"
    leaked_str = ", ".join(items[:5])
    meta_desc = (
        f"{service}({company}) 개인정보 유출 사건 정리({occ} 발생 · {ann} 보도 · {scale}). "
        f"유출 항목: {leaked_str}. 공식 유출 확인 페이지 바로가기 및 대응 방법."
    )[:158]

    keywords = ", ".join(
        dict.fromkeys(
            [
                f"{company} 개인정보 유출",
                f"{service} 유출 확인",
                f"{company} 유출 조회",
                "개인정보 유출 확인",
                "오늘도 털렸어",
                "털린 내 정보 찾기",
                *risk_tags,
            ]
        )
    )

    ld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "오늘도 털렸어?", "item": f"{SITE_URL}/"},
                    {"@type": "ListItem", "position": 2, "name": cat, "item": f"{SITE_URL}/"},
                    {"@type": "ListItem", "position": 3, "name": f"{service} 개인정보 유출", "item": page_url},
                ],
            },
            {
                "@type": "NewsArticle",
                "headline": f"{service} 개인정보 유출 ({scale})",
                "description": meta_desc,
                "datePublished": f"{ann}T09:00:00+09:00",
                "dateModified": f"{ann}T09:00:00+09:00",
                "inLanguage": "ko-KR",
                "mainEntityOfPage": {
                    "@type": "WebPage",
                    "@id": page_url,
                },
                "image": [f"{SITE_URL}/og-image.png"],
                "author": {
                    "@type": "Organization",
                    "name": "오늘도 털렸어?",
                    "url": f"{SITE_URL}/",
                },
                "publisher": {
                    "@type": "Organization",
                    "name": "오늘도 털렸어?",
                    "url": f"{SITE_URL}/",
                    "logo": {
                        "@type": "ImageObject",
                        "url": f"{SITE_URL}/icons/app-icon-512.png",
                    },
                },
            },
            {
                "@type": "FAQPage",
                "mainEntity": [
                    {
                        "@type": "Question",
                        "name": f"{service} 개인정보 유출 여부는 어떻게 확인하나요?",
                        "acceptedAnswer": {"@type": "Answer", "text": guide or f"{official_label}에서 직접 확인할 수 있습니다."},
                    },
                    {
                        "@type": "Question",
                        "name": f"{service}에서 어떤 개인정보가 유출되었나요?",
                        "acceptedAnswer": {"@type": "Answer", "text": f"{scale} 규모로 {leaked_str} 등이 유출되었거나 유출 가능성이 확인되었습니다."},
                    },
                ],
            },
        ],
    }

    pills_html = "".join(
        f'<span class="pill{" danger" if is_danger(it) else ""}">{html.escape(it)}</span>'
        for it in items
    )
    summary_html = "".join(
        f"<p>{html.escape(p)}</p>" for p in split_summary_paragraphs(summary)
    )
    penalty_html = f'<span class="pill penalty">{html.escape(penalty)}</span>' if penalty else ""
    tips_html = "".join(f"<li>{html.escape(t)}</li>" for t in tips)
    related_html = "".join(
        f'<a class="rel" href="/breach/{html.escape(r["id"])}/">'
        f'<strong>{html.escape(r.get("service") or r.get("company") or "")}</strong>'
        f'<span>{html.escape(r.get("occurredDate") or "")} · {html.escape(r.get("affectedLabel") or "")}</span>'
        f"</a>"
        for r in related
    )

    article_btn = (
        f'<a class="btn ghost" href="{html.escape(article_url)}" target="_blank" rel="noopener noreferrer" data-track-ev="article:click,article:breach">'
        f"{html.escape(article_source)} 원문 기사 ↗</a>"
        if article_url
        else ""
    )
    share_url = f"{page_url}?utm_source=share&utm_medium=copy"
    hotline_line = (
        f'<div class="meta-row"><strong>상담</strong><span><a href="tel:{html.escape(hotline)}" style="color:#f87171">{html.escape(hotline)}</a></span></div>'
        if hotline
        else ""
    )

    return f"""<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
    <meta name="naver-site-verification" content="73e4e7d7618ac99ca876aec3123660967b0440bf" />
    <meta name="google-adsense-account" content="ca-pub-2137890452718527" />
    <script>(function(){{var h=location.hostname;if(h==='today-leaked.web.app'||h==='today-leaked.firebaseapp.com'){{var qs=location.search;var has=/(?:^|[?&])(utm_source|_r|_from)=/i.test(qs);try{{if(document.referrer&&!has){{var rh='';try{{rh=new URL(document.referrer).hostname.toLowerCase();}}catch(e1){{var m=document.referrer.match(/^[a-z0-9+.-]+:\\/\\/([^/?#:]+)/i);rh=m?m[1].toLowerCase():'';}}if(rh&&rh!==h&&rh!=='leakedtoday.com'&&rh!=='www.leakedtoday.com'){{qs=(qs?qs+'&':'?')+'_r='+encodeURIComponent(rh);has=true;}}}}}}catch(e){{}}if(!has){{qs=(qs?qs+'&':'?')+'_from=webapp';}}location.replace('https://leakedtoday.com'+location.pathname+qs+location.hash);return;}}try{{var sp=new URLSearchParams(location.search);if(sp.has('_r')||sp.has('_from')){{window.__tlAttr={{r:sp.get('_r')||'',from:sp.get('_from')||''}};sp.delete('_r');sp.delete('_from');var cq=sp.toString();history.replaceState(null,'',location.pathname+(cq?'?'+cq:'')+location.hash);}}}}catch(e){{}}}})();</script>
    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2137890452718527" crossorigin="anonymous"></script>
    <script defer src="/static-visit.js"></script>
    <title>{html.escape(page_title)}</title>
    <link rel="canonical" href="{html.escape(page_url)}" />
    <link rel="alternate" type="application/rss+xml" title="오늘도 털렸어? 개인정보 유출 타임라인 RSS" href="{SITE_URL}/rss.xml" />
    <meta name="description" content="{html.escape(meta_desc)}" />
    <meta name="keywords" content="{html.escape(keywords)}" />
    <meta name="theme-color" content="#0b0c0f" />
    <meta property="og:site_name" content="오늘도 털렸어?" />
    <meta property="og:locale" content="ko_KR" />
    <meta property="og:type" content="article" />
    <meta property="og:url" content="{html.escape(page_url)}" />
    <meta property="og:title" content="{html.escape(page_title)}" />
    <meta property="og:description" content="{html.escape(meta_desc)}" />
    <meta property="og:image" content="{SITE_URL}/og-image.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{html.escape(page_title)}" />
    <meta name="twitter:description" content="{html.escape(meta_desc)}" />
    <meta name="twitter:image" content="{SITE_URL}/og-image.png" />
    <link rel="icon" href="/favicon.ico" sizes="48x48" />
    <link rel="icon" type="image/png" sizes="48x48" href="/icons/favicon-48.png" />
    <link rel="icon" type="image/png" sizes="96x96" href="/icons/favicon-96.png" />
    <link rel="icon" type="image/png" sizes="192x192" href="/icons/app-icon-192.png" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="apple-touch-icon" sizes="192x192" href="/icons/app-icon-192.png" />
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-6EG6KWL5T0"></script>
    <script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}gtag('js',new Date());gtag('config','G-6EG6KWL5T0');</script>
    <script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
    <style>
      *{{box-sizing:border-box;margin:0;padding:0}}
      body{{background:#0b0c0f;color:#f3f4f6;font-family:'Pretendard Variable','Pretendard',sans-serif;line-height:1.7;word-break:keep-all;overflow-wrap:break-word}}
      a{{color:inherit;text-decoration:none}}
      .wrap{{max-width:760px;margin:0 auto;padding:24px 18px 60px}}
      .top{{display:flex;justify-content:space-between;align-items:center;padding-bottom:14px;border-bottom:1px solid #1f2430;margin-bottom:22px;gap:12px}}
      .brand{{font-size:20px;font-weight:900;letter-spacing:-0.03em}}
      .brand span{{color:#ef4444}}
      .back{{font-size:12.5px;font-weight:700;color:#fca5a5;background:rgba(239,68,68,.14);border:1px solid rgba(239,68,68,.35);padding:6px 12px;border-radius:8px}}
      .crumb{{font-size:12px;color:#8b93a6;margin-bottom:10px}}
      h1{{font-size:28px;font-weight:900;letter-spacing:-0.03em;line-height:1.25;margin-bottom:8px;color:#fff}}
      .scale{{font-size:20px;font-weight:800;color:#f87171;margin-bottom:14px}}
      .card{{background:#13161d;border:1px solid #222633;border-radius:14px;padding:18px;margin-bottom:16px}}
      .pills{{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}}
      .pill{{font-size:12px;padding:3px 9px;border-radius:5px;background:#1a1e29;border:1px solid #262c3b;color:#d1d5db}}
      .pill.danger{{background:rgba(239,68,68,.15);border-color:rgba(239,68,68,.38);color:#fca5a5;font-weight:700}}
      .pill.penalty{{background:rgba(245,158,11,.15);border-color:rgba(245,158,11,.38);color:#fcd34d;font-weight:700}}
      .summary{{font-size:14.5px;color:#e5e7eb;margin-bottom:16px;line-height:1.78;letter-spacing:-0.01em;display:flex;flex-direction:column;gap:10px}}
      .summary p{{margin:0}}
      .btns{{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}}
      .btn{{display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13.5px;font-weight:800;padding:11px 16px;border-radius:9px;cursor:pointer;font-family:inherit}}
      .btn.red{{background:#ef4444;color:#fff;flex:1;min-width:200px;border:none}}
      .btn.ghost{{background:#1b1f2a;border:1px solid #2e3445;color:#e5e7eb}}
      .meta{{border-top:1px solid #212532;padding-top:12px;display:flex;flex-direction:column;gap:7px;font-size:13px;color:#9ca3af}}
      .meta-row{{display:flex;gap:10px}}
      .meta-row strong{{color:#e5e7eb;width:44px;flex-shrink:0}}
      h2{{font-size:15px;font-weight:800;color:#fff;margin-bottom:10px}}
      ul.tips{{padding-left:18px;color:#d1d5db;font-size:13.5px;display:flex;flex-direction:column;gap:6px}}
      .rels{{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}}
      .rel{{background:#13161d;border:1px solid #222633;border-radius:10px;padding:11px 12px;display:flex;flex-direction:column;gap:3px}}
      .rel:hover{{border-color:#3a4258}}
      .rel strong{{font-size:13.5px;color:#fff}}
      .rel span{{font-size:11.5px;color:#8b93a6}}
      .foot{{margin-top:26px;font-size:12px;color:#6b7280;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}}
    </style>
  </head>
  <body>
    <div class="wrap">
      <header class="top">
        <a class="brand" href="/">오늘도 털렸어<span>?</span></a>
        <a class="back" href="/">전체 {total_count}건 타임라인 보기 →</a>
      </header>
      <div class="crumb"><a href="/">홈</a> › {html.escape(cat)} › {html.escape(company)}</div>
      <h1>{html.escape(service)} 개인정보 유출 확인</h1>
      <div class="scale">{html.escape(scale)}</div>
      <section class="card">
        <div class="pills">{penalty_html}{pills_html}</div>
        <div class="summary">{summary_html}</div>
        <div class="btns">
          <a class="btn red" href="{html.escape(official_url)}" target="_blank" rel="noopener noreferrer" data-track-ev="official:click,official:breach">{html.escape(official_label)} 바로가기 →</a>
          {article_btn}
          <button type="button" class="btn ghost" id="copy-share-btn" data-share-url="{html.escape(share_url)}">공유 링크 복사</button>
        </div>
        <div class="meta">
          <div class="meta-row"><strong>일시</strong><span>발생·인지 {html.escape(occ)} · 공지·보도 {html.escape(ann)}</span></div>
          <div class="meta-row"><strong>경위</strong><span>{html.escape(cause)}</span></div>
          <div class="meta-row"><strong>확인</strong><span>{html.escape(guide)}</span></div>
          {hotline_line}
        </div>
      </section>
      {f'<section class="card"><h2>피해 예방 대응 요령</h2><ul class="tips">{tips_html}</ul></section>' if tips else ''}
      <section style="margin-top:22px">
        <h2>최근 다른 개인정보 유출 사건</h2>
        <div class="rels">{related_html}</div>
      </section>
      <footer class="foot">
        <span>오늘도 털렸어? · Made by 407 Lab · 개인정보 입력·수집 0%</span>
        <span>
          <a href="/about/" style="color:#9aa3b8;margin-right:10px">서비스 소개</a>
          <a href="/privacy/" style="color:#9aa3b8;margin-right:10px">개인정보처리방침</a>
          <a href="mailto:407figma@gmail.com" style="color:#d1d5db;margin-right:10px">407figma@gmail.com</a>
          <a href="https://kidc.eprivacy.go.kr" target="_blank" rel="noopener noreferrer" style="color:#fca5a5">KISA 털린 내 정보 찾기 ↗</a>
        </span>
      </footer>
    </div>
  </body>
</html>
"""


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

    # 3. Static SEO landing pages (/breach/<id>/index.html) with category + adjacent internal link mesh
    BREACH_DIR.mkdir(parents=True, exist_ok=True)
    total_inc = len(incidents_sorted)
    for idx, inc in enumerate(incidents_sorted):
        seen_ids = {inc["id"]}
        related: list[dict] = []

        # Prev & next in timeline so crawlers can traverse all 116 pages in a chain
        for neighbor_idx in (idx - 1, idx + 1):
            if 0 <= neighbor_idx < total_inc:
                cand = incidents_sorted[neighbor_idx]
                if cand["id"] not in seen_ids:
                    related.append(cand)
                    seen_ids.add(cand["id"])

        # Same-category incidents for topical relevance
        same_cat = [
            x for x in incidents_sorted
            if x["id"] not in seen_ids and x.get("category") == inc.get("category")
        ]
        for cand in same_cat[:3]:
            related.append(cand)
            seen_ids.add(cand["id"])

        # Fill up to 6 with latest major incidents
        for cand in incidents_sorted:
            if len(related) >= 6:
                break
            if cand["id"] not in seen_ids:
                related.append(cand)
                seen_ids.add(cand["id"])

        out_dir = BREACH_DIR / inc["id"]
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "index.html").write_text(
            render_breach_page(inc, related, total_inc),
            encoding="utf-8",
            newline="\n",
        )

    # 4. sitemap.xml (root + /about/ + /privacy/ + all breach landing pages)
    sitemap_entries = [
        "  <url>\n"
        f"    <loc>{SITE_URL}/</loc>\n"
        f"    <lastmod>{latest_date}</lastmod>\n"
        "    <changefreq>daily</changefreq>\n"
        "    <priority>1.0</priority>\n"
        "  </url>",
        "  <url>\n"
        f"    <loc>{SITE_URL}/about/</loc>\n"
        f"    <lastmod>{latest_date}</lastmod>\n"
        "    <changefreq>monthly</changefreq>\n"
        "    <priority>0.5</priority>\n"
        "  </url>",
        "  <url>\n"
        f"    <loc>{SITE_URL}/privacy/</loc>\n"
        f"    <lastmod>{latest_date}</lastmod>\n"
        "    <changefreq>monthly</changefreq>\n"
        "    <priority>0.5</priority>\n"
        "  </url>",
    ]
    for inc in incidents_sorted:
        lm = inc.get("announcedDate") or inc.get("occurredDate") or latest_date
        prio = "0.8" if inc.get("tier") == "major" else "0.6"
        sitemap_entries.append(
            "  <url>\n"
            f"    <loc>{SITE_URL}/breach/{xml_escape(inc['id'])}/</loc>\n"
            f"    <lastmod>{xml_escape(lm)}</lastmod>\n"
            "    <changefreq>weekly</changefreq>\n"
            f"    <priority>{prio}</priority>\n"
            "  </url>"
        )
    sitemap_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(sitemap_entries)
        + "\n</urlset>\n"
    )
    (PUBLIC_DIR / "sitemap.xml").write_text(sitemap_xml, encoding="utf-8", newline="\n")

    # 5. rss.xml pointing to canonical /breach/<id>/ pages
    rss_items: list[str] = []
    for inc in incidents_sorted:
        company = inc.get("company") or ""
        service = inc.get("service") or company
        scale = inc.get("affectedLabel") or "규모 확인 중"
        summary = inc.get("summary") or ""
        leaked = ", ".join(inc.get("leakedItems") or [])
        guide = inc.get("checkGuide") or ""
        pub_dt = parse_date(inc.get("announcedDate") or inc.get("occurredDate"))
        item_url = f"{SITE_URL}/breach/{inc['id']}/"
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
            f'      <guid isPermaLink="true">{xml_escape(item_url)}</guid>\n'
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

    # 6. JSON-LD + <noscript> internal links in index.html
    top_items = [
        {
            "@type": "ListItem",
            "position": idx,
            "name": f"{inc.get('company', '')} ({inc.get('service', '')}) 개인정보 유출 — {inc.get('affectedLabel', '')}",
            "url": f"{SITE_URL}/breach/{inc['id']}/",
        }
        for idx, inc in enumerate(incidents_sorted[:60], start=1)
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
        f'          <li><a href="/breach/{html.escape(inc["id"])}/"><strong>{html.escape(inc.get("company", ""))}</strong> '
        f"({html.escape(inc.get('service', ''))}) — {html.escape(inc.get('announcedDate', ''))} · "
        f"{html.escape(inc.get('affectedLabel') or '')}</a>: {html.escape(inc.get('summary', ''))}</li>"
        for inc in incidents_sorted
    )

    noscript_block = (
        "    <!-- SEO_AUTO_NOSCRIPT_START -->\n"
        "    <noscript>\n"
        '      <main style="max-width:760px;margin:2rem auto;padding:1rem;font-family:sans-serif;line-height:1.6;">\n'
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

    print(f"Generated {len(incidents_sorted)} breach SEO pages + {len(incidents_sorted) + 1}-URL sitemap + RSS (latest={latest_date}).")


if __name__ == "__main__":
    main()
