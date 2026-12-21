const RTDB_BASE =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked/visits';

export interface VisitStats {
  today: number;
  total: number;
}

function getKstDateString(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function getOrCreateVisitorId(): string {
  const key = 'today-leaked:visitorId';
  let id = localStorage.getItem(key);
  if (!id || id.length < 8) {
    id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `v-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

function sanitizeSourceSegment(raw: string, maxLen = 40): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\./g, '_')
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, maxLen);
}

function detectTrafficSourceKey(): string {
  try {
    if (typeof window === 'undefined') return 'direct';

    const params = new URLSearchParams(window.location.search);
    const redirectedRef = sanitizeSourceSegment(params.get('_r') || '', 56);
    if (redirectedRef) {
      try {
        params.delete('_r');
        const nextSearch = params.toString();
        const cleanUrl =
          window.location.pathname +
          (nextSearch ? `?${nextSearch}` : '') +
          window.location.hash;
        window.history.replaceState(null, '', cleanUrl);
      } catch {
        // ignore history errors
      }
      return `ref:${redirectedRef}`;
    }

    const utmSource = sanitizeSourceSegment(params.get('utm_source') || '', 28);
    if (utmSource) {
      const utmMedium = sanitizeSourceSegment(params.get('utm_medium') || '', 24);
      return utmMedium ? `utm:${utmSource}:${utmMedium}` : `utm:${utmSource}`;
    }

    const ref = document.referrer;
    if (ref) {
      try {
        const refHost = new URL(ref).hostname.toLowerCase();
        const selfHost = window.location.hostname.toLowerCase();
        const isSelf =
          refHost === selfHost ||
          refHost === 'today-leaked.web.app' ||
          refHost === 'today-leaked.firebaseapp.com' ||
          refHost === 'leakedtoday.com' ||
          refHost === 'www.leakedtoday.com';
        if (refHost && !isSelf) {
          const cleanHost = sanitizeSourceSegment(refHost, 56);
          if (cleanHost) return `ref:${cleanHost}`;
        }
      } catch {
        // ignore malformed referrer
      }
    }

    const ua = navigator.userAgent || '';
    if (/KAKAOTALK/i.test(ua)) return 'app:kakaotalk';
    if (/KAKAOWORK/i.test(ua)) return 'app:kakaowork';
    if (/NAVER\(|NAVER\//i.test(ua)) return 'app:naver';
    if (/DaumApps/i.test(ua)) return 'app:daum';
    if (/Instagram/i.test(ua)) return 'app:instagram';
    if (/Barcelona|Threads/i.test(ua)) return 'app:threads';
    if (/FBAN|FBAV/i.test(ua)) return 'app:facebook';
    if (/Line\//i.test(ua)) return 'app:line';
    if (/Slack/i.test(ua)) return 'app:slack';
    if (/Discord/i.test(ua)) return 'app:discord';
    if (/Teams\//i.test(ua)) return 'app:teams';
    if (/JANDI/i.test(ua)) return 'app:jandi';
    if (/Dooray/i.test(ua)) return 'app:dooray';
    if (/Telegram/i.test(ua)) return 'app:telegram';
    if (/everytimeApp/i.test(ua)) return 'app:everytime';
    if (/Blind/i.test(ua)) return 'app:blind';
    if (/BAND/i.test(ua)) return 'app:band';

    return 'direct';
  } catch {
    return 'direct';
  }
}

export async function trackAndFetchVisits(): Promise<VisitStats | null> {
  try {
    const todayStr = getKstDateString();
    const visitorId = getOrCreateVisitorId();
    const visitedMarkKey = `today-leaked:visited:${todayStr}`;

    if (!localStorage.getItem(visitedMarkKey)) {
      const putRes = await fetch(
        `${RTDB_BASE}/days/${todayStr}/${encodeURIComponent(visitorId)}.json`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: 'true',
        }
      );

      if (putRes.ok) {
        const sourceKey = detectTrafficSourceKey();
        await Promise.all([
          fetch(`${RTDB_BASE}/totals.json`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ count: { '.sv': { increment: 1 } } }),
          }),
          fetch(`${RTDB_BASE}/sources/${todayStr}.json`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [sourceKey]: { '.sv': { increment: 1 } } }),
          }),
        ]);
        localStorage.setItem(visitedMarkKey, '1');
      } else {
        // Already counted for this visitorId today (rule rejects overwrite)
        localStorage.setItem(visitedMarkKey, '1');
      }
    }

    const [todayRes, totalRes] = await Promise.all([
      fetch(`${RTDB_BASE}/days/${todayStr}.json?shallow=true`),
      fetch(`${RTDB_BASE}/totals/count.json`),
    ]);

    const todayObj = todayRes.ok ? await todayRes.json() : null;
    const totalVal = totalRes.ok ? await totalRes.json() : 0;

    const todayCount =
      todayObj && typeof todayObj === 'object' ? Object.keys(todayObj).length : 0;
    const totalCount =
      typeof totalVal === 'number' ? Math.max(totalVal, todayCount) : todayCount;

    return { today: todayCount, total: totalCount };
  } catch {
    return null;
  }
}
