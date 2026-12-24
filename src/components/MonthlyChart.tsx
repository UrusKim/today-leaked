import { useState } from 'react';
import { BreachIncident } from '../types';
import { Icon } from './Icon';

interface MonthlyChartProps {
  incidents: BreachIncident[];
  sortBy: 'occurred' | 'announced';
  onChangeSortBy: (next: 'occurred' | 'announced') => void;
  selectedMonth: string | null;
  onSelectMonth: (ym: string | null) => void;
}

const MONTHS_12: string[] = [
  '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
  '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
];

export function MonthlyChart({
  incidents,
  sortBy,
  onChangeSortBy,
  selectedMonth,
  onSelectMonth,
}: MonthlyChartProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const dateField: 'occurredDate' | 'announcedDate' =
    sortBy === 'occurred' ? 'occurredDate' : 'announcedDate';

  const counts: Record<string, number> = {};
  for (const inc of incidents) {
    const ym = inc[dateField].slice(0, 7);
    counts[ym] = (counts[ym] || 0) + 1;
  }

  const maxCount = Math.max(1, ...MONTHS_12.map((ym) => counts[ym] || 0));
  const decCount = counts['2026-12'] || 0;
  const isMobileExpanded = mobileOpen || Boolean(selectedMonth);

  return (
    <section
      className={`bc-chart ${isMobileExpanded ? 'is-mobile-open' : ''}`}
      aria-label="2026년 월별 유출 건수 추이"
    >
      <button
        type="button"
        className="bc-mobile-toggle"
        aria-expanded={isMobileExpanded}
        onClick={() => setMobileOpen((prev) => !prev)}
      >
        <span className="bc-mt-left">
          <Icon name="bar-chart-line" size={14} style={{ color: 'var(--red-soft)' }} />
          <span>월별 유출 추이</span>
          <span>·</span>
          <em>
            {selectedMonth
              ? `${Number(selectedMonth.slice(5))}월 ${counts[selectedMonth] || 0}건 필터 중`
              : `12월 ${decCount}건 급증`}
          </em>
        </span>
        <span className="bc-mt-right">
          {isMobileExpanded ? '접기' : '차트 펼치기'}
          <Icon name={isMobileExpanded ? 'chevron-up' : 'chevron-down'} size={11} />
        </span>
      </button>

      <div className="bc-chart-body">
        <div className="bc-ch-head">
          <div className="bc-ch-title">
            월별 유출 건수
            <span className="bc-ch-spike">11–12월 급증</span>
            <span className="bc-ch-hint">· 막대 클릭 시 월 필터</span>
          </div>
          <div className="bc-ch-seg" role="group" aria-label="집계 기준">
            <button
              type="button"
              className={sortBy === 'announced' ? 'on' : ''}
              aria-pressed={sortBy === 'announced'}
              onClick={() => onChangeSortBy('announced')}
            >
              공지·보도순
            </button>
            <button
              type="button"
              className={sortBy === 'occurred' ? 'on' : ''}
              aria-pressed={sortBy === 'occurred'}
              onClick={() => onChangeSortBy('occurred')}
            >
              발생일순
            </button>
          </div>
        </div>

        <div className="bc-bars" role="group" aria-label="월별 유출 건수 막대그래프">
          {MONTHS_12.map((ym) => {
            const count = counts[ym] || 0;
            const pct = count > 0 ? Math.max(6, Math.round((count / maxCount) * 100)) : 0;
            const isHot = count >= maxCount * 0.85 && count >= 10;
            const isWarm = !isHot && count >= 10;
            const isSelected = selectedMonth === ym;
            const mm = ym.slice(5);

            return (
              <button
                key={ym}
                type="button"
                className={`bc-bcol ${isSelected ? 'is-selected' : ''} ${
                  selectedMonth && !isSelected ? 'is-dim' : ''
                }`}
                title={`${ym}: ${count}건 (클릭해 필터)`}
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
                  {mm}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
