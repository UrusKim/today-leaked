const RTDB_EVENTS_BASE =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked/events';

declare global {
  interface Window {
    gtag?: (
      command: 'event' | 'config' | 'js',
      targetOrName: string | Date,
      params?: Record<string, string | number | boolean | undefined>
    ) => void;
  }
}

function getKstDateString(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

export function trackRtdbEvents(eventKeys: string[]): void {
  try {
    if (typeof window === 'undefined') return;
    if (/^\/boadmin(\/|$)/i.test(window.location.pathname)) return;

    const payload: Record<string, { '.sv': { increment: number } }> = {};
    for (const raw of eventKeys) {
      const key = raw.trim().toLowerCase().replace(/[^a-z0-9:_-]/g, '').slice(0, 64);
      if (key) {
        payload[key] = { '.sv': { increment: 1 } };
      }
    }
    if (Object.keys(payload).length === 0) return;

    const todayStr = getKstDateString();
    fetch(`${RTDB_EVENTS_BASE}/${todayStr}.json`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // ignore transient network errors
    });
  } catch {
    // ignore analytics errors
  }
}

export function trackEvent(
  eventName: string,
  params?: Record<string, string | number | boolean | undefined>
): void {
  try {
    if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
      window.gtag('event', eventName, params);
    }
  } catch {
    // ignore analytics errors
  }
}
