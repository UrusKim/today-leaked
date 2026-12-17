import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Gavel,
  Newspaper,
  Phone,
  ShieldAlert,
} from 'lucide-react';
import { BreachIncident } from '../types';

interface IncidentCardProps {
  incident: BreachIncident;
  isChecked: boolean;
  onToggleChecked: (id: string) => void;
}

const DANGER_KEYWORDS = [
  '공동현관',
  '주민등록번호',
  '카드번호',
  'CVC',
  '계좌',
  '비밀번호',
  '인증키',
  '신분증',
  '여권',
  '통관',
  'CI',
  '소액결제',
];

function isDangerItem(item: string): boolean {
  return DANGER_KEYWORDS.some((kw) => item.includes(kw));
}

function getLinkBadge(linkType: BreachIncident['linkType']) {
  if (linkType === 'lookup') return { label: '조회 직행', cls: 'lb-lookup' };
  if (linkType === 'notice') return { label: '공지 원문', cls: 'lb-notice' };
  if (linkType === 'board') return { label: '공지 게시판', cls: 'lb-board' };
  return { label: '공식 홈', cls: 'lb-home' };
}

export function IncidentCard({
  incident,
  isChecked,
  onToggleChecked,
}: IncidentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const linkBadge = getLinkBadge(incident.linkType);
  const shortDate = incident.announcedDate.slice(5).replace('-', '.');

  // Put danger items first, show top 4 in collapsed state
  const sortedItems = [...incident.leakedItems].sort(
    (a, b) => Number(isDangerItem(b)) - Number(isDangerItem(a))
  );
  const visibleItems = expanded ? sortedItems : sortedItems.slice(0, 4);
  const hiddenCount = Math.max(0, sortedItems.length - visibleItems.length);

  const ctaClass =
    incident.linkType === 'lookup'
      ? 'card-cta is-lookup'
      : incident.linkType === 'notice' || incident.linkType === 'board'
      ? 'card-cta is-direct'
      : 'card-cta is-home';

  return (
    <article
      className={`icard sev-${incident.severity} ${isChecked ? 'is-checked' : ''}`}
    >
      {/* Row 1: Date + Service + Scale + Check Toggle */}
      <div className="icard-head">
        <div className="icard-left">
          <span className="icard-date">{shortDate}</span>
          <h3 className="icard-title">{incident.service}</h3>
          <span className="icard-cat">{incident.category}</span>
          {incident.tier === 'minor' && <span className="icard-minor">마이너</span>}
        </div>
        <div className="icard-right">
          <span className="icard-scale">{incident.affectedLabel}</span>
          <button
            type="button"
            className={`icard-chk ${isChecked ? 'done' : ''}`}
            onClick={() => onToggleChecked(incident.id)}
            title={isChecked ? '확인 완료 해제' : '내 확인 완료 표시'}
            aria-label={isChecked ? '확인 완료' : '확인 체크'}
          >
            <Check size={13} strokeWidth={3} />
          </button>
        </div>
      </div>

      {/* Row 2: Compact leaked items + optional penalty */}
      <div className="icard-tags">
        {incident.penalty && (
          <span className="icard-penalty">
            <Gavel size={11} />
            {incident.penalty}
          </span>
        )}
        {visibleItems.map((item) => (
          <span
            key={item}
            className={`icard-tag ${isDangerItem(item) ? 'is-danger' : ''}`}
          >
            {item}
          </span>
        ))}
        {hiddenCount > 0 && (
          <button
            type="button"
            className="icard-more-tag"
            onClick={() => setExpanded(true)}
          >
            +{hiddenCount}
          </button>
        )}
      </div>

      {/* Row 3: Exact representative news article (single clean line) */}
      {incident.articleUrl && (
        <a
          href={incident.articleUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="icard-article"
        >
          <span className="icard-src">
            <Newspaper size={11} />
            {incident.articleSource}
          </span>
          <span className="icard-art-title">{incident.articleTitle}</span>
          <ExternalLink size={12} className="icard-art-ext" />
        </a>
      )}

      {/* Row 4: Compact Action Row */}
      <div className="icard-foot">
        <div className="icard-foot-left">
          <a
            href={incident.officialCheckUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={ctaClass}
          >
            <span>{incident.officialCheckLabel}</span>
            <ExternalLink size={12} />
          </a>
          <span className={`link-badge ${linkBadge.cls}`}>{linkBadge.label}</span>
        </div>

        <button
          type="button"
          className="icard-detail-btn"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          {expanded ? '접기' : '상세·대응'}
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {/* Expandable Detail Drawer */}
      {expanded && (
        <div className="icard-drawer">
          <p className="icard-summary">{incident.summary}</p>
          <div className="icard-meta-line">
            <strong>경위</strong> {incident.cause}
          </div>
          <div className="icard-meta-line">
            <ShieldAlert size={13} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{incident.checkGuide}</span>
            {incident.hotline && (
              <a href={`tel:${incident.hotline}`} className="icard-tel">
                <Phone size={11} /> {incident.hotline}
              </a>
            )}
          </div>
          {incident.actionTips.length > 0 && (
            <ul className="icard-tips">
              {incident.actionTips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
}
