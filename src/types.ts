export type Category =
  | '커머스·유통'
  | '금융·결제'
  | '통신·플랫폼'
  | '공공·인프라'
  | '교육·채용'
  | '솔루션·공급망';

export type Severity = 'critical' | 'high' | 'medium';

export type CheckStatus = 'active' | 'notice' | 'ended';

export type LinkType = 'lookup' | 'notice' | 'board' | 'home';

export type IncidentTier = 'major' | 'minor';

export type RiskTag =
  | '결제·계좌'
  | '주민·신분증'
  | '비밀번호'
  | '공동현관비번'
  | 'CI·인증키'
  | '연락처·주소'
  | '상담·이력서';

export interface BreachIncident {
  id: string;
  company: string;
  service: string;
  occurredDate: string; // YYYY-MM-DD (실제 유출 발생·인지일)
  announcedDate: string; // YYYY-MM-DD (공지·보도일)
  incidentPeriod?: string;
  category: Category;
  severity: Severity;
  tier: IncidentTier;
  affectedCount: number | null;
  affectedLabel: string;
  leakedItems: string[];
  riskTags: RiskTag[];
  cause: string;
  summary: string;
  penalty?: string;
  officialCheckUrl: string;
  officialCheckLabel: string;
  linkType: LinkType;
  checkStatus: CheckStatus;
  checkGuide: string;
  hotline?: string;
  articleUrl: string;
  articleTitle: string;
  articleSource: string;
  actionTips: string[];
  popular?: boolean;
}
