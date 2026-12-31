"""Generate static SEO pages (/breach/<id>/, /check/, /category/<slug>/, /monthly/<ym>/),
sitemap.xml, rss.xml, robots.txt, IndexNow key, and index.html JSON-LD."""

from __future__ import annotations

import datetime as dt
import html
import json
import re
from collections import Counter
from email.utils import format_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INCIDENTS_PATH = ROOT / "src" / "data" / "incidents.json"
PUBLIC_DIR = ROOT / "public"
BREACH_DIR = PUBLIC_DIR / "breach"
CATEGORY_DIR = PUBLIC_DIR / "category"
MONTHLY_DIR = PUBLIC_DIR / "monthly"
CHECK_DIR = PUBLIC_DIR / "check"
INDEX_HTML = ROOT / "index.html"

SITE_URL = "https://leakedtoday.com"
INDEXNOW_KEY = "b4d9e8c3a71f42e695c0d8f31a6e2b74"
KST = dt.timezone(dt.timedelta(hours=9))

DANGER_KEYWORDS = [
    "공동현관", "주민등록번호", "카드번호", "CVC", "계좌",
    "비밀번호", "인증키", "신분증", "여권", "통관", "CI", "소액결제",
]

CATEGORIES: list[tuple[str, str, str, str]] = [
    (
        "금융·결제",
        "finance",
        "금융·은행·증권·카드 개인정보 유출 총정리",
        "은행·증권·카드·저축은행·간편결제 등 국내 금융권 개인정보 유출 사건과 공식 유출 여부 조회 링크를 최신순으로 정리했습니다.",
    ),
    (
        "커머스·유통",
        "commerce",
        "커머스·쇼핑몰·유통 개인정보 유출 총정리",
        "이커머스·온라인몰·배달·여행·프랜차이즈 등 국내 커머스·유통 분야 개인정보 유출 사건과 공식 확인 페이지를 모았습니다.",
    ),
    (
        "통신·플랫폼",
        "telecom",
        "통신·플랫폼·게임 개인정보 유출 총정리",
        "통신사·OTT·게임·SNS·모바일 앱 등 국내 통신·플랫폼 분야 개인정보 유출 사건과 피해 예방 대응 방법을 정리했습니다.",
    ),
    (
        "공공·인프라",
        "public",
        "공공기관·지자체·병원 개인정보 유출 총정리",
        "정부 부처·공기업·지자체·병원 등 국내 공공·인프라 분야 개인정보 유출 사건과 공식 공지 안내를 최신순으로 정리했습니다.",
    ),
    (
        "교육·채용",
        "education",
        "대학·교육·채용 개인정보 유출 총정리",
        "대학교·어학시험·에듀테크·채용 플랫폼 등 국내 교육·채용 분야 개인정보 유출 사건과 공식 확인 경로를 모았습니다.",
    ),
    (
        "솔루션·공급망",
        "supply",
        "솔루션·클라우드·공급망 연쇄 개인정보 유출 총정리",
        "ERP·PG·클라우드·쇼핑몰 통합관리 솔루션 등 IT 공급망 침해로 인한 국내 연쇄 개인정보 유출 사건을 정리했습니다.",
    ),
]
CATEGORY_SLUG_MAP = {name: slug for name, slug, _, _ in CATEGORIES}

OFFICIAL_HUBS = [
    ("털린 내 정보 찾기 (KISA·개보위)", "다크웹·음성화 사이트 계정 유출 여부 무료 통합 조회", "https://kidc.eprivacy.go.kr", "kidc.eprivacy.go.kr"),
    ("명의도용방지 엠세이퍼", "내 명의 휴대폰 개통 현황 조회 및 신규 가입 제한 설정", "https://www.msafer.or.kr", "msafer.or.kr"),
    ("개인정보 포털 (e프라이버시)", "본인확인 내역 조회 및 가입 웹사이트 일괄 탈퇴 지원", "https://www.privacy.go.kr", "privacy.go.kr"),
    ("어카운트인포 (계좌정보통합관리)", "내 명의 계좌·카드 일괄 확인 및 비대면 계좌개설 안심차단", "https://www.payinfo.or.kr", "payinfo.or.kr"),
    ("개인통관고유부호 재발급 (유니패스)", "쇼핑몰·해외직구 유출 시 개인통관고유부호 즉시 재발급", "https://unipass.customs.go.kr/csp/persIndex.do", "unipass.customs.go.kr"),
]

HOST_REDIRECT_SCRIPT = (
    "<script>(function(){var h=location.hostname;"
    "if(h==='today-leaked.web.app'||h==='today-leaked.firebaseapp.com'){"
    "var qs=location.search;var has=/(?:^|[?&])(utm_source|_r|_from)=/i.test(qs);"
    "try{if(document.referrer&&!has){var rh='';"
    "try{rh=new URL(document.referrer).hostname.toLowerCase();}"
    "catch(e1){var m=document.referrer.match(/^[a-z0-9+.-]+:\\/\\/([^/?#:]+)/i);rh=m?m[1].toLowerCase():'';}"
    "if(rh&&rh!==h&&rh!=='leakedtoday.com'&&rh!=='www.leakedtoday.com'){"
    "qs=(qs?qs+'&':'?')+'_r='+encodeURIComponent(rh);has=true;}}}catch(e){}"
    "if(!has){qs=(qs?qs+'&':'?')+'_from=webapp';}"
    "location.replace('https://leakedtoday.com'+location.pathname+qs+location.hash);return;}"
    "try{var sp=new URLSearchParams(location.search);"
    "if(sp.has('_r')||sp.has('_from')){"
    "window.__tlAttr={r:sp.get('_r')||'',from:sp.get('_from')||''};"
    "sp.delete('_r');sp.delete('_from');var cq=sp.toString();"
    "history.replaceState(null,'',location.pathname+(cq?'?'+cq:'')+location.hash);}}catch(e){}})();</script>"
)

FAVICON_TAGS = (
    '    <link rel="icon" href="/favicon.ico" sizes="48x48" />\n'
    '    <link rel="icon" type="image/png" sizes="48x48" href="/icons/favicon-48.png" />\n'
    '    <link rel="icon" type="image/png" sizes="96x96" href="/icons/favicon-96.png" />\n'
    '    <link rel="icon" type="image/png" sizes="192x192" href="/icons/app-icon-192.png" />\n'
    '    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />\n'
    '    <link rel="apple-touch-icon" sizes="192x192" href="/icons/app-icon-192.png" />'
)

THEME_INIT_SCRIPT = (
    "<script>(function(){try{var t=localStorage.getItem('today-leaked:theme');"
    "if(t==='light'){document.documentElement.setAttribute('data-theme','light');"
    "var m=document.querySelector('meta[name=\"theme-color\"]');"
    "if(m)m.setAttribute('content','#f6f4ef');}}catch(e){}})();</script>"
)

COMMON_STYLES = """      :root{color-scheme:dark;--bg:#171c26;--surface:#1f2533;--surface-2:#262e3f;--surface-hover:#2e374b;--border:#2b3345;--border-strong:#39445c;--ink-strong:#e6ebf3;--ink:#d6dce7;--ink-2:#c5cedf;--muted:#94a0b6;--muted-2:#7e8aa1;--red:#cf3538;--red-soft:#ec7272;--red-pale:#f6a6a6;--red-bg:rgba(224,79,82,.13);--red-border:rgba(224,79,82,.30);--amber-soft:#f2c464;--amber-bg:rgba(229,154,19,.13);--amber-border:rgba(229,154,19,.30);--teal-soft:#5eead4;--teal-bg:rgba(45,212,191,.12);--teal-border:rgba(45,212,191,.30);--link:#8bb3ff;--on-accent:#f8fafc}
      [data-theme="light"]{color-scheme:light;--bg:#f6f4ef;--surface:#fffefb;--surface-2:#f0efea;--surface-hover:#e7ecf2;--border:#d7d6d0;--border-strong:#b9bfc5;--ink-strong:#17202a;--ink:#24303d;--ink-2:#324150;--muted:#556472;--muted-2:#657280;--red:#b4232c;--red-soft:#b4232c;--red-pale:#961b23;--red-bg:rgba(180,35,44,.08);--red-border:rgba(180,35,44,.24);--amber-soft:#854d08;--amber-bg:rgba(180,83,9,.09);--amber-border:rgba(180,83,9,.25);--teal-soft:#0f766e;--teal-bg:rgba(13,148,136,.09);--teal-border:rgba(13,148,136,.26);--link:#1d5bbf;--on-accent:#ffffff}
      *{box-sizing:border-box;margin:0;padding:0}
      body{background:var(--bg);color:var(--ink);font-family:'Pretendard Variable','Pretendard',sans-serif;line-height:1.75;word-break:keep-all;overflow-wrap:break-word;-webkit-font-smoothing:antialiased}
      a{color:inherit;text-decoration:none}
      .wrap{max-width:780px;margin:0 auto;padding:24px 18px 60px}
      .top{display:flex;justify-content:space-between;align-items:center;padding-bottom:14px;border-bottom:1px solid var(--border);margin-bottom:20px;gap:10px;flex-wrap:wrap}
      .brand{font-size:20px;font-weight:850;letter-spacing:-0.03em;color:var(--ink-strong)}
      .brand span{color:var(--red-soft)}
      .top-r{display:flex;align-items:center;gap:8px}
      .tbtn{font-family:inherit;font-size:12px;font-weight:700;color:var(--ink-2);background:var(--surface);border:1px solid var(--border-strong);padding:6px 10px;border-radius:8px;cursor:pointer;white-space:nowrap}
      .tbtn:hover{background:var(--surface-hover);color:var(--ink-strong)}
      .back{font-size:12.5px;font-weight:700;color:var(--red-pale);background:var(--red-bg);border:1px solid var(--red-border);padding:6px 12px;border-radius:8px;white-space:nowrap}
      .crumb{font-size:12.5px;color:var(--muted);margin-bottom:10px}
      .crumb a:hover{color:var(--ink-strong);text-decoration:underline}
      h1{font-size:27px;font-weight:850;letter-spacing:-0.03em;line-height:1.3;margin-bottom:8px;color:var(--ink-strong)}
      .lead{font-size:15.5px;color:var(--ink-2);margin-bottom:18px;line-height:1.75}
      .scale{font-size:18.5px;font-weight:750;color:var(--red-soft);margin-bottom:14px}
      .card{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:18px;margin-bottom:16px}
      .pills{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
      .pill{font-size:12.5px;padding:4px 9px;border-radius:6px;background:var(--surface-2);border:1px solid var(--border);color:var(--ink-2)}
      .pill.danger{background:var(--red-bg);border-color:var(--red-border);color:var(--red-pale);font-weight:700}
      .pill.penalty{background:var(--amber-bg);border-color:var(--amber-border);color:var(--amber-soft);font-weight:700}
      .summary{font-size:16px;color:var(--ink-2);margin-bottom:16px;line-height:1.78;letter-spacing:-0.008em;display:flex;flex-direction:column;gap:11px}
      .summary p{margin:0}
      .btns{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}
      .btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:14px;font-weight:750;padding:11px 16px;border-radius:9px;cursor:pointer;font-family:inherit}
      .btn.red{background:var(--red);color:var(--on-accent);flex:1;min-width:200px;border:none}
      .btn.ghost{background:var(--surface-2);border:1px solid var(--border-strong);color:var(--ink)}
      .meta{border-top:1px solid var(--border);padding-top:12px;display:flex;flex-direction:column;gap:7px;font-size:14px;color:var(--muted)}
      .meta-row{display:flex;gap:10px}
      .meta-row strong{color:var(--ink-strong);width:44px;flex-shrink:0}
      h2{font-size:16.5px;font-weight:800;color:var(--ink-strong);margin-bottom:10px}
      ul.tips,ol.steps{padding-left:18px;color:var(--ink-2);font-size:15px;display:flex;flex-direction:column;gap:7px;line-height:1.7}
      .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-bottom:16px}
      .stat{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:12px 14px}
      .stat span{display:block;font-size:12px;color:var(--muted);margin-bottom:3px}
      .stat strong{font-size:20px;font-weight:800;color:var(--ink-strong)}
      .stat strong.red{color:var(--red-soft)}
      .list{display:flex;flex-direction:column;gap:8px}
      .item{background:var(--surface);border:1px solid var(--border);border-radius:11px;padding:13px 15px;display:flex;justify-content:space-between;align-items:center;gap:12px}
      .item:hover{border-color:var(--border-strong);background:var(--surface-2)}
      .item-main{min-width:0;flex:1}
      .item-title{font-size:15px;font-weight:750;color:var(--ink-strong);margin-bottom:3px}
      .item-meta{font-size:12.5px;color:var(--muted)}
      .item-right{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0}
      .item-scale{font-size:13px;font-weight:700;color:var(--red-soft);text-align:right}
      .tag-sm{font-size:11px;font-weight:750;padding:2px 7px;border-radius:999px;background:var(--teal-bg);color:var(--teal-soft);border:1px solid var(--teal-border)}
      .tag-sm.muted{background:var(--surface-2);color:var(--muted);border-color:var(--border-strong)}
      .rels{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}
      .rel{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:11px 12px;display:flex;flex-direction:column;gap:3px}
      .rel:hover{border-color:var(--border-strong)}
      .rel strong{font-size:14px;color:var(--ink-strong)}
      .rel span{font-size:12px;color:var(--muted)}
      .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
      .chip{font-size:12.5px;font-weight:650;padding:5px 11px;border-radius:999px;background:var(--surface);border:1px solid var(--border);color:var(--ink-2)}
      .chip:hover,.chip.on{border-color:var(--red-border);color:var(--red-pale);background:var(--red-bg)}
      .faq-item{padding:11px 0;border-top:1px solid var(--border)}
      .faq-item:first-of-type{border-top:none;padding-top:0}
      .faq-q{font-size:15px;font-weight:750;color:var(--ink-strong);margin-bottom:5px}
      .faq-a{font-size:15px;color:var(--ink-2);line-height:1.74}
      .foot{margin-top:26px;padding-top:14px;border-top:1px solid var(--border);font-size:13px;color:var(--muted);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
      .foot a{color:var(--muted);margin-right:10px}
      .foot a:hover{color:var(--ink-strong);text-decoration:underline}
      .foot a.co-link{color:var(--ink-strong);font-weight:750;margin-right:0;text-decoration:underline;text-underline-offset:2px}
      .foot a.kisa-link{color:var(--link);margin-right:0;font-weight:650}
      @media(max-width:600px){h1{font-size:23px}.summary{font-size:15.5px}.card{padding:16px}.item{flex-direction:column;align-items:flex-start}.item-right{flex-direction:row;align-items:center}}"""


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


SEO_SHORT_ALIAS_MAP = {
    "한국전력공사": "한전",
    "한국수력원자력": "한수원",
    "대한의사협회": "의협",
    "국민건강보험공단": "건보공단",
    "한국교육학술정보원": "RISS",
    "전국은행연합회": "은행연합회",
    "한국인터넷진흥원": "KISA",
    "SK텔레콤": "SKT",
}

SEO_KEEP_ASCII_TOKENS = {"RISS", "TEPS", "NKS", "VPN", "ERP", "SSO", "API", "LMS", "KISA", "USIM"}


def short_service_name(service: str, company: str) -> str:
    base = (service or company or "").strip()
    stripped = re.sub(r"\s*\([^)]*\)\s*$", "", base).strip()
    if len(stripped) >= 2:
        base = stripped
    if " · " in base and len(base) > 22:
        first = base.split(" · ")[0].strip()
        if len(first) >= 2:
            base = first
    return base[:24].strip()


def derive_short_alias(short_svc: str) -> str:
    if short_svc in SEO_SHORT_ALIAS_MAP:
        return SEO_SHORT_ALIAS_MAP[short_svc]
    if short_svc.endswith("대학교병원") and len(short_svc) >= 6:
        return short_svc[:-5] + "대병원"
    if short_svc.endswith("대학교") and len(short_svc) >= 4:
        return short_svc[:-2]
    return ""


def extract_service_detail(service: str, short_svc: str, alias: str) -> str:
    m = re.search(r"\(([^)]+)\)\s*$", (service or "").strip())
    if not m:
        return ""
    inner = m.group(1).strip()
    parts = [p.strip() for p in re.split(r"\s*·\s*", inner) if p.strip()]
    for p in parts:
        if re.fullmatch(r"[A-Za-z0-9 &.,'-]+", p) and len(p) <= 20 and p.upper() not in SEO_KEEP_ASCII_TOKENS:
            continue
        if p.startswith("구 "):
            continue
        if p.lower() in short_svc.lower() or (alias and p.lower() == alias.lower()):
            continue
        detail = p
        if len(detail) > 16:
            cut = detail[:16]
            sp = cut.rfind(" ")
            detail = cut[:sp].strip() if sp >= 7 else cut.strip()
        return detail
    return ""


def trim_description(text: str, limit: int = 152) -> str:
    clean = re.sub(r"\s+", " ", (text or "").strip())
    if len(clean) <= limit:
        return clean
    cut = clean[: limit - 1]
    sp = cut.rfind(" ")
    if sp > limit * 0.65:
        cut = cut[:sp]
    return cut.rstrip(".,· ") + "…"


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


def render_shell(
    *,
    title: str,
    page_url: str,
    meta_desc: str,
    keywords: str,
    og_type: str,
    ld: dict,
    body_html: str,
    extra_meta: str = "",
) -> str:
    return f"""<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
    <meta name="naver-site-verification" content="e645c7f3ca685d83a38488fa282579abb02d736e" />
    <meta name="google-adsense-account" content="ca-pub-2137890452718527" />
    {HOST_REDIRECT_SCRIPT}
    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2137890452718527" crossorigin="anonymous"></script>
    <script defer src="/static-visit.js"></script>
    <title>{html.escape(title)}</title>
    <link rel="canonical" href="{html.escape(page_url)}" />
    <link rel="alternate" type="application/rss+xml" title="오늘도 털렸어? 개인정보 유출 타임라인 RSS" href="{SITE_URL}/rss.xml" />
    <meta name="description" content="{html.escape(meta_desc)}" />
    <meta name="keywords" content="{html.escape(keywords)}" />
    <meta name="theme-color" content="#171c26" />
    {THEME_INIT_SCRIPT}
    <meta property="og:site_name" content="오늘도 털렸어?" />
    <meta property="og:locale" content="ko_KR" />
    <meta property="og:type" content="{html.escape(og_type)}" />
    <meta property="og:url" content="{html.escape(page_url)}" />
    <meta property="og:title" content="{html.escape(title)}" />
    <meta property="og:description" content="{html.escape(meta_desc)}" />
    <meta property="og:image" content="{SITE_URL}/og-image.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
{extra_meta}    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{html.escape(title)}" />
    <meta name="twitter:description" content="{html.escape(meta_desc)}" />
    <meta name="twitter:image" content="{SITE_URL}/og-image.png" />
{FAVICON_TAGS}
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-6EG6KWL5T0"></script>
    <script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}gtag('js',new Date());gtag('config','G-6EG6KWL5T0');</script>
    <script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
    <style>
{COMMON_STYLES}
    </style>
  </head>
  <body>
    <div class="wrap">
{body_html}
      <footer class="foot">
        <span>오늘도 털렸어? · Made by <a class="co-link" href="https://407x.dev/" target="_blank" rel="noopener noreferrer">407X</a> · 개인정보 입력·수집 0%</span>
        <span>
          <a href="/check/">유출 조회 가이드</a>
          <a href="/story/">메이킹 스토리</a>
          <a href="/about/">서비스 소개</a>
          <a href="/privacy/">개인정보처리방침</a>
          <a href="mailto:hello@407x.dev">hello@407x.dev</a>
          <a class="kisa-link" href="https://kidc.eprivacy.go.kr" target="_blank" rel="noopener noreferrer">KISA 털린 내 정보 찾기 ↗</a>
        </span>
      </footer>
    </div>
  </body>
</html>
"""


def render_breach_page(
    inc: dict,
    related: list[dict],
    total_count: int,
    valid_months: set[str],
) -> str:
    inc_id = inc["id"]
    company = inc.get("company") or ""
    service = inc.get("service") or company
    short_svc = short_service_name(service, company)
    scale = inc.get("affectedLabel") or "규모 확인 중"
    occ = inc.get("occurredDate") or ""
    ann = inc.get("announcedDate") or occ
    ym = ann[:7] if len(ann) >= 7 else ""
    ym_dot = ym.replace("-", ".")
    cat = inc.get("category") or "개인정보 유출"
    cat_slug = CATEGORY_SLUG_MAP.get(cat)
    cat_url = f"{SITE_URL}/category/{cat_slug}/" if cat_slug else f"{SITE_URL}/"
    cat_href = f"/category/{cat_slug}/" if cat_slug else "/"
    summary = inc.get("summary") or ""
    cause = inc.get("cause") or ""
    guide = inc.get("checkGuide") or ""
    official_url = inc.get("officialCheckUrl") or SITE_URL
    official_label = inc.get("officialCheckLabel") or f"{company} 공식 확인 페이지"
    link_type = inc.get("linkType") or "notice"
    article_url = inc.get("articleUrl") or ""
    article_source = inc.get("articleSource") or "원문 기사"
    hotline = inc.get("hotline") or ""
    penalty = inc.get("penalty") or ""
    items = inc.get("leakedItems") or []
    tips = inc.get("actionTips") or []
    risk_tags = inc.get("riskTags") or []

    page_url = f"{SITE_URL}/breach/{inc_id}/"
    action_kw = "조회·확인" if link_type == "lookup" else "확인·대응"
    ym_part = f" ({ym_dot})" if ym_dot else ""
    short_alias = derive_short_alias(short_svc)
    svc_detail = extract_service_detail(service, short_svc, short_alias)
    if short_alias and short_alias != short_svc and len(short_svc) + len(short_alias) <= 16:
        title_head = f"{short_svc}({short_alias})"
    else:
        title_head = short_svc
    if svc_detail and svc_detail not in title_head and len(title_head) + len(svc_detail) <= 26:
        title_subject = f"{title_head} {svc_detail}"
    else:
        title_subject = title_head
    page_title = f"{title_subject} 개인정보 유출 {action_kw}{ym_part} — 오늘도 털렸어?"
    leaked_str = ", ".join(items[:5])
    desc_subject = title_subject if (not company or short_svc in company) else f"{title_subject}({company})"
    meta_desc = trim_description(
        f"{desc_subject} 개인정보 유출({occ} 발생 · {ann} 공지·보도 · {scale}). "
        f"유출 항목: {leaked_str}. 공식 유출 확인 페이지 바로가기 및 피해 예방 방법.",
        152,
    )

    kw_candidates = [
        f"{short_svc} 개인정보 유출",
        f"{short_svc} 유출 확인",
    ]
    if short_alias and short_alias != short_svc:
        kw_candidates.extend([f"{short_alias} 개인정보 유출", f"{short_alias} 유출 확인"])
    if svc_detail:
        kw_candidates.append(f"{short_alias or short_svc} {svc_detail} 유출")
    kw_candidates.extend(
        [
            f"{company} 개인정보 유출",
            f"{company} 유출 조회",
            "개인정보 유출 확인",
            "오늘도 털렸어",
            "털린 내 정보 찾기",
            *risk_tags,
        ]
    )
    keywords = ", ".join(dict.fromkeys(k for k in kw_candidates if k.strip()))

    ld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "오늘도 털렸어?", "item": f"{SITE_URL}/"},
                    {"@type": "ListItem", "position": 2, "name": cat, "item": cat_url},
                    {"@type": "ListItem", "position": 3, "name": f"{short_svc} 개인정보 유출", "item": page_url},
                ],
            },
            {
                "@type": "NewsArticle",
                "headline": f"{service} 개인정보 유출 ({scale})",
                "description": meta_desc,
                "datePublished": f"{ann}T09:00:00+09:00",
                "dateModified": f"{ann}T09:00:00+09:00",
                "articleSection": cat,
                "inLanguage": "ko-KR",
                "mainEntityOfPage": {"@type": "WebPage", "@id": page_url},
                "image": [f"{SITE_URL}/og-image.png"],
                "author": {"@type": "Organization", "name": "오늘도 털렸어?", "url": f"{SITE_URL}/"},
                "publisher": {
                    "@type": "Organization",
                    "name": "오늘도 털렸어?",
                    "url": f"{SITE_URL}/",
                    "logo": {"@type": "ImageObject", "url": f"{SITE_URL}/icons/app-icon-512.png"},
                },
            },
            {
                "@type": "FAQPage",
                "mainEntity": [
                    {
                        "@type": "Question",
                        "name": f"{short_svc} 개인정보 유출 여부는 어떻게 확인하나요?",
                        "acceptedAnswer": {
                            "@type": "Answer",
                            "text": guide or f"{official_label}에서 직접 확인할 수 있습니다.",
                        },
                    },
                    {
                        "@type": "Question",
                        "name": f"{short_svc}에서 어떤 개인정보가 유출되었나요?",
                        "acceptedAnswer": {
                            "@type": "Answer",
                            "text": f"{scale} 규모로 {leaked_str} 등이 유출되었거나 유출 가능성이 확인되었습니다.",
                        },
                    },
                ],
            },
        ],
    }

    extra_meta = (
        f'    <meta property="article:published_time" content="{html.escape(ann)}T09:00:00+09:00" />\n'
        f'    <meta property="article:modified_time" content="{html.escape(ann)}T09:00:00+09:00" />\n'
        f'    <meta property="article:section" content="{html.escape(cat)}" />\n'
    )

    pills_html = "".join(
        f'<span class="pill{" danger" if is_danger(it) else ""}">{html.escape(it)}</span>'
        for it in items
    )
    summary_html = "".join(f"<p>{html.escape(p)}</p>" for p in split_summary_paragraphs(summary))
    penalty_html = f'<span class="pill penalty">{html.escape(penalty)}</span>' if penalty else ""
    tips_html = "".join(f"<li>{html.escape(t)}</li>" for t in tips)
    related_html = "".join(
        f'<a class="rel" href="/breach/{html.escape(r["id"])}/">'
        f'<strong>{html.escape(r.get("service") or r.get("company") or "")}</strong>'
        f'<span>{html.escape(r.get("announcedDate") or r.get("occurredDate") or "")} · {html.escape(r.get("affectedLabel") or "")}</span>'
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
        f'<div class="meta-row"><strong>상담</strong><span><a href="tel:{html.escape(hotline)}" style="color:var(--link);text-decoration:underline">{html.escape(hotline)}</a></span></div>'
        if hotline
        else ""
    )
    month_chip = (
        f'<a class="chip" href="/monthly/{html.escape(ym)}/">{html.escape(ym_dot)}월 유출 전체 보기 →</a>'
        if ym in valid_months
        else ""
    )

    body_html = f"""      <header class="top">
        <a class="brand" href="/">오늘도 털렸어<span>?</span></a>
        <div class="top-r">
          <button type="button" class="tbtn" id="theme-toggle-btn">☀️ 라이트</button>
          <a class="back" href="/">전체 {total_count}건 타임라인 →</a>
        </div>
      </header>
      <div class="crumb"><a href="/">홈</a> › <a href="{html.escape(cat_href)}">{html.escape(cat)}</a> › {html.escape(company)}</div>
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
      <section style="margin-top:20px">
        <h2>관련 개인정보 유출 사건</h2>
        <div class="rels">{related_html}</div>
        <div class="chips" style="margin-top:12px">
          <a class="chip" href="{html.escape(cat_href)}">{html.escape(cat)} 유출 전체 보기 →</a>
          {month_chip}
          <a class="chip" href="/check/">내 개인정보 유출 통합 조회 방법 →</a>
        </div>
      </section>"""

    return render_shell(
        title=page_title,
        page_url=page_url,
        meta_desc=meta_desc,
        keywords=keywords,
        og_type="article",
        ld=ld,
        body_html=body_html,
        extra_meta=extra_meta,
    )


def render_incident_rows(items: list[dict]) -> str:
    rows: list[str] = []
    for inc in items:
        svc = inc.get("service") or inc.get("company") or ""
        occ = inc.get("occurredDate") or ""
        ann = inc.get("announcedDate") or occ
        cat = inc.get("category") or ""
        scale = inc.get("affectedLabel") or "규모 확인 중"
        lt = inc.get("linkType") or "notice"
        badge = (
            '<span class="tag-sm">직접 조회</span>'
            if lt == "lookup"
            else '<span class="tag-sm muted">공식 공지</span>'
            if lt == "notice"
            else '<span class="tag-sm muted">안내</span>'
        )
        rows.append(
            f'<a class="item" href="/breach/{html.escape(inc["id"])}/">'
            f'<div class="item-main">'
            f'<div class="item-title">{html.escape(svc)}</div>'
            f'<div class="item-meta">보도 {html.escape(ann)} · 발생 {html.escape(occ)} · {html.escape(cat)}</div>'
            f"</div>"
            f'<div class="item-right"><span class="item-scale">{html.escape(scale)}</span>{badge}</div>'
            f"</a>"
        )
    return "\n          ".join(rows)


def render_category_page(
    cat_name: str,
    slug: str,
    heading: str,
    lead: str,
    cat_incidents: list[dict],
    total_count: int,
) -> str:
    page_url = f"{SITE_URL}/category/{slug}/"
    page_title = f"{heading} ({len(cat_incidents)}건) — 오늘도 털렸어?"
    meta_desc = trim_description(
        f"{lead} 총 {len(cat_incidents)}건의 국내 {cat_name} 유출 사건 발생일·유출 항목·공식 조회 페이지를 한눈에 확인하세요.",
        152,
    )
    keywords = f"{cat_name} 개인정보 유출, {heading}, 개인정보 유출 확인, 개인정보 유출 조회, 오늘도 털렸어"

    lookup_cnt = sum(1 for x in cat_incidents if x.get("linkType") == "lookup")
    notice_cnt = sum(1 for x in cat_incidents if x.get("linkType") == "notice")
    top_risks = [tag for tag, _ in Counter(t for x in cat_incidents for t in (x.get("riskTags") or [])).most_common(4)]

    ld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "오늘도 털렸어?", "item": f"{SITE_URL}/"},
                    {"@type": "ListItem", "position": 2, "name": cat_name, "item": page_url},
                ],
            },
            {
                "@type": "CollectionPage",
                "name": heading,
                "url": page_url,
                "description": meta_desc,
                "inLanguage": "ko-KR",
                "mainEntity": {
                    "@type": "ItemList",
                    "numberOfItems": len(cat_incidents),
                    "itemListElement": [
                        {
                            "@type": "ListItem",
                            "position": i,
                            "name": f"{x.get('service') or x.get('company')} 개인정보 유출",
                            "url": f"{SITE_URL}/breach/{x['id']}/",
                        }
                        for i, x in enumerate(cat_incidents[:50], start=1)
                    ],
                },
            },
        ],
    }

    cat_chips = "".join(
        f'<a class="chip{" on" if s == slug else ""}" href="/category/{s}/">{html.escape(n)}</a>'
        for n, s, _, _ in CATEGORIES
    )
    risk_pills = "".join(f'<span class="pill danger">{html.escape(r)}</span>' for r in top_risks)

    body_html = f"""      <header class="top">
        <a class="brand" href="/">오늘도 털렸어<span>?</span></a>
        <div class="top-r">
          <button type="button" class="tbtn" id="theme-toggle-btn">☀️ 라이트</button>
          <a class="back" href="/">전체 {total_count}건 타임라인 →</a>
        </div>
      </header>
      <div class="crumb"><a href="/">홈</a> › 업종별 유출 › {html.escape(cat_name)}</div>
      <h1>{html.escape(heading)}</h1>
      <p class="lead">{html.escape(lead)}</p>
      <div class="stats">
        <div class="stat"><span>{html.escape(cat_name)} 유출 건수</span><strong class="red">{len(cat_incidents)}건</strong></div>
        <div class="stat"><span>전용 조회 페이지</span><strong>{lookup_cnt}건</strong></div>
        <div class="stat"><span>공식 공지 원문</span><strong>{notice_cnt}건</strong></div>
      </div>
      {f'<div class="pills">{risk_pills}</div>' if risk_pills else ''}
      <section style="margin-bottom:22px">
        <h2>{html.escape(cat_name)} 최신 유출 목록 ({len(cat_incidents)}건)</h2>
        <div class="list">
          {render_incident_rows(cat_incidents)}
        </div>
      </section>
      <section class="card">
        <h2>다른 업종별 개인정보 유출 보기</h2>
        <div class="chips">{cat_chips}<a class="chip" href="/check/">통합 유출 조회 가이드</a></div>
      </section>"""

    return render_shell(
        title=page_title,
        page_url=page_url,
        meta_desc=meta_desc,
        keywords=keywords,
        og_type="website",
        ld=ld,
        body_html=body_html,
    )


def render_monthly_page(
    ym: str,
    month_incidents: list[dict],
    all_months: list[str],
    total_count: int,
) -> str:
    y, m = ym.split("-")
    m_int = int(m)
    page_url = f"{SITE_URL}/monthly/{ym}/"
    heading = f"{y}년 {m_int}월 국내 개인정보 유출 총정리"
    page_title = f"{heading} ({len(month_incidents)}건) — 오늘도 털렸어?"
    sample_names = ", ".join(short_service_name(x.get("service", ""), x.get("company", "")) for x in month_incidents[:5])
    meta_desc = trim_description(
        f"{y}년 {m_int}월 공지·보도된 국내 개인정보 유출 사건 {len(month_incidents)}건({sample_names} 등)을 최신순으로 정리했습니다. 기업별 공식 유출 조회 링크 제공.",
        152,
    )
    keywords = f"{y}년 {m_int}월 개인정보 유출, {y}년 개인정보 유출 목록, 개인정보 유출 정리, 개인정보 유출 확인, 오늘도 털렸어"

    lookup_cnt = sum(1 for x in month_incidents if x.get("linkType") == "lookup")
    major_cnt = sum(1 for x in month_incidents if x.get("tier") == "major")

    ld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "오늘도 털렸어?", "item": f"{SITE_URL}/"},
                    {"@type": "ListItem", "position": 2, "name": f"{y}년 {m_int}월 유출 정리", "item": page_url},
                ],
            },
            {
                "@type": "CollectionPage",
                "name": heading,
                "url": page_url,
                "description": meta_desc,
                "inLanguage": "ko-KR",
                "mainEntity": {
                    "@type": "ItemList",
                    "numberOfItems": len(month_incidents),
                    "itemListElement": [
                        {
                            "@type": "ListItem",
                            "position": i,
                            "name": f"{x.get('service') or x.get('company')} 개인정보 유출",
                            "url": f"{SITE_URL}/breach/{x['id']}/",
                        }
                        for i, x in enumerate(month_incidents[:60], start=1)
                    ],
                },
            },
        ],
    }

    month_chips = "".join(
        f'<a class="chip{" on" if mo == ym else ""}" href="/monthly/{mo}/">{mo.replace("-", ".")}월</a>'
        for mo in all_months
    )
    cat_chips = "".join(
        f'<a class="chip" href="/category/{s}/">{html.escape(n)}</a>'
        for n, s, _, _ in CATEGORIES
    )

    body_html = f"""      <header class="top">
        <a class="brand" href="/">오늘도 털렸어<span>?</span></a>
        <div class="top-r">
          <button type="button" class="tbtn" id="theme-toggle-btn">☀️ 라이트</button>
          <a class="back" href="/">전체 {total_count}건 타임라인 →</a>
        </div>
      </header>
      <div class="crumb"><a href="/">홈</a> › 월별 유출 정리 › {html.escape(y)}년 {m_int}월</div>
      <h1>{html.escape(heading)}</h1>
      <p class="lead">{html.escape(y)}년 {m_int}월 기준 공지·보도된 국내 주요 개인정보 유출 사건 {len(month_incidents)}건을 최신순으로 모았습니다. 각 기업을 누르면 유출 항목과 공식 조회 페이지로 바로 이동합니다.</p>
      <div class="stats">
        <div class="stat"><span>{m_int}월 유출 건수</span><strong class="red">{len(month_incidents)}건</strong></div>
        <div class="stat"><span>주요 사건</span><strong>{major_cnt}건</strong></div>
        <div class="stat"><span>전용 조회 제공</span><strong>{lookup_cnt}건</strong></div>
      </div>
      <section style="margin-bottom:22px">
        <h2>{html.escape(y)}.{html.escape(m)} 유출 타임라인 ({len(month_incidents)}건)</h2>
        <div class="list">
          {render_incident_rows(month_incidents)}
        </div>
      </section>
      <section class="card">
        <h2>다른 월별 유출 총정리</h2>
        <div class="chips">{month_chips}</div>
        <h2 style="margin-top:16px">업종별 개인정보 유출 보기</h2>
        <div class="chips">{cat_chips}<a class="chip" href="/check/">통합 유출 조회 가이드</a></div>
      </section>"""

    return render_shell(
        title=page_title,
        page_url=page_url,
        meta_desc=meta_desc,
        keywords=keywords,
        og_type="website",
        ld=ld,
        body_html=body_html,
    )


def render_check_guide_page(incidents_sorted: list[dict], all_months: list[str]) -> str:
    page_url = f"{SITE_URL}/check/"
    lookup_list = [x for x in incidents_sorted if x.get("linkType") == "lookup"]
    notice_list = [x for x in incidents_sorted if x.get("linkType") == "notice"][:30]

    page_title = "내 개인정보 유출 확인·조회 방법 총정리 (공식 링크 모음) — 오늘도 털렸어?"
    meta_desc = trim_description(
        f"개인정보 입력 없이 내 정보 유출 여부를 안전하게 확인하는 방법. KISA 털린 내 정보 찾기·엠세이퍼·어카운트인포 및 전용 조회 페이지 운영 기업 {len(lookup_list)}곳 바로가기.",
        152,
    )
    keywords = "개인정보 유출 확인, 개인정보 유출 조회 방법, 털린 내 정보 찾기, 내 정보 유출 확인, 엠세이퍼, 어카운트인포, 스미싱 구별, 오늘도 털렸어"

    faqs = [
        (
            "내 개인정보가 유출되었는지 가장 안전하게 확인하는 방법은 무엇인가요?",
            "문자·이메일에 포함된 단축 URL은 누르지 말고, 해당 기업 공식 앱·홈페이지의 유출 여부 조회 페이지나 KISA '털린 내 정보 찾기(kidc.eprivacy.go.kr)'에서 직접 확인해야 합니다.",
        ),
        (
            "오늘도 털렸어?에 내 이름이나 전화번호를 입력해야 하나요?",
            "아니요. 오늘도 털렸어?는 2차 유출 우려를 없애기 위해 어떠한 개인정보도 입력받지 않으며, 검증된 각 기업의 공식 조회·공지 페이지와 정부 공식 서비스로만 연결합니다.",
        ),
        (
            "유출이 확인되면 가장 먼저 무엇을 해야 하나요?",
            "① 해당 서비스와 같은 비밀번호를 쓰는 타 사이트 비밀번호 즉시 변경 및 2단계 인증 설정, ② 주민번호·신분증 유출 시 엠세이퍼(휴대폰 가입 제한)·어카운트인포(비대면 계좌개설 차단) 신청, ③ 카드·계좌 정보 유출 시 카드 재발급 및 비밀번호 변경을 권장합니다.",
        ),
        (
            "유출 안내 문자나 보상금 안내 링크를 받았는데 눌러도 되나요?",
            "대규모 유출 사고 직후에는 기업·금융기관·수사기관을 사칭한 스미싱 문자가 급증합니다. 문자 속 링크로 앱을 설치하거나 인증번호·계좌 비밀번호를 입력하는 요구는 100% 사기이므로 절대 응하지 마세요.",
        ),
    ]

    ld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "오늘도 털렸어?", "item": f"{SITE_URL}/"},
                    {"@type": "ListItem", "position": 2, "name": "내 개인정보 유출 확인·조회 방법", "item": page_url},
                ],
            },
            {
                "@type": "FAQPage",
                "mainEntity": [
                    {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}}
                    for q, a in faqs
                ],
            },
        ],
    }

    hubs_html = "".join(
        f'<a class="rel" href="{html.escape(url)}" target="_blank" rel="noopener noreferrer">'
        f"<strong>{html.escape(name)} ↗</strong>"
        f"<span>{html.escape(desc)} ({html.escape(dom)})</span></a>"
        for name, desc, url, dom in OFFICIAL_HUBS
    )
    faq_html = "".join(
        f'<div class="faq-item"><div class="faq-q">Q. {html.escape(q)}</div><div class="faq-a">{html.escape(a)}</div></div>'
        for q, a in faqs
    )
    cat_chips = "".join(
        f'<a class="chip" href="/category/{s}/">{html.escape(n)}</a>'
        for n, s, _, _ in CATEGORIES
    )
    latest_month_chip = (
        f'<a class="chip" href="/monthly/{all_months[0]}/">{all_months[0].replace("-", ".")}월 유출 총정리</a>'
        if all_months
        else ""
    )

    body_html = f"""      <header class="top">
        <a class="brand" href="/">오늘도 털렸어<span>?</span></a>
        <div class="top-r">
          <button type="button" class="tbtn" id="theme-toggle-btn">☀️ 라이트</button>
          <a class="back" href="/">전체 {len(incidents_sorted)}건 타임라인 →</a>
        </div>
      </header>
      <div class="crumb"><a href="/">홈</a> › 내 개인정보 유출 확인·조회 방법</div>
      <h1>내 개인정보 유출 확인·조회 방법 총정리</h1>
      <p class="lead">개인정보를 직접 입력하지 않고 안전하게 내 정보 유출 여부를 점검하는 3단계 방법과, 정부 공식 통합 점검 서비스 및 전용 조회 페이지를 운영하는 국내 기업 {len(lookup_list)}곳을 한곳에 모았습니다.</p>

      <section class="card">
        <h2>안전한 유출 확인 3단계 원칙</h2>
        <ol class="steps">
          <li><strong>문자·메일 링크 클릭 금지:</strong> 유출 안내·보상금 단축 URL은 스미싱일 수 있으므로 반드시 공식 앱이나 아래 검증된 공식 페이지로 직접 접속하세요.</li>
          <li><strong>기업 전용 조회 → 정부 통합 점검 순서로 확인:</strong> 자주 쓰는 서비스의 전용 유출 조회 페이지에서 먼저 확인한 뒤, KISA ‘털린 내 정보 찾기’에서 다크웹 계정 유출 여부를 추가 점검하세요.</li>
          <li><strong>유출 항목별 즉시 차단:</strong> 비밀번호 유출 시 동일 비밀번호 변경, 주민번호·신분증 유출 시 엠세이퍼·어카운트인포 차단, 통관부호 유출 시 유니패스 재발급을 바로 진행하세요.</li>
        </ol>
      </section>

      <section style="margin-bottom:22px">
        <h2>정부·공공 공식 무료 통합 점검 서비스 5선</h2>
        <div class="rels">{hubs_html}</div>
      </section>

      <section style="margin-bottom:22px">
        <h2>전용 유출 여부 조회 페이지 운영 기업 ({len(lookup_list)}곳)</h2>
        <p class="lead" style="margin-bottom:12px">아래 기업들은 공식 사이트에 개별 유출 여부 조회 기능을 제공하고 있습니다. 항목을 누르면 조회 방법과 공식 링크로 바로 연결됩니다.</p>
        <div class="list">
          {render_incident_rows(lookup_list)}
        </div>
      </section>

      <section style="margin-bottom:22px">
        <h2>최근 공식 공지 원문 확인 가능 주요 기업 ({len(notice_list)}곳)</h2>
        <div class="list">
          {render_incident_rows(notice_list)}
        </div>
      </section>

      <section class="card">
        <h2>자주 묻는 질문 (FAQ)</h2>
        {faq_html}
      </section>

      <section class="card">
        <h2>업종별 · 월별 개인정보 유출 모아보기</h2>
        <div class="chips">{latest_month_chip}{cat_chips}</div>
      </section>"""

    return render_shell(
        title=page_title,
        page_url=page_url,
        meta_desc=meta_desc,
        keywords=keywords,
        og_type="website",
        ld=ld,
        body_html=body_html,
    )


def main() -> None:
    incidents = json.loads(INCIDENTS_PATH.read_text(encoding="utf-8"))
    incidents_sorted = sorted(
        incidents,
        key=lambda x: (x.get("announcedDate") or "", x.get("occurredDate") or ""),
        reverse=True,
    )

    latest_date = max(
        (x.get("announcedDate") or x.get("occurredDate") or "2026-12-22" for x in incidents_sorted),
        default="2026-12-22",
    )
    now_kst = dt.datetime.now(KST)
    total_inc = len(incidents_sorted)

    # Group by announced month (generate rich monthly hub pages for months with >= 3 incidents)
    month_buckets: dict[str, list[dict]] = {}
    for inc in incidents_sorted:
        ym = (inc.get("announcedDate") or inc.get("occurredDate") or "")[:7]
        if re.match(r"^20\d{2}-\d{2}$", ym):
            month_buckets.setdefault(ym, []).append(inc)
    valid_months_list = sorted(
        [ym for ym, rows in month_buckets.items() if len(rows) >= 3],
        reverse=True,
    )
    valid_months_set = set(valid_months_list)

    # 1. robots.txt (explicitly allow Naver Yeti & exclude /boadmin)
    robots_txt = (
        "User-agent: Yeti\n"
        "Allow: /\n"
        "Disallow: /boadmin\n"
        "Disallow: /boadmin/\n"
        "\n"
        "User-agent: *\n"
        "Allow: /\n"
        "Disallow: /boadmin\n"
        "Disallow: /boadmin/\n"
        "\n"
        f"Sitemap: {SITE_URL}/sitemap.xml\n"
    )
    (PUBLIC_DIR / "robots.txt").write_text(robots_txt, encoding="utf-8", newline="\n")

    # 2. IndexNow key file
    (PUBLIC_DIR / f"{INDEXNOW_KEY}.txt").write_text(INDEXNOW_KEY, encoding="utf-8", newline="\n")

    # 3. Static SEO landing pages (/breach/<id>/index.html)
    BREACH_DIR.mkdir(parents=True, exist_ok=True)
    for idx, inc in enumerate(incidents_sorted):
        seen_ids = {inc["id"]}
        related: list[dict] = []

        for neighbor_idx in (idx - 1, idx + 1):
            if 0 <= neighbor_idx < total_inc:
                cand = incidents_sorted[neighbor_idx]
                if cand["id"] not in seen_ids:
                    related.append(cand)
                    seen_ids.add(cand["id"])

        same_cat = [
            x for x in incidents_sorted
            if x["id"] not in seen_ids and x.get("category") == inc.get("category")
        ]
        for cand in same_cat[:3]:
            related.append(cand)
            seen_ids.add(cand["id"])

        for cand in incidents_sorted:
            if len(related) >= 6:
                break
            if cand["id"] not in seen_ids:
                related.append(cand)
                seen_ids.add(cand["id"])

        out_dir = BREACH_DIR / inc["id"]
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "index.html").write_text(
            render_breach_page(inc, related, total_inc, valid_months_set),
            encoding="utf-8",
            newline="\n",
        )

    # 4. Category hub pages (/category/<slug>/index.html)
    CATEGORY_DIR.mkdir(parents=True, exist_ok=True)
    cat_sitemap_entries: list[str] = []
    for cat_name, slug, heading, lead in CATEGORIES:
        cat_rows = [x for x in incidents_sorted if x.get("category") == cat_name]
        if not cat_rows:
            continue
        out_dir = CATEGORY_DIR / slug
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "index.html").write_text(
            render_category_page(cat_name, slug, heading, lead, cat_rows, total_inc),
            encoding="utf-8",
            newline="\n",
        )
        cat_lm = cat_rows[0].get("announcedDate") or latest_date
        cat_sitemap_entries.append(
            "  <url>\n"
            f"    <loc>{SITE_URL}/category/{slug}/</loc>\n"
            f"    <lastmod>{xml_escape(cat_lm)}</lastmod>\n"
            "    <changefreq>daily</changefreq>\n"
            "    <priority>0.85</priority>\n"
            "  </url>"
        )

    # 5. Monthly hub pages (/monthly/<YYYY-MM>/index.html)
    MONTHLY_DIR.mkdir(parents=True, exist_ok=True)
    month_sitemap_entries: list[str] = []
    for ym in valid_months_list:
        m_rows = month_buckets[ym]
        out_dir = MONTHLY_DIR / ym
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "index.html").write_text(
            render_monthly_page(ym, m_rows, valid_months_list, total_inc),
            encoding="utf-8",
            newline="\n",
        )
        m_lm = m_rows[0].get("announcedDate") or latest_date
        month_sitemap_entries.append(
            "  <url>\n"
            f"    <loc>{SITE_URL}/monthly/{ym}/</loc>\n"
            f"    <lastmod>{xml_escape(m_lm)}</lastmod>\n"
            "    <changefreq>daily</changefreq>\n"
            "    <priority>0.8</priority>\n"
            "  </url>"
        )

    # 6. Master check guide page (/check/index.html)
    CHECK_DIR.mkdir(parents=True, exist_ok=True)
    (CHECK_DIR / "index.html").write_text(
        render_check_guide_page(incidents_sorted, valid_months_list),
        encoding="utf-8",
        newline="\n",
    )

    # 7. sitemap.xml
    sitemap_entries = [
        "  <url>\n"
        f"    <loc>{SITE_URL}/</loc>\n"
        f"    <lastmod>{latest_date}</lastmod>\n"
        "    <changefreq>daily</changefreq>\n"
        "    <priority>1.0</priority>\n"
        "  </url>",
        "  <url>\n"
        f"    <loc>{SITE_URL}/check/</loc>\n"
        f"    <lastmod>{latest_date}</lastmod>\n"
        "    <changefreq>daily</changefreq>\n"
        "    <priority>0.9</priority>\n"
        "  </url>",
        *cat_sitemap_entries,
        *month_sitemap_entries,
        "  <url>\n"
        f"    <loc>{SITE_URL}/story/</loc>\n"
        f"    <lastmod>{latest_date}</lastmod>\n"
        "    <changefreq>weekly</changefreq>\n"
        "    <priority>0.7</priority>\n"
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

    # 8. rss.xml pointing to canonical /breach/<id>/ pages (latest 50 items for fast Naver/RSS ingestion)
    rss_items: list[str] = []
    for inc in incidents_sorted[:50]:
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

    # 9. Organization + WebSite + ItemList + FAQPage JSON-LD & <noscript> in index.html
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
                "@type": "Organization",
                "@id": f"{SITE_URL}/#organization",
                "name": "오늘도 털렸어?",
                "alternateName": ["오늘도 털렸어", "Today Leaked", "407X"],
                "url": f"{SITE_URL}/",
                "email": "hello@407x.dev",
                "parentOrganization": {
                    "@type": "Organization",
                    "name": "407X",
                    "url": "https://407x.dev/",
                    "email": "hello@407x.dev",
                },
                "logo": {
                    "@type": "ImageObject",
                    "@id": f"{SITE_URL}/#logo",
                    "url": f"{SITE_URL}/icons/app-icon-512.png",
                    "contentUrl": f"{SITE_URL}/icons/app-icon-512.png",
                    "width": 512,
                    "height": 512,
                    "caption": "오늘도 털렸어?",
                },
                "image": {"@id": f"{SITE_URL}/#logo"},
            },
            {
                "@type": "WebSite",
                "@id": f"{SITE_URL}/#website",
                "name": "오늘도 털렸어?",
                "alternateName": ["오늘도 털렸어", "Today Leaked"],
                "url": f"{SITE_URL}/",
                "inLanguage": "ko-KR",
                "publisher": {"@id": f"{SITE_URL}/#organization"},
                "description": f"2025년부터 현재까지 국내 주요 개인정보 유출 사건 {total_inc}건을 최신순으로 정리하고 각 기업 공식 확인 페이지와 정부 통합 점검 서비스로 연결하는 웹서비스입니다.",
                "potentialAction": {
                    "@type": "SearchAction",
                    "target": f"{SITE_URL}/?q={{search_term_string}}",
                    "query-input": "required name=search_term_string",
                },
            },
            {
                "@type": "ItemList",
                "name": "국내 주요 개인정보 유출 최신 타임라인",
                "numberOfItems": total_inc,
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
                            "text": f"SKT, 쿠팡, 롯데온, 페이코, 스마일게이트, 메이크샵, 티빙, 예스24 등 총 {total_inc}건의 국내 주요 기업·기관 개인정보 유출 사건의 발생일, 공지일, 유출 항목 및 대응 요령을 최신순으로 정리해 제공합니다.",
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

    hub_nav_links = (
        '          <a href="/check/">내 개인정보 유출 확인·조회 방법</a> · '
        + '<a href="/story/">메이킹 스토리</a> · '
        + '<a href="/about/">서비스 소개</a> · '
        + " · ".join(f'<a href="/category/{s}/">{html.escape(n)} 유출</a>' for n, s, _, _ in CATEGORIES)
        + (" · " + " · ".join(f'<a href="/monthly/{mo}/">{mo.replace("-", ".")}월 정리</a>' for mo in valid_months_list[:4]) if valid_months_list else "")
    )

    li_html = "\n".join(
        f'          <li><a href="/breach/{html.escape(inc["id"])}/"><strong>{html.escape(inc.get("company", ""))}</strong> '
        f"({html.escape(inc.get('service', ''))}) — {html.escape(inc.get('announcedDate', ''))} · "
        f"{html.escape(inc.get('affectedLabel') or '')}</a>: {html.escape(trim_description(inc.get('summary', ''), 120))}</li>"
        for inc in incidents_sorted[:40]
    )

    noscript_block = (
        "      <!-- SEO_AUTO_NOSCRIPT_START -->\n"
        '      <main style="max-width:960px;margin:0 auto;padding:24px 18px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;line-height:1.65;color:#d6dce7;background:#171c26;">\n'
        '        <h1 style="margin:0 0 8px;font-size:24px;color:#e6ebf3;">오늘도 털렸어? — 2025~2026 국내 개인정보 유출 타임라인 &amp; 공식 확인 허브</h1>\n'
        f'        <p style="margin:0 0 14px;color:#94a0b6;">국내 주요 개인정보 유출 사건 {total_inc}건을 최신순으로 정리하고, 개인정보 입력 없이 각 기업 공식 확인 페이지와 KISA 털린 내 정보 찾기·엠세이퍼로 바로 연결합니다. (운영: 407X · leakedtoday.com)</p>\n'
        f'        <nav style="margin:0 0 16px;font-size:13px;line-height:1.9;">{hub_nav_links}</nav>\n'
        '        <ul style="padding-left:18px;margin:0;font-size:13.5px;line-height:1.7;">\n'
        f"{li_html}\n"
        "        </ul>\n"
        "      </main>\n"
        "      <!-- SEO_AUTO_NOSCRIPT_END -->"
    )

    index_text = INDEX_HTML.read_text(encoding="utf-8")
    index_text = re.sub(
        r"    <!-- SEO_AUTO_HEAD_START -->.*?<!-- SEO_AUTO_HEAD_END -->",
        lambda _: head_block,
        index_text,
        flags=re.DOTALL,
    )
    index_text = re.sub(
        r"[ \t]*<!-- SEO_AUTO_NOSCRIPT_START -->.*?<!-- SEO_AUTO_NOSCRIPT_END -->",
        lambda _: noscript_block,
        index_text,
        flags=re.DOTALL,
    )
    INDEX_HTML.write_text(index_text, encoding="utf-8", newline="\n")

    print(
        f"Generated {total_inc} breach pages + {len(cat_sitemap_entries)} category hubs + "
        f"{len(month_sitemap_entries)} monthly hubs + /check/ guide "
        f"({len(sitemap_entries)} sitemap URLs, latest={latest_date})."
    )


if __name__ == "__main__":
    main()
