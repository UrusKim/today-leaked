import { useState } from 'react';
import { Icon } from './Icon';
import { BreachIncident } from '../types';
import { trackEvent, trackRtdbEvents } from '../utils/analytics';
import { formatSummaryParagraphs } from '../utils/formatSummary';

interface IncidentCardProps {
  incident: BreachIncident;
  sortBy: 'occurred' | 'announced';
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

const LAG_THRESHOLD_DAYS = 7;

function isDangerItem(item: string): boolean {
  return DANGER_KEYWORDS.some((kw) => item.includes(kw));
}

function daysBetween(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00`).getTime();
  const b = new Date(`${to}T00:00:00`).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

function getMicroRiskBadge(incident: BreachIncident): string | null {
  const joined = incident.leakedItems.join(' ');
  if (joined.includes('공동현관')) return '공동현관';
  if (joined.includes('주민등록번호') || joined.includes('신분증') || joined.includes('여권')) {
    return '주민·신분증';
  }
  if (joined.includes('카드번호') || joined.includes('계좌') || joined.includes('소액결제')) {
    return '결제·계좌';
  }
  if (joined.includes('CI') || joined.includes('인증키')) return 'CI';
  if (joined.includes('비밀번호')) return '비밀번호';
  return null;
}

function getCta(linkType: BreachIncident['linkType']) {
  if (linkType === 'lookup') return { label: '내 정보 유출 조회', primary: true };
  if (linkType === 'notice') return { label: '공식 공지 원문', primary: true };
  if (linkType === 'board') return { label: '공식 공지 게시판', primary: false };
  return { label: '공식 사이트 이동', primary: false };
}

function splitServiceTitle(service: string): { main: string; sub: string | null } {
  const idx = service.indexOf(' (');
  if (idx > 0) {
    return {
      main: service.slice(0, idx),
      sub: service.slice(idx + 1),
    };
  }
  return { main: service, sub: null };
}

export function IncidentCard({ incident, sortBy }: IncidentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const cta = getCta(incident.linkType);
  const titleParts = splitServiceTitle(incident.service);

  const primaryDate = sortBy === 'occurred' ? incident.occurredDate : incident.announcedDate;
  const secondaryDate = sortBy === 'occurred' ? incident.announcedDate : incident.occurredDate;
  const mmdd = primaryDate.slice(5).replace('-', '.');
  const diffYear = incident.occurredDate.slice(0, 4) !== incident.announcedDate.slice(0, 4);
  const secMmdd = diffYear
    ? secondaryDate.replace(/-/g, '.')
    : secondaryDate.slice(5).replace('-', '.');
  const sameDay = incident.occurredDate === incident.announcedDate;
  const lagDays = daysBetween(incident.occurredDate, incident.announcedDate);
  const microBadge = getMicroRiskBadge(incident);
  const isCritical = incident.severity === 'critical';

  const sortedItems = [...incident.leakedItems].sort(
    (a, b) => Number(isDangerItem(b)) - Number(isDangerItem(a))
  );

  const toggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) {
      trackEvent('card_expand', { incident_id: incident.id });
      trackRtdbEvents(['card:expand']);
    }
  };

  return (
    <article className={`nr-row ${expanded ? 'is-open' : ''} sev-${incident.severity}`}>
      <button
        type="button"
        className="nr-row-trigger"
        onClick={toggle}
        aria-expanded={expanded}
      >
        <span className="nr-date mono">{mmdd}</span>

        <span className="nr-main">
          <span className="nr-title-line">
            <span className="nr-title">
              {titleParts.main}
              {titleParts.sub && <span className="nr-title-sub">{titleParts.sub}</span>}
            </span>
            {incident.linkType === 'lookup' && (
              <span className="nr-lookup-tag">직접 조회</span>
            )}
            {microBadge && <span className="nr-rtag">{microBadge}</span>}
            {incident.tier === 'minor' && <span className="nr-minor">기타</span>}
          </span>
          <span className="nr-sub">
            {incident.category}
            {!sameDay && (
              <>
                {' · '}
                {sortBy === 'occurred' ? `보도 ${secMmdd}` : `발생 ${secMmdd}`}
              </>
            )}
            {lagDays >= LAG_THRESHOLD_DAYS && (
              <span className="nr-lag"> · {lagDays}일 뒤 공지</span>
            )}
          </span>
        </span>

        <span className={`nr-scale ${isCritical ? 'is-crit' : ''}`}>
          {incident.affectedLabel}
        </span>

        <span className="nr-right-ind" aria-hidden="true">
          <span className={`nr-dot ${isCritical ? 'is-crit' : incident.severity === 'high' ? 'is-high' : ''}`} />
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={13} className="nr-chev" />
        </span>
      </button>

      {expanded && (
        <div className="nr-drawer">
          <div className="nr-pills">
            {incident.penalty && (
              <span className="nr-pill is-penalty">
                <Icon name="hammer" size={11} />
                {incident.penalty}
              </span>
            )}
            {sortedItems.map((item) => (
              <span
                key={item}
                className={`nr-pill ${isDangerItem(item) ? 'is-danger' : ''}`}
              >
                {item}
              </span>
            ))}
          </div>

          <div className="nr-summary">
            {formatSummaryParagraphs(incident.summary).map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>

          <div className="nr-details">
            <div className="nr-detail-line">
              <strong>일시</strong>
              <span>
                발생·인지 {incident.occurredDate} · 공지·보도 {incident.announcedDate}
                {incident.incidentPeriod ? ` (${incident.incidentPeriod})` : ''}
              </span>
            </div>
            <div className="nr-detail-line">
              <strong>경위</strong>
              <span>{incident.cause}</span>
            </div>
            <div className="nr-detail-line">
              <strong>확인</strong>
              <span>{incident.checkGuide}</span>
            </div>
          </div>

          <div className="nr-cta-row">
            <a
              href={incident.officialCheckUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`nr-cta ${cta.primary ? 'is-primary' : 'is-ghost'}`}
              title={incident.officialCheckLabel}
              onClick={() => {
                trackEvent('click_official_check', {
                  incident_id: incident.id,
                  service: incident.service,
                  link_type: incident.linkType,
                });
                trackRtdbEvents(['official:click', 'official:card']);
              }}
            >
              {cta.label}
              <Icon name="arrow-right" size={13} />
            </a>
            {incident.articleUrl && (
              <a
                href={incident.articleUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="nr-cta is-ghost"
                title={`${incident.articleSource} · ${incident.articleTitle}`}
                onClick={() => {
                  trackEvent('click_article', {
                    incident_id: incident.id,
                    service: incident.service,
                    source: incident.articleSource,
                  });
                  trackRtdbEvents(['article:click']);
                }}
              >
                <Icon name="newspaper" size={12} />
                {incident.articleSource || '기사 원문'}
              </a>
            )}
            {incident.hotline && (
              <a href={`tel:${incident.hotline}`} className="nr-cta is-ghost">
                <Icon name="telephone" size={12} />
                {incident.hotline}
              </a>
            )}
            <a href={`/breach/${incident.id}/`} className="nr-cta is-ghost">
              <Icon name="link-45deg" size={13} />
              요약 페이지
            </a>
            <button
              type="button"
              className="nr-cta is-ghost"
              onClick={() => {
                const shareUrl = `https://leakedtoday.com/breach/${incident.id}/?utm_source=share&utm_medium=copy`;
                trackEvent('share_click', {
                  method: 'copy_incident',
                  placement: 'card',
                  incident_id: incident.id,
                });
                trackRtdbEvents(['share:copy', 'share:copy_card']);
                navigator.clipboard
                  ?.writeText(shareUrl)
                  .then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  })
                  .catch(() => {});
              }}
            >
              <Icon name={copied ? 'check2' : 'share'} size={12} />
              {copied ? '링크 복사됨' : '링크 복사'}
            </button>
          </div>

          {incident.actionTips.length > 0 && (
            <ul className="nr-tips">
              {incident.actionTips.map((tip) => (
                <li key={tip}>
                  <Icon name="check2" size={13} className="nr-tip-ico" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
}
