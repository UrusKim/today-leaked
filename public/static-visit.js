(function () {
  var RTDB_ROOT =
    'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked';
  var RTDB_VISITS = RTDB_ROOT + '/visits';
  var RTDB_EVENTS = RTDB_ROOT + '/events';
  var ENTRY_SOURCE_KEY = 'today-leaked:entry_source';

  function getKstDateString() {
    var now = new Date();
    var kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    return kst.toISOString().slice(0, 10);
  }

  function sanitizeSegment(raw, maxLen) {
    return String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/\./g, '_')
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, maxLen || 40);
  }

  function extractHost(urlStr) {
    if (!urlStr) return '';
    try {
      var h = new URL(urlStr).hostname.toLowerCase();
      if (h) return h;
    } catch (e) {}
    var m = String(urlStr).match(/^[a-z0-9+.-]+:\/\/([^/?#:]+)/i);
    return m ? m[1].toLowerCase() : '';
  }

  function isSelfHost(host) {
    var selfHost = (location.hostname || '').toLowerCase();
    return (
      !host ||
      host === selfHost ||
      host === 'today-leaked.web.app' ||
      host === 'today-leaked.firebaseapp.com' ||
      host === 'leakedtoday.com' ||
      host === 'www.leakedtoday.com'
    );
  }

  function getOrCreateVisitorId() {
    var key = 'today-leaked:visitorId';
    var id = '';
    try {
      id = localStorage.getItem(key) || '';
    } catch (e) {}
    if (!id || id.length < 8) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : 'v-' + Date.now() + '-' + Math.random().toString(36).slice(2, 12);
      try {
        localStorage.setItem(key, id);
      } catch (e) {}
    }
    return id;
  }

  function readAndConsumeRedirectAttr() {
    var attr = { r: '', from: '' };
    if (window.__tlAttr) {
      attr.r = window.__tlAttr.r || '';
      attr.from = window.__tlAttr.from || '';
      window.__tlAttr = null;
    }
    try {
      var params = new URLSearchParams(location.search);
      var modified = false;
      if (!attr.r && params.get('_r')) {
        attr.r = params.get('_r') || '';
        params.delete('_r');
        modified = true;
      } else if (params.has('_r')) {
        params.delete('_r');
        modified = true;
      }
      if (!attr.from && params.get('_from')) {
        attr.from = params.get('_from') || '';
        params.delete('_from');
        modified = true;
      } else if (params.has('_from')) {
        params.delete('_from');
        modified = true;
      }
      if (modified) {
        var nextQs = params.toString();
        history.replaceState(
          null,
          '',
          location.pathname + (nextQs ? '?' + nextQs : '') + location.hash
        );
      }
    } catch (e) {}
    return attr;
  }

  function getKstHourString() {
    var now = new Date();
    var kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    return kst.toISOString().slice(11, 13);
  }

  function detectPageGroup() {
    var p = (location.pathname || '/').toLowerCase();
    if (p === '/' || p === '/index.html') return 'home';
    if (p.indexOf('/breach/') === 0) return 'breach';
    if (p.indexOf('/story') === 0) return 'story';
    if (p.indexOf('/monthly/') === 0 || p.indexOf('/category/') === 0 || p.indexOf('/check') === 0) return 'hub';
    return 'other';
  }

  function detectBotKey() {
    try {
      var ua = (navigator && navigator.userAgent) || '';
      if (/Mediapartners-Google/i.test(ua)) return 'bot:adsense';
      if (/AdsBot-Google/i.test(ua)) return 'bot:adsbot';
      if (/Google-InspectionTool|GoogleOther|Storebot-Google|Google-Extended|Google-Read-Aloud/i.test(ua)) {
        return 'bot:google_other';
      }
      if (/Googlebot/i.test(ua)) return 'bot:googlebot';
      if (/Yeti/i.test(ua)) return 'bot:naver_yeti';
      if (/Daumoa|Daum\/\d/i.test(ua)) return 'bot:daum';
      if (/bingbot|bingpreview|msnbot|adidxbot/i.test(ua)) return 'bot:bingbot';
      if (/Applebot/i.test(ua)) return 'bot:applebot';
      if (/GPTBot|OAI-SearchBot|ChatGPT-User/i.test(ua)) return 'bot:openai';
      if (/ClaudeBot|Claude-Web|anthropic-ai/i.test(ua)) return 'bot:anthropic';
      if (/PerplexityBot|Perplexity-User/i.test(ua)) return 'bot:perplexity';
      if (/Bytespider/i.test(ua)) return 'bot:bytespider';
      if (/YandexBot|Yandex/i.test(ua)) return 'bot:yandex';
      if (/DuckDuckBot|Baiduspider|Sogou|SeznamBot|Qwantify/i.test(ua)) return 'bot:search_other';
      if (/facebookexternalhit|Facebot|kakaotalk-scrap|Twitterbot|Slackbot|Discordbot|LinkedInBot|TelegramBot|WhatsApp\//i.test(ua)) {
        return 'bot:social_preview';
      }
      if (/AhrefsBot|SemrushBot|MJ12bot|DotBot|PetalBot|DataForSeoBot|BLEXBot|Screaming Frog/i.test(ua)) {
        return 'bot:seo_crawler';
      }
      if (/Chrome-Lighthouse|Lighthouse|PageSpeed|GTmetrix|Pingdom|UptimeRobot/i.test(ua)) {
        return 'bot:monitor';
      }
      if (/HeadlessChrome|PhantomJS|Playwright|Puppeteer/i.test(ua) || (navigator && navigator.webdriver === true)) {
        return 'bot:headless';
      }
      if (/\b(bot|crawler|spider|slurp|scraper|archiver)\b/i.test(ua)) return 'bot:other';
      return null;
    } catch (e) {
      return null;
    }
  }

  function detectSourceKey() {
    try {
      var botKey = detectBotKey();
      if (botKey) return botKey;

      var redir = readAndConsumeRedirectAttr();
      var redirectedRef = sanitizeSegment(redir.r, 56);
      if (redirectedRef) return 'ref:' + redirectedRef;

      var params = new URLSearchParams(location.search);
      var utmSource = sanitizeSegment(params.get('utm_source'), 28);
      if (utmSource) {
        if (utmSource === 'pwa') return 'app:pwa';
        var utmMedium = sanitizeSegment(params.get('utm_medium'), 24);
        return utmMedium ? 'utm:' + utmSource + ':' + utmMedium : 'utm:' + utmSource;
      }

      if (params.has('fbclid')) return 'ref:facebook_com';
      if (
        params.has('gclid') ||
        params.has('gbraid') ||
        params.has('wbraid') ||
        params.has('srsltid')
      ) {
        return 'ref:www_google_com';
      }
      if (params.has('igshid')) return 'app:instagram';
      if (params.has('twclid')) return 'ref:t_co';
      if (
        params.has('NaPm') ||
        params.has('n_media') ||
        params.has('n_query') ||
        params.has('n_rank')
      ) {
        return 'ref:search_naver_com';
      }
      if (params.has('ttclid')) return 'app:tiktok';
      if (params.has('li_fat_id')) return 'ref:www_linkedin_com';
      if (params.has('kakaocid')) return 'app:kakaotalk';

      var refParam = params.get('ref');
      if (refParam) {
        var refParamHost = extractHost(refParam) || refParam;
        if (!isSelfHost(refParamHost.toLowerCase())) {
          var cleanRefParam = sanitizeSegment(refParamHost, 56);
          if (cleanRefParam) return 'ref:' + cleanRefParam;
        }
      }

      var refHost = extractHost(document.referrer);
      if (refHost && !isSelfHost(refHost)) {
        var cleanHost = sanitizeSegment(refHost, 56);
        if (cleanHost) return 'ref:' + cleanHost;
      }

      try {
        var saved = sessionStorage.getItem(ENTRY_SOURCE_KEY);
        if (saved && /^[a-z0-9:_-]{1,64}$/.test(saved)) return saved;
      } catch (e) {}

      var ua = navigator.userAgent || '';
      if (/KAKAOTALK/i.test(ua)) return 'app:kakaotalk';
      if (/KAKAOWORK/i.test(ua)) return 'app:kakaowork';
      if (/KakaoStory/i.test(ua)) return 'app:kakaostory';
      if (/NAVER\(|NAVER\/|NaverMatzip/i.test(ua)) return 'app:naver';
      if (/DaumApps|DaumDevice/i.test(ua)) return 'app:daum';
      if (/Worksmobile|NAVERWORKS|LineWorks/i.test(ua)) return 'app:worksmobile';
      if (/Instagram/i.test(ua)) return 'app:instagram';
      if (/Barcelona|Threads/i.test(ua)) return 'app:threads';
      if (/FBAN|FBAV|FB_IAB|Messenger/i.test(ua)) return 'app:facebook';
      if (/Line\//i.test(ua)) return 'app:line';
      if (/Slack/i.test(ua)) return 'app:slack';
      if (/Discord/i.test(ua)) return 'app:discord';
      if (/Teams\/|MSTeams/i.test(ua)) return 'app:teams';
      if (/JANDI/i.test(ua)) return 'app:jandi';
      if (/Dooray/i.test(ua)) return 'app:dooray';
      if (/Telegram|TDesktop/i.test(ua)) return 'app:telegram';
      if (/everytimeApp/i.test(ua)) return 'app:everytime';
      if (/Blind/i.test(ua)) return 'app:blind';
      if (/BAND\/|\bBAND\b/i.test(ua)) return 'app:band';
      if (/Karrot|Daangn/i.test(ua)) return 'app:karrot';
      if (/Twitter|X-Client/i.test(ua)) return 'app:twitter';
      if (/WhatsApp/i.test(ua)) return 'app:whatsapp';
      if (/MicroMessenger/i.test(ua)) return 'app:wechat';
      if (/NateOn|NATEBrowser/i.test(ua)) return 'app:nateon';
      if (/DCInside/i.test(ua)) return 'app:dcinside';
      if (/fmkorea/i.test(ua)) return 'app:fmkorea';
      if (/clien/i.test(ua)) return 'app:clien';
      if (/ruliweb/i.test(ua)) return 'app:ruliweb';
      if (/TossApp/i.test(ua)) return 'app:toss';
      if (/BytedanceWebview|musical_ly|TikTok/i.test(ua)) return 'app:tiktok';
      if (/LinkedInApp/i.test(ua)) return 'app:linkedin';

      var isStandalone =
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        navigator.standalone === true;
      if (isStandalone) return 'app:pwa';

      if (/;\s*wv\)|Version\/4\.0\s+Chrome\//i.test(ua)) return 'app:webview_android';
      if (
        /iPhone|iPad|iPod/i.test(ua) &&
        /AppleWebKit/i.test(ua) &&
        /Mobile\//i.test(ua) &&
        !/Safari\//i.test(ua) &&
        !/CriOS|FxiOS|EdgiOS|OPiOS|Whale|SamsungBrowser|DuckDuckGo/i.test(ua)
      ) {
        return 'app:webview_ios';
      }

      if (redir.from === 'webapp') return 'direct:legacy';

      if (/Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua)) {
        return 'direct:mobile';
      }
      return 'direct:desktop';
    } catch (e) {
      return 'direct:desktop';
    }
  }

  function trackEvents(keys) {
    try {
      var payload = {};
      var count = 0;
      for (var i = 0; i < keys.length; i++) {
        var k = String(keys[i] || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9:_-]/g, '')
          .slice(0, 64);
        if (k) {
          payload[k] = { '.sv': { increment: 1 } };
          count++;
        }
      }
      if (!count) return;
      fetch(RTDB_EVENTS + '/' + getKstDateString() + '.json', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(function () {});
    } catch (e) {}
  }

  // 0. Non-blocking bot/crawler telemetry (keeps visitor count intact, fires immediately with keepalive)
  var kstHour = getKstHourString();
  var pageGroup = detectPageGroup();
  var detectedBotKey = detectBotKey();
  if (detectedBotKey) {
    trackEvents([detectedBotKey, 'bot:total', 'bot_hr:' + kstHour, 'bot_pg:' + pageGroup]);
  }

  // 1. Capture entry source into sessionStorage so navigating to "/" never loses referrer
  var sourceKey = detectSourceKey();
  try {
    if (!sessionStorage.getItem(ENTRY_SOURCE_KEY)) {
      sessionStorage.setItem(ENTRY_SOURCE_KEY, sourceKey);
    }
  } catch (e) {}

  // 2. Count unique daily visit directly in RTDB (same keys as SPA visitCounter.ts)
  try {
    var todayStr = getKstDateString();
    var visitedMarkKey = 'today-leaked:visited:' + todayStr;
    if (!localStorage.getItem(visitedMarkKey)) {
      var visitorId = getOrCreateVisitorId();
      fetch(RTDB_VISITS + '/days/' + todayStr + '/' + encodeURIComponent(visitorId) + '.json', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: 'true',
        keepalive: true,
      })
        .then(function (putRes) {
          if (putRes && putRes.ok) {
            var srcPayload = {};
            srcPayload[sourceKey] = { '.sv': { increment: 1 } };
            trackEvents(['hr:' + kstHour, 'pg:' + pageGroup]);
            return Promise.all([
              fetch(RTDB_VISITS + '/totals.json', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ count: { '.sv': { increment: 1 } } }),
                keepalive: true,
              }),
              fetch(RTDB_VISITS + '/sources/' + todayStr + '.json', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(srcPayload),
                keepalive: true,
              }),
            ]);
          }
        })
        .then(function () {
          try {
            localStorage.setItem(visitedMarkKey, '1');
          } catch (e) {}
        })
        .catch(function () {});
    }
  } catch (e) {}

  // 2b. Track dedicated page views for /story/ (unique daily readers + total views)
  try {
    var normPath = (location.pathname || '/').replace(/\/+$/, '') || '/';
    if (normPath === '/story') {
      var storyToday = getKstDateString();
      var storySeenKey = 'today-leaked:story_seen:' + storyToday;
      var storyEvs = ['story:view'];
      var isFirstStoryToday = false;
      try {
        if (!localStorage.getItem(storySeenKey)) {
          storyEvs.push('story:unique');
          localStorage.setItem(storySeenKey, '1');
          isFirstStoryToday = true;
        }
      } catch (e) {
        storyEvs.push('story:unique');
        isFirstStoryToday = true;
      }
      trackEvents(storyEvs);
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'story_view', { is_unique_today: isFirstStoryToday });
      }
    }
  } catch (e) {}

  // 3. Wire copy-share button and outbound click tracking on static breach pages
  document.addEventListener('DOMContentLoaded', function () {
    var copyBtn = document.getElementById('copy-share-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var shareUrl =
          copyBtn.getAttribute('data-share-url') ||
          location.origin + location.pathname + '?utm_source=share&utm_medium=copy';
        trackEvents(['share:copy', 'share:copy_breach']);
        if (typeof window.gtag === 'function') {
          window.gtag('event', 'share_click', { method: 'copy_breach', placement: 'breach_page' });
        }
        var done = function () {
          var prev = copyBtn.textContent;
          copyBtn.textContent = '링크 복사됨 ✓';
          setTimeout(function () {
            copyBtn.textContent = prev;
          }, 2000);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(done).catch(function () {});
        }
      });
    }

    var trackedLinks = document.querySelectorAll('[data-track-ev]');
    for (var i = 0; i < trackedLinks.length; i++) {
      (function (el) {
        el.addEventListener('click', function () {
          var raw = el.getAttribute('data-track-ev') || '';
          var parts = raw.split(',').filter(Boolean);
          if (parts.length) trackEvents(parts);
        });
      })(trackedLinks[i]);
    }

    var themeBtn = document.getElementById('theme-toggle-btn');
    if (themeBtn) {
      var syncLabel = function () {
        var isLight = document.documentElement.getAttribute('data-theme') === 'light';
        themeBtn.textContent = isLight ? '🌙 다크' : '☀️ 라이트';
        themeBtn.setAttribute('aria-label', isLight ? '다크 모드로 전환' : '라이트 모드로 전환');
      };
      syncLabel();
      themeBtn.addEventListener('click', function () {
        var isLight = document.documentElement.getAttribute('data-theme') === 'light';
        var next = isLight ? 'dark' : 'light';
        if (next === 'light') {
          document.documentElement.setAttribute('data-theme', 'light');
        } else {
          document.documentElement.removeAttribute('data-theme');
        }
        try {
          localStorage.setItem('today-leaked:theme', next);
        } catch (e) {}
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', next === 'light' ? '#e8ecef' : '#131822');
        syncLabel();
      });
    }
  });
})();
