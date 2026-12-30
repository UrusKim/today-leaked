import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './components/Icon';
import rawIncidents from './data/incidents.json';
import { BreachIncident, RiskTag } from './types';
import { MonthlyChart } from './components/MonthlyChart';
import { IncidentCard } from './components/IncidentCard';
import { InstallPrompt } from './components/InstallPrompt';
import { BoardModal } from './components/BoardModal';
import { fetchLastCheckedAt, trackAndFetchVisits, VisitStats } from './utils/visitCounter';
import { trackEvent, trackRtdbEvents } from './utils/analytics';
import { formatSummaryParagraphs } from './utils/formatSummary';
import { isMajorIncident, scoreIncidentSearch } from './utils/searchIncidents';

declare const __LAST_UPDATED__: string;

const INCIDENTS: BreachIncident[] = [...(rawIncidents as BreachIncident[])];

type TabMode = 'all' | 'major';

const RISK_TAGS: RiskTag[] = [
  '결제·계좌',
  '주민·신분증',
  '비밀번호',
  '공동현관비번',
  'CI·인증키',
  '연락처·주소',
];

const OFFICIAL_HUBS = [
  {
    name: '털린 내 정보 찾기',
    desc: '다크웹·음성화 사이트 계정 유출 통합 조회 (KISA·개보위)',
    url: 'https://kidc.eprivacy.go.kr',
    domain: 'kidc.eprivacy.go.kr',
  },
  {
    name: '명의도용방지 엠세이퍼',
    desc: '내 명의 휴대폰 개통 현황 조회 및 신규 가입 차단',
    url: 'https://www.msafer.or.kr',
    domain: 'msafer.or.kr',
  },
  {
    name: '개인정보 포털',
    desc: '본인확인 내역 조회 및 가입 웹사이트 일괄 탈퇴',
    url: 'https://www.privacy.go.kr',
    domain: 'privacy.go.kr',
  },
  {
    name: '어카운트인포',
    desc: '내 명의 계좌·카드 한눈에 확인 및 비대면 개설 차단',
    url: 'https://www.payinfo.or.kr',
    domain: 'payinfo.or.kr',
  },
  {
    name: '개인통관고유부호 재발급',
    desc: '롯데온 등 통관부호 유출 시 유니패스 즉시 재발급',
    url: 'https://unipass.customs.go.kr/csp/persIndex.do',
    domain: 'unipass.customs.go.kr',
  },
];

function getDaysSince(dateStr: string): number {
  const today = new Date();
  const target = new Date(`${dateStr}T00:00:00`);
  return Math.max(0, Math.floor((today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24)));
}

function scoreHeroIncident(inc: BreachIncident): number {
  let score = 0;
  if (inc.tier === 'major') score += 40;
  if (inc.popular) score += 25;
  if (inc.severity === 'critical') score += 20;
  else if (inc.severity === 'high') score += 10;
  if (inc.linkType === 'lookup') score += 10;
  else if (inc.linkType === 'notice') score += 6;

  if (typeof inc.affectedCount === 'number' && inc.affectedCount > 0) {
    score += Math.min(60, Math.log10(inc.affectedCount + 1) * 11);
  } else if (inc.tier === 'major' && inc.severity === 'critical') {
    score += 22;
  }

  // Slight recency boost within the 3-day window
  const age = getDaysSince(inc.announcedDate);
  score += Math.max(0, 6 - age * 1.5);
  return score;
}

function formatTotalAffected(total: number): { num: string; unit: string } {
  if (total >= 100_000_000) {
    return { num: (total / 100_000_000).toFixed(1), unit: '억' };
  }
  return { num: Math.round(total / 10000).toLocaleString(), unit: '만' };
}

const shortName = (service: string) => service.split(' (')[0];
const PAGE_SIZE = 30;
const THEME_KEY = 'today-leaked:theme';

function inferAffectedUnit(label: string): string {
  const m = label.match(/\d[\d,.\s만천억백십~-]*\s*(명|건|계정|개|대|곳)/);
  if (m) return m[1];
  if (label.includes('건') && !label.includes('명')) return '건';
  if (label.includes('계정') && !label.includes('명')) return '계정';
  return '명';
}

function formatCompactScale(inc: BreachIncident): string {
  if (typeof inc.affectedCount === 'number' && inc.affectedCount > 0) {
    const unit = inferAffectedUnit(inc.affectedLabel || '');
    if (inc.affectedCount >= 10000) {
      return `${(inc.affectedCount / 10000).toFixed(1).replace(/\.0$/, '')}만 ${unit}`;
    }
    return `${inc.affectedCount.toLocaleString()}${unit}`;
  }
  return inc.riskTags[0] || '유출 확인';
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    try {
      return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [search, setSearch] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('q')?.trim() || '';
  });
  const [tab, setTab] = useState<TabMode>('all');
  const [onlyLookup, setOnlyLookup] = useState(false);
  const [sortBy, setSortBy] = useState<'occurred' | 'announced'>('announced');
  const [selectedRisk, setSelectedRisk] = useState<RiskTag | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [visits, setVisits] = useState<VisitStats | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>(__LAST_UPDATED__);

  const [showBoard, setShowBoard] = useState(false);
  const [boardCount, setBoardCount] = useState(0);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [installTrigger, setInstallTrigger] = useState(0);
  const [isStandaloneApp, setIsStandaloneApp] = useState(false);
  const [openHeroId, setOpenHeroId] = useState<string | null>(null);
  const controlsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    trackAndFetchVisits().then((res) => {
      if (res) setVisits(res);
    });
    fetchLastCheckedAt().then((checked) => {
      if (checked && checked > __LAST_UPDATED__) {
        setLastUpdated(checked);
      }
    });
  }, []);

  const handleKakaoShare = async (placement: 'header' | 'dock') => {
    trackRtdbEvents(['share:click', `share:${placement}`]);
    const shareUrl = 'https://leakedtoday.com/?utm_source=kakao&utm_medium=share';
    const shareText = `오늘도 털렸어? — 2025~2026 국내 개인정보 유출 리포트 (${INCIDENTS.length}건)\n내가 쓰는 곳 털렸는지 공식 링크로 바로 확인해 보세요.`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '오늘도 털렸어? — 국내 개인정보 유출 리포트',
          text: shareText,
          url: shareUrl,
        });
        trackEvent('share_click', { method: 'native_share', placement });
        trackRtdbEvents(['share:native_done']);
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      trackEvent('share_click', { method: 'clipboard', placement });
      trackRtdbEvents(['share:clipboard']);
      setShareToast('링크가 복사되었습니다! 카톡 채팅방에 붙여넣기 하세요.');
    } catch {
      setShareToast('주소창 링크를 복사해 카톡에 공유해 주세요.');
    }
    window.setTimeout(() => setShareToast(null), 2800);
  };

  const handleCopyShareLink = async (
    placement: 'header' | 'hero',
    incidentId?: string
  ) => {
    const shareUrl = incidentId
      ? `https://leakedtoday.com/breach/${incidentId}/?utm_source=share&utm_medium=copy`
      : 'https://leakedtoday.com/?utm_source=share&utm_medium=copy';
    trackRtdbEvents(['share:copy', `share:copy_${placement}`]);
    trackEvent('share_click', {
      method: incidentId ? 'copy_incident' : 'copy_url',
      placement,
      incident_id: incidentId,
    });
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareToast('공유 링크가 복사되었습니다! 슬랙·카톡·커뮤니티에 붙여넣기 하세요.');
    } catch {
      setShareToast('주소창 링크를 복사해 공유해 주세요.');
    }
    window.setTimeout(() => setShareToast(null), 2600);
  };

  const openBoard = (placement: 'header' | 'dock' | 'top_banner') => {
    setShowBoard(true);
    trackEvent('board_open', { placement });
    trackRtdbEvents(['board:open', `board:open:${placement}`]);
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore storage errors
    }
    if (next === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', next === 'light' ? '#e8ecef' : '#131822');
    }
    trackEvent('theme_toggle', { theme: next });
  };

  const focusSearch = () => {
    trackEvent('dock_search_click');
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    const input = document.getElementById('service-search');
    if (input) {
      input.scrollIntoView({ behavior, block: 'center' });
      window.setTimeout(() => {
        input.focus({ preventScroll: true });
      }, 280);
    } else {
      controlsRef.current?.scrollIntoView({ behavior, block: 'start' });
    }
  };

  const scrollToTop = () => {
    trackEvent('dock_scroll_top_click');
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const openInstall = (placement: 'header' | 'dock') => {
    setInstallTrigger((n) => n + 1);
    trackEvent('pwa_download_click', { placement });
    trackRtdbEvents(['install:click', `install:${placement}`]);
  };

  const dateField: 'occurredDate' | 'announcedDate' =
    sortBy === 'occurred' ? 'occurredDate' : 'announcedDate';

  const sortedIncidents = useMemo(() => {
    const secondary: 'occurredDate' | 'announcedDate' =
      dateField === 'occurredDate' ? 'announcedDate' : 'occurredDate';
    return [...INCIDENTS].sort(
      (a, b) =>
        b[dateField].localeCompare(a[dateField]) || b[secondary].localeCompare(a[secondary])
    );
  }, [dateField]);

  const majorIncidents = useMemo(
    () => sortedIncidents.filter(isMajorIncident),
    [sortedIncidents]
  );

  const lookupCount = useMemo(
    () => INCIDENTS.filter((i) => i.linkType === 'lookup').length,
    []
  );

  const recent7dCount = useMemo(
    () => INCIDENTS.filter((i) => getDaysSince(i.announcedDate) <= 7).length,
    []
  );

  const disclosedCount = useMemo(
    () => INCIDENTS.filter((i) => typeof i.affectedCount === 'number' && i.affectedCount > 0).length,
    []
  );

  const riskCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const tag of RISK_TAGS) {
      counts[tag] = INCIDENTS.filter((i) => i.riskTags.includes(tag)).length;
    }
    return counts;
  }, []);

  const { heroIncidents, heroWindowLabel } = useMemo(() => {
    const pickTop3 = (list: BreachIncident[]) =>
      [...list]
        .sort(
          (a, b) =>
            scoreHeroIncident(b) - scoreHeroIncident(a) ||
            b.announcedDate.localeCompare(a.announcedDate)
        )
        .slice(0, 3);

    const last3d = INCIDENTS.filter((i) => getDaysSince(i.announcedDate) <= 3);
    if (last3d.length >= 3) {
      return { heroIncidents: pickTop3(last3d), heroWindowLabel: '최근 3일 주요 속보 TOP 3' };
    }
    const last7d = INCIDENTS.filter((i) => getDaysSince(i.announcedDate) <= 7);
    if (last7d.length >= 3) {
      return { heroIncidents: pickTop3(last7d), heroWindowLabel: '최근 7일 주요 속보 TOP 3' };
    }
    return {
      heroIncidents: pickTop3(
        [...INCIDENTS].sort((a, b) => b.announcedDate.localeCompare(a.announcedDate)).slice(0, 12)
      ),
      heroWindowLabel: '최신 주요 속보 TOP 3',
    };
  }, []);

  const totalAffected = useMemo(() => {
    const sum = INCIDENTS.reduce((acc, i) => acc + (i.affectedCount ?? 0), 0);
    return formatTotalAffected(sum);
  }, []);

  const tickerItems = sortedIncidents.filter((i) => i.tier === 'major').slice(0, 10);

  const isSearching = Boolean(search.trim());

  const filteredIncidents = useMemo(() => {
    const q = search.trim();
    const matched: { inc: BreachIncident; score: number }[] = [];

    for (const inc of sortedIncidents) {
      if (!q && !selectedMonth && tab === 'major' && !isMajorIncident(inc)) {
        continue;
      }
      if (onlyLookup && inc.linkType !== 'lookup') continue;
      if (selectedRisk && !inc.riskTags.includes(selectedRisk)) continue;
      if (selectedMonth && !inc[dateField].startsWith(selectedMonth)) continue;

      if (q) {
        const score = scoreIncidentSearch(inc, q);
        if (score === 0) continue;
        matched.push({ inc, score });
      } else {
        matched.push({ inc, score: 1 });
      }
    }

    if (q) {
      matched.sort((a, b) => b.score - a.score);
    }
    return matched.map((m) => m.inc);
  }, [sortedIncidents, dateField, search, tab, onlyLookup, selectedRisk, selectedMonth]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [tab, sortBy, onlyLookup, selectedRisk, selectedMonth, search]);

  const handleChangeSortBy = (next: 'occurred' | 'announced') => {
    if (next === sortBy) return;
    setSortBy(next);
    setSelectedMonth(null);
    trackEvent('sort_change', { sort_by: next });
  };

  const monthTotalCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const inc of filteredIncidents) {
      const ym = inc[dateField].slice(0, 7);
      counts.set(ym, (counts.get(ym) ?? 0) + 1);
    }
    return counts;
  }, [filteredIncidents, dateField]);

  const shouldPaginate = !search.trim() && !selectedMonth;

  const visibleIncidents = useMemo(
    () => (shouldPaginate ? filteredIncidents.slice(0, visibleCount) : filteredIncidents),
    [filteredIncidents, shouldPaginate, visibleCount]
  );

  const remainingCount = filteredIncidents.length - visibleIncidents.length;

  const groupedByMonth = useMemo(() => {
    const map = new Map<string, BreachIncident[]>();
    for (const inc of visibleIncidents) {
      const ym = inc[dateField].slice(0, 7);
      const list = map.get(ym) ?? [];
      list.push(inc);
      map.set(ym, list);
    }
    return Array.from(map.entries());
  }, [visibleIncidents, dateField]);

  const hasActiveFilter = Boolean(search.trim() || onlyLookup || selectedRisk || selectedMonth || tab !== 'all');

  const resetAllFilters = () => {
    setSearch('');
    setTab('all');
    setOnlyLookup(false);
    setSelectedRisk(null);
    setSelectedMonth(null);
  };

  return (
    <>
    <div className="ios-status-shield" aria-hidden="true" />
    <div className="app-shell">
      {/* Breaking Ticker */}
      <div className="ticker-bar" aria-label="최신 주요 개인정보 유출 속보">
        <span className="ticker-label">
          <span className="ticker-pulse" />
          BREACH LOG
        </span>
        <div className="ticker-track-wrap">
          <div className="ticker-track">
            {[...tickerItems, ...tickerItems].map((item, idx) => (
              <span
                key={`${item.id}-${idx}`}
                className="ticker-item"
                aria-hidden={idx >= tickerItems.length ? true : undefined}
              >
                <span className="ticker-date mono">{item[dateField].slice(5).replace('-', '.')}</span>
                <strong>{shortName(item.service)}</strong>
                <span>{item.affectedLabel}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="container">
        {/* Clean Header */}
        <header className="nr-header">
          <div className="nr-header-top">
            <div className="nr-brand-row">
              <h1 className="nr-brand-title">
                오늘도 털렸어<span className="qmark">?</span>
              </h1>
              {visits && (
                <div className="visit-counter" title="오늘 순방문자 / 누적 방문자">
                  <Icon name="people" size={12} />
                  <span className="visit-label">오늘</span>
                  <span className="visit-today mono">{visits.today.toLocaleString()}</span>
                  <span className="visit-sep">/</span>
                  <span className="visit-total mono">{visits.total.toLocaleString()}</span>
                </div>
              )}
            </div>

            <div className="nr-header-actions">
              <button
                type="button"
                className="nr-icon-btn"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
                title={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
              >
                <Icon name={theme === 'dark' ? 'sun' : 'moon-stars'} size={15} />
              </button>
              {!isStandaloneApp && (
                <button
                  type="button"
                  className="nr-hbtn hide-sm"
                  onClick={() => openInstall('header')}
                  title="홈 화면·바탕화면 앱으로 설치"
                >
                  <Icon name="download" size={14} />
                  앱 설치
                </button>
              )}
              <button
                type="button"
                className="nr-hbtn hide-sm"
                onClick={() => handleCopyShareLink('header')}
                title="공유용 링크 복사 (슬랙·카톡·커뮤니티)"
              >
                <Icon name="link-45deg" size={15} />
                링크 복사
              </button>
              <button
                type="button"
                className="nr-hbtn is-kakao hide-sm"
                onClick={() => handleKakaoShare('header')}
              >
                <Icon name="chat-fill" size={14} />
                카톡 공유
              </button>
            </div>
          </div>

          <div className="nr-brand-sub">
            <span className="nr-sub-meta">
              <span className="hide-sm">2025–2026 국내 개인정보 유출 리포트 · </span>
              Last updated <strong className="mono">{lastUpdated}</strong>
            </span>
            <span className="nr-sub-sep hide-sm" aria-hidden="true">·</span>
            <a
              href="/story/"
              className="nr-story-link"
              onClick={() => {
                trackEvent('story_click', { placement: 'header' });
                trackRtdbEvents(['story:click_header']);
              }}
            >
              <Icon name="journal-text" size={11} />
              <span>제작기</span>
              <Icon name="chevron-right" size={10} />
            </a>
          </div>
        </header>

        {/* Responsive Newsroom Workspace: PC 2-column (65% Left / 35% Right Rail) | Mobile unified vertical */}
        <div className={`nr-workspace ${isSearching ? 'is-searching' : ''}`}>
          {/* Left Column (PC): Top Search + Tabs/Filters + Timeline Feed */}
          <div className="nr-col-main">
            {/* Top Search Bar */}
            <div className="nr-area-search">
              <div className="nr-search-box">
                <Icon name="search" size={15} className="nr-search-ico" />
                <input
                  id="service-search"
                  type="search"
                  className="nr-search-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="내가 쓰는 서비스 검색 (쿠팡, SKT, 롯데온...)"
                  aria-label="서비스명 또는 유출 항목 검색"
                  autoComplete="off"
                />
                {search && (
                  <button
                    type="button"
                    className="nr-search-clear"
                    onClick={() => setSearch('')}
                    aria-label="검색어 지우기"
                  >
                    <Icon name="x-lg" size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Feed Area: 2 Tabs + Inline Sort + Filter Pills + Timeline */}
            <div className="nr-area-feed" ref={controlsRef}>
              <div className="nr-controls-wrap">
                <div className="nr-controls">
                  <div className="nr-tabs" role="tablist" aria-label="사건 보기 필터">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'all'}
                      className={`nr-tab ${tab === 'all' ? 'on' : ''}`}
                      onClick={() => setTab('all')}
                    >
                      전체 <small>{INCIDENTS.length}</small>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'major'}
                      className={`nr-tab ${tab === 'major' ? 'on' : ''}`}
                      onClick={() => setTab('major')}
                      title="피해 규모 1만 명 이상 또는 주요 대중 브랜드"
                    >
                      대형 사건 <small>{majorIncidents.length}</small>
                    </button>
                  </div>

                  <div className="nr-sort-seg" role="group" aria-label="타임라인 정렬 기준">
                    <button
                      type="button"
                      className={sortBy === 'announced' ? 'on' : ''}
                      onClick={() => handleChangeSortBy('announced')}
                    >
                      <span className="hide-sm">공지·보도순</span>
                      <span className="show-sm">공지순</span>
                    </button>
                    <button
                      type="button"
                      className={sortBy === 'occurred' ? 'on' : ''}
                      onClick={() => handleChangeSortBy('occurred')}
                    >
                      <span className="hide-sm">발생일순</span>
                      <span className="show-sm">발생순</span>
                    </button>
                  </div>
                </div>

                <div className="risk-strip" aria-label="유출 항목 및 조회 필터">
                  <button
                    type="button"
                    className={`rpill is-neutral ${selectedRisk === null && !onlyLookup ? 'on' : ''}`}
                    onClick={() => {
                      setSelectedRisk(null);
                      setOnlyLookup(false);
                    }}
                  >
                    전체
                  </button>
                  <button
                    type="button"
                    className={`rpill is-lookup-chip ${onlyLookup ? 'on' : ''}`}
                    onClick={() => setOnlyLookup((prev) => !prev)}
                    title="기업이 공식 '유출 여부 조회 페이지'를 별도 제공하는 사건만 보기"
                  >
                    공식 조회
                    <b className="mono">{lookupCount}</b>
                  </button>
                  {selectedMonth && (
                    <button
                      type="button"
                      className="rpill is-month-chip"
                      onClick={() => setSelectedMonth(null)}
                    >
                      {selectedMonth.replace('-', '.')}월 ×
                    </button>
                  )}
                  {RISK_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`rpill ${selectedRisk === tag ? 'on' : ''}`}
                      onClick={() => setSelectedRisk((prev) => (prev === tag ? null : tag))}
                    >
                      {tag}
                      <b className="mono">{riskCounts[tag]}</b>
                    </button>
                  ))}
                </div>
              </div>

              {/* Main Newsroom Timeline */}
              <main className="nr-timeline" aria-label="개인정보 유출 타임라인">
                {(isSearching || onlyLookup || selectedMonth || selectedRisk) && (
                  <div className="nr-filter-banner" aria-live="polite">
                    <span>
                      {onlyLookup && !isSearching && !selectedMonth && !selectedRisk ? (
                        <>
                          기업 공식 유출 여부 조회 페이지 제공 <strong>{filteredIncidents.length}곳</strong>
                        </>
                      ) : (
                        <>
                          {isSearching ? `‘${search.trim()}’ ` : ''}
                          {onlyLookup ? '[공식 조회] ' : ''}
                          {selectedMonth ? `${selectedMonth.replace('-', '.')}월 ` : ''}
                          {selectedRisk ? `[${selectedRisk}] ` : ''}
                          결과 <strong>{filteredIncidents.length}건</strong>
                        </>
                      )}
                    </span>
                    {hasActiveFilter && (
                      <button type="button" className="nr-reset-link" onClick={resetAllFilters}>
                        초기화
                      </button>
                    )}
                  </div>
                )}

                {groupedByMonth.length === 0 ? (
                  <div className="nr-empty">
                    <p className="nr-empty-title">
                      {isSearching
                        ? `‘${search.trim()}’ 관련 유출 기록이 없습니다.`
                        : '조건에 맞는 유출 사건이 없습니다.'}
                    </p>
                    <p className="nr-empty-sub">
                      유출 안내 문자·메일을 받으셨다면 제보해 주세요.{' '}
                      <a href="https://kidc.eprivacy.go.kr" target="_blank" rel="noopener noreferrer">
                        KISA 털린 내 정보 찾기 ↗
                      </a>
                    </p>
                    <div className="nr-empty-actions">
                      {isSearching && (
                        <button
                          type="button"
                          className="nr-cta is-primary"
                          onClick={() => openBoard('top_banner')}
                        >
                          <Icon name="megaphone" size={13} />
                          이 서비스 제보하기
                        </button>
                      )}
                      <button type="button" className="breaking-btn-secondary" onClick={resetAllFilters}>
                        전체 타임라인 보기
                      </button>
                    </div>
                  </div>
                ) : (
                  groupedByMonth.map(([ym, items], idx) => {
                    const [y, m] = ym.split('-');
                    const totalInMonth = monthTotalCounts.get(ym) ?? items.length;
                    const countLabel =
                      items.length < totalInMonth ? `${items.length}/${totalInMonth}건` : `${items.length}건`;
                    return (
                      <section key={ym} className="nr-month-group">
                        <div className="nr-month-head">
                          <span className={`nr-month-ym mono ${idx === 0 ? 'is-latest' : ''}`}>
                            {y}.{m}
                          </span>
                          <span className="nr-month-meta">
                            {countLabel} · {sortBy === 'occurred' ? '발생일' : '공지·보도일'} 기준
                          </span>
                        </div>
                        <div className="nr-list">
                          {items.map((incident) => (
                            <IncidentCard key={incident.id} incident={incident} sortBy={sortBy} />
                          ))}
                        </div>
                      </section>
                    );
                  })
                )}

                {remainingCount > 0 && (
                  <div className="nr-more-wrap">
                    <button
                      type="button"
                      className="nr-more-btn"
                      onClick={() => {
                        const next = Math.min(filteredIncidents.length, visibleCount + PAGE_SIZE);
                        setVisibleCount(next);
                        trackEvent('timeline_load_more', {
                          visible: next,
                          total: filteredIncidents.length,
                        });
                      }}
                    >
                      <span>더보기 (+{Math.min(PAGE_SIZE, remainingCount)}건)</span>
                      <span className="nr-more-meta mono">
                        {visibleIncidents.length} / {filteredIncidents.length}
                      </span>
                      <Icon name="chevron-down" size={13} />
                    </button>
                    <button
                      type="button"
                      className="nr-more-all"
                      onClick={() => {
                        setVisibleCount(filteredIncidents.length);
                        trackEvent('timeline_show_all', { total: filteredIncidents.length });
                      }}
                    >
                      전체 보기
                    </button>
                  </div>
                )}
              </main>
            </div>
          </div>

          {/* Right Rail (PC Sticky Sidebar) | Ordered into Mobile Flow via display:contents */}
          <aside className="nr-col-rail" aria-label="속보, 통계 및 제보">
            {/* Compact TOP 3 Breaking Card */}
            <div className="nr-area-breaking">
              <div className="breaking-card">
                <span className="breaking-wm" aria-hidden="true">
                  BREAKING
                </span>
                <div className="breaking-kicker">
                  <span className="breaking-dot" />
                  {heroWindowLabel}
                </div>
                <div className="breaking-slots">
                  {heroIncidents.map((item, idx) => {
                    const displayName = shortName(item.service).split(' · ')[0];
                    const compactScale = formatCompactScale(item);
                    const isOpen = openHeroId === item.id;
                    const ctaPrimary = item.linkType === 'lookup' || item.linkType === 'notice';
                    const ctaLabel =
                      item.linkType === 'lookup'
                        ? '내 정보 유출 조회'
                        : item.linkType === 'notice'
                        ? '공식 공지 원문'
                        : item.linkType === 'board'
                        ? '공식 공지 게시판'
                        : '공식 사이트 이동';

                    return (
                      <div
                        key={item.id}
                        className={`bslot-wrap ${idx === 0 ? 'is-first' : ''} ${isOpen ? 'is-open' : ''}`}
                      >
                        <button
                          type="button"
                          className={`breaking-slot ${idx === 0 ? 'is-first' : ''}`}
                          aria-expanded={isOpen}
                          onClick={() => {
                            const next = isOpen ? null : item.id;
                            setOpenHeroId(next);
                            if (next) {
                              trackEvent('card_expand', { incident_id: item.id, placement: `hero_${idx + 1}` });
                              trackRtdbEvents(['card:expand']);
                            }
                          }}
                        >
                          <span className="bslot-rank mono">{idx + 1}</span>
                          <div className="bslot-main">
                            <div className="bslot-co-row">
                              <h2 className="bslot-co">{displayName}</h2>
                              <span className="bslot-scale">{compactScale}</span>
                            </div>
                          </div>
                          <span className="bslot-go" aria-hidden="true">
                            <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size={12} />
                          </span>
                        </button>

                        {isOpen && (
                          <div className="bslot-drawer">
                            <div className="nr-pills">
                              {item.leakedItems.map((lItem) => (
                                <span key={lItem} className="nr-pill">
                                  {lItem}
                                </span>
                              ))}
                            </div>
                            <div className="nr-summary">
                              {formatSummaryParagraphs(item.summary).map((para, pIdx) => (
                                <p key={pIdx}>{para}</p>
                              ))}
                            </div>
                            <div className="nr-details">
                              <div className="nr-detail-line">
                                <strong>일시</strong>
                                <span>
                                  발생·인지 {item.occurredDate} · 공지·보도 {item.announcedDate}
                                  {item.incidentPeriod ? ` (${item.incidentPeriod})` : ''}
                                </span>
                              </div>
                              <div className="nr-detail-line">
                                <strong>경위</strong>
                                <span>{item.cause}</span>
                              </div>
                              <div className="nr-detail-line">
                                <strong>확인</strong>
                                <span>{item.checkGuide}</span>
                              </div>
                            </div>
                            <div className="nr-cta-row">
                              <a
                                href={item.officialCheckUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`nr-cta ${ctaPrimary ? 'is-primary' : 'is-ghost'}`}
                                title={item.officialCheckLabel}
                                onClick={() => {
                                  trackEvent('click_official_check', {
                                    incident_id: item.id,
                                    service: item.service,
                                    link_type: item.linkType,
                                    placement: `hero_${idx + 1}`,
                                  });
                                  trackRtdbEvents(['official:click', 'official:hero']);
                                }}
                              >
                                {ctaLabel}
                                <Icon name="arrow-right" size={13} />
                              </a>
                              {item.articleUrl && (
                                <a
                                  href={item.articleUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="nr-cta is-ghost"
                                  title={`${item.articleSource} · ${item.articleTitle}`}
                                  onClick={() => {
                                    trackEvent('click_article', {
                                      incident_id: item.id,
                                      service: item.service,
                                      source: item.articleSource,
                                      placement: `hero_${idx + 1}`,
                                    });
                                    trackRtdbEvents(['article:click']);
                                  }}
                                >
                                  <Icon name="newspaper" size={12} />
                                  {item.articleSource || '기사 원문'}
                                </a>
                              )}
                              {item.hotline && (
                                <a href={`tel:${item.hotline}`} className="nr-cta is-ghost">
                                  <Icon name="telephone" size={12} />
                                  {item.hotline}
                                </a>
                              )}
                              <a href={`/breach/${item.id}/`} className="nr-cta is-ghost">
                                <Icon name="link-45deg" size={13} />
                                요약 페이지
                              </a>
                              <button
                                type="button"
                                className="nr-cta is-ghost"
                                onClick={() => handleCopyShareLink('hero', item.id)}
                              >
                                <Icon name="share" size={12} />
                                링크 복사
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Unified Stats & Dynamic Rolling 12-Month Chart */}
            <div className="nr-area-stats">
              <MonthlyChart
                incidents={INCIDENTS}
                sortBy={sortBy}
                selectedMonth={selectedMonth}
                onSelectMonth={(ym) => {
                  setSelectedMonth(ym);
                  if (ym) trackEvent('chart_month_filter', { month: ym });
                }}
                totalAffectedNum={totalAffected.num}
                totalAffectedUnit={totalAffected.unit}
                disclosedCount={disclosedCount}
                recent7dCount={recent7dCount}
                lookupCount={lookupCount}
                onlyLookup={onlyLookup}
                onToggleLookup={() => {
                  setOnlyLookup((prev) => !prev);
                  trackEvent('stats_lookup_toggle');
                }}
              />
            </div>

            {/* Top Report Bar (Mobile Top Position Kept | PC Right Sidebar Card) */}
            <div className="nr-area-report">
              <button
                type="button"
                className="report-top-bar"
                onClick={() => openBoard('top_banner')}
                aria-label="유출 안내 문자·메일 제보하기"
              >
                <span className="rtb-left">
                  <span className="rtb-badge" aria-hidden="true">
                    <Icon name="megaphone" size={14} />
                  </span>
                  <span className="rtb-copy">
                    <strong>유출 안내 문자·메일을 받으셨나요?</strong>
                    <span className="rtb-sub hide-sm">
                      목록에 없는 사건을 제보해 주시면 공식 공지 확인 후 반영합니다
                    </span>
                  </span>
                </span>
                <span className="rtb-cta">
                  제보하기
                  {boardCount > 0 && <span className="rtb-cnt mono">{boardCount}</span>}
                  <Icon name="chevron-right" size={12} />
                </span>
              </button>
            </div>
          </aside>
        </div>
      </div>

      {/* Official Government Hub Footer */}
      <footer className="hub-section">
        <div className="container">
          <h2 className="hub-title">정부·공공 공식 통합 점검 바로가기</h2>
          <p className="hub-sub">
            개별 기업 확인 외에도 아래 공식 서비스에서 다크웹 유출·명의도용을 무료로 점검할 수 있습니다.
          </p>
          <div className="hub-grid">
            {OFFICIAL_HUBS.map((hub) => (
              <a
                key={hub.name}
                href={hub.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hub-card"
              >
                <div className="hub-card-top">
                  <span>{hub.name}</span>
                  <Icon name="box-arrow-up-right" size={14} />
                </div>
                <div className="hub-card-desc">{hub.desc}</div>
                <div className="hub-card-domain mono">{hub.domain}</div>
              </a>
            ))}
          </div>
          <div className="smishing-banner">
            <Icon name="shield-exclamation" size={18} style={{ flexShrink: 0, marginTop: 2, color: '#f87171' }} />
            <div>
              <strong>스미싱 주의:</strong> 문자 속 유출 조회·보상금 단축 URL은 누르지 말고 공식 앱이나 도메인으로 직접 접속하세요.
            </div>
          </div>
          <nav className="seo-hub-nav" aria-label="유출 조회 가이드 및 업종·월별 총정리">
            <a href="/check/" className="seo-hub-pill is-accent">
              내 개인정보 유출 조회 방법
            </a>
            <a href="/monthly/2026-12/" className="seo-hub-pill">
              2026년 12월 총정리
            </a>
            <a href="/monthly/2026-11/" className="seo-hub-pill">
              2026년 11월 총정리
            </a>
            <a href="/category/finance/" className="seo-hub-pill">
              금융·결제 유출
            </a>
            <a href="/category/commerce/" className="seo-hub-pill">
              커머스·유통 유출
            </a>
            <a href="/category/telecom/" className="seo-hub-pill">
              통신·플랫폼 유출
            </a>
            <a href="/category/public/" className="seo-hub-pill">
              공공·인프라 유출
            </a>
            <a href="/category/education/" className="seo-hub-pill">
              교육·채용 유출
            </a>
            <a href="/category/supply/" className="seo-hub-pill">
              솔루션·공급망 유출
            </a>
          </nav>
          <details className="seo-index">
            <summary>
              <span>전체 {INCIDENTS.length}건 기업·서비스별 개인정보 유출 상세 안내 페이지</span>
              <Icon name="chevron-down" size={12} />
            </summary>
            <nav className="seo-index-links" aria-label="기업별 개인정보 유출 상세 페이지 목록">
              {sortedIncidents.map((inc) => (
                <a key={inc.id} href={`/breach/${inc.id}/`}>
                  {shortName(inc.service)} 유출 확인
                </a>
              ))}
            </nav>
          </details>
          <div className="footer-note">
            <span>
              <strong>오늘도 털렸어?</strong> · 개인정보 입력·수집 0% · Made by{' '}
              <a
                href="https://407x.dev/"
                target="_blank"
                rel="noopener noreferrer"
                className="footer-company"
              >
                407X
              </a>
            </span>
            <span className="footer-right">
              <a
                href="/story/"
                className="footer-link"
                onClick={() => {
                  trackEvent('story_click', { placement: 'footer' });
                  trackRtdbEvents(['story:click_footer']);
                }}
              >
                메이킹 스토리
              </a>
              <span className="footer-sep">·</span>
              <a href="/about/" className="footer-link">서비스 소개</a>
              <span className="footer-sep">·</span>
              <a href="/privacy/" className="footer-link">개인정보처리방침</a>
              <span className="footer-sep">·</span>
              <a href="mailto:hello@407x.dev" className="footer-mail">
                <Icon name="envelope" size={12} />
                문의·제안: hello@407x.dev
              </a>
              <span className="footer-sep">·</span>
              <span>기준일 {lastUpdated.slice(0, 10)} · 언론 보도·기업 공지·개보위 발표 기반</span>
            </span>
          </div>
        </div>
      </footer>
    </div>

      {/* Mobile Bottom Dock — outside .app-shell so iOS WebKit PWA fixed bottom never drifts on scroll */}
      <nav
        className={`mobile-dock ${isStandaloneApp ? 'no-install' : ''}`}
        aria-label="빠른 실행"
      >
        <div className={`dock-side ${isStandaloneApp ? 'is-single' : ''}`}>
          <button type="button" className="dock-btn is-kakao" onClick={() => handleKakaoShare('dock')}>
            <Icon name="chat-fill" size={14} />
            <span>카톡 공유</span>
          </button>
          {!isStandaloneApp && (
            <button type="button" className="dock-btn is-install" onClick={() => openInstall('dock')}>
              <Icon name="download" size={13} />
              <span>설치</span>
            </button>
          )}
        </div>

        <button
          type="button"
          className="dock-btn is-top"
          onClick={scrollToTop}
          aria-label="맨 위로 이동"
          title="맨 위로"
        >
          <Icon name="arrow-up" size={16} />
        </button>

        <div className="dock-side">
          <button type="button" className="dock-btn" onClick={() => openBoard('dock')}>
            <Icon name="megaphone" size={13} />
            <span>제보</span>
            {boardCount > 0 && <span className="dock-cnt">{boardCount}</span>}
          </button>
          <button type="button" className="dock-btn" onClick={focusSearch}>
            <Icon name="search" size={13} />
            <span>검색</span>
          </button>
        </div>
      </nav>

      <BoardModal open={showBoard} onClose={() => setShowBoard(false)} onCountChange={setBoardCount} />

      {shareToast && (
        <div className="share-toast" role="status">
          {shareToast}
        </div>
      )}

      <InstallPrompt
        externalOpenSignal={installTrigger}
        onStandaloneDetected={setIsStandaloneApp}
      />
    </>
  );
}
