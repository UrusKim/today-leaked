import { useEffect, useState } from 'react';
import { Icon } from './Icon';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __pwaDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

interface InstallPromptProps {
  externalOpenSignal: number;
  onStandaloneDetected?: (isStandalone: boolean) => void;
}

const DISMISS_KEY = 'today-leaked:pwa-dismissed:v1';

function detectPlatform() {
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isAndroid = /Android/.test(ua);
  const isSamsung = /SamsungBrowser/i.test(ua);
  const isInApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|BAND/i.test(ua);
  const isMobile = isIOS || isAndroid;
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return { isIOS, isAndroid, isSamsung, isInApp, isMobile, isStandalone };
}

export function InstallPrompt({
  externalOpenSignal,
  onStandaloneDetected,
}: InstallPromptProps) {
  const [{ isIOS, isAndroid, isSamsung, isInApp, isMobile, isStandalone }] =
    useState(detectPlatform);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(
      () => window.__pwaDeferredPrompt ?? null
    );
  const [showBanner, setShowBanner] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  const chromeIntentUrl = `intent://${window.location.host}${window.location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;

  useEffect(() => {
    onStandaloneDetected?.(isStandalone);
  }, [isStandalone, onStandaloneDetected]);

  useEffect(() => {
    if (isStandalone) return;

    const syncPrompt = () => {
      if (window.__pwaDeferredPrompt) {
        setDeferredPrompt(window.__pwaDeferredPrompt);
        if (!localStorage.getItem(DISMISS_KEY)) {
          setShowBanner(true);
        }
      }
    };

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      window.__pwaDeferredPrompt = e as BeforeInstallPromptEvent;
      syncPrompt();
    };

    const onInstalled = () => {
      setShowBanner(false);
      setShowGuide(false);
      window.__pwaDeferredPrompt = null;
      setDeferredPrompt(null);
      localStorage.setItem(DISMISS_KEY, '1');
      onStandaloneDetected?.(true);
    };

    syncPrompt();
    window.addEventListener('pwa-prompt-ready', syncPrompt);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    let timer: number | undefined;
    if (!localStorage.getItem(DISMISS_KEY)) {
      timer = window.setTimeout(() => {
        setShowBanner(true);
      }, 1500);
    }

    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('pwa-prompt-ready', syncPrompt);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [isStandalone, onStandaloneDetected]);

  useEffect(() => {
    if (externalOpenSignal === 0 || isStandalone) return;
    if (deferredPrompt || window.__pwaDeferredPrompt) {
      handleInstallClick();
    } else {
      setShowBanner(false);
      setShowGuide(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalOpenSignal]);

  const handleInstallClick = async () => {
    const promptEvt = deferredPrompt ?? window.__pwaDeferredPrompt;
    if (promptEvt) {
      setInstalling(true);
      try {
        await promptEvt.prompt();
        const choice = await promptEvt.userChoice;
        if (choice.outcome === 'accepted') {
          setShowBanner(false);
          localStorage.setItem(DISMISS_KEY, '1');
        }
      } finally {
        window.__pwaDeferredPrompt = null;
        setDeferredPrompt(null);
        setInstalling(false);
      }
      return;
    }
    if (isAndroid && isInApp) {
      window.location.href = chromeIntentUrl;
      return;
    }
    setShowBanner(false);
    setShowGuide(true);
  };

  const handleDismiss = () => {
    setShowBanner(false);
    setShowGuide(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  if (isStandalone) return null;

  const canNativeInstall = Boolean(deferredPrompt || window.__pwaDeferredPrompt);

  return (
    <>
      {/* First-visit Bottom Floating Popup Banner */}
      {showBanner && !showGuide && (
        <aside className="pwa-banner" role="dialog" aria-label="바로가기 추가 안내">
          <div className="pwa-banner-inner">
            <img
              src="/icons/app-icon-192.png"
              alt=""
              className="pwa-app-icon"
              width={36}
              height={36}
            />
            <div className="pwa-banner-text">
              <strong>
                {isMobile ? '홈 화면에 바로가기 추가' : '바탕화면에 앱으로 설치'}
              </strong>
              <span>
                {isAndroid && isInApp
                  ? '인앱 브라우저에서는 Chrome으로 열어야 설치됩니다'
                  : '새 개인정보 유출 소식을 앱처럼 한 번에 확인하세요'}
              </span>
            </div>
            <div className="pwa-banner-actions">
              <button
                type="button"
                className="pwa-install-btn"
                onClick={handleInstallClick}
                disabled={installing}
              >
                {isAndroid && isInApp && !canNativeInstall ? (
                  <>
                    <Icon name="box-arrow-up-right" size={13} />
                    크롬으로 설치
                  </>
                ) : (
                  <>
                    <Icon name="download" size={13} />
                    {installing
                      ? '다운로드 중...'
                      : canNativeInstall
                      ? '다운로드'
                      : '다운로드'}
                  </>
                )}
              </button>
              <button
                type="button"
                className="pwa-close-btn"
                onClick={handleDismiss}
                aria-label="닫기"
                title="다시 보지 않기"
              >
                <Icon name="x-lg" size={16} />
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Platform-specific Manual Guide Modal */}
      {showGuide && (
        <div
          className="pwa-overlay"
          onClick={handleDismiss}
          role="dialog"
          aria-modal="true"
          aria-label="바로가기 추가 방법"
        >
          <div className="pwa-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="pwa-modal-close"
              onClick={handleDismiss}
              aria-label="닫기"
            >
              <Icon name="x-lg" size={18} />
            </button>

            <div className="pwa-modal-head">
              <img
                src="/icons/app-icon-192.png"
                alt=""
                className="pwa-modal-icon"
                width={42}
                height={42}
              />
              <div>
                <h3>
                  {isIOS
                    ? '아이폰 홈 화면에 추가'
                    : isAndroid
                    ? '갤럭시·안드로이드 홈 화면에 추가'
                    : 'PC 바탕화면·앱 바로가기 추가'}
                </h3>
                <p>별도 앱스토어 없이 바로 실행할 수 있습니다.</p>
              </div>
            </div>

            {isIOS ? (
              <ol className="pwa-steps">
                <li>
                  <Icon name="1-circle-fill" className="pwa-step-num" />
                  <span>
                    Safari 하단 메뉴의{' '}
                    <strong>
                      공유 버튼 <Icon name="box-arrow-up" size={13} style={{ verticalAlign: -2 }} />
                    </strong>
                    을 탭하세요.
                  </span>
                </li>
                <li>
                  <Icon name="2-circle-fill" className="pwa-step-num" />
                  <span>
                    목록에서 <strong>“홈 화면에 추가”</strong>를 선택하세요.
                  </span>
                </li>
                <li>
                  <Icon name="3-circle-fill" className="pwa-step-num" />
                  <span>
                    오른쪽 상단 <strong>“추가”</strong>를 누르면 홈 화면에 아이콘이 생성됩니다.
                  </span>
                </li>
              </ol>
            ) : isAndroid && isInApp ? (
              <>
                <ol className="pwa-steps">
                  <li>
                    <Icon name="1-circle-fill" className="pwa-step-num" />
                    <span>
                      카카오톡·네이버 등 <strong>인앱 브라우저</strong>에서는 홈 화면 바로가기 생성이 차단되어 있습니다.
                    </span>
                  </li>
                  <li>
                    <Icon name="2-circle-fill" className="pwa-step-num" />
                    <span>
                      아래 <strong>“Chrome으로 열기”</strong> 버튼을 누르면 크롬에서 바로 설치 팝업이 뜹니다.
                    </span>
                  </li>
                </ol>
                <a
                  href={chromeIntentUrl}
                  className="pwa-install-btn"
                  style={{ width: '100%', justifyContent: 'center', marginBottom: 14, padding: '10px 12px' }}
                >
                  <Icon name="box-arrow-up-right" size={14} />
                  Chrome으로 열어서 바로 설치하기
                </a>
              </>
            ) : isAndroid && isSamsung ? (
              <ol className="pwa-steps">
                <li>
                  <Icon name="1-circle-fill" className="pwa-step-num" />
                  <span>
                    하단 주소창 오른쪽의 <strong>다운로드(↓) 아이콘</strong>을 탭하면 앱이 설치됩니다.
                    <br />
                    <small>(이미 앱 아이콘이 보이면 앱스(앱 서랍)에 이미 설치된 상태입니다)</small>
                  </span>
                </li>
                <li>
                  <Icon name="2-circle-fill" className="pwa-step-num" />
                  <span>
                    아이콘이 안 보이면 우측 하단 <strong>메뉴(⋮) → 현재 페이지 추가 → 홈 화면</strong>을 선택하세요.
                  </span>
                </li>
              </ol>
            ) : isAndroid ? (
              <ol className="pwa-steps">
                <li>
                  <Icon name="1-circle-fill" className="pwa-step-num" />
                  <span>
                    Chrome 우측 상단 <strong>메뉴(⋮)</strong>를 탭하세요.
                  </span>
                </li>
                <li>
                  <Icon name="2-circle-fill" className="pwa-step-num" />
                  <span>
                    <strong>“홈 화면에 추가”</strong> 또는 <strong>“앱 설치”</strong>를 선택하세요.
                    <br />
                    <small>(이미 방금 새로고침 전이라면 1회 새로고침 후 “바로 설치”가 활성화됩니다)</small>
                  </span>
                </li>
                <li>
                  <Icon name="3-circle-fill" className="pwa-step-num" />
                  <span>
                    <strong>“설치”</strong>를 누르면 홈 화면에 아이콘이 생성됩니다.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="pwa-steps">
                <li>
                  <Icon name="1-circle-fill" className="pwa-step-num" />
                  <span>
                    Chrome · Edge 주소창 오른쪽 끝의 <strong>설치 아이콘(⊕ / 모니터)</strong>을 클릭하세요.
                  </span>
                </li>
                <li>
                  <Icon name="2-circle-fill" className="pwa-step-num" />
                  <span>
                    아이콘이 안 보이면 우측 상단 <strong>메뉴(⋮) → 전송, 저장 및 공유 → 바로가기 만들기(또는 앱으로 설치)</strong>를 선택하세요.
                  </span>
                </li>
              </ol>
            )}

            <div className="pwa-modal-foot">
              <span className="pwa-device-tag">
                {isMobile ? <Icon name="phone" size={12} /> : <Icon name="display" size={12} />}
                {isIOS
                  ? 'iOS Safari'
                  : isAndroid && isInApp
                  ? '안드로이드 인앱 브라우저'
                  : isAndroid && isSamsung
                  ? '삼성 인터넷'
                  : isAndroid
                  ? 'Android Chrome'
                  : 'Desktop Chrome · Edge'}
              </span>
              <button type="button" className="btn-dark" onClick={handleDismiss}>
                확인했습니다
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
