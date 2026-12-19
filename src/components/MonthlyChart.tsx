import { BreachIncident } from '../types';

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
  const dateField: 'occurredDate' | 'announcedDate' =
    sortBy === 'occurred' ? 'occurredDate' : 'announcedDate';

  const counts: Record<string, number> = {};
  for (const inc of incidents) {
    const ym = inc[dateField].slice(0, 7);
    counts[ym] = (counts[ym] || 0) + 1;
  }

  const maxCount = Math.max(1, ...MONTHS_12.map((ym) => counts[ym] || 0));

  return (
    <section className="bc-chart" aria-label="2026년 월별 유출 건수 추이">
      <div className="bc-ch-head">
        <div className="bc-ch-title">
          월별 유출 건수 <span className="bc-ch-spike">11–12월 급증</span>
        </div>
        <div className="bc-ch-seg" role="group" aria-label="집계 기준">
          <button
            type="button"
            className={sortBy === 'occurred' ? 'on' : ''}
            onClick={() => onChangeSortBy('occurred')}
          >
            발생일
          </button>
          <button
            type="button"
            className={sortBy === 'announced' ? 'on' : ''}
            onClick={() => onChangeSortBy('announced')}
          >
            보도일
          </button>
        </div>
      </div>

      <div className="bc-bars" role="list">
        {MONTHS_12.map((ym) => {
          const count = counts[ym] || 0;
          const pct = count > 0 ? Math.max(8, Math.round((count / maxCount) * 100)) : 4;
          const isHot = count >= maxCount * 0.85 && count >= 10;
          const isWarm = !isHot && count >= 10;
          const isSelected = selectedMonth === ym;
          const mm = ym.slice(5);

          return (
            <button
              key={ym}
              type="button"
              role="listitem"
              className={`bc-bcol ${isSelected ? 'is-selected' : ''} ${
                selectedMonth && !isSelected ? 'is-dim' : ''
              }`}
              title={`${ym}: ${count}건 (클릭해 필터)`}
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
    </section>
  );
}
