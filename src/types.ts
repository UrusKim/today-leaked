export type Category =
  | '커머스·유통'
  | '금융·결제'
  | '통신·플랫폼'
  | '공공·인프라'
  | '교육·채용'
  | '솔루션·공급망';

export type Severity = 'critical' | 'high' | 'medium';

export type CheckStatus = 'active' | 'notice' | 'ended';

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
  announcedDate: string; // YYYY-MM-DD (정렬 기준: 최신순)
  incidentPeriod?: string;
  category: Category;
  severity: Severity;
  affectedCount: number | null; // 명/건 단위 숫자 (미확정 시 null)
  affectedLabel: string; // 표시용 (예: "약 714만 명")
  leakedItems: string[];
  riskTags: RiskTag[];
  cause: string;
  summary: string;
  penalty?: string; // 과징금/처분 현황
  officialCheckUrl: string; // 기업 공식 조회/공지 진입 URL
  officialCheckLabel: string; // 버튼 텍스트
  checkStatus: CheckStatus; // active: 공식 조회/안내 운영중, notice: 개별통지·공지확인, ended: 온라인조회 종료
  checkGuide: string; // 공식 사이트 내 확인 경로
  hotline?: string; // 전담 상담센터
  newsQuery: string; // 네이버/보안뉴스 검색 키워드
  actionTips: string[]; // 맞춤 대응 요령
  popular?: boolean; // "내가 쓰는 서비스 빠른 체크" 상단 추천 여부
}
