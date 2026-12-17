import { useEffect, useState } from 'react';
import { Download, Monitor, Share, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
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
  const isMobile = isIOS || isAndroid;
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return { isIOS, isAndroid, isMobile, isStandalone };
}

export function InstallPrompt({
  externalOpenSignal,
  onStandaloneDetected,
}: InstallPromptProps) {
  const [{ isIOS, isAndroid, isMobile, isStandalone }] = useState(detectPlatform);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    onStandaloneDetected?.(isStandalone);
  }, [isStandalone, onStandaloneDetected]);

  useEffect(() => {
    if (isStandalone) return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      if (!localStorage.getItem(DISMISS_KEY)) {
        setShowBanner(true);
      }
    };

    const onInstalled = () => {
      setShowBanner(false);
      setShowGuide(false);
      setDeferredPrompt(null);
      localStorage.setItem(DISMISS_KEY, '1');
      onStandaloneDetected?.(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    // First-time visitor popup (iOS, PC, or Android browsers where beforeinstallprompt is delayed/unsupported)
    let timer: number | undefined;
    if (!localStorage.getItem(DISMISS_KEY)) {
      timer = window.setTimeout(() => {
        setShowBanner(true);
      }, 1800);
    }

    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [isStandalone, onStandaloneDetected]);

  // Triggered when user clicks the header "앱 설치" button
  useEffect(() => {
    if (externalOpenSignal === 0 || isStandalone) return;
    if (deferredPrompt) {
      handleInstallClick();
    } else {
      setShowBanner(false);
      setShowGuide(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalOpenSignal]);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      setInstalling(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setShowBanner(false);
          localStorage.setItem(DISMISS_KEY, '1');
        }
      } finally {
        setDeferredPrompt(null);
        setInstalling(false);
      }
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

  return (
    <>
      {/* First-visit Bottom Floating Popup Banner */}
      {showBanner && !showGuide && (
        <aside className="pwa-banner" role="dialog" aria-label="바로가기 추가 안내">
          <div className="pwa-banner-inner">
            <img
              src="/icons/icon-192.png"
              alt=""
              className="pwa-app-icon"
              width={36}
              height={36}
            />
            <div className="pwa-banner-text">
              <strong>
                {isMobile ? '홈 화면에 바로가기 추가' : '바탕화면에 앱으로 설치'}
              </strong>
              <span>새 개인정보 유출 소식을 앱처럼 한 번에 확인하세요</span>
            </div>
            <div className="pwa-banner-actions">
              <button
                type="button"
                className="pwa-install-btn"
                onClick={handleInstallClick}
                disabled={installing}
              >
                <Download size={13} />
                {installing
                  ? '설치 중...'
                  : deferredPrompt
                  ? '바로 설치'
                  : '추가 방법'}
              </button>
              <button
                type="button"
                className="pwa-close-btn"
                onClick={handleDismiss}
                aria-label="닫기"
                title="다시 보지 않기"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Platform-specific Manual Guide Modal (iOS / Android In-app / Desktop) */}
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
              <X size={18} />
            </button>

            <div className="pwa-modal-head">
              <img
                src="/icons/icon-192.png"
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
                    ? '안드로이드 홈 화면에 추가'
                    : 'PC 바탕화면·앱 바로가기 추가'}
                </h3>
                <p>별도 앱스토어 없이 바로 실행할 수 있습니다.</p>
              </div>
            </div>

            {isIOS ? (
              <ol className="pwa-steps">
                <li>
                  <span className="pwa-step-num">1</span>
                  <span>
                    Safari 하단 메뉴의{' '}
                    <strong>
                      공유 버튼 <Share size={13} style={{ verticalAlign: -2 }} />
                    </strong>
                    을 탭하세요.
                  </span>
                </li>
                <li>
                  <span className="pwa-step-num">2</span>
                  <span>
                    목록에서 <strong>“홈 화면에 추가”</strong>를 선택하세요.
                  </span>
                </li>
                <li>
                  <span className="pwa-step-num">3</span>
                  <span>
                    오른쪽 상단 <strong>“추가”</strong>를 누르면 홈 화면에 아이콘이 생성됩니다.
                  </span>
                </li>
              </ol>
            ) : isAndroid ? (
              <ol className="pwa-steps">
                <li>
                  <span className="pwa-step-num">1</span>
                  <span>
                    Chrome 우측 상단 <strong>메뉴(⋮)</strong>를 탭하세요.
                    <br />
                    <small>(카카오톡 등 인앱 브라우저라면 “다른 브라우저로 열기” 먼저 선택)</small>
                  </span>
                </li>
                <li>
                  <span className="pwa-step-num">2</span>
                  <span>
                    <strong>“홈 화면에 추가”</strong> 또는 <strong>“앱 설치”</strong>를 선택하세요.
                  </span>
                </li>
                <li>
                  <span className="pwa-step-num">3</span>
                  <span>
                    <strong>“설치”</strong>를 누르면 홈 화면에서 앱처럼 바로 열립니다.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="pwa-steps">
                <li>
                  <span className="pwa-step-num">1</span>
                  <span>
                    Chrome · Edge 주소창 오른쪽 끝의 <strong>설치 아이콘(⊕ / 모니터)</strong>을 클릭하세요.
                  </span>
                </li>
                <li>
                  <span className="pwa-step-num">2</span>
                  <span>
                    아이콘이 안 보이면 우측 상단 <strong>메뉴(⋮) → 전송, 저장 및 공유 → 바로가기 만들기(또는 앱으로 설치)</strong>를 선택하세요.
                  </span>
                </li>
                <li>
                  <span className="pwa-step-num">3</span>
                  <span>
                    바탕화면이나 작업표시줄에서 바로 실행할 수 있습니다.
                  </span>
                </li>
              </ol>
            )}

            <div className="pwa-modal-foot">
              <span className="pwa-device-tag">
                {isMobile ? <Smartphone size={12} /> : <Monitor size={12} />}
                {isIOS ? 'iOS Safari' : isAndroid ? 'Android Chrome' : 'Desktop Chrome · Edge'}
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
