const crypto = require('node:crypto');
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');

let _db = null;
function getDb() {
  if (!_db) {
    const { initializeApp, getApps } = require('firebase-admin/app');
    const { getFirestore } = require('firebase-admin/firestore');
    if (!getApps().length) {
      initializeApp();
    }
    _db = getFirestore();
  }
  return _db;
}

const discordWebhook = defineSecret('TODAY_LEAKED_DISCORD_WEBHOOK');
const t3WebhookUrl = defineSecret('TODAY_LEAKED_T3_WEBHOOK_URL');
const t3WebhookSecret = defineSecret('TODAY_LEAKED_T3_WEBHOOK_SECRET');
const RTDB_BOARD_BASE =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked/board/posts';
const RTDB_BOARD_IMAGES_BASE =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked/board/images';
const META_COLLECTION = 'today_leaked_board_meta';
const ADMIN_AUTH_HASH = 'cd39f16ec9c1741cd5746cda153528eea2bbebca4023dc69fd0331cc1241c97b';
const SITE_URL = 'https://leakedtoday.com';
const ADMIN_URL = 'https://leakedtoday.com/boadmin';
const ALLOWED_ORIGINS = [
  'https://today-leaked.web.app',
  'https://today-leaked.firebaseapp.com',
  'https://leakedtoday.com',
  'https://www.leakedtoday.com',
];

const notifiedKeys = new Map();
const MAX_AGE_MS = 3 * 60 * 1000;

function clip(text, maxLen = 380) {
  const s = String(text || '').trim();
  if (!s) return '(내용 없음)';
  return s.length > maxLen ? `${s.slice(0, maxLen)}…` : s;
}

function safeStr(val, maxLen = 64) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeInt(val, min = 0, max = 3_600_000) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function isValidId(val) {
  return typeof val === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(val);
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function markNotified(key) {
  const now = Date.now();
  for (const [k, ts] of notifiedKeys.entries()) {
    if (now - ts > MAX_AGE_MS) notifiedKeys.delete(k);
  }
  if (notifiedKeys.has(key)) return false;
  notifiedKeys.set(key, now);
  return true;
}

function extractClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return String(req.ip || req.socket?.remoteAddress || '').trim();
}

function makeSaltedIpTag(ip, secretKey) {
  if (!ip) return '';
  const key = String(secretKey || 'today-leaked-ip-salt-v1');
  return crypto.createHmac('sha256', key).update(ip, 'utf8').digest('hex').slice(0, 8);
}

function parseUserAgent(uaRaw) {
  const ua = String(uaRaw || '').trim();
  if (!ua) {
    return { device: '알 수 없음', isBotUa: true };
  }

  const botMatch = ua.match(
    /(HeadlessChrome|Playwright|Puppeteer|Selenium|PhantomJS|curl\/|wget\/|python-requests|aiohttp|httpx|Scrapy|axios|node-fetch|Go-http-client|WindowsPowerShell|GPTBot|ClaudeBot|ChatGPT-User|Anthropic|OpenAI|PerplexityBot|Googlebot|Bingbot)/i
  );
  if (botMatch) {
    return { device: `자동화·CLI (${botMatch[1].replace(/\/$/, '')})`, isBotUa: true };
  }

  let os = '기타 OS';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = '브라우저';
  if (/KAKAOTALK/i.test(ua)) browser = '카카오톡 인앱';
  else if (/NAVER\(|NAVER\//i.test(ua)) browser = '네이버 인앱';
  else if (/Instagram/i.test(ua)) browser = '인스타 인앱';
  else if (/Barcelona|Threads/i.test(ua)) browser = '스레드 인앱';
  else if (/FBAN|FBAV|FB_IAB/i.test(ua)) browser = '페이스북 인앱';
  else if (/SamsungBrowser/i.test(ua)) browser = '삼성브라우저';
  else if (/Whale\//i.test(ua)) browser = '웨일';
  else if (/Edg\//i.test(ua) || /EdgiOS|EdgA/i.test(ua)) browser = 'Edge';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  return { device: `${os} · ${browser}`, isBotUa: false };
}

const KR_REGION_MAP = {
  Seoul: '서울',
  'Gyeonggi-do': '경기',
  Incheon: '인천',
  'Gangwon-do': '강원',
  Busan: '부산',
  Daegu: '대구',
  Daejeon: '대전',
  Gwangju: '광주',
  Ulsan: '울산',
  Sejong: '세종',
  'Chungcheongbuk-do': '충북',
  'Chungcheongnam-do': '충남',
  'Jeollabuk-do': '전북',
  'Jeonbuk-do': '전북',
  'Jeollanam-do': '전남',
  'Gyeongsangbuk-do': '경북',
  'Gyeongsangnam-do': '경남',
  'Jeju-do': '제주',
};

function normalizeIspName(rawIsp) {
  const s = String(rawIsp || '').trim();
  if (!s) return '';
  if (/Korea Telecom|\bKT\b/i.test(s)) return 'KT';
  if (/SK Broadband/i.test(s)) return 'SK브로드밴드';
  if (/SK[- ]?TELECOM/i.test(s)) return 'SKT';
  if (/LG HelloVision/i.test(s)) return 'LG 헬로비전';
  if (/LGTELECOM|LG U\+/i.test(s)) return 'LG U+';
  if (/LG DACOM|LG Powercomm|Boranet/i.test(s)) return 'LG U+ 유선';
  if (/NHNCLOUD/i.test(s)) return 'NHN Cloud';
  if (/PacketHub/i.test(s)) return 'VPN (PacketHub)';
  return s.slice(0, 26);
}

async function lookupCoarseNetwork(ip) {
  if (!ip || ip === '127.0.0.1' || ip === '::1') {
    return { country: '', region: '', isp: '', networkType: 'unknown' };
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 2400);
  try {
    const res = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode,regionName,isp,mobile,proxy,hosting`,
      { signal: ac.signal }
    );
    if (!res.ok) return { country: '', region: '', isp: '', networkType: 'unknown' };
    const data = await res.json();
    if (!data || data.status !== 'success') {
      return { country: '', region: '', isp: '', networkType: 'unknown' };
    }
    const country = safeStr(data.countryCode, 4).toUpperCase();
    const regionRaw = safeStr(data.regionName, 32);
    const region = KR_REGION_MAP[regionRaw] || regionRaw;
    const isp = normalizeIspName(data.isp);
    let networkType = 'isp';
    if (data.proxy === true) networkType = 'vpn';
    else if (data.hosting === true) networkType = 'hosting';
    else if (data.mobile === true) networkType = 'mobile';
    return { country, region, isp, networkType };
  } catch {
    return { country: '', region: '', isp: '', networkType: 'unknown' };
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeClientSignals(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const visitorTag = safeStr(raw.visitorTag, 16).replace(/[^a-f0-9]/gi, '').toLowerCase();
  const source = safeStr(raw.source, 64).replace(/[^a-z0-9:_-]/gi, '').toLowerCase();
  return {
    visitorTag,
    source,
    visitDays: safeInt(raw.visitDays, 1, 9999),
    dwellMs: safeInt(raw.dwellMs, 0, 3_600_000),
    keyCount: safeInt(raw.keyCount, 0, 9999),
    pasteCount: safeInt(raw.pasteCount, 0, 999),
    webdriver: Boolean(raw.webdriver),
    honeypot: Boolean(raw.honeypot),
    tz: safeStr(raw.tz, 48),
    lang: safeStr(raw.lang, 24),
  };
}

function classifyVerdict({ isBotUa, networkType, signals }) {
  if (signals?.honeypot) {
    return { verdict: 'bot', verdictReason: '허니팟 필드 자동입력 감지' };
  }
  if (signals?.webdriver || isBotUa) {
    return { verdict: 'bot', verdictReason: '자동화 브라우저/CLI 감지' };
  }
  const hasTelemetry = Boolean(signals);
  const dwellSec = hasTelemetry ? Math.round(signals.dwellMs / 1000) : null;
  const zeroInteraction =
    hasTelemetry && signals.dwellMs < 900 && signals.keyCount === 0 && signals.pasteCount === 0;

  if (networkType === 'hosting' && zeroInteraction) {
    return { verdict: 'bot', verdictReason: '클라우드 대역 · 입력 흔적 없음' };
  }
  if (networkType === 'hosting') {
    return { verdict: 'suspect', verdictReason: '클라우드/호스팅 대역 (사내 VDI·VPN 또는 봇)' };
  }
  if (zeroInteraction) {
    return { verdict: 'suspect', verdictReason: '초단시간 제출 (키 입력·복붙 미감지)' };
  }
  if (networkType === 'vpn') {
    return { verdict: 'human_vpn', verdictReason: 'VPN/프록시 경유 · 정상 브라우저' };
  }
  if (hasTelemetry && signals.pasteCount > 0 && signals.keyCount <= 12) {
    return {
      verdict: 'human',
      verdictReason: `일반 통신사 · 정상 브라우저 (복붙 제보, ${dwellSec}초)`,
    };
  }
  return { verdict: 'human', verdictReason: '일반 통신사 · 정상 브라우저' };
}

async function recordEnrichedMeta({ req, docId, type, postId, replyId, createdAt, rawSignals }) {
  try {
    const ip = extractClientIp(req);
    const uaInfo = parseUserAgent(req.headers['user-agent']);
    const net = await lookupCoarseNetwork(ip);
    const signals = sanitizeClientSignals(rawSignals);
    const ipTag = makeSaltedIpTag(ip, t3WebhookSecret.value());
    const effectiveNetType = uaInfo.isBotUa ? 'bot' : net.networkType;
    const { verdict, verdictReason } = classifyVerdict({
      isBotUa: uaInfo.isBotUa,
      networkType: effectiveNetType,
      signals,
    });

    const meta = {
      docId,
      type,
      postId,
      ...(replyId ? { replyId } : {}),
      createdAt,
      verdict,
      verdictReason,
      device: uaInfo.device,
      country: net.country,
      region: net.region,
      isp: net.isp,
      networkType: effectiveNetType,
      ipTag,
      visitorTag: signals?.visitorTag || '',
      source: signals?.source || '',
      visitDays: signals?.visitDays || 0,
      dwellSec: signals ? Math.round(signals.dwellMs / 1000) : null,
      keyCount: signals ? signals.keyCount : null,
      pasteCount: signals ? signals.pasteCount : null,
      webdriver: Boolean(signals?.webdriver),
      honeypot: Boolean(signals?.honeypot),
      recordedAt: Date.now(),
    };

    const ref = getDb().collection(META_COLLECTION).doc(docId);
    const snap = await ref.get();
    if (!snap.exists) {
      await ref.set(meta);
    }
    return meta;
  } catch (err) {
    console.error('recordEnrichedMeta failed:', err);
    return null;
  }
}

function formatDiscordSignalLine(meta) {
  if (!meta) return '';
  const verdictEmoji =
    meta.verdict === 'human'
      ? '✅ 사람'
      : meta.verdict === 'human_vpn'
        ? '🛡️ 사람(VPN)'
        : meta.verdict === 'suspect'
          ? '⚠️ 확인필요'
          : '🤖 AI·봇 의심';
  const parts = [verdictEmoji, meta.device];
  if (meta.isp) {
    const netLoc = [meta.country, meta.region].filter(Boolean).join(' ');
    parts.push(netLoc ? `${meta.isp} (${netLoc})` : meta.isp);
  }
  if (meta.source) parts.push(`유입: ${meta.source}`);
  if (meta.visitorTag) parts.push(`#${meta.visitorTag}`);
  return parts.filter(Boolean).join(' · ');
}

async function fetchBoardImageAttachments(imageIds) {
  if (!Array.isArray(imageIds) || imageIds.length === 0) return [];
  const validIds = imageIds.filter(isValidId).slice(0, 3);
  const results = await Promise.all(
    validIds.map(async (id, idx) => {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 4000);
      try {
        const res = await fetch(`${RTDB_BOARD_IMAGES_BASE}/${encodeURIComponent(id)}.json`, {
          signal: ac.signal,
        });
        if (!res.ok) return null;
        const data = await res.json();
        const rawUrl = typeof data?.dataUrl === 'string' ? data.dataUrl : '';
        const match = rawUrl.match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=\s]+)$/);
        if (!match) return null;
        const mime = match[1];
        const ext = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp';
        const buffer = Buffer.from(match[2], 'base64');
        if (!buffer.length || buffer.length > 512 * 1024) return null;
        return {
          filename: `capture-${idx + 1}.${ext}`,
          mime,
          buffer,
        };
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    })
  );
  return results.filter(Boolean);
}

async function postDiscordEmbed(webhookUrl, embed, attachments = []) {
  const url = String(webhookUrl || '').trim();
  if (!url) return;

  const basePayload = {
    username: '오늘도 털렸어? 알림',
    allowed_mentions: { parse: [] },
    embeds: [embed],
  };

  if (Array.isArray(attachments) && attachments.length > 0) {
    try {
      const embedWithImg = {
        ...embed,
        image: { url: `attachment://${attachments[0].filename}` },
      };
      const form = new FormData();
      form.append(
        'payload_json',
        JSON.stringify({
          ...basePayload,
          embeds: [embedWithImg],
        })
      );
      attachments.forEach((att, idx) => {
        form.append(`files[${idx}]`, new Blob([att.buffer], { type: att.mime }), att.filename);
      });
      const res = await fetch(url, { method: 'POST', body: form });
      if (res.ok) return;
      const errBody = await res.text().catch(() => '');
      console.error(`Discord multipart HTTP ${res.status}: ${errBody.slice(0, 200)}`);
    } catch (mpErr) {
      console.error('Discord multipart send failed, falling back to text embed:', mpErr);
    }
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(basePayload),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Discord webhook HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
}

const REPORT_TRIGGER_RE =
  /(https?:\/\/[^\s]+|유출|해킹|랜섬웨어|침해|개인정보|털렸|누락|추가해|반영해|제보|사과문|공지|신용정보)/i;

function looksLikeBreachReport(text, parentText = '') {
  const combined = `${String(text || '')}\n${String(parentText || '')}`.trim();
  if (combined.length < 4) return false;
  return REPORT_TRIGGER_RE.test(combined);
}

async function postT3ReportWebhook(url, secret, payload) {
  const target = String(url || '').trim();
  const key = String(secret || '').trim();
  if (!target || !key) return;
  const rawBody = JSON.stringify(payload);
  const sig = crypto.createHmac('sha256', key).update(rawBody, 'utf8').digest('hex');
  const res = await fetch(target, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'x-t3-signature': `sha256=${sig}`,
    },
    body: rawBody,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`T3 webhook HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
}

exports.todayLeakedNotify = onRequest(
  {
    region: 'asia-northeast3',
    cors: ALLOWED_ORIGINS,
    maxInstances: 5,
    secrets: [discordWebhook, t3WebhookUrl, t3WebhookSecret],
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ ok: false, error: 'method_not_allowed' });
      return;
    }

    const { type, postId, replyId, signals, auth } = req.body || {};

    // Admin-only metadata lookup for /boadmin (no raw IP stored or returned)
    if (type === 'admin_meta') {
      if (!timingSafeHexEqual(String(auth || ''), ADMIN_AUTH_HASH)) {
        res.status(403).json({ ok: false, error: 'forbidden' });
        return;
      }
      try {
        const snap = await getDb()
          .collection(META_COLLECTION)
          .orderBy('createdAt', 'desc')
          .limit(300)
          .get();
        const items = {};
        snap.forEach((doc) => {
          items[doc.id] = doc.data();
        });
        res.status(200).json({ ok: true, items });
      } catch (err) {
        console.error('admin_meta read failed:', err);
        res.status(500).json({ ok: false, error: 'meta_read_failed' });
      }
      return;
    }

    if (!isValidId(postId) || (type !== 'post' && type !== 'reply')) {
      res.status(400).json({ ok: false, error: 'invalid_payload' });
      return;
    }
    if (type === 'reply' && !isValidId(replyId)) {
      res.status(400).json({ ok: false, error: 'invalid_reply_id' });
      return;
    }

    const dedupeKey = type === 'reply' ? `reply:${postId}:${replyId}` : `post:${postId}`;
    if (!markNotified(dedupeKey)) {
      res.status(200).json({ ok: true, skipped: 'duplicate' });
      return;
    }

    try {
      const postRes = await fetch(`${RTDB_BOARD_BASE}/${encodeURIComponent(postId)}.json`);
      if (!postRes.ok) {
        res.status(404).json({ ok: false, error: 'post_not_found' });
        return;
      }
      const post = await postRes.json();
      if (!post || typeof post !== 'object') {
        res.status(404).json({ ok: false, error: 'post_not_found' });
        return;
      }

      const now = Date.now();
      if (type === 'post') {
        const createdAt = typeof post.createdAt === 'number' ? post.createdAt : 0;
        if (!createdAt || Math.abs(now - createdAt) > MAX_AGE_MS) {
          res.status(200).json({ ok: true, skipped: 'stale' });
          return;
        }
        const meta = await recordEnrichedMeta({
          req,
          docId: postId,
          type: 'post',
          postId,
          createdAt,
          rawSignals: signals,
        });
        const signalLine = formatDiscordSignalLine(meta);
        const category = post.category === 'feedback' ? 'feedback' : 'breach';
        const isFeedback = category === 'feedback';
        const imageIds = Array.isArray(post.imageIds)
          ? post.imageIds.filter(isValidId).slice(0, 3)
          : [];
        const attachments = await fetchBoardImageAttachments(imageIds);
        const rawText = String(post.text || '').trim();
        const discordText = rawText
          ? clip(rawText, 950)
          : imageIds.length > 0
            ? `(캡쳐 이미지 ${imageIds.length}장 첨부)`
            : '(내용 없음)';
        const fields = [
          { name: '작성자', value: clip(post.nickname || '익명', 30), inline: true },
          { name: '관리', value: `[어드민 바로가기](${ADMIN_URL})`, inline: true },
          ...(imageIds.length > 0
            ? [{ name: '첨부 캡쳐', value: `${imageIds.length}장`, inline: true }]
            : []),
          { name: isFeedback ? '오류·제안 내용' : '제보 내용', value: discordText },
        ];
        if (signalLine) {
          fields.push({ name: '작성자 신호', value: signalLine });
        }
        await postDiscordEmbed(
          discordWebhook.value(),
          {
            title: isFeedback
              ? '🛠️ 새 오류·기능 제안이 등록되었습니다'
              : '🚨 새 유출 제보가 등록되었습니다',
            url: SITE_URL,
            color: isFeedback ? 0x6366f1 : 0xef4444,
            fields,
            timestamp: new Date(createdAt).toISOString(),
          },
          attachments
        );
        if (
          !isFeedback &&
          post.nickname !== '오늘도 털렸어 운영팀' &&
          (looksLikeBreachReport(post.text) || imageIds.length > 0)
        ) {
          try {
            await postT3ReportWebhook(t3WebhookUrl.value(), t3WebhookSecret.value(), {
              dedupeKey,
              coalesceKey: 'today-leaked-report',
              type: 'post',
              postId,
              nickname: clip(post.nickname || '익명', 30),
              text: clip(post.text, 1800),
              imageCount: imageIds.length,
              imageIds,
              createdAt,
            });
          } catch (whErr) {
            console.error('T3 webhook dispatch failed (post):', whErr);
          }
        }
        res.status(200).json({ ok: true });
        return;
      }

      const reply = post.replies && typeof post.replies === 'object' ? post.replies[replyId] : null;
      if (!reply || typeof reply !== 'object') {
        res.status(404).json({ ok: false, error: 'reply_not_found' });
        return;
      }
      const createdAt = typeof reply.createdAt === 'number' ? reply.createdAt : 0;
      if (!createdAt || Math.abs(now - createdAt) > MAX_AGE_MS) {
        res.status(200).json({ ok: true, skipped: 'stale' });
        return;
      }

      const meta = await recordEnrichedMeta({
        req,
        docId: `${postId}__${replyId}`,
        type: 'reply',
        postId,
        replyId,
        createdAt,
        rawSignals: signals,
      });
      const signalLine = formatDiscordSignalLine(meta);
      const parentCategory = post.category === 'feedback' ? 'feedback' : 'breach';
      const isParentFeedback = parentCategory === 'feedback';
      const parentSummary = `**${clip(post.nickname || '익명', 24)}**: ${clip(post.text, 120)}`;
      const fields = [
        { name: '댓글 작성자', value: clip(reply.nickname || '익명', 30), inline: true },
        { name: '관리', value: `[어드민 바로가기](${ADMIN_URL})`, inline: true },
        { name: '댓글 내용', value: clip(reply.text, 300) },
        { name: isParentFeedback ? '원글 오류·제안' : '원글 제보', value: parentSummary },
      ];
      if (signalLine) {
        fields.push({ name: '작성자 신호', value: signalLine });
      }
      await postDiscordEmbed(discordWebhook.value(), {
        title: isParentFeedback
          ? '💬 오류·기능 제안에 새 댓글이 달렸습니다'
          : '💬 유출 제보에 새 댓글이 달렸습니다',
        url: SITE_URL,
        color: isParentFeedback ? 0x6366f1 : 0x3b82f6,
        fields,
        timestamp: new Date(createdAt).toISOString(),
      });
      if (
        !isParentFeedback &&
        reply.nickname !== '오늘도 털렸어 운영팀' &&
        looksLikeBreachReport(reply.text, post.text)
      ) {
        try {
          await postT3ReportWebhook(t3WebhookUrl.value(), t3WebhookSecret.value(), {
            dedupeKey,
            coalesceKey: 'today-leaked-report',
            type: 'reply',
            postId,
            replyId,
            nickname: clip(reply.nickname || '익명', 30),
            text: clip(reply.text, 600),
            parentText: clip(post.text, 300),
            createdAt,
          });
        } catch (whErr) {
          console.error('T3 webhook dispatch failed (reply):', whErr);
        }
      }
      res.status(200).json({ ok: true });
    } catch (err) {
      console.error('todayLeakedNotify failed:', err);
      res.status(500).json({ ok: false, error: 'notify_failed' });
    }
  }
);
