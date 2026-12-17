import { BreachIncident } from '../types';

interface MonthlyChartProps {
  incidents: BreachIncident[];
  dateField: 'occurredDate' | 'announcedDate';
  selectedMonth: string | null;
  onSelectMonth: (ym: string | null) => void;
}

const MONTHS_24: string[] = [
  '2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06',
  '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12',
  '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
  '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
];

export function MonthlyChart({
  incidents,
  dateField,
  selectedMonth,
  onSelectMonth,
}: MonthlyChartProps) {
  const counts: Record<string, number> = {};
  for (const inc of incidents) {
    const ym = inc[dateField].slice(0, 7);
    counts[ym] = (counts[ym] || 0) + 1;
  }

  const maxCount = Math.max(1, ...MONTHS_24.map((ym) => counts[ym] || 0));
  const basisLabel = dateField === 'occurredDate' ? '유출 발생일 기준' : '공지·보도일 기준';

  return (
    <section className="panel" aria-label="월별 유출 사건 추이">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">월별 유출 사건 추이 ({basisLabel})</h2>
          <p className="panel-sub">
            막대를 클릭하면 해당 월 사건만 모아볼 수 있습니다. 발생일과 보도일이 다른 사건은 정렬 기준에 맞춰 집계됩니다.
          </p>
        </div>
        {selectedMonth && (
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => onSelectMonth(null)}
          >
            {selectedMonth} 필터 해제
          </button>
        )}
      </div>

      <div className="chart-bars" role="list">
        {MONTHS_24.map((ym) => {
          const count = counts[ym] || 0;
          const heightPct = count > 0 ? Math.max(14, Math.round((count / maxCount) * 100)) : 5;
          const isPeak = count >= 4;
          const isSelected = selectedMonth === ym;

          return (
            <button
              key={ym}
              type="button"
              role="listitem"
              className={`chart-col ${count > 0 ? 'has-data' : ''} ${
                isPeak ? 'is-peak' : ''
              } ${isSelected ? 'is-selected' : ''}`}
              title={`${ym}: ${count}건`}
              onClick={() => onSelectMonth(isSelected ? null : ym)}
            >
              <span className="chart-count">{count > 0 ? count : ''}</span>
              <span className="chart-bar" style={{ height: `${heightPct}%` }} />
            </button>
          );
        })}
      </div>

      <div className="chart-labels" aria-hidden="true">
        {MONTHS_24.map((ym) => {
          const [year, month] = ym.split('-');
          const showLabel =
            month === '01' || month === '04' || month === '07' || month === '10' || ym === '2026-12';
          const isYearStart = month === '01';
          return (
            <span
              key={ym}
              className={`chart-label ${isYearStart ? 'is-year' : ''}`}
            >
              {showLabel ? (isYearStart ? `${year.slice(2)}.01` : `${Number(month)}월`) : ''}
            </span>
          );
        })}
      </div>
    </section>
  );
}
