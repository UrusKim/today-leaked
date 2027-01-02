const RTDB_ROOT =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked';
const RTDB_BASE = `${RTDB_ROOT}/visits`;

export interface VisitStats {
  today: number;
  total: number;
}

function formatKstTimestamp(ms: number): string {
  const kst = new Date(ms + 9 * 60 * 60 * 1000).toISOString();
  return `${kst.slice(0, 10).replace(/-/g, '.')} ${kst.slice(11, 16)}`;
}

function normalizeKstDisplay(raw: unknown): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1_700_000_000_000) {
    return formatKstTimestamp(raw);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const directMatch = trimmed.match(/^(\d{4})[.-](\d{2})[.-](\d{2})[ T](\d{2}):(\d{2})/);
    if (directMatch && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(trimmed)) {
      const [, y, mo, d, hh, mm] = directMatch;
      return `${y}.${mo}.${d} ${hh}:${mm}`;
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      return formatKstTimestamp(parsed);
    }
  }
  return null;
}

export async function fetchLastCheckedAt(): Promise<string | null> {
  try {
    const res = await fetch(`${RTDB_ROOT}/meta/lastCheckedAt.json`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return normalizeKstDisplay(data);
  } catch {
    return null;
  }
}

function getKstDateString(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function getOrCreateVisitorId(): string {
  const key = 'today-leaked:visitorId';
  let id = localStorage.getItem(key);
  if (!id || id.length < 8) {
    id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `v-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

const ENTRY_SOURCE_KEY = 'today-leaked:entry_source';
const LAST_SOURCE_KEY = 'today-leaked:last_source';
const VTAG_SALT = 'today-leaked:vtag:v1:';

export interface VisitorSignalContext {
  visitorTag: string;
  source: string;
  visitDays: number;
}

async function shortSha256Hex(input: string, len = 8): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, len);
    }
  } catch {
    // fallback below
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, len);
}

function isNonDirectSource(src: string): boolean {
  return Boolean(src && !src.startsWith('direct:'));
}

function rememberTrafficSource(sourceKey: string): string {
  if (!sourceKey) return 'direct:desktop';
  try {
    const prevSession = sessionStorage.getItem(ENTRY_SOURCE_KEY) || '';
    const effective =
      !isNonDirectSource(sourceKey) && isNonDirectSource(prevSession)
        ? prevSession
        : sourceKey;
    sessionStorage.setItem(ENTRY_SOURCE_KEY, effective);
    if (isNonDirectSource(effective) || !localStorage.getItem(LAST_SOURCE_KEY)) {
      localStorage.setItem(LAST_SOURCE_KEY, effective);
    }
    return effective;
  } catch {
    return sourceKey;
  }
}

export async function getVisitorSignalContext(): Promise<VisitorSignalContext> {
  let visitorId = '';
  let visitDays = 1;
  let source = '';
  try {
    visitorId = getOrCreateVisitorId();
    let dayMarks = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('today-leaked:visited:')) dayMarks++;
    }
    visitDays = Math.max(1, dayMarks);
    source =
      sessionStorage.getItem(ENTRY_SOURCE_KEY) ||
      localStorage.getItem(LAST_SOURCE_KEY) ||
      '';
  } catch {
    // ignore storage errors
  }
  if (!source) {
    source = detectTrafficSourceKey();
  }
  const visitorTag = visitorId ? await shortSha256Hex(`${VTAG_SALT}${visitorId}`, 8) : '';
  return { visitorTag, source, visitDays };
}

declare global {
  interface Window {
    __tlAttr?: { r?: string; from?: string } | null;
  }
}

function sanitizeSourceSegment(raw: string, maxLen = 40): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\./g, '_')
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, maxLen);
}

function extractHost(urlStr: string): string {
  if (!urlStr) return '';
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    if (h) return h;
  } catch {
    // fallback for custom schemes such as android-app:// in Safari/WebView
  }
  const m = urlStr.match(/^[a-z0-9+.-]+:\/\/([^/?#:]+)/i);
  return m ? m[1].toLowerCase() : '';
}

function isSelfHost(host: string): boolean {
  const selfHost = window.location.hostname.toLowerCase();
  return (
    !host ||
    host === selfHost ||
    host === 'today-leaked.web.app' ||
    host === 'today-leaked.firebaseapp.com' ||
    host === 'leakedtoday.com' ||
    host === 'www.leakedtoday.com'
  );
}

function consumeRedirectAttr(): { r: string; from: string } {
  const attr = { r: '', from: '' };
  if (window.__tlAttr) {
    attr.r = window.__tlAttr.r || '';
    attr.from = window.__tlAttr.from || '';
    window.__tlAttr = null;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    let modified = false;
    if (params.has('_r')) {
      if (!attr.r) attr.r = params.get('_r') || '';
      params.delete('_r');
      modified = true;
    }
    if (params.has('_from')) {
      if (!attr.from) attr.from = params.get('_from') || '';
      params.delete('_from');
      modified = true;
    }
    if (modified) {
      const nextSearch = params.toString();
      const cleanUrl =
        window.location.pathname +
        (nextSearch ? `?${nextSearch}` : '') +
        window.location.hash;
      window.history.replaceState(null, '', cleanUrl);
    }
  } catch {
    // ignore history errors
  }
  return attr;
}

function detectBotKey(): string | null {
  try {
    if (typeof navigator === 'undefined') return null;
    const ua = navigator.userAgent || '';
    // Check AdSense / AdsBot before generic Googlebot
    if (/Mediapartners-Google/i.test(ua)) return 'bot:adsense';
    if (/AdsBot-Google/i.test(ua)) return 'bot:adsbot';
    if (/Google-InspectionTool|GoogleOther|Storebot-Google|Google-Extended|Google-Read-Aloud/i.test(ua)) {
      return 'bot:google_other';
    }
    if (/Googlebot/i.test(ua)) return 'bot:googlebot';
    if (/Yeti/i.test(ua)) return 'bot:naver_yeti';
    if (/Daumoa|Daum\/\d/i.test(ua)) return 'bot:daum';
    if (/bingbot|bingpreview|msnbot|adidxbot/i.test(ua)) return 'bot:bingbot';
    if (/Applebot/i.test(ua)) return 'bot:applebot';
    if (/GPTBot|OAI-SearchBot|ChatGPT-User/i.test(ua)) return 'bot:openai';
    if (/ClaudeBot|Claude-Web|anthropic-ai/i.test(ua)) return 'bot:anthropic';
    if (/PerplexityBot|Perplexity-User/i.test(ua)) return 'bot:perplexity';
    if (/Bytespider/i.test(ua)) return 'bot:bytespider';
    if (/YandexBot|Yandex/i.test(ua)) return 'bot:yandex';
    if (/DuckDuckBot|Baiduspider|Sogou|SeznamBot|Qwantify/i.test(ua)) return 'bot:search_other';
    if (
      /facebookexternalhit|Facebot|kakaotalk-scrap|Twitterbot|Slackbot|Discordbot|LinkedInBot|TelegramBot|WhatsApp\//i.test(
        ua
      )
    ) {
      return 'bot:social_preview';
    }
    if (/AhrefsBot|SemrushBot|MJ12bot|DotBot|PetalBot|DataForSeoBot|BLEXBot|Screaming Frog/i.test(ua)) {
      return 'bot:seo_crawler';
    }
    if (/Chrome-Lighthouse|Lighthouse|PageSpeed|GTmetrix|Pingdom|UptimeRobot/i.test(ua)) {
      return 'bot:monitor';
    }
    if (
      /HeadlessChrome|PhantomJS|Playwright|Puppeteer/i.test(ua) ||
      Boolean((navigator as Navigator & { webdriver?: boolean }).webdriver)
    ) {
      return 'bot:headless';
    }
    if (/\b(bot|crawler|spider|slurp|scraper|archiver)\b/i.test(ua)) {
      return 'bot:other';
    }
    return null;
  } catch {
    return null;
  }
}

function getKstHourString(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(11, 13);
}

function recordVisitTelemetryEvents(todayStr: string, keys: string[]): void {
  try {
    const payload: Record<string, { '.sv': { increment: number } }> = {};
    for (const k of keys) {
      if (k) payload[k] = { '.sv': { increment: 1 } };
    }
    if (Object.keys(payload).length === 0) return;
    fetch(`${RTDB_ROOT}/events/${todayStr}.json`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore tracking failures
  }
}

function detectTrafficSourceKey(): string {
  try {
    if (typeof window === 'undefined') return 'direct:desktop';

    const botKey = detectBotKey();
    if (botKey) return botKey;

    const redir = consumeRedirectAttr();
    const redirectedRef = sanitizeSourceSegment(redir.r, 56);
    if (redirectedRef) {
      return `ref:${redirectedRef}`;
    }

    const params = new URLSearchParams(window.location.search);
    const utmSource = sanitizeSourceSegment(params.get('utm_source') || '', 28);
    if (utmSource) {
      if (utmSource === 'pwa') return 'app:pwa';
      const utmMedium = sanitizeSourceSegment(params.get('utm_medium') || '', 24);
      return utmMedium ? `utm:${utmSource}:${utmMedium}` : `utm:${utmSource}`;
    }

    // Click-ID & ref parameter fallback when platforms strip document.referrer
    if (params.has('fbclid')) return 'ref:facebook_com';
    if (
      params.has('gclid') ||
      params.has('gbraid') ||
      params.has('wbraid') ||
      params.has('srsltid')
    ) {
      return 'ref:www_google_com';
    }
    if (params.has('igshid')) return 'app:instagram';
    if (params.has('twclid')) return 'ref:t_co';
    if (
      params.has('NaPm') ||
      params.has('n_media') ||
      params.has('n_query') ||
      params.has('n_rank')
    ) {
      return 'ref:search_naver_com';
    }
    if (params.has('ttclid')) return 'app:tiktok';
    if (params.has('li_fat_id')) return 'ref:www_linkedin_com';
    if (params.has('kakaocid')) return 'app:kakaotalk';

    const refParam = params.get('ref');
    if (refParam) {
      const refParamHost = extractHost(refParam) || refParam;
      if (!isSelfHost(refParamHost.toLowerCase())) {
        const cleanRefParam = sanitizeSourceSegment(refParamHost, 56);
        if (cleanRefParam) return `ref:${cleanRefParam}`;
      }
    }

    const ref = document.referrer;
    if (ref) {
      const refHost = extractHost(ref);
      if (refHost && !isSelfHost(refHost)) {
        const cleanHost = sanitizeSourceSegment(refHost, 56);
        if (cleanHost) return `ref:${cleanHost}`;
      }
    }

    // Preserve external entry source when user lands on /breach/<id>/ first then navigates to /
    try {
      const savedEntry = sessionStorage.getItem(ENTRY_SOURCE_KEY);
      if (savedEntry && /^[a-z0-9:_-]{1,64}$/.test(savedEntry)) {
        return savedEntry;
      }
    } catch {
      // ignore storage restrictions
    }

    const ua = navigator.userAgent || '';
    if (/KAKAOTALK/i.test(ua)) return 'app:kakaotalk';
    if (/KAKAOWORK/i.test(ua)) return 'app:kakaowork';
    if (/KakaoStory/i.test(ua)) return 'app:kakaostory';
    if (/NAVER\(|NAVER\/|NaverMatzip/i.test(ua)) return 'app:naver';
    if (/DaumApps|DaumDevice/i.test(ua)) return 'app:daum';
    if (/Worksmobile|NAVERWORKS|LineWorks/i.test(ua)) return 'app:worksmobile';
    if (/Instagram/i.test(ua)) return 'app:instagram';
    if (/Barcelona|Threads/i.test(ua)) return 'app:threads';
    if (/FBAN|FBAV|FB_IAB|Messenger/i.test(ua)) return 'app:facebook';
    if (/Line\//i.test(ua)) return 'app:line';
    if (/Slack/i.test(ua)) return 'app:slack';
    if (/Discord/i.test(ua)) return 'app:discord';
    if (/Teams\/|MSTeams/i.test(ua)) return 'app:teams';
    if (/JANDI/i.test(ua)) return 'app:jandi';
    if (/Dooray/i.test(ua)) return 'app:dooray';
    if (/Telegram|TDesktop/i.test(ua)) return 'app:telegram';
    if (/everytimeApp/i.test(ua)) return 'app:everytime';
    if (/Blind/i.test(ua)) return 'app:blind';
    if (/BAND\/|\bBAND\b/i.test(ua)) return 'app:band';
    if (/Karrot|Daangn/i.test(ua)) return 'app:karrot';
    if (/Twitter|X-Client/i.test(ua)) return 'app:twitter';
    if (/WhatsApp/i.test(ua)) return 'app:whatsapp';
    if (/MicroMessenger/i.test(ua)) return 'app:wechat';
    if (/NateOn|NATEBrowser/i.test(ua)) return 'app:nateon';
    if (/DCInside/i.test(ua)) return 'app:dcinside';
    if (/fmkorea/i.test(ua)) return 'app:fmkorea';
    if (/clien/i.test(ua)) return 'app:clien';
    if (/ruliweb/i.test(ua)) return 'app:ruliweb';
    if (/TossApp/i.test(ua)) return 'app:toss';
    if (/BytedanceWebview|musical_ly|TikTok/i.test(ua)) return 'app:tiktok';
    if (/LinkedInApp/i.test(ua)) return 'app:linkedin';

    // Installed PWA standalone launch (check BEFORE iOS WKWebView heuristic!)
    const isStandalone =
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(display-mode: standalone)').matches) ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) return 'app:pwa';

    // Generic mobile in-app embedded WebViews (apps that omit custom UA token)
    if (/;\s*wv\)|Version\/4\.0\s+Chrome\//i.test(ua)) return 'app:webview_android';
    if (
      /iPhone|iPad|iPod/i.test(ua) &&
      /AppleWebKit/i.test(ua) &&
      /Mobile\//i.test(ua) &&
      !/Safari\//i.test(ua) &&
      !/CriOS|FxiOS|EdgiOS|OPiOS|Whale|SamsungBrowser|DuckDuckGo/i.test(ua)
    ) {
      return 'app:webview_ios';
    }

    if (redir.from === 'webapp') return 'direct:legacy';

    if (/Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua)) {
      return 'direct:mobile';
    }
    return 'direct:desktop';
  } catch {
    return 'direct:desktop';
  }
}

export async function trackAndFetchVisits(): Promise<VisitStats | null> {
  try {
    const todayStr = getKstDateString();
    const kstHour = getKstHourString();
    const botKey = detectBotKey();
    if (botKey) {
      // Fire immediately with keepalive so fast-closing crawlers are still logged; visitor count stays intact
      recordVisitTelemetryEvents(todayStr, [botKey, 'bot:total', `bot_hr:${kstHour}`, 'bot_pg:home']);
    }

    const visitorId = getOrCreateVisitorId();
    const visitedMarkKey = `today-leaked:visited:${todayStr}`;
    const detectedSource = rememberTrafficSource(detectTrafficSourceKey());

    if (!localStorage.getItem(visitedMarkKey)) {
      const putRes = await fetch(
        `${RTDB_BASE}/days/${todayStr}/${encodeURIComponent(visitorId)}.json`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: 'true',
          keepalive: true,
        }
      );

      if (putRes.ok) {
        recordVisitTelemetryEvents(todayStr, [`hr:${kstHour}`, 'pg:home']);
        await Promise.all([
          fetch(`${RTDB_BASE}/totals.json`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ count: { '.sv': { increment: 1 } } }),
            keepalive: true,
          }),
          fetch(`${RTDB_BASE}/sources/${todayStr}.json`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [detectedSource]: { '.sv': { increment: 1 } } }),
            keepalive: true,
          }),
        ]);
        localStorage.setItem(visitedMarkKey, '1');
      } else {
        // Already counted for this visitorId today (rule rejects overwrite)
        localStorage.setItem(visitedMarkKey, '1');
      }
    }

    const [todayRes, totalRes] = await Promise.all([
      fetch(`${RTDB_BASE}/days/${todayStr}.json?shallow=true`),
      fetch(`${RTDB_BASE}/totals/count.json`),
    ]);

    const todayObj = todayRes.ok ? await todayRes.json() : null;
    const totalVal = totalRes.ok ? await totalRes.json() : 0;

    const todayCount =
      todayObj && typeof todayObj === 'object' ? Object.keys(todayObj).length : 0;
    const totalCount =
      typeof totalVal === 'number' ? Math.max(totalVal, todayCount) : todayCount;

    return { today: todayCount, total: totalCount };
  } catch {
    return null;
  }
}
