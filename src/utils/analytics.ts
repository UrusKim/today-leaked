declare global {
  interface Window {
    gtag?: (
      command: 'event' | 'config' | 'js',
      targetOrName: string | Date,
      params?: Record<string, string | number | boolean | undefined>
    ) => void;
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
