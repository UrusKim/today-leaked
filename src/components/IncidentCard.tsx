import { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  ExternalLink,
  Newspaper,
  Phone,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Gavel,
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

function getSeverityMeta(sev: BreachIncident['severity']) {
  if (sev === 'critical') return { label: '초대형·치명', cls: 'sev-critical' };
  if (sev === 'high') return { label: '고위험·주의', cls: 'sev-high' };
  return { label: '일반 유출', cls: 'sev-medium' };
}

function getLinkTypeMeta(linkType: BreachIncident['linkType']) {
  if (linkType === 'lookup') return { label: '유출 조회 직행', cls: 'status-lookup' };
  if (linkType === 'notice') return { label: '유출 공지 원문', cls: 'status-active' };
  if (linkType === 'board') return { label: '공지 게시판', cls: 'status-notice' };
  return { label: '공식 홈 (개별통지)', cls: 'status-ended' };
}

export function IncidentCard({
  incident,
  isChecked,
  onToggleChecked,
}: IncidentCardProps) {
  const [tipsOpen, setTipsOpen] = useState(false);
  const sev = getSeverityMeta(incident.severity);
  const linkMeta = getLinkTypeMeta(incident.linkType);

  const officialBtnClass =
    incident.linkType === 'lookup'
      ? 'btn-official'
      : incident.linkType === 'notice' || incident.linkType === 'board'
      ? 'btn-official is-notice'
      : 'btn-official is-home';

  return (
    <article
      className={`incident-card is-${incident.severity} ${
        isChecked ? 'is-checked' : ''
      }`}
    >
      <div className="card-top">
        <div className="card-meta-left">
          <span className="date-tag">{incident.announcedDate}</span>
          <span className="cat-tag">{incident.category}</span>
          <span className={`sev-badge ${sev.cls}`}>{sev.label}</span>
          {incident.penalty && (
            <span className="penalty-badge">
              <Gavel size={12} />
              {incident.penalty}
            </span>
          )}
        </div>
      </div>

      <div className="card-header">
        <div className="card-title-wrap">
          <h3>
            {incident.service}
            {incident.company !== incident.service && (
              <span className="company-sub">{incident.company}</span>
            )}
          </h3>
        </div>
        <div className="scale-box">
          <div className="scale-label">추정 유출 규모</div>
          <div className="scale-val">{incident.affectedLabel}</div>
        </div>
      </div>

      <p className="card-summary">{incident.summary}</p>

      <div className="card-cause">
        <strong>유출 경위</strong>
        {incident.cause}
      </div>

      <div className="leaked-chips" aria-label="유출 가능 항목">
        {incident.leakedItems.map((item) => (
          <span
            key={item}
            className={`leaked-chip ${isDangerItem(item) ? 'is-danger' : ''}`}
          >
            {item}
          </span>
        ))}
      </div>

      {/* Exact representative news article */}
      {incident.articleUrl && (
        <a
          href={incident.articleUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="article-link-row"
        >
          <span className="article-badge">
            <Newspaper size={12} />
            {incident.articleSource || '보도 기사'}
          </span>
          <span className="article-title">{incident.articleTitle}</span>
          <ExternalLink size={13} className="article-ext" />
        </a>
      )}

      <div className="check-box">
        <div className="check-guide-row">
          <span className="check-guide-text">
            <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{incident.checkGuide}</span>
          </span>
          <span className={`status-pill ${linkMeta.cls}`}>{linkMeta.label}</span>
        </div>

        <div className="card-actions">
          <a
            href={incident.officialCheckUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={officialBtnClass}
          >
            {incident.officialCheckLabel}
            <ExternalLink size={14} />
          </a>

          {incident.hotline && (
            <a href={`tel:${incident.hotline}`} className="hotline-link">
              <Phone size={12} />
              {incident.hotline}
            </a>
          )}

          <button
            type="button"
            className="btn-outline"
            onClick={() => setTipsOpen((prev) => !prev)}
            aria-expanded={tipsOpen}
          >
            대응 요령
            {tipsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          <button
            type="button"
            className={`btn-check-done ${isChecked ? 'done' : ''}`}
            onClick={() => onToggleChecked(incident.id)}
          >
            {isChecked ? <CheckCircle2 size={15} /> : <Circle size={15} />}
            {isChecked ? '확인 완료' : '확인 체크'}
          </button>
        </div>

        {tipsOpen && (
          <div className="tips-drawer">
            <ul className="tips-list">
              {incident.actionTips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}
