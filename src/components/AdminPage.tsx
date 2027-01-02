import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon';
import rawIncidents from '../data/incidents.json';
import {
  MAX_BOARD_IMAGES,
  fetchBoardImage,
  getCachedBoardImage,
  isValidImageId,
} from '../utils/boardImages';

const ADM_COLLAPSE_LENGTH = 400;

const RTDB_BASE =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked';
const NOTIFY_URL =
  'https://asia-northeast3-gen-lang-client-0000786340.cloudfunctions.net/todayLeakedNotify';

const AUTH_SALT = 'today-leaked:boadmin:v1:';
const AUTH_HASH = 'cd39f16ec9c1741cd5746cda153528eea2bbebca4023dc69fd0331cc1241c97b';
const SESSION_KEY = 'today-leaked:boadmin:authed:v1';
const LAUNCH_DATE = '2026-12-17';

interface BoardMeta {
  docId: string;
  type: 'post' | 'reply';
  postId: string;
  replyId?: string;
  createdAt: number;
  verdict: 'human' | 'human_vpn' | 'suspect' | 'bot';
  verdictReason?: string;
  device?: string;
  country?: string;
  region?: string;
  isp?: string;
  networkType?: 'mobile' | 'isp' | 'vpn' | 'hosting' | 'bot' | 'unknown';
  ipTag?: string;
  visitorTag?: string;
  source?: string;
  visitDays?: number;
  dwellSec?: number | null;
  keyCount?: number | null;
  pasteCount?: number | null;
  webdriver?: boolean;
  honeypot?: boolean;
  backfilled?: boolean;
}

interface DayStat {
  date: string;
  visitors: number;
  newVisitors: number;
  returningVisitors: number;
  sources: Record<string, number>;
  events: Record<string, number>;
}

interface BoardReply {
  id: string;
  nickname: string;
  text: string;
  createdAt: number;
  deleted?: boolean;
  deletedAt?: number;
  deletedBy?: 'author' | 'admin';
}

interface BoardPost {
  id: string;
  category: 'breach' | 'feedback';
  nickname: string;
  text: string;
  createdAt: number;
  likes: number;
  deleted?: boolean;
  deletedAt?: number;
  deletedBy?: 'author' | 'admin';
  imageIds: string[];
  replies: BoardReply[];
}

function AdminPostImages({
  imageIds,
  onPreview,
}: {
  imageIds: string[];
  onPreview: (src: string) => void;
}) {
  const [urls, setUrls] = useState<Record<string, string | null>>(() => {
    const init: Record<string, string | null> = {};
    for (const id of imageIds) {
      const cached = getCachedBoardImage(id);
      if (cached) init[id] = cached;
    }
    return init;
  });

  useEffect(() => {
    let active = true;
    const missing = imageIds.filter((id) => urls[id] === undefined);
    if (missing.length === 0) return;
    Promise.all(missing.map(async (id) => [id, await fetchBoardImage(id)] as const)).then(
      (results) => {
        if (!active) return;
        setUrls((prev) => {
          const next = { ...prev };
          for (const [id, src] of results) {
            next[id] = src;
          }
          return next;
        });
      }
    );
    return () => {
      active = false;
    };
  }, [imageIds, urls]);

  if (imageIds.length === 0) return null;

  return (
    <div className={`board-img-grid count-${Math.min(imageIds.length, 3)}`} style={{ marginTop: 8 }}>
      {imageIds.map((id, idx) => {
        const src = urls[id];
        if (src === undefined) {
          return <div key={id} className="board-img-skeleton" />;
        }
        if (!src) return null;
        return (
          <button
            key={id}
            type="button"
            className="board-img-thumb"
            onClick={() => onPreview(src)}
            aria-label={`첨부 캡쳐 ${idx + 1} 크게 보기`}
          >
            <img src={src} alt={`제보 첨부 캡쳐 ${idx + 1}`} loading="lazy" />
            <span className="board-img-zoom-badge">
              <Icon name="zoom-in" size={12} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

const BOT_LABELS: Record<string, { label: string; sub: string; badge?: string }> = {
  'bot:adsense': { label: '애드센스 봇', sub: 'Mediapartners-Google', badge: 'AdSense' },
  'bot:adsbot': { label: '구글 광고심사 봇', sub: 'AdsBot-Google', badge: 'AdSense' },
  'bot:googlebot': { label: '구글 검색봇', sub: 'Googlebot', badge: 'SEO' },
  'bot:google_other': { label: '구글 검사·기타 봇', sub: 'GoogleOther / Inspection', badge: 'SEO' },
  'bot:naver_yeti': { label: '네이버 검색봇', sub: 'Yeti', badge: 'SEO' },
  'bot:daum': { label: '다음 검색봇', sub: 'Daumoa', badge: 'SEO' },
  'bot:bingbot': { label: 'Bing 검색봇', sub: 'Bingbot', badge: 'SEO' },
  'bot:applebot': { label: 'Apple 검색봇', sub: 'Applebot', badge: 'SEO' },
  'bot:openai': { label: 'OpenAI 봇', sub: 'GPTBot / OAI-SearchBot', badge: 'AI' },
  'bot:anthropic': { label: 'Claude 봇', sub: 'ClaudeBot', badge: 'AI' },
  'bot:perplexity': { label: 'Perplexity 봇', sub: 'PerplexityBot', badge: 'AI' },
  'bot:bytespider': { label: '바이트스파이더', sub: 'Bytespider', badge: 'AI' },
  'bot:yandex': { label: 'Yandex 봇', sub: 'YandexBot', badge: 'SEO' },
  'bot:search_other': { label: '기타 검색봇', sub: 'DuckDuck / Baidu 등', badge: 'SEO' },
  'bot:social_preview': { label: 'SNS 미리보기 봇', sub: '카톡·페북·슬랙·X 스크랩', badge: 'SNS' },
  'bot:seo_crawler': { label: 'SEO 분석 봇', sub: 'Ahrefs / Semrush 등', badge: 'Crawler' },
  'bot:monitor': { label: '성능·모니터링 봇', sub: 'Lighthouse / Uptime', badge: 'Monitor' },
  'bot:headless': { label: '헤드리스·자동화 봇', sub: 'HeadlessChrome / webdriver', badge: 'Auto' },
  'bot:other': { label: '기타 크롤러', sub: 'generic bot/crawler', badge: 'Bot' },
};

const SOURCE_LABELS: Record<string, string> = {
  direct: '직접 접속 (기존 통합)',
  'direct:desktop': '직접 접속 · PC (카톡PC·슬랙·URL)',
  'direct:mobile': '직접 접속 · 모바일 (외부브라우저)',
  'direct:legacy': '구 도메인 경유 (web.app 직접)',
  'app:pwa': '설치 앱 (PWA)',
  'app:webview_android': '기타 인앱 브라우저 (Android)',
  'app:webview_ios': '기타 인앱 브라우저 (iOS)',
  'utm:share:copy': '링크 복사 공유',
  'utm:instagram:promo': '인스타그램 홍보',
  'utm:instagram:promoll8': '인스타그램 홍보 (ll8)',
  'utm:iamhungry:banner': '아임헝그리 헤더 배너',
  'utm:iamhungry': '아임헝그리 (UTM)',
  'utm:chatgpt_com': 'ChatGPT',
  'ref:iamhungry_today': '아임헝그리',
  'ref:www_iamhungry_today': '아임헝그리',
  'app:kakaotalk': '카카오톡 인앱',
  'app:kakaowork': '카카오워크 인앱',
  'app:kakaostory': '카카오스토리 인앱',
  'app:naver': '네이버 앱',
  'app:daum': '다음 앱',
  'app:worksmobile': '네이버 웍스 인앱',
  'app:instagram': '인스타그램 인앱',
  'app:threads': '스레드 인앱',
  'app:facebook': '페이스북 인앱',
  'app:line': '라인 인앱',
  'app:slack': '슬랙 인앱',
  'app:discord': '디스코드 인앱',
  'app:teams': 'MS 팀즈 인앱',
  'app:jandi': '잔디 인앱',
  'app:dooray': '두레이 인앱',
  'app:telegram': '텔레그램 인앱',
  'app:everytime': '에브리타임 인앱',
  'app:blind': '블라인드 인앱',
  'app:band': '밴드 인앱',
  'app:karrot': '당근 인앱',
  'app:twitter': 'X (트위터) 인앱',
  'app:whatsapp': '왓츠앱 인앱',
  'app:wechat': '위챗 인앱',
  'app:nateon': '네이트온 인앱',
  'app:dcinside': '디시인사이드 앱',
  'app:fmkorea': '에펨코리아 앱',
  'app:clien': '클리앙 앱',
  'app:ruliweb': '루리웹 앱',
  'app:toss': '토스 인앱',
  'app:tiktok': '틱톡 인앱',
  'app:linkedin': '링크드인 인앱',
  'utm:kakao:share': '카톡 공유 버튼',
  'utm:kakao': '카카오톡 (UTM)',
  'ref:www_fmkorea_com': '에펨코리아 PC',
  'ref:m_fmkorea_com': '에펨코리아 모바일',
  'ref:fmkorea_com': '에펨코리아',
  'ref:m_dcinside_com': '디시인사이드 모바일',
  'ref:gall_dcinside_com': '디시인사이드 PC',
  'ref:s_ppomppu_co_kr': '뽐뿌 모바일',
  'ref:www_ppomppu_co_kr': '뽐뿌 PC',
  'ref:m_clien_net': '클리앙 모바일',
  'ref:www_clien_net': '클리앙 PC',
  'ref:m_ruliweb_com': '루리웹 모바일',
  'ref:bbs_ruliweb_com': '루리웹 PC',
  'ref:www_theqoo_net': '더쿠',
  'ref:theqoo_net': '더쿠',
  'ref:www_dogdrip_net': '개드립',
  'ref:m_bobaedream_co_kr': '보배드림 모바일',
  'ref:www_bobaedream_co_kr': '보배드림 PC',
  'ref:search_naver_com': '네이버 검색',
  'ref:m_search_naver_com': '네이버 모바일 검색',
  'ref:cafe_naver_com': '네이버 카페',
  'ref:m_cafe_naver_com': '네이버 카페 모바일',
  'ref:blog_naver_com': '네이버 블로그',
  'ref:m_blog_naver_com': '네이버 블로그 모바일',
  'ref:search_daum_net': '다음 검색',
  'ref:m_search_daum_net': '다음 모바일 검색',
  'ref:www_google_com': '구글 검색',
  'ref:www_google_co_kr': '구글 코리아 검색',
  'ref:bing_com': 'Bing 검색',
  'ref:www_bing_com': 'Bing 검색',
  'ref:br_nate_com': '네이트',
  'ref:talk_worksmobile_com': '네이버 웍스',
  'ref:t_co': 'X (트위터)',
  'ref:news_hada_io': 'GeekNews',
  'ref:github_com': 'GitHub',
  'ref:com_slack': '슬랙 앱',
  'ref:com_slack_intune': '슬랙 (Intune)',
  'ref:org_telegram_messenger': '텔레그램 앱',
  'ref:com_google_android_googlequicksearchbox': '구글 앱 (Android)',
  'ref:com_nhn_android_search': '네이버 앱 (Android)',
  'ref:com_kakao_talk': '카카오톡 (Android)',
  'ref:facebook_com': '페이스북',
  'ref:m_facebook_com': '페이스북 모바일',
  'ref:lm_facebook_com': '페이스북 모바일',
  'ref:l_facebook_com': '페이스북',
  'ref:www_facebook_com': '페이스북 PC',
  'ref:flow_team': '플로우 (협업툴)',
  'ref:teams_public_onecdn_static_microsoft': 'MS 팀즈',
  'ref:teams_microsoft_com': 'MS 팀즈',
  'ref:web_telegram_org': '텔레그램 웹',
  'ref:www_linkedin_com': '링크드인',
  'ref:lnkd_in': '링크드인',
  'ref:chatgpt_com': 'ChatGPT',
  'ref:gemini_google_com': 'Google Gemini',
  'ref:perplexity_ai': 'Perplexity',
  'ref:www_perplexity_ai': 'Perplexity',
  'ref:l_instagram_com': '인스타그램',
  'ref:app_raindrop_io': 'Raindrop 북마크',
  'ref:www_youtube_com': '유튜브',
  'ref:m_youtube_com': '유튜브 모바일',
  'ref:www_reddit_com': '레딧',
  'ref:www_threads_net': '스레드',
  'ref:www_threads_com': '스레드',
};

function formatSourceLabel(key: string): { label: string; sub: string } {
  if (BOT_LABELS[key]) {
    return { label: `🤖 ${BOT_LABELS[key].label}`, sub: BOT_LABELS[key].sub };
  }
  if (SOURCE_LABELS[key]) {
    return { label: SOURCE_LABELS[key], sub: key.replace(/^ref:/, '').replace(/_/g, '.') };
  }
  if (key.startsWith('bot:')) {
    return { label: `🤖 ${key.slice(4)}`, sub: key };
  }
  if (key.startsWith('ref:')) {
    const host = key.slice(4).replace(/_/g, '.');
    return { label: host, sub: '리퍼러' };
  }
  if (key.startsWith('utm:')) {
    return { label: key.slice(4).replace(/:/g, ' / '), sub: 'UTM' };
  }
  if (key.startsWith('app:')) {
    return { label: `${key.slice(4)} 인앱`, sub: key };
  }
  return { label: key, sub: '' };
}

function getKstDateString(offsetDays = 0): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000 + offsetDays * 86400 * 1000);
  return kst.toISOString().slice(0, 10);
}

function buildDateList(rangeDays: number): string[] {
  const today = getKstDateString(0);
  const dates: string[] = [];
  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = getKstDateString(-i);
    if (d >= LAUNCH_DATE && d <= today) {
      dates.push(d);
    }
  }
  return dates;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function formatKstTime(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SESSION_KEY) === AUTH_HASH;
    } catch {
      return false;
    }
  });
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [totalCounter, setTotalCounter] = useState(0);
  const [uniqueUsers, setUniqueUsers] = useState(0);
  const [returningUsers, setReturningUsers] = useState(0);
  const [dayStats, setDayStats] = useState<DayStat[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('ALL'); // 'ALL' | 'YYYY-MM-DD'
  const [posts, setPosts] = useState<BoardPost[]>([]);
  const [boardCategoryFilter, setBoardCategoryFilter] = useState<'all' | 'breach' | 'feedback'>('all');
  const [boardMeta, setBoardMeta] = useState<Record<string, BoardMeta>>({});
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [expandedPostIds, setExpandedPostIds] = useState<Record<string, boolean>>({});
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!lightboxSrc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxSrc(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxSrc]);

  // Inject noindex meta & page title
  useEffect(() => {
    document.title = '관리자 통계 — 오늘도 털렸어?';
    let meta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'robots';
      document.head.appendChild(meta);
    }
    meta.content = 'noindex, nofollow';
  }, []);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const dates = buildDateList(rangeDays);
      const [totalRes, boardRes, metaRes, ...dayResults] = await Promise.all([
        fetch(`${RTDB_BASE}/visits/totals/count.json`),
        fetch(`${RTDB_BASE}/board/posts.json`),
        fetch(NOTIFY_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'admin_meta', auth: AUTH_HASH }),
        }).catch(() => null),
        ...dates.map(async (d) => {
          const [vRes, sRes, eRes] = await Promise.all([
            fetch(`${RTDB_BASE}/visits/days/${d}.json?shallow=true`),
            fetch(`${RTDB_BASE}/visits/sources/${d}.json`),
            fetch(`${RTDB_BASE}/events/${d}.json`),
          ]);
          const vObj = vRes.ok ? await vRes.json() : null;
          const sObj = sRes.ok ? await sRes.json() : null;
          const eObj = eRes.ok ? await eRes.json() : null;
          const ids = vObj && typeof vObj === 'object' ? Object.keys(vObj) : [];
          const sources: Record<string, number> = {};
          if (sObj && typeof sObj === 'object') {
            for (const [k, v] of Object.entries(sObj)) {
              if (typeof v === 'number') sources[k] = v;
            }
          }
          const events: Record<string, number> = {};
          if (eObj && typeof eObj === 'object') {
            for (const [k, v] of Object.entries(eObj)) {
              if (typeof v === 'number') events[k] = v;
            }
          }
          return { date: d, ids, sources, events };
        }),
      ]);

      const totVal = totalRes.ok ? await totalRes.json() : 0;
      setTotalCounter(typeof totVal === 'number' ? totVal : 0);

      // Compute new vs returning per day + global retention
      const seenBefore = new Set<string>();
      const dayVisitCounts = new Map<string, number>();
      const computed: DayStat[] = dayResults.map(({ date, ids, sources, events }) => {
        let retCount = 0;
        for (const id of ids) {
          if (seenBefore.has(id)) retCount++;
          dayVisitCounts.set(id, (dayVisitCounts.get(id) || 0) + 1);
        }
        for (const id of ids) seenBefore.add(id);
        return {
          date,
          visitors: ids.length,
          newVisitors: ids.length - retCount,
          returningVisitors: retCount,
          sources,
          events,
        };
      });

      let multiDay = 0;
      dayVisitCounts.forEach((cnt) => {
        if (cnt >= 2) multiDay++;
      });

      setDayStats(computed);
      setUniqueUsers(seenBefore.size);
      setReturningUsers(multiDay);

      if (metaRes && metaRes.ok) {
        try {
          const mJson = await metaRes.json();
          if (mJson?.ok && mJson.items && typeof mJson.items === 'object') {
            setBoardMeta(mJson.items as Record<string, BoardMeta>);
          }
        } catch {
          // ignore metadata parse error
        }
      }

      if (boardRes.ok) {
        const bData = await boardRes.json();
        if (bData && typeof bData === 'object') {
          const list: BoardPost[] = Object.entries(bData)
            .filter(([, v]) => v && typeof v === 'object')
            .map(([id, v]) => {
              const row = v as Partial<BoardPost> & { replies?: Record<string, Partial<BoardReply>> };
              const rawReplies: Record<string, Partial<BoardReply>> =
                row.replies && typeof row.replies === 'object' ? row.replies : {};
              const replies: BoardReply[] = Object.entries(rawReplies)
                .filter(([, rv]) => rv && typeof rv === 'object')
                .map(([rid, rv]) => {
                  const r = rv as Partial<BoardReply>;
                  return {
                    id: rid,
                    nickname: r.nickname || '익명',
                    text: r.text || '',
                    createdAt: typeof r.createdAt === 'number' ? r.createdAt : 0,
                    deleted: Boolean(r.deleted),
                    deletedAt: typeof r.deletedAt === 'number' ? r.deletedAt : undefined,
                    deletedBy: r.deletedBy === 'author' || r.deletedBy === 'admin' ? r.deletedBy : undefined,
                  };
                })
                .sort((a, b) => a.createdAt - b.createdAt);
              const imageIds = Array.isArray(row.imageIds)
                ? row.imageIds.filter(isValidImageId).slice(0, MAX_BOARD_IMAGES)
                : [];
              const category: 'breach' | 'feedback' =
                row.category === 'feedback' ? 'feedback' : 'breach';
              return {
                id,
                category,
                nickname: row.nickname || '익명',
                text: row.text || '',
                createdAt: typeof row.createdAt === 'number' ? row.createdAt : 0,
                likes: typeof row.likes === 'number' ? row.likes : 0,
                deleted: Boolean(row.deleted),
                deletedAt: typeof row.deletedAt === 'number' ? row.deletedAt : undefined,
                deletedBy: row.deletedBy === 'author' || row.deletedBy === 'admin' ? row.deletedBy : undefined,
                imageIds,
                replies,
              };
            })
            .sort((a, b) => b.createdAt - a.createdAt);
          setPosts(list);
        } else {
          setPosts([]);
        }
      }

      const now = new Date();
      setLastUpdated(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
      );
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [rangeDays]);

  useEffect(() => {
    if (authed) {
      fetchStats();
    }
  }, [authed, fetchStats]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || verifying) return;
    setVerifying(true);
    setAuthError('');
    try {
      const digest = await sha256Hex(`${AUTH_SALT}${password}`);
      if (digest === AUTH_HASH) {
        try {
          sessionStorage.setItem(SESSION_KEY, AUTH_HASH);
        } catch {
          // ignore
        }
        setAuthed(true);
        setPassword('');
      } else {
        setAuthError('비밀번호가 올바르지 않습니다.');
      }
    } catch {
      setAuthError('인증 처리 중 오류가 발생했습니다.');
    } finally {
      setVerifying(false);
    }
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    setAuthed(false);
  };

  const handleToggleHidePost = async (post: BoardPost) => {
    const nextDeleted = !post.deleted;
    const msg = nextDeleted
      ? '이 유출 제보 글을 비노출(소프트 삭제) 처리하시겠습니까? (관리자 화면에는 원문이 보존됩니다)'
      : '이 비노출 제보 글을 다시 공개 복구하시겠습니까?';
    if (!window.confirm(msg)) return;
    setDeletingPostId(post.id);
    try {
      const now = Date.now();
      const body = nextDeleted
        ? { deleted: true, deletedAt: now, deletedBy: 'admin' }
        : { deleted: false, deletedAt: null, deletedBy: null };
      const res = await fetch(`${RTDB_BASE}/board/posts/${encodeURIComponent(post.id)}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? {
                  ...p,
                  deleted: nextDeleted,
                  deletedAt: nextDeleted ? now : undefined,
                  deletedBy: nextDeleted ? 'admin' : undefined,
                }
              : p
          )
        );
      }
    } finally {
      setDeletingPostId(null);
    }
  };

  const handleToggleHideReply = async (postId: string, reply: BoardReply) => {
    const nextDeleted = !reply.deleted;
    const msg = nextDeleted
      ? '이 댓글을 비노출(소프트 삭제) 처리하시겠습니까? (원문은 보존됩니다)'
      : '이 비노출 댓글을 다시 공개 복구하시겠습니까?';
    if (!window.confirm(msg)) return;
    const key = `${postId}/${reply.id}`;
    setDeletingPostId(key);
    try {
      const now = Date.now();
      const body = nextDeleted
        ? { deleted: true, deletedAt: now, deletedBy: 'admin' }
        : { deleted: false, deletedAt: null, deletedBy: null };
      const res = await fetch(
        `${RTDB_BASE}/board/posts/${encodeURIComponent(postId)}/replies/${encodeURIComponent(reply.id)}.json`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      );
      if (res.ok) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? {
                  ...p,
                  replies: p.replies.map((r) =>
                    r.id === reply.id
                      ? {
                          ...r,
                          deleted: nextDeleted,
                          deletedAt: nextDeleted ? now : undefined,
                          deletedBy: nextDeleted ? 'admin' : undefined,
                        }
                      : r
                  ),
                }
              : p
          )
        );
      }
    } finally {
      setDeletingPostId(null);
    }
  };

  const todayStr = getKstDateString(0);
  const todayStat = dayStats.find((d) => d.date === todayStr);
  const yesterdayStat = dayStats.length >= 2 ? dayStats[dayStats.length - 2] : undefined;

  const activeSources = useMemo(() => {
    const agg: Record<string, number> = {};
    const targetDays =
      selectedDate === 'ALL' ? dayStats : dayStats.filter((d) => d.date === selectedDate);
    for (const d of targetDays) {
      for (const [k, v] of Object.entries(d.sources)) {
        agg[k] = (agg[k] || 0) + v;
      }
    }
    const entries = Object.entries(agg).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((sum, [, v]) => sum + v, 0);
    return { entries, total };
  }, [dayStats, selectedDate]);

  const activeEvents = useMemo(() => {
    const agg: Record<string, number> = {};
    const targetDays =
      selectedDate === 'ALL' ? dayStats : dayStats.filter((d) => d.date === selectedDate);
    for (const d of targetDays) {
      for (const [k, v] of Object.entries(d.events)) {
        agg[k] = (agg[k] || 0) + v;
      }
    }
    return agg;
  }, [dayStats, selectedDate]);

  const activeBots = useMemo(() => {
    const entries = Object.entries(activeEvents)
      .filter(([k]) => k.startsWith('bot:') && k !== 'bot:total')
      .sort((a, b) => b[1] - a[1]);
    const totalCrawls =
      activeEvents['bot:total'] ?? entries.reduce((sum, [, v]) => sum + v, 0);
    const botSourceCount = activeSources.entries
      .filter(([k]) => k.startsWith('bot:'))
      .reduce((sum, [, v]) => sum + v, 0);
    const adsenseCount =
      (activeEvents['bot:adsense'] ?? 0) + (activeEvents['bot:adsbot'] ?? 0);
    return { entries, totalCrawls, botSourceCount, adsenseCount };
  }, [activeEvents, activeSources]);

  const hourlyStats = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, h) => {
      const hh = String(h).padStart(2, '0');
      const total = activeEvents[`hr:${hh}`] ?? 0;
      const bots = activeEvents[`bot_hr:${hh}`] ?? 0;
      return { hh, total, bots };
    });
    const maxVal = Math.max(1, ...hours.map((x) => Math.max(x.total, x.bots)));
    const totalRecorded = hours.reduce((s, x) => s + x.total, 0);
    const pages = {
      home: activeEvents['pg:home'] ?? 0,
      breach: activeEvents['pg:breach'] ?? 0,
      story: activeEvents['pg:story'] ?? 0,
      hub: activeEvents['pg:hub'] ?? 0,
      botHome: activeEvents['bot_pg:home'] ?? 0,
      botBreach: activeEvents['bot_pg:breach'] ?? 0,
      botHub: (activeEvents['bot_pg:hub'] ?? 0) + (activeEvents['bot_pg:story'] ?? 0),
    };
    return { hours, maxVal, totalRecorded, pages };
  }, [activeEvents]);

  const maxDayVisitors = useMemo(
    () => Math.max(1, ...dayStats.map((d) => d.visitors)),
    [dayStats]
  );

  // Count repeat occurrences per anonymous visitorTag / ipTag across all posts & replies
  const tagCounts = useMemo(() => {
    const vCounts = new Map<string, number>();
    const iCounts = new Map<string, number>();
    for (const m of Object.values(boardMeta)) {
      if (m.visitorTag) vCounts.set(m.visitorTag, (vCounts.get(m.visitorTag) || 0) + 1);
      if (m.ipTag) iCounts.set(m.ipTag, (iCounts.get(m.ipTag) || 0) + 1);
    }
    return { vCounts, iCounts };
  }, [boardMeta]);

  const renderMetaBadges = (docId: string, nickname: string) => {
    const meta = boardMeta[docId];
    if (!meta) {
      if (nickname === '오늘도 털렸어 운영팀') {
        return (
          <div className="adm-board-signals">
            <span className="adm-sig is-admin-bot">운영팀 자동답글</span>
          </div>
        );
      }
      return null;
    }

    const verdictMap: Record<BoardMeta['verdict'], { cls: string; label: string }> = {
      human: { cls: 'is-human', label: '사람' },
      human_vpn: { cls: 'is-vpn', label: '사람 (VPN)' },
      suspect: { cls: 'is-suspect', label: '확인필요' },
      bot: { cls: 'is-bot', label: 'AI·봇 의심' },
    };
    const vInfo = verdictMap[meta.verdict] || verdictMap.human;

    const netTypeLabel =
      meta.networkType === 'mobile'
        ? '모바일'
        : meta.networkType === 'vpn'
          ? 'VPN'
          : meta.networkType === 'hosting'
            ? '호스팅'
            : meta.networkType === 'bot'
              ? '봇'
              : '';
    const locStr = [meta.country, meta.region].filter(Boolean).join(' ');
    const netText = [
      locStr,
      meta.isp,
      netTypeLabel && !meta.isp?.includes(netTypeLabel) ? `(${netTypeLabel})` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const sourceInfo = meta.source ? formatSourceLabel(meta.source) : null;

    const behaviorParts: string[] = [];
    if (typeof meta.dwellSec === 'number') {
      behaviorParts.push(`${meta.dwellSec}초`);
    }
    if (typeof meta.pasteCount === 'number' && meta.pasteCount > 0) {
      behaviorParts.push(`복붙 ${meta.pasteCount}`);
    } else if (typeof meta.keyCount === 'number' && meta.keyCount > 0) {
      behaviorParts.push(`${meta.keyCount}타`);
    }
    if (typeof meta.visitDays === 'number' && meta.visitDays >= 2) {
      behaviorParts.push(`${meta.visitDays}일차`);
    }

    const primaryTag = meta.visitorTag || meta.ipTag || '';
    const tagCount = meta.visitorTag
      ? tagCounts.vCounts.get(meta.visitorTag) || 1
      : meta.ipTag
        ? tagCounts.iCounts.get(meta.ipTag) || 1
        : 0;
    const tagPrefix = meta.visitorTag ? 'ID' : 'IP';

    return (
      <div className="adm-board-signals">
        <span className={`adm-sig ${vInfo.cls}`} title={meta.verdictReason || ''}>
          {vInfo.label}
        </span>
        {meta.device && <span className="adm-sig">{meta.device}</span>}
        {netText && (
          <span
            className="adm-sig"
            title="통신사 중계국(PoP) 기준 대략 권역이며 실제 주소와 다를 수 있습니다"
          >
            {netText}
          </span>
        )}
        {sourceInfo && (
          <span className="adm-sig is-source" title={meta.source}>
            유입: {sourceInfo.label}
          </span>
        )}
        {behaviorParts.length > 0 && (
          <span className="adm-sig mono" title="입력창 체류시간 · 복붙/타이핑 · 방문 일수">
            {behaviorParts.join(' · ')}
          </span>
        )}
        {primaryTag && (
          <span
            className={`adm-sig mono ${tagCount >= 2 ? 'is-repeat' : ''}`}
            title={
              meta.visitorTag
                ? '브라우저 익명 방문자 해시 (원본 미저장)'
                : '서버 단방향 IP 해시 (원본 IP 미저장)'
            }
          >
            {tagCount >= 2 ? `단골 ${tagPrefix}#${primaryTag} (${tagCount}건)` : `${tagPrefix}#${primaryTag}`}
          </span>
        )}
      </div>
    );
  };

  if (!authed) {
    return (
      <div className="adm-login-shell">
        <form className="adm-login-card" onSubmit={handleLogin}>
          <div className="adm-login-badge mono">BOADMIN</div>
          <h1>
            오늘도 털렸어<span>?</span> 관리자
          </h1>
          <p>접속 통계 및 유입처 대시보드에 접근하려면 비밀번호를 입력하세요.</p>
          <input
            type="password"
            className="adm-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="관리자 비밀번호"
            autoFocus
            autoComplete="current-password"
          />
          {authError && <div className="adm-error">{authError}</div>}
          <button type="submit" className="adm-btn-primary" disabled={verifying || !password}>
            <Icon name="shield-lock" size={15} />
            {verifying ? '확인 중...' : '접속하기'}
          </button>
          <a href="/" className="adm-back-link">
            ← 메인 사이트로 돌아가기
          </a>
        </form>
      </div>
    );
  }

  const todayDiffPct =
    yesterdayStat && yesterdayStat.visitors > 0 && todayStat
      ? Math.round(((todayStat.visitors - yesterdayStat.visitors) / yesterdayStat.visitors) * 100)
      : null;

  return (
    <div className="adm-shell">
      <div className="adm-container">
        {/* Top bar */}
        <header className="adm-header">
          <div>
            <div className="adm-title-row">
              <h1>
                오늘도 털렸어<span>?</span>
              </h1>
              <span className="adm-pill mono">ADMIN</span>
            </div>
            <p className="adm-sub">
              실시간 RTDB 접속·유입처 통계
              {lastUpdated && <> · 갱신 <span className="mono">{lastUpdated}</span></>}
            </p>
          </div>
          <div className="adm-actions">
            <button
              type="button"
              className="adm-btn"
              onClick={fetchStats}
              disabled={loading}
            >
              <Icon name="arrow-clockwise" size={14} />
              {loading ? '갱신 중' : '새로고침'}
            </button>
            <a href="/" className="adm-btn">
              사이트
              <Icon name="box-arrow-up-right" size={12} />
            </a>
            <button type="button" className="adm-btn is-danger" onClick={handleLogout}>
              로그아웃
            </button>
          </div>
        </header>

        {/* Range Controls */}
        <div className="adm-toolbar">
          <div className="adm-seg">
            {([7, 14, 30] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={rangeDays === r ? 'on' : ''}
                onClick={() => {
                  setRangeDays(r);
                  setSelectedDate('ALL');
                }}
              >
                최근 {r}일
              </button>
            ))}
          </div>
          <div className="adm-seg">
            <button
              type="button"
              className={selectedDate === todayStr ? 'on' : ''}
              onClick={() => setSelectedDate(todayStr)}
            >
              오늘 ({todayStr.slice(5)})
            </button>
            <button
              type="button"
              className={selectedDate === 'ALL' ? 'on' : ''}
              onClick={() => setSelectedDate('ALL')}
            >
              기간 전체
            </button>
          </div>
        </div>

        {/* 4 KPI Cards */}
        <section className="adm-kpis">
          <div className="adm-kpi is-hot">
            <div className="adm-kpi-l">오늘 방문자 ({todayStr.slice(5)})</div>
            <div className="adm-kpi-v mono">
              {(todayStat?.visitors ?? 0).toLocaleString()}
              <small>명</small>
            </div>
            <div className="adm-kpi-s">
              신규 {todayStat?.newVisitors ?? 0} · 재방문 {todayStat?.returningVisitors ?? 0}
              {todayDiffPct !== null && (
                <span className={todayDiffPct >= 0 ? 'adm-up' : 'adm-down'}>
                  {' '}({todayDiffPct >= 0 ? `+${todayDiffPct}%` : `${todayDiffPct}%`})
                </span>
              )}
            </div>
          </div>

          <div className="adm-kpi">
            <div className="adm-kpi-l">누적 방문 (카운터)</div>
            <div className="adm-kpi-v mono">
              {totalCounter.toLocaleString()}
              <small>회</small>
            </div>
            <div className="adm-kpi-s">기간 순방문자 {uniqueUsers.toLocaleString()}명</div>
          </div>

          <div className="adm-kpi">
            <div className="adm-kpi-l">기간 재방문자 (2일+)</div>
            <div className="adm-kpi-v mono">
              {returningUsers.toLocaleString()}
              <small>명</small>
            </div>
            <div className="adm-kpi-s">
              재방문율 {uniqueUsers > 0 ? ((returningUsers / uniqueUsers) * 100).toFixed(1) : '0.0'}%
            </div>
          </div>

          <div className="adm-kpi">
            <div className="adm-kpi-l">등록 사건 / 유출 제보</div>
            <div className="adm-kpi-v mono">
              {rawIncidents.length}
              <small>건</small>
            </div>
            <div className="adm-kpi-s">
              노출 {posts.filter((p) => !p.deleted).length}건
              {posts.some((p) => p.deleted) && ` (비노출 ${posts.filter((p) => p.deleted).length})`}
              {' · '}댓글 {posts.reduce((s, p) => s + p.replies.filter((r) => !r.deleted).length, 0)}개
            </div>
          </div>
        </section>

        {/* Daily Trend + Source Breakdown */}
        <section className="adm-grid-2">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <h2>일별 방문자 추이</h2>
              <span>막대 클릭 시 해당 날짜 유입처 필터</span>
            </div>
            <div className="adm-vchart">
              {dayStats.map((d) => {
                const pct = d.visitors > 0 ? Math.max(8, Math.round((d.visitors / maxDayVisitors) * 100)) : 4;
                const isSel = selectedDate === d.date;
                const isToday = d.date === todayStr;
                return (
                  <button
                    key={d.date}
                    type="button"
                    className={`adm-vcol ${isSel ? 'is-sel' : ''}`}
                    onClick={() => setSelectedDate(isSel ? 'ALL' : d.date)}
                    title={`${d.date}: ${d.visitors}명 (신규 ${d.newVisitors}, 재방문 ${d.returningVisitors})`}
                  >
                    <span className={`adm-vnum mono ${isToday ? 'is-today' : ''}`}>
                      {d.visitors}
                    </span>
                    <span className="adm-vtrack">
                      <span
                        className={`adm-vbar ${isToday ? 'is-today' : ''}`}
                        style={{ height: `${pct}%` }}
                      />
                    </span>
                    <span className="adm-vday mono">{d.date.slice(5)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="adm-panel">
            <div className="adm-panel-head">
              <h2>
                유입처 분포{' '}
                <span className="adm-scope mono">
                  {selectedDate === 'ALL' ? '기간 전체' : selectedDate}
                </span>
              </h2>
              <span>총 {activeSources.total.toLocaleString()}명 집계</span>
            </div>

            {activeSources.entries.length === 0 ? (
              <div className="adm-empty">해당 기간에 집계된 유입처 데이터가 없습니다.</div>
            ) : (
              <div className="adm-src-list">
                {activeSources.entries.map(([key, count], idx) => {
                  const { label, sub } = formatSourceLabel(key);
                  const pct = activeSources.total > 0 ? (count / activeSources.total) * 100 : 0;
                  const maxCnt = activeSources.entries[0]?.[1] || 1;
                  const barPct = Math.max(4, Math.round((count / maxCnt) * 100));
                  return (
                    <div key={key} className="adm-src-row">
                      <div className="adm-src-lbl">
                        <strong>{label}</strong>
                        {sub && <small className="mono">{sub}</small>}
                      </div>
                      <div className="adm-src-track">
                        <div
                          className={`adm-src-bar c-${idx % 5}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                      <div className="adm-src-val mono">
                        {count}명 <span>{pct.toFixed(1)}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Click & Action Tracking Panel */}
        <section className="adm-panel" style={{ marginBottom: 14 }}>
          <div className="adm-panel-head">
            <h2>
              주요 클릭·액션 통계{' '}
              <span className="adm-scope mono">
                {selectedDate === 'ALL' ? '기간 전체' : selectedDate}
              </span>
            </h2>
            <span>실시간 RTDB 이벤트 집계</span>
          </div>
          <div className="adm-ev-grid">
            <div className="adm-ev-card is-kakao">
              <div className="adm-ev-top">
                <span className="adm-ev-l">공유 · 링크복사 클릭</span>
                <Icon name="chat-fill" size={14} />
              </div>
              <div className="adm-ev-v mono">
                {((activeEvents['share:click'] ?? 0) + (activeEvents['share:copy'] ?? 0)).toLocaleString()}
                <small>회</small>
              </div>
              <div className="adm-ev-s">
                카톡 {activeEvents['share:click'] ?? 0} (헤더 {activeEvents['share:header'] ?? 0} · 독 {activeEvents['share:dock'] ?? 0})
                {' · '}링크복사 {activeEvents['share:copy'] ?? 0} (헤더 {activeEvents['share:copy_header'] ?? 0} · 사건 {(activeEvents['share:copy_hero'] ?? 0) + (activeEvents['share:copy_card'] ?? 0) + (activeEvents['share:copy_breach'] ?? 0)})
              </div>
            </div>

            <div className="adm-ev-card is-red">
              <div className="adm-ev-top">
                <span className="adm-ev-l">공식 조회·공지 클릭</span>
                <Icon name="box-arrow-up-right" size={13} />
              </div>
              <div className="adm-ev-v mono">
                {(activeEvents['official:click'] ?? 0).toLocaleString()}
                <small>회</small>
              </div>
              <div className="adm-ev-s">
                속보 TOP3 {activeEvents['official:hero'] ?? 0} · 목록 {activeEvents['official:card'] ?? 0} · 요약페이지 {activeEvents['official:breach'] ?? 0}
              </div>
            </div>

            <div className="adm-ev-card">
              <div className="adm-ev-top">
                <span className="adm-ev-l">앱 설치 클릭</span>
                <Icon name="download" size={14} />
              </div>
              <div className="adm-ev-v mono">
                {(activeEvents['install:click'] ?? 0).toLocaleString()}
                <small>회</small>
              </div>
              <div className="adm-ev-s">
                헤더 {activeEvents['install:header'] ?? 0} · 하단독 {activeEvents['install:dock'] ?? 0}
                {' · '}설치수락 {activeEvents['install:accepted'] ?? 0}
              </div>
            </div>

            <div className="adm-ev-card">
              <div className="adm-ev-top">
                <span className="adm-ev-l">기사 원문 클릭</span>
                <Icon name="newspaper" size={14} />
              </div>
              <div className="adm-ev-v mono">
                {(activeEvents['article:click'] ?? 0).toLocaleString()}
                <small>회</small>
              </div>
              <div className="adm-ev-s">사건 카드 내 언론사 기사 이동</div>
            </div>

            <div className="adm-ev-card">
              <div className="adm-ev-top">
                <span className="adm-ev-l">사건 상세 펼치기</span>
                <Icon name="chevron-down" size={14} />
              </div>
              <div className="adm-ev-v mono">
                {(activeEvents['card:expand'] ?? 0).toLocaleString()}
                <small>회</small>
              </div>
              <div className="adm-ev-s">타임라인 행 클릭해서 상세 조회</div>
            </div>

            <div className="adm-ev-card">
              <div className="adm-ev-top">
                <span className="adm-ev-l">유출 제보 열기</span>
                <Icon name="megaphone" size={14} />
              </div>
              <div className="adm-ev-v mono">
                {(activeEvents['board:open'] ?? 0).toLocaleString()}
                <small>회</small>
              </div>
              <div className="adm-ev-s">
                제보 {activeEvents['board:post'] ?? 0}건 · 댓글 {activeEvents['board:reply'] ?? 0}건 (기간 내)
              </div>
            </div>

            <div className="adm-ev-card is-story">
              <div className="adm-ev-top">
                <span className="adm-ev-l">메이킹 스토리 조회</span>
                <Icon name="journal-text" size={14} />
              </div>
              <div className="adm-ev-v mono">
                {(activeEvents['story:unique'] ?? 0).toLocaleString()}
                <small>명</small>
              </div>
              <div className="adm-ev-s">
                총 조회 {(activeEvents['story:view'] ?? 0).toLocaleString()}회 · 상단 {activeEvents['story:click_header'] ?? 0} · 푸터 {activeEvents['story:click_footer'] ?? 0}
              </div>
            </div>
          </div>
        </section>

        {/* Hourly KST Traffic & Entry Page Panel */}
        <section className="adm-panel" style={{ marginBottom: 14 }}>
          <div className="adm-panel-head">
            <h2>
              시간대별 접속 추이 (KST 00–23시){' '}
              <span className="adm-scope mono">
                {selectedDate === 'ALL' ? '기간 전체' : selectedDate}
              </span>
            </h2>
            <span>
              집계 {hourlyStats.totalRecorded.toLocaleString()}건 · 메인 {hourlyStats.pages.home} · 상세 {hourlyStats.pages.breach} · 제작기 {hourlyStats.pages.story} · 허브 {hourlyStats.pages.hub}
            </span>
          </div>
          {hourlyStats.totalRecorded === 0 && activeBots.totalCrawls === 0 ? (
            <div className="adm-empty">
              시간대별 집계는 배포 시점 이후 접속부터 실시간으로 누적됩니다.
            </div>
          ) : (
            <div className="adm-hchart">
              {hourlyStats.hours.map(({ hh, total, bots }) => {
                const hPct = total > 0 ? Math.max(8, Math.round((total / hourlyStats.maxVal) * 100)) : 2;
                const bPct = bots > 0 ? Math.max(8, Math.round((bots / hourlyStats.maxVal) * 100)) : 0;
                return (
                  <div
                    key={hh}
                    className="adm-hcol"
                    title={`${hh}시: 접속 ${total}건 · 봇 탐지 ${bots}회`}
                  >
                    <span className="adm-hnum mono">{total > 0 ? total : ''}</span>
                    <div className="adm-htrack">
                      <span className="adm-hbar" style={{ height: `${hPct}%` }} />
                      {bots > 0 && (
                        <span className="adm-hbar-bot" style={{ height: `${bPct}%` }} />
                      )}
                    </div>
                    <span className="adm-hlbl mono">{hh}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Crawler & Bot Telemetry Panel (Non-blocking, Visitor Count Preserved) */}
        <section className="adm-panel" style={{ marginBottom: 14 }}>
          <div className="adm-panel-head">
            <h2>
              크롤러 · 봇 실시간 추적{' '}
              <span className="adm-scope mono">
                {selectedDate === 'ALL' ? '기간 전체' : selectedDate}
              </span>
            </h2>
            <span>
              총 {activeBots.totalCrawls.toLocaleString()}회 탐지
              {activeBots.adsenseCount > 0 && ` · 애드센스 계열 ${activeBots.adsenseCount.toLocaleString()}회`}
              {(hourlyStats.pages.botHome > 0 || hourlyStats.pages.botBreach > 0) &&
                ` · 메인 ${hourlyStats.pages.botHome} / 상세 ${hourlyStats.pages.botBreach}`}
              {' · 비차단(방문자 카운트 유지)'}
            </span>
          </div>
          {activeBots.entries.length === 0 ? (
            <div className="adm-empty">
              해당 기간에 탐지된 크롤러·봇이 아직 없습니다. (Mediapartners-Google · AdsBot · Googlebot · Yeti · Bingbot · AI 봇 · Headless 자동 식별 중)
            </div>
          ) : (
            <div className="adm-src-list">
              {activeBots.entries.map(([key, count], idx) => {
                const info = BOT_LABELS[key] || { label: key.slice(4), sub: key };
                const pct = activeBots.totalCrawls > 0 ? (count / activeBots.totalCrawls) * 100 : 0;
                const maxCnt = activeBots.entries[0]?.[1] || 1;
                const barPct = Math.max(4, Math.round((count / maxCnt) * 100));
                return (
                  <div key={key} className="adm-src-row">
                    <div className="adm-src-lbl">
                      <strong>
                        {info.label}
                        {info.badge && (
                          <span
                            className="mono"
                            style={{
                              marginLeft: 6,
                              fontSize: 10,
                              padding: '1px 5px',
                              borderRadius: 4,
                              background:
                                info.badge === 'AdSense'
                                  ? 'var(--red-bg)'
                                  : 'var(--ui-active-bg)',
                              color:
                                info.badge === 'AdSense'
                                  ? 'var(--red-pale)'
                                  : 'var(--ui-accent)',
                            }}
                          >
                            {info.badge}
                          </span>
                        )}
                      </strong>
                      <small className="mono">{info.sub}</small>
                    </div>
                    <div className="adm-src-track">
                      <div
                        className={`adm-src-bar c-${idx % 5}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                    <div className="adm-src-val mono">
                      {count.toLocaleString()}회 <span>{pct.toFixed(1)}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Daily Table */}
        <section className="adm-panel" style={{ marginBottom: 14 }}>
          <div className="adm-panel-head">
            <h2>일별 상세 기록</h2>
            <span>최근 날짜순</span>
          </div>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>날짜</th>
                  <th>방문자</th>
                  <th>신규</th>
                  <th>재방문</th>
                  <th>공유·복사</th>
                  <th>공식조회</th>
                  <th>주요 유입처</th>
                </tr>
              </thead>
              <tbody>
                {[...dayStats].reverse().map((d) => {
                  const topSrc = Object.entries(d.sources)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 3)
                    .map(([k, v]) => `${formatSourceLabel(k).label}(${v})`)
                    .join(', ');
                  return (
                    <tr
                      key={d.date}
                      className={selectedDate === d.date ? 'is-sel' : ''}
                      onClick={() => setSelectedDate(selectedDate === d.date ? 'ALL' : d.date)}
                    >
                      <td className="mono">{d.date}</td>
                      <td className="mono"><strong>{d.visitors}</strong></td>
                      <td className="mono">{d.newVisitors}</td>
                      <td className="mono">{d.returningVisitors}</td>
                      <td className="mono">{(d.events['share:click'] ?? 0) + (d.events['share:copy'] ?? 0)}</td>
                      <td className="mono">{d.events['official:click'] ?? 0}</td>
                      <td className="adm-td-src">{topSrc || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Board Moderation (Soft-delete / Restore only) */}
        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>
              제보 · 개선 제안 관리 (노출 {posts.filter((p) => !p.deleted).length}건 · 비노출{' '}
              {posts.filter((p) => p.deleted).length}건 · 댓글{' '}
              {posts.reduce((s, p) => s + p.replies.length, 0)})
            </h2>
            <div className="adm-seg">
              <button
                type="button"
                className={boardCategoryFilter === 'all' ? 'on' : ''}
                onClick={() => setBoardCategoryFilter('all')}
              >
                전체 ({posts.length})
              </button>
              <button
                type="button"
                className={boardCategoryFilter === 'breach' ? 'on' : ''}
                onClick={() => setBoardCategoryFilter('breach')}
              >
                유출 제보 ({posts.filter((p) => p.category === 'breach').length})
              </button>
              <button
                type="button"
                className={boardCategoryFilter === 'feedback' ? 'on' : ''}
                onClick={() => setBoardCategoryFilter('feedback')}
              >
                오류·기능 ({posts.filter((p) => p.category === 'feedback').length})
              </button>
            </div>
          </div>
          {(() => {
            const filteredBoardPosts =
              boardCategoryFilter === 'all'
                ? posts
                : posts.filter((p) => p.category === boardCategoryFilter);
            if (filteredBoardPosts.length === 0) {
              return <div className="adm-empty">해당 탭에 등록된 글이 없습니다.</div>;
            }
            return (
            <div className="adm-board-list">
              {filteredBoardPosts.map((p) => (
                <div key={p.id} className={`adm-board-item ${p.deleted ? 'is-deleted' : ''}`}>
                  <div className="adm-board-row">
                    <div className="adm-board-main">
                      <div className="adm-board-meta">
                        <span
                          className={`adm-cat-badge ${p.category === 'feedback' ? 'is-feedback' : 'is-breach'}`}
                        >
                          {p.category === 'feedback' ? '오류·기능' : '유출 제보'}
                        </span>
                        <strong>{p.nickname}</strong>
                        <span className="mono">{formatKstTime(p.createdAt)}</span>
                        <span>♥ {p.likes}</span>
                        <span>댓글 {p.replies.length}</span>
                        {p.imageIds.length > 0 && <span>캡쳐 {p.imageIds.length}장</span>}
                        {p.deleted && (
                          <span className="adm-hidden-badge">
                            비노출 ({p.deletedBy === 'author' ? '작성자 삭제' : '관리자 숨김'}
                            {p.deletedAt ? ` · ${formatKstTime(p.deletedAt)}` : ''})
                          </span>
                        )}
                      </div>
                      {renderMetaBadges(p.id, p.nickname)}
                      {(() => {
                        const isLong = p.text.length > ADM_COLLAPSE_LENGTH;
                        const isExpanded = Boolean(expandedPostIds[p.id]);
                        const shown =
                          isLong && !isExpanded
                            ? `${p.text.slice(0, ADM_COLLAPSE_LENGTH).trimEnd()}…`
                            : p.text;
                        return (
                          <>
                            {p.text && <p>{shown}</p>}
                            {isLong && (
                              <button
                                type="button"
                                className="board-expand-btn"
                                style={{ marginTop: 6 }}
                                onClick={() =>
                                  setExpandedPostIds((prev) => ({
                                    ...prev,
                                    [p.id]: !prev[p.id],
                                  }))
                                }
                              >
                                <Icon
                                  name={isExpanded ? 'chevron-up' : 'chevron-down'}
                                  size={12}
                                />
                                <span>
                                  {isExpanded
                                    ? '접기'
                                    : `펼쳐보기 (+${(p.text.length - ADM_COLLAPSE_LENGTH).toLocaleString()}자)`}
                                </span>
                              </button>
                            )}
                            {p.imageIds.length > 0 && (
                              <AdminPostImages
                                imageIds={p.imageIds}
                                onPreview={setLightboxSrc}
                              />
                            )}
                          </>
                        );
                      })()}
                    </div>
                    <button
                      type="button"
                      className={p.deleted ? 'adm-restore-btn' : 'adm-del-btn'}
                      disabled={deletingPostId === p.id}
                      onClick={() => handleToggleHidePost(p)}
                    >
                      <Icon name={p.deleted ? 'arrow-counterclockwise' : 'eye-slash'} size={13} />
                      {p.deleted ? '복구' : '비노출'}
                    </button>
                  </div>
                  {p.replies.length > 0 && (
                    <div className="adm-board-replies">
                      {p.replies.map((r) => (
                        <div
                          key={r.id}
                          className={`adm-board-reply-row ${r.deleted ? 'is-deleted' : ''}`}
                        >
                          <div className="adm-board-main">
                            <div className="adm-board-meta">
                              <Icon name="arrow-return-right" size={11} />
                              <strong>{r.nickname}</strong>
                              <span className="mono">{formatKstTime(r.createdAt)}</span>
                              {r.deleted && (
                                <span className="adm-hidden-badge">
                                  비노출 ({r.deletedBy === 'author' ? '작성자 삭제' : '관리자 숨김'}
                                  {r.deletedAt ? ` · ${formatKstTime(r.deletedAt)}` : ''})
                                </span>
                              )}
                            </div>
                            {renderMetaBadges(`${p.id}__${r.id}`, r.nickname)}
                            <p>{r.text}</p>
                          </div>
                          <button
                            type="button"
                            className={`${r.deleted ? 'adm-restore-btn' : 'adm-del-btn'} is-sm`}
                            disabled={deletingPostId === `${p.id}/${r.id}`}
                            onClick={() => handleToggleHideReply(p.id, r)}
                          >
                            {r.deleted ? '복구' : '비노출'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            );
          })()}
        </section>
      </div>

      {lightboxSrc && (
        <div
          className="board-lightbox"
          onClick={() => setLightboxSrc(null)}
          role="dialog"
          aria-modal="true"
          aria-label="첨부 캡쳐 크게 보기"
        >
          <button
            type="button"
            className="board-lightbox-close"
            onClick={() => setLightboxSrc(null)}
            aria-label="이미지 닫기"
          >
            <Icon name="x-lg" size={20} />
          </button>
          <img
            src={lightboxSrc}
            alt="제보 첨부 캡쳐 원본"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
