import { useState } from 'react';
import { Icon } from './Icon';
import { BreachIncident } from '../types';
import { trackEvent } from '../utils/analytics';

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

function getCta(linkType: BreachIncident['linkType']) {
  if (linkType === 'lookup') return { label: '내 정보 유출 조회', cls: 'is-lookup' };
  if (linkType === 'notice' || linkType === 'board') return { label: '공식 공지 보기', cls: 'is-notice' };
  return { label: '공식 사이트', cls: 'is-home' };
}

export function IncidentCard({ incident, sortBy }: IncidentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const cta = getCta(incident.linkType);

  const crossYear = incident.occurredDate.slice(0, 4) !== incident.announcedDate.slice(0, 4);
  const fmt = (d: string) => (crossYear ? d.slice(2) : d.slice(5)).replace(/-/g, '.');
  const occ = fmt(incident.occurredDate);
  const ann = fmt(incident.announcedDate);
  const sameDay = incident.occurredDate === incident.announcedDate;
  const lagDays = daysBetween(incident.occurredDate, incident.announcedDate);

  const sortedItems = [...incident.leakedItems].sort(
    (a, b) => Number(isDangerItem(b)) - Number(isDangerItem(a))
  );
  const visibleItems = expanded ? sortedItems : sortedItems.slice(0, 3);
  const hiddenCount = Math.max(0, sortedItems.length - visibleItems.length);

  const toggle = () => {
    setExpanded((v) => !v);
    if (!expanded) trackEvent('card_expand', { incident_id: incident.id });
  };

  return (
    <article className={`icard sev-${incident.severity}`}>
      <div className="icard-head">
        <h3 className="icard-title">{incident.service}</h3>
        <span className="icard-scale">{incident.affectedLabel}</span>
      </div>

      <div className="icard-meta">
        {sameDay ? (
          <span className="icard-date">{occ} 발생·공지</span>
        ) : sortBy === 'occurred' ? (
          <>
            <span className="icard-date" title={`유출 발생·인지일 ${incident.occurredDate}`}>
              {occ} 발생
            </span>
            <Icon name="dot" className="icard-dot" />
            <span title={`공지·보도일 ${incident.announcedDate}`}>{ann} 보도</span>
          </>
        ) : (
          <>
            <span className="icard-date" title={`공지·보도일 ${incident.announcedDate}`}>
              {ann} 보도
            </span>
            <Icon name="dot" className="icard-dot" />
            <span title={`유출 발생·인지일 ${incident.occurredDate}`}>{occ} 발생</span>
          </>
        )}
        <Icon name="dot" className="icard-dot" />
        <span>{incident.category}</span>
        {incident.tier === 'minor' && <span className="icard-minor">마이너</span>}
        {lagDays >= LAG_THRESHOLD_DAYS && (
          <span className="icard-lag" title="유출 발생·인지 후 공지·보도까지 걸린 기간">
            발생 {lagDays}일 뒤 공지
          </span>
        )}
      </div>

      <div className="icard-tags">
        {incident.penalty && (
          <span className="icard-penalty">
            <Icon name="hammer" size={11} />
            {incident.penalty}
          </span>
        )}
        {visibleItems.map((item) => (
          <span key={item} className={`icard-tag ${isDangerItem(item) ? 'is-danger' : ''}`}>
            {item}
          </span>
        ))}
        {hiddenCount > 0 && (
          <button type="button" className="icard-more-tag" onClick={() => setExpanded(true)}>
            +{hiddenCount}
          </button>
        )}
      </div>

      <div className="icard-actions">
        <a
          href={incident.officialCheckUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`card-cta ${cta.cls}`}
          title={incident.officialCheckLabel}
          onClick={() =>
            trackEvent('click_official_check', {
              incident_id: incident.id,
              service: incident.service,
              link_type: incident.linkType,
            })
          }
        >
          {cta.label}
          <Icon name="box-arrow-up-right" size={13} />
        </a>
        {incident.articleUrl && (
          <a
            href={incident.articleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="card-news"
            title={`${incident.articleSource} · ${incident.articleTitle}`}
            onClick={() =>
              trackEvent('click_article', {
                incident_id: incident.id,
                service: incident.service,
                source: incident.articleSource,
              })
            }
          >
            <Icon name="newspaper" size={13} />
            기사
          </a>
        )}
        <button
          type="button"
          className="card-more"
          onClick={toggle}
          aria-expanded={expanded}
          aria-label={expanded ? '상세 접기' : '상세 보기'}
        >
          {expanded ? <Icon name="chevron-up" size={16} /> : <Icon name="chevron-down" size={16} />}
        </button>
      </div>

      {expanded && (
        <div className="icard-drawer">
          <p className="icard-summary">{incident.summary}</p>
          {incident.articleUrl && (
            <a
              href={incident.articleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="icard-article"
            >
              <span className="icard-src">{incident.articleSource}</span>
              <span className="icard-art-title">{incident.articleTitle}</span>
              <Icon name="box-arrow-up-right" size={12} className="icard-art-ext" />
            </a>
          )}
          <div className="icard-meta-line">
            <strong>일시</strong>
            <span>
              발생·인지 {incident.occurredDate} · 공지·보도 {incident.announcedDate}
              {incident.incidentPeriod ? ` (${incident.incidentPeriod})` : ''}
            </span>
          </div>
          <div className="icard-meta-line">
            <strong>경위</strong>
            <span>{incident.cause}</span>
          </div>
          <div className="icard-meta-line">
            <Icon name="shield-exclamation" size={13} style={{ flexShrink: 0, marginTop: 4 }} />
            <span>{incident.checkGuide}</span>
            {incident.hotline && (
              <a href={`tel:${incident.hotline}`} className="icard-tel">
                <Icon name="telephone" size={11} /> {incident.hotline}
              </a>
            )}
          </div>
          {incident.actionTips.length > 0 && (
            <ul className="icard-tips">
              {incident.actionTips.map((tip) => (
                <li key={tip}>
                  <Icon name="check2" className="icard-tip-icon" />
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
