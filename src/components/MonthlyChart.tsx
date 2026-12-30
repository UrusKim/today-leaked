import { useMemo, useState } from 'react';
import { BreachIncident } from '../types';
import { Icon } from './Icon';

interface MonthlyChartProps {
  incidents: BreachIncident[];
  sortBy: 'occurred' | 'announced';
  selectedMonth: string | null;
  onSelectMonth: (ym: string | null) => void;
  totalAffectedNum: string;
  totalAffectedUnit: string;
  disclosedCount: number;
  recent7dCount: number;
  lookupCount: number;
  onlyLookup: boolean;
  onToggleLookup: () => void;
}

function buildRolling12Months(incidents: BreachIncident[], dateField: 'occurredDate' | 'announcedDate'): string[] {
  const now = new Date();
  const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  let latestYm = currentYm;
  for (const inc of incidents) {
    const ym = inc[dateField].slice(0, 7);
    if (ym > latestYm) latestYm = ym;
  }

  const [endY, endM] = latestYm.split('-').map(Number);
  const months: string[] = [];
  for (let offset = 11; offset >= 0; offset--) {
    const d = new Date(endY, endM - 1 - offset, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return months;
}

export function MonthlyChart({
  incidents,
  sortBy,
  selectedMonth,
  onSelectMonth,
  totalAffectedNum,
  totalAffectedUnit,
  disclosedCount,
  recent7dCount,
  lookupCount,
  onlyLookup,
  onToggleLookup,
}: MonthlyChartProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const dateField: 'occurredDate' | 'announcedDate' =
    sortBy === 'occurred' ? 'occurredDate' : 'announcedDate';

  const { months12, counts, maxCount, latestYm, prevYm, spansTwoYears } = useMemo(() => {
    const m12 = buildRolling12Months(incidents, dateField);
    const map: Record<string, number> = {};
    for (const inc of incidents) {
      const ym = inc[dateField].slice(0, 7);
      map[ym] = (map[ym] || 0) + 1;
    }
    const max = Math.max(1, ...m12.map((ym) => map[ym] || 0));
    const latest = m12[m12.length - 1];
    const prev = m12[m12.length - 2];
    const twoYears = m12[0].slice(0, 4) !== latest.slice(0, 4);
    return {
      months12: m12,
      counts: map,
      maxCount: max,
      latestYm: latest,
      prevYm: prev,
      spansTwoYears: twoYears,
    };
  }, [incidents, dateField]);

  const latestCount = counts[latestYm] || 0;
  const prevCount = counts[prevYm] || 0;
  const latestMonthNum = Number(latestYm.slice(5));
  const prevMonthNum = Number(prevYm.slice(5));
  const isMobileExpanded = mobileOpen || Boolean(selectedMonth);

  const trendSummary =
    prevCount > 0 && latestCount > 0
      ? `${prevMonthNum}월 ${prevCount} → ${latestMonthNum}월 ${latestCount}건`
      : `${latestMonthNum}월 ${latestCount}건`;

  return (
    <section
      className={`bc-chart stats-panel ${isMobileExpanded ? 'is-mobile-open' : ''}`}
      aria-label="공개 피해 규모 및 최근 12개월 유출 추이"
    >
      {/* Mobile ultra-slim 1-line accordion header */}
      <button
        type="button"
        className="bc-mobile-toggle"
        aria-expanded={isMobileExpanded}
        onClick={() => setMobileOpen((prev) => !prev)}
      >
        <span className="bc-mt-left">
          <Icon name="bar-chart-line" size={14} className="bc-mt-ico" />
          {selectedMonth ? (
            <>
              <span>월별 필터</span>
              <span className="bc-mt-sep">·</span>
              <em className="is-filter">
                {selectedMonth.replace('-', '.')}월 {counts[selectedMonth] || 0}건
              </em>
            </>
          ) : (
            <>
              <span className="bc-mt-label">공개 피해</span>
              <strong className="bc-mt-val mono">
                약 {totalAffectedNum}
                {totalAffectedUnit}
              </strong>
              <span className="bc-mt-sep">·</span>
              <span className="bc-mt-sub">최근 7일 {recent7dCount}건</span>
            </>
          )}
        </span>
        <span className="bc-mt-right">
          {isMobileExpanded ? '접기' : '월별 통계'}
          <Icon name={isMobileExpanded ? 'chevron-up' : 'chevron-down'} size={11} />
        </span>
      </button>

      {/* Body: Always visible on PC Sidebar (>960px), collapsible on Mobile (<=960px) */}
      <div className="bc-chart-body">
        <div className="stats-kpi-grid">
          <div
            className="stats-kpi-cell"
            title={`규모가 공개된 ${disclosedCount}건 기준 인원·계정·기록 합산 (중복 포함)`}
          >
            <span className="stats-kpi-lbl">공개 피해 규모</span>
            <span className="stats-kpi-val mono">
              약 {totalAffectedNum}
              <small>{totalAffectedUnit}</small>
            </span>
          </div>

          <div className="stats-kpi-cell">
            <span className="stats-kpi-lbl">최근 7일</span>
            <span className="stats-kpi-val is-accent mono">
              {recent7dCount}
              <small>건</small>
            </span>
          </div>

          <button
            type="button"
            className={`stats-kpi-cell is-clickable ${onlyLookup ? 'is-active' : ''}`}
            onClick={onToggleLookup}
            title="기업 공식 유출 여부 조회 페이지 제공 사건만 보기"
          >
            <span className="stats-kpi-lbl">공식 조회</span>
            <span className="stats-kpi-val is-blue mono">
              {lookupCount}
              <small>곳</small>
            </span>
          </button>
        </div>

        <p className="stats-kpi-note">
          공개 {disclosedCount}건 인원·계정·건수 합산 (중복 포함)
        </p>

        <div className="bc-chart-divider" />

        <div className="bc-ch-head">
          <div className="bc-ch-title">
            월별 추이
            <span className="bc-ch-spike">{trendSummary}</span>
          </div>
          <span className="bc-ch-hint">막대 클릭 시 필터</span>
        </div>

        <div className="bc-bars" role="group" aria-label="최근 12개월 유출 건수 막대그래프">
          {months12.map((ym) => {
            const count = counts[ym] || 0;
            const pct = count > 0 ? Math.max(7, Math.round((count / maxCount) * 100)) : 0;
            const isHot = count >= maxCount * 0.85 && count >= 10;
            const isWarm = !isHot && count >= Math.max(10, maxCount * 0.25);
            const isSelected = selectedMonth === ym;
            const mm = ym.slice(5);
            const label = spansTwoYears && mm === '01' ? `${ym.slice(2, 4)}.01` : mm;

            return (
              <button
                key={ym}
                type="button"
                className={`bc-bcol ${isSelected ? 'is-selected' : ''} ${
                  selectedMonth && !isSelected ? 'is-dim' : ''
                }`}
                title={`${ym.replace('-', '.')}: ${count}건 (클릭해 필터)`}
                aria-label={`${ym.slice(0, 4)}년 ${Number(mm)}월 ${count}건으로 필터`}
                aria-pressed={isSelected}
                onClick={() => onSelectMonth(isSelected ? null : ym)}
              >
                <span className={`bc-bnum mono ${isHot || isWarm ? 'hot' : ''}`}>
                  {count}
                </span>
                <span className="bc-btrack">
                  <span
                    className={`bc-bbar ${count === 0 ? 'zero' : ''} ${
                      isHot ? 'hot' : isWarm ? 'warm' : ''
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </span>
                <span className={`bc-blbl mono ${isHot || isWarm ? 'hot' : ''}`}>
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
