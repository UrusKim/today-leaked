import { BreachIncident } from '../types';

const ALIAS_GROUPS: string[][] = [
  ['skt', 'sk텔레콤', '에스케이텔레콤', '에스케이티', '티월드', 'tworld'],
  ['kt', '케이티', '올레'],
  ['lgu+', 'lgu', 'lg유플러스', '유플러스', '엘지유플러스', 'lguplus'],
  ['cu', '씨유', 'bgf리테일', 'bgf', 'cu스쿨'],
  ['gs25', '지에스25', 'gs리테일', 'gs클래스'],
  ['쿠팡', 'coupang'],
  ['토스', '비바리퍼블리카', 'toss'],
  ['배민', '배달의민족', '우아한형제들'],
  ['카톡', '카카오', 'kakao'],
  ['네이버', 'naver'],
  ['예스24', 'yes24'],
  ['티빙', 'tving'],
  ['피망', '네오위즈', 'pmang', 'neowiz'],
  ['올리브영', 'cj올리브영', 'oliveyoung'],
  ['롯데온', 'lotteon', '롯데쇼핑'],
  ['페이코', 'payco', 'nhn페이코'],
  ['엽떡', '동대문엽기떡볶이', '핫시즈너'],
  ['무신사', 'musinsa', '29cm'],
  ['교보', '교보문고', '교보증권'],
  ['삼성', 'samsung'],
  ['현대', 'hyundai'],
  ['대한항공', 'koreanair'],
  ['아시아나', 'asiana'],
  ['에어프레미아', 'airpremia'],
  ['빗썸', 'bithumb'],
  ['업비트', 'upbit', '두나무'],
  ['스마일게이트', 'smilegate', '스토브', 'stove'],
  ['메이크샵', 'makeshop', '커넥트웨이브'],
  ['지마켓', 'gmarket'],
  ['11번가', '11st'],
  ['홈플러스', 'homeplus'],
  ['이케아', 'ikea'],
  ['유니클로', 'uniqlo'],
  ['이랜드', 'eland'],
  ['다우오피스', '다우기술', 'daou'],
  ['riss', '한국교육학술정보원', 'keris'],
  ['와디즈', 'wadiz'],
  ['캐치테이블', 'catchtable'],
  ['kb', '국민은행', '국민카드', 'kb국민'],
  ['nh', '농협', 'nh농협'],
  ['신한', '신한카드', '신한은행', 'shinhan'],
  ['우리', '우리은행', '우리카드', 'woori'],
  ['하나', '하나은행', '하나카드', 'hana'],
  ['케이뱅크', 'kbank'],
  ['gs건설', '자이', 'xi'],
  ['글로우픽', '글로우데이즈', 'glowpick'],
  ['메디스태프', 'medistaff'],
  ['에이피알', 'apr', '메디큐브'],
];

function normalize(str: string): string {
  return str.toLowerCase().replace(/\s+/g, '');
}

const SHORT_ASCII_RE = /^[a-z0-9+]{1,3}$/;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesTerm(rawLower: string, compactLower: string, term: string): boolean {
  // For short ASCII codes like "kt", "skt", "cu", "kb", avoid false substring hits like "dktechin"
  if (SHORT_ASCII_RE.test(term)) {
    const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}(?![a-z0-9])`, 'i');
    return re.test(rawLower);
  }
  return compactLower.includes(term);
}

const NORMALIZED_GROUPS = ALIAS_GROUPS.map((g) => g.map(normalize));

export function expandQueryTerms(rawQuery: string): string[] {
  const norm = normalize(rawQuery.trim());
  if (!norm) return [];
  const terms = new Set<string>([norm]);

  for (const group of NORMALIZED_GROUPS) {
    const matched = group.some((alias) => {
      if (alias === norm) return true;
      // Only allow partial expansion for non-short-ASCII terms (length >= 3 Korean or >= 4 ASCII)
      if (SHORT_ASCII_RE.test(alias) || SHORT_ASCII_RE.test(norm)) return false;
      return (norm.length >= 2 && alias.includes(norm)) || (alias.length >= 2 && norm.includes(alias));
    });
    if (matched) {
      for (const alias of group) {
        if (alias.length >= 2 || alias === norm) {
          terms.add(alias);
        }
      }
    }
  }
  return Array.from(terms);
}

/**
 * Relevance score for searching incidents:
 * 3 = direct match in company or service name
 * 2 = match in category, leaked items, risk tags, or article title
 * 1 = mention in summary or cause
 * 0 = no match
 */
export function scoreIncidentSearch(inc: BreachIncident, rawQuery: string): number {
  const terms = expandQueryTerms(rawQuery);
  if (terms.length === 0) return 1;

  const primaryRaw = `${inc.company} ${inc.service}`.toLowerCase();
  const primaryCompact = normalize(primaryRaw);
  if (terms.some((t) => matchesTerm(primaryRaw, primaryCompact, t))) return 3;

  const secondaryRaw = [inc.category, inc.articleTitle, ...inc.leakedItems, ...inc.riskTags]
    .join(' ')
    .toLowerCase();
  const secondaryCompact = normalize(secondaryRaw);
  if (terms.some((t) => matchesTerm(secondaryRaw, secondaryCompact, t))) return 2;

  const bodyRaw = `${inc.summary} ${inc.cause}`.toLowerCase();
  const bodyCompact = normalize(bodyRaw);
  if (terms.some((t) => matchesTerm(bodyRaw, bodyCompact, t))) return 1;

  return 0;
}

/** Major incident criteria: popular B2C brand OR >= 10,000 disclosed affected records */
export function isMajorIncident(inc: BreachIncident): boolean {
  return Boolean(inc.popular) || (typeof inc.affectedCount === 'number' && inc.affectedCount >= 10000);
}
