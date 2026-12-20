import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon';
import rawIncidents from '../data/incidents.json';

const RTDB_BASE =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked';

const AUTH_SALT = 'today-leaked:boadmin:v1:';
const AUTH_HASH = 'cd39f16ec9c1741cd5746cda153528eea2bbebca4023dc69fd0331cc1241c97b';
const SESSION_KEY = 'today-leaked:boadmin:authed:v1';
const LAUNCH_DATE = '2026-12-17';

interface DayStat {
  date: string;
  visitors: number;
  newVisitors: number;
  returningVisitors: number;
  sources: Record<string, number>;
}

interface BoardPost {
  id: string;
  nickname: string;
  text: string;
  createdAt: number;
  likes: number;
}

const SOURCE_LABELS: Record<string, string> = {
  direct: '직접 접속',
  'app:kakaotalk': '카카오톡 인앱',
  'app:naver': '네이버 앱',
  'app:daum': '다음 앱',
  'app:instagram': '인스타그램 인앱',
  'app:threads': '스레드 인앱',
  'app:facebook': '페이스북 인앱',
  'app:line': '라인 인앱',
  'app:everytime': '에브리타임 인앱',
  'app:blind': '블라인드 인앱',
  'app:band': '밴드 인앱',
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
  'ref:search_naver_com': '네이버 검색',
  'ref:m_search_naver_com': '네이버 모바일 검색',
  'ref:www_google_com': '구글 검색',
  'ref:www_google_co_kr': '구글 코리아 검색',
  'ref:t_co': 'X (트위터)',
  'ref:news_hada_io': 'GeekNews',
  'ref:github_com': 'GitHub',
};

function formatSourceLabel(key: string): { label: string; sub: string } {
  if (SOURCE_LABELS[key]) {
    return { label: SOURCE_LABELS[key], sub: key.replace(/^ref:/, '').replace(/_/g, '.') };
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
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);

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
      const [totalRes, boardRes, ...dayResults] = await Promise.all([
        fetch(`${RTDB_BASE}/visits/totals/count.json`),
        fetch(`${RTDB_BASE}/board/posts.json`),
        ...dates.map(async (d) => {
          const [vRes, sRes] = await Promise.all([
            fetch(`${RTDB_BASE}/visits/days/${d}.json?shallow=true`),
            fetch(`${RTDB_BASE}/visits/sources/${d}.json`),
          ]);
          const vObj = vRes.ok ? await vRes.json() : null;
          const sObj = sRes.ok ? await sRes.json() : null;
          const ids = vObj && typeof vObj === 'object' ? Object.keys(vObj) : [];
          const sources: Record<string, number> = {};
          if (sObj && typeof sObj === 'object') {
            for (const [k, v] of Object.entries(sObj)) {
              if (typeof v === 'number') sources[k] = v;
            }
          }
          return { date: d, ids, sources };
        }),
      ]);

      const totVal = totalRes.ok ? await totalRes.json() : 0;
      setTotalCounter(typeof totVal === 'number' ? totVal : 0);

      // Compute new vs returning per day + global retention
      const seenBefore = new Set<string>();
      const dayVisitCounts = new Map<string, number>();
      const computed: DayStat[] = dayResults.map(({ date, ids, sources }) => {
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
        };
      });

      let multiDay = 0;
      dayVisitCounts.forEach((cnt) => {
        if (cnt >= 2) multiDay++;
      });

      setDayStats(computed);
      setUniqueUsers(seenBefore.size);
      setReturningUsers(multiDay);

      if (boardRes.ok) {
        const bData = await boardRes.json();
        if (bData && typeof bData === 'object') {
          const list: BoardPost[] = Object.entries(bData)
            .filter(([, v]) => v && typeof v === 'object')
            .map(([id, v]) => {
              const row = v as Partial<BoardPost>;
              return {
                id,
                nickname: row.nickname || '익명',
                text: row.text || '',
                createdAt: typeof row.createdAt === 'number' ? row.createdAt : 0,
                likes: typeof row.likes === 'number' ? row.likes : 0,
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

  const handleDeletePost = async (postId: string) => {
    if (!window.confirm('이 게시글을 삭제하시겠습니까?')) return;
    setDeletingPostId(postId);
    try {
      const res = await fetch(`${RTDB_BASE}/board/posts/${encodeURIComponent(postId)}.json`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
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

  const maxDayVisitors = useMemo(
    () => Math.max(1, ...dayStats.map((d) => d.visitors)),
    [dayStats]
  );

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
            <div className="adm-kpi-l">등록 사건 / 게시판</div>
            <div className="adm-kpi-v mono">
              {rawIncidents.length}
              <small>건</small>
            </div>
            <div className="adm-kpi-s">자유게시판 글 {posts.length}건</div>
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
                      <td className="adm-td-src">{topSrc || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Board Moderation */}
        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>자유게시판 최근 글 관리 ({posts.length})</h2>
            <span>스팸·부적절 글 즉시 삭제 가능</span>
          </div>
          {posts.length === 0 ? (
            <div className="adm-empty">등록된 게시글이 없습니다.</div>
          ) : (
            <div className="adm-board-list">
              {posts.map((p) => (
                <div key={p.id} className="adm-board-row">
                  <div className="adm-board-main">
                    <div className="adm-board-meta">
                      <strong>{p.nickname}</strong>
                      <span className="mono">{formatKstTime(p.createdAt)}</span>
                      <span>♥ {p.likes}</span>
                    </div>
                    <p>{p.text}</p>
                  </div>
                  <button
                    type="button"
                    className="adm-del-btn"
                    disabled={deletingPostId === p.id}
                    onClick={() => handleDeletePost(p.id)}
                  >
                    <Icon name="trash3" size={13} />
                    삭제
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
