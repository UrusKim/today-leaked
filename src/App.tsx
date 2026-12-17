import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Filter,
  Lock,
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
    desc: '다크웹·음성화 사이트에 내 아이디·이메일·비밀번호가 유통 중인지 무료 통합 조회 (KISA·개보위)',
    url: 'https://kidc.eprivacy.go.kr',
    domain: 'kidc.eprivacy.go.kr',
  },
  {
    name: '명의도용방지 엠세이퍼',
    desc: '내 명의로 몰래 개통된 휴대폰 조회 및 이동전화 신규 가입 제한 설정 (KAIT)',
    url: 'https://www.msafer.or.kr',
    domain: 'msafer.or.kr',
  },
  {
    name: '개인정보 포털',
    desc: '본인확인 내역 조회, 가입된 웹사이트 일괄 탈퇴 및 개인정보 침해 신고',
    url: 'https://www.privacy.go.kr',
    domain: 'privacy.go.kr',
  },
  {
    name: '어카운트인포 (계좌통합)',
    desc: '내 명의 은행·증권 계좌 및 카드 개설 내역 한눈에 확인·비대면 계좌개설 안심차단',
    url: 'https://www.payinfo.or.kr',
    domain: 'payinfo.or.kr',
  },
  {
    name: '개인통관고유부호 재발급',
    desc: '롯데온 등 해외직구·통관부호 유출 시 관세청 유니패스에서 번호 즉시 재발급',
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

function formatTotalScale(incidents: BreachIncident[]): string {
  const sum = incidents.reduce((acc, cur) => acc + (cur.affectedCount ?? 0), 0);
  const eok = sum / 100000000;
  if (eok >= 1) {
    return `약 ${eok.toFixed(2)}억 건+`;
  }
  return `약 ${Math.round(sum / 10000).toLocaleString()}만 건+`;
}

function getDaysSince(dateStr: string): number {
  const today = new Date();
  const target = new Date(`${dateStr}T00:00:00`);
  const diff = Math.floor((today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff);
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

  const latestIncident = INCIDENTS[0];
  const daysSinceLatest = getDaysSince(latestIncident.announcedDate);
  const dec2026Count = INCIDENTS.filter((i) => i.announcedDate.startsWith('2026-12')).length;
  const directLinkCount = INCIDENTS.filter((i) => i.linkType !== 'home').length;
  const checkedPct = Math.round((checkedIds.length / INCIDENTS.length) * 100);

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

  const tickerItems = INCIDENTS.slice(0, 10);

  return (
    <div>
      {/* Breaking Ticker */}
      <div className="ticker-bar" aria-label="최신 개인정보 유출 속보">
        <span className="ticker-label">
          <span className="pulse-dot" />
          BREACH LOG
        </span>
        <div className="ticker-track-wrap">
          <div className="ticker-track">
            {[...tickerItems, ...tickerItems].map((item, idx) => (
              <span key={`${item.id}-${idx}`} className="ticker-item">
                <span className="ticker-date">{item.announcedDate}</span>
                <strong>{item.service}</strong>
                <span>{item.affectedLabel}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Masthead / Hero */}
      <header className="masthead">
        <div className="container">
          <div className="masthead-top">
            <span className="masthead-edition">
              KR DATA BREACH ARCHIVE · 2025–2026 (기준일 2026.12.17)
            </span>
            <div className="masthead-right-badges">
              {visits && (
                <div className="visit-counter" title="오늘 순방문자 / 누적 방문자">
                  <Users size={13} />
                  <span className="visit-label">오늘</span>
                  <span className="visit-today">{visits.today.toLocaleString()}</span>
                  <span className="visit-sep">/</span>
                  <span className="visit-label">누적</span>
                  <span className="visit-total">{visits.total.toLocaleString()}</span>
                </div>
              )}
              <span className="privacy-badge">
                <Lock size={13} />
                개인정보 수집 0%
              </span>
            </div>
          </div>

          <div className="masthead-grid">
            <div>
              <div className="hero-kicker">
                <AlertTriangle size={15} />
                국내 개인정보 유출 타임라인 & 공식 조회 허브
              </div>
              <h1 className="hero-title">
                오늘도 털렸어<span className="qmark">?</span>
              </h1>
              <p className="hero-desc">
                페이코·롯데온·메이크샵부터 쿠팡·SKT·티빙까지. 2025년 이후 터진 국내 주요
                개인정보 유출 사건을 <strong>최신순 타임라인</strong>으로 한눈에 파악하고,
                <strong>실제 유출 조회·공지 원문</strong>과 <strong>보도 기사</strong>로 바로 이동하세요.
              </p>
            </div>

            <div className="dday-card">
              <div className="dday-label">마지막 유출 공지·보도로부터</div>
              <div className="dday-main">
                <span className="dday-num">
                  {daysSinceLatest === 0 ? 'D-DAY' : `D+${daysSinceLatest}`}
                </span>
                <span className="dday-unit">
                  {daysSinceLatest === 0 ? '오늘도 발생' : '일 경과'}
                </span>
              </div>
              <p className="dday-sub">
                최신: <strong>{latestIncident.service}</strong> ({latestIncident.announcedDate})
                <br />
                2026년 12월에만 <strong>{dec2026Count}건</strong>이 연달아 보고되었습니다.
              </p>
            </div>
          </div>

          {/* KPI Cards */}
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-title">추적 중인 주요 사건</div>
              <div className="kpi-value">{INCIDENTS.length}건</div>
              <div className="kpi-sub">원문 기사 47건 직접 연결</div>
            </div>
            <div className="kpi-card is-alert">
              <div className="kpi-title">공개된 누적 유출 규모</div>
              <div className="kpi-value">{formatTotalScale(INCIDENTS)}</div>
              <div className="kpi-sub">중복 가입자 포함 · 미확정 건 제외</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-title">조회·공지 직행 링크</div>
              <div className="kpi-value">{directLinkCount}곳</div>
              <div className="kpi-sub">조회페이지·공지원문·게시판 직행</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-title">
                <span>내 확인 진행률</span>
                <span>{checkedPct}%</span>
              </div>
              <div className="kpi-value">
                {checkedIds.length} / {INCIDENTS.length}
              </div>
              <div className="progress-bar-bg">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${checkedPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </header>

      <main>
        <div className="container">
          {/* Quick Service Checker */}
          <section className="panel" aria-label="내가 쓰는 서비스 빠른 체크">
            <div className="panel-head">
              <div>
                <h2 className="panel-title">
                  <Sparkles size={17} color="#d9261c" />
                  내가 쓰는 서비스 빠른 체크
                </h2>
                <p className="panel-sub">
                  가입해 둔 서비스를 눌러보세요. 내 정보가 어디서 어떤 항목으로 노출됐는지 바로 모아드립니다. (브라우저에만 저장)
                </p>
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
                  선택 초기화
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
                    선택한 {myMatchedIncidents.length}개 서비스에서 유출 이력이 있습니다!
                  </div>
                  <div className="diagnosis-actions">
                    <button
                      type="button"
                      className="btn-dark"
                      onClick={() => setOnlyMyServices((prev) => !prev)}
                    >
                      <Filter size={14} />
                      {onlyMyServices ? '전체 사건 다시 보기' : '선택한 서비스만 타임라인에서 보기'}
                    </button>
                  </div>
                </div>

                <div className="diagnosis-tags">
                  {myRiskSummary.tags.map((tag) => (
                    <span key={tag} className="diagnosis-tag">
                      주의 항목: {tag}
                    </span>
                  ))}
                </div>

                {myRiskSummary.tips.length > 0 && (
                  <ul className="tips-list">
                    {myRiskSummary.tips.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          {/* Monthly Trend Bar Chart */}
          <MonthlyChart
            incidents={INCIDENTS}
            selectedMonth={selectedMonth}
            onSelectMonth={(ym) => setSelectedMonth(ym)}
          />
        </div>

        {/* Sticky Filter Bar */}
        <div className="filter-shell">
          <div className="container">
            <div className="filter-row">
              <div className="search-wrap">
                <Search size={16} className="search-icon" />
                <input
                  type="text"
                  className="search-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="기업명, 서비스명, 유출항목, 기사 제목 검색 (예: 페이코, 공동현관)"
                  aria-label="사건 검색"
                />
                {search && (
                  <button
                    type="button"
                    className="search-clear"
                    onClick={() => setSearch('')}
                    aria-label="검색어 지우기"
                  >
                    <X size={15} />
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
                    {y === '전체' ? '전체(25~26)' : `${y}년`}
                  </button>
                ))}
              </div>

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
                <CheckCircle2 size={13} />
                미확인만
              </button>
            </div>

            <div className="filter-subrow">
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

              <span style={{ color: '#c4bfb2', padding: '0 2px' }}>|</span>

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

              <div className="filter-meta">
                <span>
                  표시 중 <strong>{filteredIncidents.length}</strong>건
                </span>
                {hasAnyFilter && (
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={resetAllFilters}
                  >
                    <RotateCcw size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                    초기화
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Main Timeline */}
        <section className="timeline-section container" aria-label="개인정보 유출 타임라인">
          {groupedByMonth.length === 0 ? (
            <div className="empty-state">
              <p style={{ fontSize: 16, fontWeight: 700, margin: '0 0 8px' }}>
                조건에 맞는 유출 사건이 없습니다.
              </p>
              <p style={{ fontSize: 14, margin: '0 0 16px' }}>
                검색어나 필터를 초기화하면 2025~2026년 전체 {INCIDENTS.length}건의 타임라인을 볼 수 있습니다.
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
                      <div className="month-count">
                        {items.length}건 발생
                        {ym === '2026-12' ? ' · 최신' : ''}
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
            개별 기업 확인 외에도, 아래 공식 공공 서비스에서 내 계정 노출 여부와 명의도용을 한 번에 점검할 수 있습니다.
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
            <ShieldCheck size={22} style={{ flexShrink: 0, marginTop: 2, color: '#fca5a5' }} />
            <div>
              <strong>스미싱·사칭 주의:</strong> 유출 직후 “피해보상금 신청”, “유출 여부 확인”을
              사칭해 단축 URL 클릭이나 앱 설치를 유도하는 문자가 급증합니다.
              문자 속 링크 대신 반드시 <strong>공식 앱 또는 공식 도메인</strong>으로 직접 접속해 확인하세요.
            </div>
          </div>

          <div className="footer-note">
            <span>
              <strong>오늘도 털렸어?</strong> · 2025~2026 국내 개인정보 유출 타임라인 아카이브
            </span>
            <span>
              본 서비스는 어떠한 개인정보도 입력·수집하지 않으며, 언론 보도·기업 공지·개인정보보호위원회 발표를 바탕으로 정리했습니다.
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
