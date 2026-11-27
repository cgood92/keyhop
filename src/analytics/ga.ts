type GaParamValue = string | number | boolean;
export type GaParams = Record<string, GaParamValue>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim() ?? '';

let initialized = false;

export function isAnalyticsEnabled(): boolean {
  return MEASUREMENT_ID.length > 0 && typeof window !== 'undefined';
}

function getDisplayMode(): 'pwa' | 'browser' {
  if (typeof window === 'undefined') return 'browser';
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isStandalone ? 'pwa' : 'browser';
}

export function initAnalytics(): void {
  if (initialized || !isAnalyticsEnabled()) return;
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(MEASUREMENT_ID)}`;
  document.head.appendChild(script);

  window.gtag('js', new Date());
  window.gtag('config', MEASUREMENT_ID, {
    send_page_view: false,
  });
  window.gtag('set', 'user_properties', {
    app_display_mode: getDisplayMode(),
  });

  window.addEventListener('appinstalled', () => {
    trackEvent('pwa_install');
  });
}

export function trackScreenView(screenName: string): void {
  if (!isAnalyticsEnabled() || !window.gtag) return;
  window.gtag('event', 'screen_view', {
    screen_name: screenName,
  });
}

export function trackEvent(eventName: string, params?: GaParams): void {
  if (!isAnalyticsEnabled() || !window.gtag) return;
  window.gtag('event', eventName, params ?? {});
}
