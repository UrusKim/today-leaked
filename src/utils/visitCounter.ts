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
        await fetch(`${RTDB_BASE}/totals.json`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ count: { '.sv': { increment: 1 } } }),
        });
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
