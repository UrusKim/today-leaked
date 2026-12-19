import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './components/Icon';
import rawIncidents from './data/incidents.json';
import { BreachIncident, Category, RiskTag } from './types';
import { MonthlyChart } from './components/MonthlyChart';
import { IncidentCard } from './components/IncidentCard';
import { InstallPrompt } from './components/InstallPrompt';
import { BoardModal } from './components/BoardModal';
import { trackAndFetchVisits, VisitStats } from './utils/visitCounter';
import { trackEvent } from './utils/analytics';

const INCIDENTS: BreachIncident[] = [...(rawIncidents as BreachIncident[])];

const CATEGORIES: Array<'전체' | Category> = [
  '전체',
  '커머스·유통',
  '금융·결제',
  '통신·플랫폼',
  '공공·인프라',
  '교육·채용',
  '솔루션·공급망',
];

const RISK_TAGS: RiskTag[] = ['결제·계좌', '공동현관비번', '주민·신분증', '비밀번호', 'CI·인증키'];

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

const shortName = (service: string) => service.split(' (')[0];

const QUICK_SERVICES: Array<{ label: string; q: string }> = [
  { label: '쿠팡', q: '쿠팡' },
  { label: 'SKT', q: 'SK텔레콤' },
  { label: 'KT', q: 'KT 이동통신' },
  { label: '롯데카드', q: '롯데카드' },
  { label: '롯데온', q: '롯데온' },
  { label: '페이코', q: '페이코' },
  { label: '티빙', q: '티빙' },
  { label: '예스24', q: '예스24' },
  { label: 'GS25', q: 'GS25' },
  { label: '11번가', q: '11번가' },
  { label: 'LF몰', q: 'LF몰' },
  { label: '현대카드', q: '현대카드' },
  { label: '강남언니', q: '강남언니' },
  { label: '따릉이', q: '따릉이' },
];

export default function App() {
  const [search, setSearch] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('q')?.trim() || '';
  });
  const [tierFilter, setTierFilter] = useState<'major' | 'all'>(() => {
    if (typeof window === 'undefined') return 'major';
    return new URLSearchParams(window.location.search).get('q')?.trim() ? 'all' : 'major';
  });
  const [sortBy, setSortBy] = useState<'occurred' | 'announced'>('occurred');
  const [year, setYear] = useState<'전체' | '2026' | '2025'>('전체');
  const [category, setCategory] = useState<'전체' | Category>('전체');
  const [selectedRisk, setSelectedRisk] = useState<RiskTag | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [onlyDirectLink, setOnlyDirectLink] = useState(false);
  const [visits, setVisits] = useState<VisitStats | null>(null);

  const [showFilters, setShowFilters] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [showBoard, setShowBoard] = useState(false);
  const [boardCount, setBoardCount] = useState(0);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [installTrigger, setInstallTrigger] = useState(0);
  const [isStandaloneApp, setIsStandaloneApp] = useState(false);
  const chartRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    trackAndFetchVisits().then((res) => {
      if (res) setVisits(res);
    });
  }, []);

  const handleKakaoShare = async (placement: 'header' | 'dock') => {
    const shareUrl = 'https://today-leaked.web.app/?utm_source=kakao&utm_medium=share';
    const shareText = `오늘도 털렸어? — 2025~2026 국내 개인정보 유출 타임라인 (${INCIDENTS.length}건)\n내가 쓰는 곳 털렸는지 공식 링크로 바로 확인해 보세요.`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '오늘도 털렸어? — 국내 개인정보 유출 타임라인',
          text: shareText,
          url: shareUrl,
        });
        trackEvent('share_click', { method: 'native_share', placement });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      trackEvent('share_click', { method: 'clipboard', placement });
      setShareToast('링크가 복사되었습니다! 카톡 채팅방에 붙여넣기 하세요.');
    } catch {
      setShareToast('주소창 링크를 복사해 카톡에 공유해 주세요.');
    }
    window.setTimeout(() => setShareToast(null), 2800);
  };

  const openBoard = (placement: 'header' | 'dock') => {
    setShowBoard(true);
    trackEvent('board_open', { placement });
  };

  const toggleChart = (placement: 'header' | 'dock' | 'filter') => {
    const next = !showChart;
    setShowChart(next);
    trackEvent('chart_toggle', { open: next, placement });
    if (next) {
      window.setTimeout(() => {
        chartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const focusSearch = () => {
    trackEvent('dock_search_click');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => {
      document.getElementById('service-search')?.focus({ preventScroll: true });
    }, 350);
  };

  const openInstall = (placement: 'header' | 'dock') => {
    setInstallTrigger((n) => n + 1);
    trackEvent('pwa_download_click', { placement });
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
    () => sortedIncidents.filter((i) => i.tier === 'major'),
    [sortedIncidents]
  );

  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedIncidents.filter((inc) => {
      if (!q && tierFilter === 'major' && inc.tier !== 'major') return false;
      if (year !== '전체' && !inc[dateField].startsWith(year)) return false;
      if (category !== '전체' && inc.category !== category) return false;
      if (selectedRisk && !inc.riskTags.includes(selectedRisk)) return false;
      if (selectedMonth && !inc[dateField].startsWith(selectedMonth)) return false;
      if (onlyDirectLink && inc.linkType === 'home') return false;
      if (q) {
        const haystack = [
          inc.company,
          inc.service,
          inc.summary,
          inc.cause,
          inc.category,
          inc.articleTitle,
          ...inc.leakedItems,
          ...inc.riskTags,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [sortedIncidents, dateField, search, tierFilter, year, category, selectedRisk, selectedMonth, onlyDirectLink]);

  const groupedByMonth = useMemo(() => {
    const map = new Map<string, BreachIncident[]>();
    for (const inc of filteredIncidents) {
      const ym = inc[dateField].slice(0, 7);
      const list = map.get(ym) ?? [];
      list.push(inc);
      map.set(ym, list);
    }
    return Array.from(map.entries());
  }, [filteredIncidents, dateField]);

  const latestAnnounced = useMemo(
    () => [...INCIDENTS].sort((a, b) => b.announcedDate.localeCompare(a.announcedDate))[0],
    []
  );
  const daysSinceLatest = getDaysSince(latestAnnounced.announcedDate);
  const decCount = INCIDENTS.filter((i) => i[dateField].startsWith('2026-12')).length;
  const tickerItems = majorIncidents.slice(0, 10);

  const activeFilterCount =
    (year !== '전체' ? 1 : 0) +
    (category !== '전체' ? 1 : 0) +
    (selectedRisk ? 1 : 0) +
    (selectedMonth ? 1 : 0) +
    (onlyDirectLink ? 1 : 0);

  const resetAllFilters = () => {
    setSearch('');
    setYear('전체');
    setCategory('전체');
    setSelectedRisk(null);
    setSelectedMonth(null);
    setOnlyDirectLink(false);
  };

  const applyQuick = (q: string, label: string) => {
    const next = search === q ? '' : q;
    setSearch(next);
    if (next) trackEvent('quick_service_click', { service: label });
  };

  return (
    <div className="app-shell">
      {/* Breaking News Ticker */}
      <div className="ticker-bar" aria-label="최신 주요 개인정보 유출 속보">
        <span className="ticker-label">
          <Icon name="broadcast" size={13} />
          BREACH LOG
        </span>
        <div className="ticker-track-wrap">
          <div className="ticker-track">
            {[...tickerItems, ...tickerItems].map((item, idx) => (
              <span key={`${item.id}-${idx}`} className="ticker-item">
                <span className="ticker-date">{item[dateField]}</span>
                <strong>{shortName(item.service)}</strong>
                <span>{item.affectedLabel}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Header: brand + actions | search-first */}
      <header className="hero-header">
        <div className="container hero-grid">
          <div className="hero-brand-col">
            <div className="brand-row">
              <h1 className="brand-title">
                오늘도 털렸어<span className="qmark">?</span>
              </h1>
              {visits && (
                <div className="visit-counter" title="오늘 순방문자 / 누적 방문자">
                  <Icon name="people" size={12} />
                  <span className="visit-label">오늘</span>
                  <span className="visit-today">{visits.today.toLocaleString()}</span>
                  <span className="visit-sep">/</span>
                  <span className="visit-total">{visits.total.toLocaleString()}</span>
                </div>
              )}
            </div>
            <p className="live-line">
              <Icon name="exclamation-circle-fill" size={14} className="live-icon" />
              12월에만 <strong>{decCount}건</strong> {sortBy === 'occurred' ? '발생' : '보도'} · 마지막 공지{' '}
              {daysSinceLatest === 0 ? '오늘' : `D+${daysSinceLatest}`}
            </p>

            <div className={`action-grid ${isStandaloneApp ? 'no-install' : ''}`}>
              <button type="button" className="action-btn is-kakao" onClick={() => handleKakaoShare('header')}>
                <Icon name="chat-fill" size={15} />
                카톡 공유
              </button>
              <button type="button" className="action-btn" onClick={() => openBoard('header')}>
                <Icon name="chat-square-text" size={15} />
                게시판
                {boardCount > 0 && <span className="action-cnt">{boardCount}</span>}
              </button>
              <button
                type="button"
                className={`action-btn ${showChart ? 'active' : ''}`}
                onClick={() => toggleChart('header')}
              >
                <Icon name="bar-chart-line" size={15} />
                월별 추이
              </button>
              {!isStandaloneApp && (
                <button type="button" className="action-btn" onClick={() => openInstall('header')}>
                  <Icon name="download" size={15} />
                  앱 설치
                </button>
              )}
            </div>
          </div>

          <div className="hero-search-col">
            <label className="ask-label" htmlFor="service-search">
              내가 쓰는 서비스, 털렸을까?
            </label>
            <div className="hero-search">
              <Icon name="search" size={18} className="hero-search-icon" />
              <input
                id="service-search"
                type="search"
                className="hero-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="쿠팡, 페이코처럼 서비스명 입력"
                autoComplete="off"
              />
              {search && (
                <button
                  type="button"
                  className="hero-search-clear"
                  onClick={() => setSearch('')}
                  aria-label="검색어 지우기"
                >
                  <Icon name="x-lg" size={16} />
                </button>
              )}
            </div>
            <div className="quick-chips" aria-label="자주 찾는 서비스">
              {QUICK_SERVICES.map(({ label, q }) => (
                <button
                  key={label}
                  type="button"
                  className={`quick-chip ${search === q ? 'on' : ''}`}
                  onClick={() => applyQuick(q, label)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main>
        {showChart && (
          <div className="container" ref={chartRef}>
            <MonthlyChart
              incidents={tierFilter === 'major' ? majorIncidents : sortedIncidents}
              dateField={dateField}
              selectedMonth={selectedMonth}
              onSelectMonth={(ym) => setSelectedMonth(ym)}
            />
          </div>
        )}

        {/* One-line filter bar */}
        <div className="filter-shell">
          <div className="container">
            <div className="filter-row">
              <div className="tier-tabs" role="tablist" aria-label="사건 중요도 구분">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tierFilter === 'major'}
                  className={`tier-tab ${tierFilter === 'major' ? 'active' : ''}`}
                  onClick={() => setTierFilter('major')}
                >
                  주요 <span className="tier-cnt">{majorIncidents.length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tierFilter === 'all'}
                  className={`tier-tab ${tierFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setTierFilter('all')}
                >
                  전체 <span className="tier-cnt">{INCIDENTS.length}</span>
                </button>
              </div>

              <span className="filter-spacer" />

              <button
                type="button"
                className="bar-btn"
                onClick={() => {
                  const next = sortBy === 'occurred' ? 'announced' : 'occurred';
                  setSortBy(next);
                  setSelectedMonth(null);
                  trackEvent('sort_change', { sort_by: next });
                }}
                title="발생일·보도일 정렬 전환"
              >
                <Icon name="arrow-down-up" size={14} />
                {sortBy === 'occurred' ? '발생일순' : '보도일순'}
              </button>
              <button
                type="button"
                className={`bar-btn ${showFilters || activeFilterCount > 0 ? 'active' : ''}`}
                onClick={() => setShowFilters((v) => !v)}
                aria-expanded={showFilters}
              >
                <Icon name="sliders" size={14} />
                필터
                {activeFilterCount > 0 && <span className="bar-cnt">{activeFilterCount}</span>}
              </button>
            </div>

            {showFilters && (
              <div className="filter-panel">
                <div className="fp-row">
                  <span className="fp-label">연도</span>
                  <div className="fp-chips">
                    {(['전체', '2026', '2025'] as const).map((y) => (
                      <button
                        key={y}
                        type="button"
                        className={`pill-btn ${year === y ? 'active' : ''}`}
                        onClick={() => {
                          setYear(y);
                          setSelectedMonth(null);
                        }}
                      >
                        {y === '전체' ? '모든 연도' : `${y}년`}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="fp-row">
                  <span className="fp-label">분야</span>
                  <div className="fp-chips">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`pill-btn ${category === cat ? 'active' : ''}`}
                        onClick={() => setCategory(cat)}
                      >
                        {cat === '전체' ? '모든 분야' : cat}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="fp-row">
                  <span className="fp-label">유출 항목</span>
                  <div className="fp-chips">
                    {RISK_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className={`pill-btn ${selectedRisk === tag ? 'active' : ''}`}
                        onClick={() => setSelectedRisk((prev) => (prev === tag ? null : tag))}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="fp-row">
                  <span className="fp-label">링크</span>
                  <div className="fp-chips">
                    <button
                      type="button"
                      className={`pill-btn ${onlyDirectLink ? 'active' : ''}`}
                      onClick={() => setOnlyDirectLink((p) => !p)}
                    >
                      조회·공지 페이지 있는 사건만
                    </button>
                  </div>
                </div>
                <div className="fp-row fp-mobile-only">
                  <span className="fp-label">추이</span>
                  <div className="fp-chips">
                    <button
                      type="button"
                      className={`pill-btn ${showChart ? 'active' : ''}`}
                      onClick={() => toggleChart('filter')}
                    >
                      <Icon name="bar-chart-line" size={13} /> 월별 추이 차트 {showChart ? '닫기' : '보기'}
                    </button>
                  </div>
                </div>
                {activeFilterCount > 0 && (
                  <button type="button" className="btn-ghost-sm fp-reset" onClick={resetAllFilters}>
                    <Icon name="arrow-counterclockwise" size={11} style={{ marginRight: 3, verticalAlign: -1 }} />
                    필터 초기화
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Timeline */}
        <section className="timeline-section container" aria-label="개인정보 유출 타임라인">
          {search && (
            <p className="search-result-line">
              ‘{search}’ 검색 결과 <strong>{filteredIncidents.length}건</strong>
              {filteredIncidents.length > 0 ? ' · 주요·전체 구분 없이 모두 표시' : ''}
            </p>
          )}
          {groupedByMonth.length === 0 ? (
            <div className="empty-state">
              <p style={{ fontSize: 16, fontWeight: 800, margin: '0 0 6px' }}>
                {search ? `‘${search}’ 관련 유출 기록이 없습니다.` : '조건에 맞는 유출 사건이 없습니다.'}
              </p>
              <p style={{ fontSize: 14, margin: '0 0 12px' }}>
                아래 ‘털린 내 정보 찾기’에서 내 계정 유출 여부를 한 번 더 확인해 보세요.
              </p>
              <button type="button" className="btn-dark" onClick={resetAllFilters}>
                전체 타임라인 보기
              </button>
            </div>
          ) : (
            groupedByMonth.map(([ym, items], idx) => {
              const [y, m] = ym.split('-');
              return (
                <div key={ym} className="month-group">
                  <aside className="month-rail">
                    <div className="month-sticky">
                      <div className={`month-badge ${idx === 0 && ym === '2026-12' ? 'is-latest' : ''}`}>
                        {y}.{m}
                      </div>
                      <div className="month-count">{items.length}건</div>
                    </div>
                  </aside>
                  <div className="month-cards">
                    {items.map((incident) => (
                      <IncidentCard key={incident.id} incident={incident} sortBy={sortBy} />
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </section>
      </main>

      {/* Official Hubs & Footer */}
      <footer className="hub-section">
        <div className="container">
          <h2 className="hub-title">정부·공공 공식 통합 점검 바로가기</h2>
          <p className="hub-sub">
            개별 기업 확인 외에도 아래 공식 서비스에서 다크웹 유출·명의도용을 무료로 점검할 수 있습니다.
          </p>
          <div className="hub-grid">
            {OFFICIAL_HUBS.map((hub) => (
              <a key={hub.name} href={hub.url} target="_blank" rel="noopener noreferrer" className="hub-card">
                <div className="hub-card-top">
                  <span>{hub.name}</span>
                  <Icon name="box-arrow-up-right" size={15} />
                </div>
                <div className="hub-card-desc">{hub.desc}</div>
                <div className="hub-card-domain">{hub.domain}</div>
              </a>
            ))}
          </div>
          <div className="smishing-banner">
            <Icon name="shield-check" size={20} style={{ flexShrink: 0, marginTop: 2, color: '#fca5a5' }} />
            <div>
              <strong>스미싱 주의:</strong> 문자 속 유출 조회·보상금 단축 URL은 누르지 말고 공식 앱이나 도메인으로 직접 접속하세요.
            </div>
          </div>
          <div className="footer-note">
            <span>
              <strong>오늘도 털렸어?</strong> · 개인정보 입력·수집 0%
            </span>
            <span>기준일 2026.12.18 · 언론 보도·기업 공지·개보위 발표 기반</span>
          </div>
        </div>
      </footer>

      {/* Mobile bottom dock (thumb zone) */}
      <nav className={`mobile-dock ${isStandaloneApp ? 'no-install' : ''}`} aria-label="빠른 실행">
        <button type="button" className="dock-btn is-kakao" onClick={() => handleKakaoShare('dock')}>
          <Icon name="chat-fill" size={17} />
          카톡으로 공유
        </button>
        <button type="button" className="dock-btn" onClick={() => openBoard('dock')}>
          <Icon name="chat-square-text" size={17} />
          <span>게시판</span>
          {boardCount > 0 && <span className="dock-cnt">{boardCount}</span>}
        </button>
        <button type="button" className="dock-btn" onClick={focusSearch}>
          <Icon name="search" size={17} />
          <span>검색</span>
        </button>
        {!isStandaloneApp && (
          <button type="button" className="dock-btn" onClick={() => openInstall('dock')}>
            <Icon name="download" size={17} />
            <span>앱 설치</span>
          </button>
        )}
      </nav>

      <BoardModal open={showBoard} onClose={() => setShowBoard(false)} onCountChange={setBoardCount} />

      {shareToast && (
        <div className="share-toast" role="status">
          {shareToast}
        </div>
      )}

      <InstallPrompt externalOpenSignal={installTrigger} onStandaloneDetected={setIsStandaloneApp} />
    </div>
  );
}
