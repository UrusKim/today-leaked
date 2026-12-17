import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Filter,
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
import { trackAndFetchVisits, VisitStats } from './utils/visitCounter';

const INCIDENTS: BreachIncident[] = [...(rawIncidents as BreachIncident[])].sort(
  (a, b) => b.announcedDate.localeCompare(a.announcedDate)
);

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

const STORAGE_CHECKED = 'today-leaked:checked:v1';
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

export default function App() {
  const [search, setSearch] = useState('');
  const [year, setYear] = useState<'전체' | '2026' | '2025'>('전체');
  const [category, setCategory] = useState<'전체' | Category>('전체');
  const [selectedRisk, setSelectedRisk] = useState<RiskTag | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [onlyDirectLink, setOnlyDirectLink] = useState(false);
  const [onlyUnchecked, setOnlyUnchecked] = useState(false);
  const [onlyMyServices, setOnlyMyServices] = useState(false);
  const [visits, setVisits] = useState<VisitStats | null>(null);

  // Collapsible secondary drawers (closed by default so timeline shows immediately)
  const [showQuickCheck, setShowQuickCheck] = useState(false);
  const [showChart, setShowChart] = useState(false);

  const [checkedIds, setCheckedIds] = useState<string[]>(() => loadSet(STORAGE_CHECKED));
  const [myServiceIds, setMyServiceIds] = useState<string[]>(() => loadSet(STORAGE_MY_SERVICES));

  useEffect(() => {
    trackAndFetchVisits().then((res) => {
      if (res) setVisits(res);
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CHECKED, JSON.stringify(checkedIds));
    } catch {
      // ignore
    }
  }, [checkedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MY_SERVICES, JSON.stringify(myServiceIds));
    } catch {
      // ignore
    }
  }, [myServiceIds]);

  const toggleChecked = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleMyService = (id: string) => {
    setMyServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const popularServices = useMemo(
    () => INCIDENTS.filter((inc) => inc.popular),
    []
  );

  const myMatchedIncidents = useMemo(
    () => INCIDENTS.filter((inc) => myServiceIds.includes(inc.id)),
    [myServiceIds]
  );

  const myRiskSummary = useMemo(() => {
    const tagSet = new Set<RiskTag>();
    const tipSet = new Set<string>();
    for (const inc of myMatchedIncidents) {
      inc.riskTags.forEach((t) => tagSet.add(t));
      if (inc.actionTips[0]) tipSet.add(inc.actionTips[0]);
    }
    return {
      tags: Array.from(tagSet),
      tips: Array.from(tipSet).slice(0, 3),
    };
  }, [myMatchedIncidents]);

  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return INCIDENTS.filter((inc) => {
      if (year !== '전체' && !inc.announcedDate.startsWith(year)) return false;
      if (category !== '전체' && inc.category !== category) return false;
      if (selectedRisk && !inc.riskTags.includes(selectedRisk)) return false;
      if (selectedMonth && !inc.announcedDate.startsWith(selectedMonth)) return false;
      if (onlyDirectLink && inc.linkType === 'home') return false;
      if (onlyUnchecked && checkedIds.includes(inc.id)) return false;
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
    search,
    year,
    category,
    selectedRisk,
    selectedMonth,
    onlyDirectLink,
    onlyUnchecked,
    onlyMyServices,
    checkedIds,
    myServiceIds,
  ]);

  const groupedByMonth = useMemo(() => {
    const map = new Map<string, BreachIncident[]>();
    for (const inc of filteredIncidents) {
      const ym = inc.announcedDate.slice(0, 7);
      const list = map.get(ym) ?? [];
      list.push(inc);
      map.set(ym, list);
    }
    return Array.from(map.entries());
  }, [filteredIncidents]);

  const dec2026Count = INCIDENTS.filter((i) => i.announcedDate.startsWith('2026-12')).length;

  const hasAnyFilter =
    Boolean(search) ||
    year !== '전체' ||
    category !== '전체' ||
    Boolean(selectedRisk) ||
    Boolean(selectedMonth) ||
    onlyDirectLink ||
    onlyUnchecked ||
    onlyMyServices;

  const resetAllFilters = () => {
    setSearch('');
    setYear('전체');
    setCategory('전체');
    setSelectedRisk(null);
    setSelectedMonth(null);
    setOnlyDirectLink(false);
    setOnlyUnchecked(false);
    setOnlyMyServices(false);
  };

  return (
    <div>
      {/* Ultra-compact Top Header */}
      <header className="compact-header">
        <div className="container">
          <div className="header-bar">
            <div className="brand-group">
              <h1 className="brand-title">
                오늘도 털렸어<span className="qmark">?</span>
              </h1>
              <span className="brand-pill">12월만 {dec2026Count}건</span>
            </div>

            {visits && (
              <div className="visit-counter" title="오늘 순방문자 / 누적 방문자">
                <Users size={12} />
                <span className="visit-today">{visits.today.toLocaleString()}</span>
                <span className="visit-sep">/</span>
                <span className="visit-total">{visits.total.toLocaleString()}</span>
              </div>
            )}
          </div>

          <div className="summary-strip">
            <span className="summary-text">
              2025~26 유출 <strong>{INCIDENTS.length}건</strong> · 확인{' '}
              <strong>
                {checkedIds.length}/{INCIDENTS.length}
              </strong>
            </span>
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
            </div>
          </div>
        </div>
      </header>

      <main>
        {/* Optional Collapsible Drawers */}
        {(showQuickCheck || showChart) && (
          <div className="container">
            {showQuickCheck && (
              <section className="panel compact-panel" aria-label="내가 쓰는 서비스 빠른 체크">
                <div className="panel-head">
                  <div>
                    <h2 className="panel-title">
                      <Sparkles size={15} color="#d9261c" />
                      내가 쓰는 서비스 체크
                    </h2>
                  </div>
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
                      {myRiskSummary.tags.map((tag) => (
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
                incidents={INCIDENTS}
                selectedMonth={selectedMonth}
                onSelectMonth={(ym) => setSelectedMonth(ym)}
              />
            )}
          </div>
        )}

        {/* Compact Filter Bar */}
        <div className="filter-shell">
          <div className="container">
            <div className="filter-row">
              <div className="search-wrap">
                <Search size={15} className="search-icon" />
                <input
                  type="text"
                  className="search-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="기업·서비스·항목 검색 (페이코, 롯데온, 공동현관...)"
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
              <button
                type="button"
                className={`pill-btn ${onlyDirectLink ? 'active-alert' : ''}`}
                onClick={() => setOnlyDirectLink((p) => !p)}
              >
                조회·공지 직행만
              </button>

              <button
                type="button"
                className={`pill-btn ${onlyUnchecked ? 'active' : ''}`}
                onClick={() => setOnlyUnchecked((p) => !p)}
              >
                <CheckCircle2 size={12} />
                미확인만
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

        {/* Main Timeline — immediately visible above the fold */}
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
                        isChecked={checkedIds.includes(incident.id)}
                        onToggleChecked={toggleChecked}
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
    </div>
  );
}
