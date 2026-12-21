const crypto = require('node:crypto');
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');

const discordWebhook = defineSecret('TODAY_LEAKED_DISCORD_WEBHOOK');
const t3WebhookUrl = defineSecret('TODAY_LEAKED_T3_WEBHOOK_URL');
const t3WebhookSecret = defineSecret('TODAY_LEAKED_T3_WEBHOOK_SECRET');
const RTDB_BOARD_BASE =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked/board/posts';
const SITE_URL = 'https://today-leaked.web.app';
const ADMIN_URL = 'https://today-leaked.web.app/boadmin';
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

function isValidId(val) {
  return typeof val === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(val);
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

async function postDiscordEmbed(webhookUrl, embed) {
  const url = String(webhookUrl || '').trim();
  if (!url) return;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: '오늘도 털렸어? 알림',
      allowed_mentions: { parse: [] },
      embeds: [embed],
    }),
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

    const { type, postId, replyId } = req.body || {};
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
        await postDiscordEmbed(discordWebhook.value(), {
          title: '🚨 새 유출 제보가 등록되었습니다',
          url: SITE_URL,
          color: 0xef4444,
          fields: [
            { name: '작성자', value: clip(post.nickname || '익명', 30), inline: true },
            { name: '관리', value: `[어드민 바로가기](${ADMIN_URL})`, inline: true },
            { name: '제보 내용', value: clip(post.text, 400) },
          ],
          timestamp: new Date(createdAt).toISOString(),
        });
        if (
          post.nickname !== '오늘도 털렸어 운영팀' &&
          looksLikeBreachReport(post.text)
        ) {
          try {
            await postT3ReportWebhook(t3WebhookUrl.value(), t3WebhookSecret.value(), {
              dedupeKey,
              coalesceKey: 'today-leaked-report',
              type: 'post',
              postId,
              nickname: clip(post.nickname || '익명', 30),
              text: clip(post.text, 600),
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

      const parentSummary = `**${clip(post.nickname || '익명', 24)}**: ${clip(post.text, 120)}`;
      await postDiscordEmbed(discordWebhook.value(), {
        title: '💬 유출 제보에 새 댓글이 달렸습니다',
        url: SITE_URL,
        color: 0x3b82f6,
        fields: [
          { name: '댓글 작성자', value: clip(reply.nickname || '익명', 30), inline: true },
          { name: '관리', value: `[어드민 바로가기](${ADMIN_URL})`, inline: true },
          { name: '댓글 내용', value: clip(reply.text, 300) },
          { name: '원글 제보', value: parentSummary },
        ],
        timestamp: new Date(createdAt).toISOString(),
      });
      if (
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
