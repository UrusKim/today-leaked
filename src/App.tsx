import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  ExternalLink,
  Filter,
  MessageCircle,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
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

const RISK_TAGS: RiskTag[] = [
  '결제·계좌',
  '공동현관비번',
  '주민·신분증',
  '비밀번호',
  'CI·인증키',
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

const STORAGE_MY_SERVICES = 'today-leaked:my-services:v1';

function loadSet(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getDaysSince(dateStr: string): number {
  const today = new Date();
  const target = new Date(`${dateStr}T00:00:00`);
  return Math.max(0, Math.floor((today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24)));
}

export default function App() {
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'major' | 'all' | 'minor'>('major');
  const [sortBy, setSortBy] = useState<'occurred' | 'announced'>('occurred');
  const [year, setYear] = useState<'전체' | '2026' | '2025'>('전체');
  const [category, setCategory] = useState<'전체' | Category>('전체');
  const [selectedRisk, setSelectedRisk] = useState<RiskTag | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [onlyDirectLink, setOnlyDirectLink] = useState(false);
  const [onlyMyServices, setOnlyMyServices] = useState(false);
  const [visits, setVisits] = useState<VisitStats | null>(null);

  const [showQuickCheck, setShowQuickCheck] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [showBoard, setShowBoard] = useState(false);
  const [boardCount, setBoardCount] = useState(0);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [installTrigger, setInstallTrigger] = useState(0);
  const [isStandaloneApp, setIsStandaloneApp] = useState(false);

  const handleKakaoShare = async () => {
    const shareUrl = 'https://today-leaked.web.app/?utm_source=kakao&utm_medium=share';
    const shareText = `오늘도 털렸어? — 2025~2026 국내 개인정보 유출 타임라인 (${INCIDENTS.length}건)\n내가 쓰는 곳 털렸는지 공식 링크로 바로 확인해 보세요.`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '오늘도 털렸어? — 국내 개인정보 유출 타임라인',
          text: shareText,
          url: shareUrl,
        });
        trackEvent('share_click', { method: 'native_share' });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      trackEvent('share_click', { method: 'clipboard' });
      setShareToast('링크가 복사되었습니다! 카톡 채팅방에 붙여넣기 하세요.');
    } catch {
      setShareToast('주소창 링크를 복사해 카톡에 공유해 주세요.');
    }
    window.setTimeout(() => setShareToast(null), 2800);
  };

  const [myServiceIds, setMyServiceIds] = useState<string[]>(() => loadSet(STORAGE_MY_SERVICES));

  useEffect(() => {
    trackAndFetchVisits().then((res) => {
      if (res) setVisits(res);
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MY_SERVICES, JSON.stringify(myServiceIds));
    } catch {
      // ignore
    }
  }, [myServiceIds]);

  const toggleMyService = (id: string) => {
    setMyServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const dateField: 'occurredDate' | 'announcedDate' =
    sortBy === 'occurred' ? 'occurredDate' : 'announcedDate';

  const sortedIncidents = useMemo(() => {
    const secondary: 'occurredDate' | 'announcedDate' =
      dateField === 'occurredDate' ? 'announcedDate' : 'occurredDate';
    return [...INCIDENTS].sort(
      (a, b) =>
        b[dateField].localeCompare(a[dateField]) ||
        b[secondary].localeCompare(a[secondary])
    );
  }, [dateField]);

  const majorIncidents = useMemo(
    () => sortedIncidents.filter((i) => i.tier === 'major'),
    [sortedIncidents]
  );
  const minorCount = sortedIncidents.length - majorIncidents.length;

  const popularServices = useMemo(
    () => sortedIncidents.filter((inc) => inc.popular),
    [sortedIncidents]
  );

  const myMatchedIncidents = useMemo(
    () => sortedIncidents.filter((inc) => myServiceIds.includes(inc.id)),
    [sortedIncidents, myServiceIds]
  );

  const myRiskSummary = useMemo(() => {
    const tagSet = new Set<RiskTag>();
    for (const inc of myMatchedIncidents) {
      inc.riskTags.forEach((t) => tagSet.add(t));
    }
    return Array.from(tagSet);
  }, [myMatchedIncidents]);

  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedIncidents.filter((inc) => {
      // When searching explicitly or viewing my services, search across all tiers
      if (!q && !onlyMyServices) {
        if (tierFilter === 'major' && inc.tier !== 'major') return false;
        if (tierFilter === 'minor' && inc.tier !== 'minor') return false;
      }
      if (year !== '전체' && !inc[dateField].startsWith(year)) return false;
      if (category !== '전체' && inc.category !== category) return false;
      if (selectedRisk && !inc.riskTags.includes(selectedRisk)) return false;
      if (selectedMonth && !inc[dateField].startsWith(selectedMonth)) return false;
      if (onlyDirectLink && inc.linkType === 'home') return false;
      if (onlyMyServices && !myServiceIds.includes(inc.id)) return false;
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
  }, [
    sortedIncidents,
    dateField,
    search,
    tierFilter,
    year,
    category,
    selectedRisk,
    selectedMonth,
    onlyDirectLink,
    onlyMyServices,
    myServiceIds,
  ]);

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

  const latestMajor = majorIncidents[0] ?? sortedIncidents[0];
  const latestAnnouncedMajor = useMemo(
    () =>
      [...INCIDENTS]
        .filter((i) => i.tier === 'major')
        .sort((a, b) => b.announcedDate.localeCompare(a.announcedDate))[0] ??
      latestMajor,
    [latestMajor]
  );
  const daysSinceMajor = getDaysSince(latestAnnouncedMajor.announcedDate);
  const dec2026MajorCount = majorIncidents.filter((i) =>
    i[dateField].startsWith('2026-12')
  ).length;
  const tickerItems = majorIncidents.slice(0, 10);

  const hasAnyFilter =
    Boolean(search) ||
    year !== '전체' ||
    category !== '전체' ||
    Boolean(selectedRisk) ||
    Boolean(selectedMonth) ||
    onlyDirectLink ||
    onlyMyServices;

  const resetAllFilters = () => {
    setSearch('');
    setYear('전체');
    setCategory('전체');
    setSelectedRisk(null);
    setSelectedMonth(null);
    setOnlyDirectLink(false);
    setOnlyMyServices(false);
  };

  return (
    <div>
      {/* Restored Breaking News Ticker (Major Incidents) */}
      <div className="ticker-bar" aria-label="최신 주요 개인정보 유출 속보">
        <span className="ticker-label">
          <span className="pulse-dot" />
          BREACH LOG
        </span>
        <div className="ticker-track-wrap">
          <div className="ticker-track">
            {[...tickerItems, ...tickerItems].map((item, idx) => (
              <span key={`${item.id}-${idx}`} className="ticker-item">
                <span className="ticker-date">{item[dateField]}</span>
                <strong>{item.service.split(' (')[0]}</strong>
                <span>{item.affectedLabel}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Balanced Hero Header */}
      <header className="hero-header">
        <div className="container">
          <div className="hero-row">
            <div className="hero-left">
              <div className="brand-line">
                <h1 className="brand-title">
                  오늘도 털렸어<span className="qmark">?</span>
                </h1>
                <span className="dday-pill">
                  {daysSinceMajor === 0 ? 'D-DAY' : `D+${daysSinceMajor}`} · 12월 {sortBy === 'occurred' ? '발생' : '보도'} {dec2026MajorCount}건
                </span>
              </div>
              <p className="hero-tagline">
                2025~2026 국내 개인정보 유출 타임라인 · 공식 조회 링크 & 원문 기사 바로가기
              </p>
            </div>

            <div className="hero-right">
              <div className="hero-badges">
                {visits && (
                  <div className="visit-counter" title="오늘 순방문자 / 누적 방문자">
                    <Users size={12} />
                    <span className="visit-label">오늘</span>
                    <span className="visit-today">{visits.today.toLocaleString()}</span>
                    <span className="visit-sep">/</span>
                    <span className="visit-total">{visits.total.toLocaleString()}</span>
                  </div>
                )}
                <button
                  type="button"
                  className="kakao-share-btn"
                  onClick={handleKakaoShare}
                >
                  <MessageCircle size={13} fill="currentColor" />
                  카톡 공유
                </button>
              </div>
              <div className="tool-toggles">
                <button
                  type="button"
                  className={`tool-btn ${showQuickCheck ? 'active' : ''}`}
                  onClick={() => {
                    setShowQuickCheck((v) => !v);
                    setShowChart(false);
                  }}
                >
                  <Sparkles size={12} />
                  내 서비스 체크
                  {myServiceIds.length > 0 && ` (${myServiceIds.length})`}
                </button>
                <button
                  type="button"
                  className={`tool-btn ${showChart ? 'active' : ''}`}
                  onClick={() => {
                    setShowChart((v) => !v);
                    setShowQuickCheck(false);
                  }}
                >
                  <BarChart3 size={12} />
                  월별 추이
                </button>
                <button
                  type="button"
                  className={`tool-btn ${showBoard ? 'active' : ''}`}
                  onClick={() => {
                    setShowBoard(true);
                    trackEvent('board_open');
                  }}
                >
                  <MessageSquare size={12} />
                  게시판
                  {boardCount > 0 && <span className="tool-cnt">{boardCount}</span>}
                </button>
                {!isStandaloneApp && (
                  <button
                    type="button"
                    className="tool-btn tool-btn-install"
                    onClick={() => {
                      setInstallTrigger((n) => n + 1);
                      trackEvent('pwa_download_click');
                    }}
                    title="홈 화면·바탕화면에 앱 다운로드"
                  >
                    <Download size={12} />
                    다운로드
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main>
        {/* Collapsible Secondary Drawers */}
        {(showQuickCheck || showChart) && (
          <div className="container">
            {showQuickCheck && (
              <section className="panel compact-panel" aria-label="내가 쓰는 서비스 빠른 체크">
                <div className="panel-head">
                  <h2 className="panel-title">
                    <Sparkles size={15} color="#d9261c" />
                    내가 쓰는 서비스 체크 (브라우저 저장)
                  </h2>
                  {myServiceIds.length > 0 && (
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => {
                        setMyServiceIds([]);
                        setOnlyMyServices(false);
                      }}
                    >
                      초기화
                    </button>
                  )}
                </div>

                <div className="service-chips">
                  {popularServices.map((inc) => {
                    const selected = myServiceIds.includes(inc.id);
                    return (
                      <button
                        key={inc.id}
                        type="button"
                        className={`service-chip ${selected ? 'selected' : ''}`}
                        onClick={() => toggleMyService(inc.id)}
                      >
                        <span className="chip-dot" />
                        {inc.service.split(' (')[0]}
                      </button>
                    );
                  })}
                </div>

                {myMatchedIncidents.length > 0 && (
                  <div className="diagnosis-box">
                    <div className="diagnosis-top">
                      <div className="diagnosis-headline">
                        선택한 {myMatchedIncidents.length}곳 유출 이력 있음
                      </div>
                      <button
                        type="button"
                        className="btn-dark"
                        onClick={() => setOnlyMyServices((prev) => !prev)}
                      >
                        <Filter size={13} />
                        {onlyMyServices ? '전체 보기' : '선택한 곳만 보기'}
                      </button>
                    </div>
                    <div className="diagnosis-tags">
                      {myRiskSummary.map((tag) => (
                        <span key={tag} className="diagnosis-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {showChart && (
              <MonthlyChart
                incidents={tierFilter === 'major' ? majorIncidents : sortedIncidents}
                dateField={dateField}
                selectedMonth={selectedMonth}
                onSelectMonth={(ym) => setSelectedMonth(ym)}
              />
            )}
          </div>
        )}

        {/* Filter Bar with Major / All(Minor) Tier Tabs */}
        <div className="filter-shell">
          <div className="container">
            <div className="filter-row">
              {/* Major vs Minor Tier Selector */}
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
                <button
                  type="button"
                  role="tab"
                  aria-selected={tierFilter === 'minor'}
                  className={`tier-tab ${tierFilter === 'minor' ? 'active' : ''}`}
                  onClick={() => setTierFilter('minor')}
                >
                  마이너 <span className="tier-cnt">{minorCount}</span>
                </button>
              </div>

              <div className="search-wrap">
                <Search size={14} className="search-icon" />
                <input
                  type="text"
                  className="search-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="기업·항목 검색 (페이코, 롯데온, 공동현관...)"
                  aria-label="사건 검색"
                />
                {search && (
                  <button
                    type="button"
                    className="search-clear"
                    onClick={() => setSearch('')}
                    aria-label="검색어 지우기"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="seg-group" role="group" aria-label="연도 필터">
                {(['전체', '2026', '2025'] as const).map((y) => (
                  <button
                    key={y}
                    type="button"
                    className={`seg-btn ${year === y ? 'active' : ''}`}
                    onClick={() => {
                      setYear(y);
                      setSelectedMonth(null);
                    }}
                  >
                    {y === '전체' ? '전체' : `${y.slice(2)}년`}
                  </button>
                ))}
              </div>
            </div>

            <div className="filter-subrow">
              <div className="sort-seg" role="group" aria-label="정렬 기준">
                <button
                  type="button"
                  className={`sort-seg-btn ${sortBy === 'occurred' ? 'active' : ''}`}
                  onClick={() => {
                    setSortBy('occurred');
                    setSelectedMonth(null);
                    trackEvent('sort_change', { sort_by: 'occurred' });
                  }}
                >
                  발생일순
                </button>
                <button
                  type="button"
                  className={`sort-seg-btn ${sortBy === 'announced' ? 'active' : ''}`}
                  onClick={() => {
                    setSortBy('announced');
                    setSelectedMonth(null);
                    trackEvent('sort_change', { sort_by: 'announced' });
                  }}
                >
                  보도일순
                </button>
              </div>

              <button
                type="button"
                className={`pill-btn ${onlyDirectLink ? 'active-alert' : ''}`}
                onClick={() => setOnlyDirectLink((p) => !p)}
              >
                조회·공지 직행만
              </button>

              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`pill-btn ${category === cat ? 'active' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  {cat}
                </button>
              ))}

              {RISK_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`pill-btn ${selectedRisk === tag ? 'active-alert' : ''}`}
                  onClick={() =>
                    setSelectedRisk((prev) => (prev === tag ? null : tag))
                  }
                >
                  #{tag}
                </button>
              ))}

              {hasAnyFilter && (
                <button
                  type="button"
                  className="btn-ghost-sm"
                  onClick={resetAllFilters}
                >
                  <RotateCcw size={11} style={{ marginRight: 3, verticalAlign: -1 }} />
                  초기화
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Main Compact Timeline */}
        <section className="timeline-section container" aria-label="개인정보 유출 타임라인">
          {groupedByMonth.length === 0 ? (
            <div className="empty-state">
              <p style={{ fontSize: 15, fontWeight: 700, margin: '0 0 8px' }}>
                조건에 맞는 유출 사건이 없습니다.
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
                      <div
                        className={`month-badge ${
                          idx === 0 && ym === '2026-12' ? 'is-latest' : ''
                        }`}
                      >
                        {y}.{m}
                      </div>
                      <div className="month-count">
                        {items.length}건{ym === '2026-12' ? ' · 최신' : ''}
                      </div>
                    </div>
                  </aside>

                  <div className="month-cards">
                    {items.map((incident) => (
                      <IncidentCard
                        key={incident.id}
                        incident={incident}
                        sortBy={sortBy}
                      />
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </section>
      </main>

      {/* Government Official Verification Hub & Footer */}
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
                  <ExternalLink size={15} />
                </div>
                <div className="hub-card-desc">{hub.desc}</div>
                <div className="hub-card-domain">{hub.domain}</div>
              </a>
            ))}
          </div>

          <div className="smishing-banner">
            <ShieldCheck size={20} style={{ flexShrink: 0, marginTop: 2, color: '#fca5a5' }} />
            <div>
              <strong>스미싱 주의:</strong> 문자 속 유출 조회·보상금 단축 URL은 누르지 말고 공식 앱이나 도메인으로 직접 접속하세요.
            </div>
          </div>

          <div className="footer-note">
            <span>
              <strong>오늘도 털렸어?</strong> · 개인정보 입력·수집 0%
            </span>
            <span>기준일 2026.12.17 · 언론 보도·기업 공지·개보위 발표 기반</span>
          </div>
        </div>
      </footer>

      <BoardModal
        open={showBoard}
        onClose={() => setShowBoard(false)}
        onCountChange={setBoardCount}
      />

      {shareToast && (
        <div className="share-toast" role="status">
          {shareToast}
        </div>
      )}

      <InstallPrompt
        externalOpenSignal={installTrigger}
        onStandaloneDetected={setIsStandaloneApp}
      />
    </div>
  );
}
