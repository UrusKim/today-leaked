import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { trackEvent, trackRtdbEvents } from '../utils/analytics';
import { getVisitorSignalContext } from '../utils/visitCounter';
import {
  MAX_BOARD_IMAGES,
  compressImageFile,
  fetchBoardImage,
  formatFileSizeKb,
  getCachedBoardImage,
  isValidImageId,
  uploadBoardImage,
} from '../utils/boardImages';

const BOARD_BASE =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked/board/posts';
const NOTIFY_URL =
  'https://asia-northeast3-gen-lang-client-0000786340.cloudfunctions.net/todayLeakedNotify';
const MAX_POST_LENGTH = 2000;
const COLLAPSE_TEXT_LENGTH = 400;

interface ClientSignals {
  visitorTag: string;
  source: string;
  visitDays: number;
  dwellMs: number;
  keyCount: number;
  pasteCount: number;
  webdriver: boolean;
  honeypot: boolean;
  tz: string;
  lang: string;
  screen: string;
}

function notifyDiscord(payload: {
  type: 'post' | 'reply';
  postId: string;
  replyId?: string;
  signals?: ClientSignals;
}) {
  fetch(NOTIFY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {
    // ignore notification network errors
  });
}

const NICK_KEY = 'today-leaked:board:nickname';
const TOKENS_KEY = 'today-leaked:board:tokens';
const LIKES_KEY = 'today-leaked:board:likes';
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const AVATAR_COLORS = ['#d9261c', '#0b7a6c', '#2563eb', '#c25e00', '#7c3aed', '#334155'];

export interface BoardReply {
  id: string;
  nickname: string;
  text: string;
  createdAt: number;
  tokenHash: string;
}

export type BoardCategory = 'breach' | 'feedback';

export interface BoardPost {
  id: string;
  category: BoardCategory;
  nickname: string;
  text: string;
  createdAt: number;
  likes: number;
  tokenHash: string;
  imageIds: string[];
  replies: BoardReply[];
}

interface PendingAttachment {
  localId: string;
  dataUrl: string;
  byteSize: number;
}

function BoardPostImages({
  imageIds,
  onPreview,
}: {
  imageIds: string[];
  onPreview: (src: string) => void;
}) {
  const [urls, setUrls] = useState<Record<string, string | null>>(() => {
    const init: Record<string, string | null> = {};
    for (const id of imageIds) {
      const cached = getCachedBoardImage(id);
      if (cached) init[id] = cached;
    }
    return init;
  });

  useEffect(() => {
    let active = true;
    const missing = imageIds.filter((id) => urls[id] === undefined);
    if (missing.length === 0) return;

    Promise.all(missing.map(async (id) => [id, await fetchBoardImage(id)] as const)).then(
      (results) => {
        if (!active) return;
        setUrls((prev) => {
          const next = { ...prev };
          for (const [id, src] of results) {
            next[id] = src;
          }
          return next;
        });
      }
    );

    return () => {
      active = false;
    };
  }, [imageIds, urls]);

  if (imageIds.length === 0) return null;

  return (
    <div className={`board-img-grid count-${Math.min(imageIds.length, 3)}`}>
      {imageIds.map((id, idx) => {
        const src = urls[id];
        if (src === undefined) {
          return <div key={id} className="board-img-skeleton" aria-label="첨부 이미지 로딩 중" />;
        }
        if (!src) return null;
        return (
          <button
            key={id}
            type="button"
            className="board-img-thumb"
            onClick={() => onPreview(src)}
            aria-label={`첨부 캡쳐 ${idx + 1} 크게 보기`}
          >
            <img src={src} alt={`제보 첨부 캡쳐 ${idx + 1}`} loading="lazy" />
            <span className="board-img-zoom-badge">
              <Icon name="zoom-in" size={12} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface BoardModalProps {
  open: boolean;
  onClose: () => void;
  onCountChange?: (count: number) => void;
}

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function formatKoreanTime(ts: number): string {
  const d = new Date(ts);
  const mm = d.getMonth() + 1;
  const dd = d.getDate();
  const day = DAY_NAMES[d.getDay()];
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd}(${day}) ${hh}:${mi}`;
}

function loadMap(key: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}') || {};
  } catch {
    return {};
  }
}

function loadArr(key: string): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function makeToken(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 16)
    : `t${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
}

export function BoardModal({ open, onClose, onCountChange }: BoardModalProps) {
  const [activeTab, setActiveTab] = useState<BoardCategory>('breach');
  const [posts, setPosts] = useState<BoardPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [nickname, setNickname] = useState(() => localStorage.getItem(NICK_KEY) || '');
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [myTokens, setMyTokens] = useState<Record<string, string>>(() => loadMap(TOKENS_KEY));
  const [likedIds, setLikedIds] = useState<string[]>(() => loadArr(LIKES_KEY));
  const [pendingImages, setPendingImages] = useState<PendingAttachment[]>([]);
  const [processingImages, setProcessingImages] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [expandedPostIds, setExpandedPostIds] = useState<Record<string, boolean>>({});
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // 1-depth reply state (only top-level posts can receive replies)
  const [openReplyPostId, setOpenReplyPostId] = useState<string | null>(null);
  const [replyTextMap, setReplyTextMap] = useState<Record<string, string>>({});
  const [submittingReplyId, setSubmittingReplyId] = useState<string | null>(null);

  // Non-intrusive human/bot interaction signals (sent only to server, never to public RTDB)
  const [honeypot, setHoneypot] = useState('');
  const modalOpenedAtRef = useRef<number>(Date.now());
  const postFocusAtRef = useRef<number | null>(null);
  const postKeyCountRef = useRef<number>(0);
  const postPasteCountRef = useRef<number>(0);
  const replyFocusAtRef = useRef<Record<string, number>>({});
  const replyKeyCountRef = useRef<Record<string, number>>({});
  const replyPasteCountRef = useRef<Record<string, number>>({});

  const collectClientSignals = useCallback(
    async (startedAt: number | null, keyCount: number, pasteCount: number): Promise<ClientSignals> => {
      const ctx = await getVisitorSignalContext();
      const baseTs = startedAt ?? modalOpenedAtRef.current;
      const dwellMs = Math.max(0, Math.min(3_600_000, Date.now() - baseTs));
      let tz = '';
      try {
        tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch {
        tz = '';
      }
      return {
        visitorTag: ctx.visitorTag,
        source: ctx.source,
        visitDays: ctx.visitDays,
        dwellMs,
        keyCount: Math.max(0, Math.min(9999, keyCount)),
        pasteCount: Math.max(0, Math.min(999, pasteCount)),
        webdriver: Boolean(typeof navigator !== 'undefined' && navigator.webdriver),
        honeypot: Boolean(honeypot.trim()),
        tz: tz.slice(0, 48),
        lang: (typeof navigator !== 'undefined' ? navigator.language || '' : '').slice(0, 24),
        screen:
          typeof window !== 'undefined' && window.screen
            ? `${window.screen.width}x${window.screen.height}`
            : '',
      };
    },
    [honeypot]
  );

  const fetchPosts = useCallback(async () => {
    try {
      const res = await fetch(`${BOARD_BASE}.json`);
      if (!res.ok) return;
      const data = await res.json();
      if (!data || typeof data !== 'object') {
        setPosts([]);
        onCountChange?.(0);
        return;
      }
      const list: BoardPost[] = Object.entries(data)
        .filter(([, v]) => v && typeof v === 'object' && !(v as { deleted?: boolean }).deleted)
        .map(([id, v]) => {
          const row = v as Partial<BoardPost> & {
            replies?: Record<string, Partial<BoardReply> & { deleted?: boolean }>;
          };
          const rawReplies: Record<string, Partial<BoardReply> & { deleted?: boolean }> =
            row.replies && typeof row.replies === 'object' ? row.replies : {};
          const replies: BoardReply[] = Object.entries(rawReplies)
            .filter(([, rv]) => rv && typeof rv === 'object' && !rv.deleted)
            .map(([rid, rv]) => {
              const r = rv as Partial<BoardReply>;
              return {
                id: rid,
                nickname: r.nickname || '익명',
                text: r.text || '',
                createdAt: typeof r.createdAt === 'number' ? r.createdAt : 0,
                tokenHash: r.tokenHash || '',
              };
            })
            .sort((a, b) => a.createdAt - b.createdAt);

          const imageIds = Array.isArray(row.imageIds)
            ? row.imageIds.filter(isValidImageId).slice(0, MAX_BOARD_IMAGES)
            : [];

          const category: BoardCategory = row.category === 'feedback' ? 'feedback' : 'breach';

          return {
            id,
            category,
            nickname: row.nickname || '익명',
            text: row.text || '',
            createdAt: typeof row.createdAt === 'number' ? row.createdAt : 0,
            likes: typeof row.likes === 'number' ? row.likes : 0,
            tokenHash: row.tokenHash || '',
            imageIds,
            replies,
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      setPosts(list);
      onCountChange?.(list.length);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  useEffect(() => {
    if (open) {
      setActiveTab('breach');
      setComposerExpanded(false);
      modalOpenedAtRef.current = Date.now();
      postFocusAtRef.current = null;
      postKeyCountRef.current = 0;
      postPasteCountRef.current = 0;
      fetchPosts();
    }
  }, [open, fetchPosts]);

  // Auto-grow textarea smoothly when composer is expanded and user types longer text
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!composerExpanded) {
      el.style.height = '';
      return;
    }
    el.style.height = 'auto';
    const nextH = Math.max(140, Math.min(280, el.scrollHeight));
    el.style.height = `${nextH}px`;
  }, [text, composerExpanded]);

  const addImageFiles = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      setAttachError(null);
      const remaining = MAX_BOARD_IMAGES - pendingImages.length;
      if (remaining <= 0) {
        setAttachError(`캡쳐 이미지는 최대 ${MAX_BOARD_IMAGES}장까지 첨부할 수 있습니다.`);
        return;
      }

      const targets = files.slice(0, remaining);
      if (files.length > remaining) {
        setAttachError(`최대 ${MAX_BOARD_IMAGES}장까지만 첨부되어 앞 ${remaining}장만 추가했습니다.`);
      }

      setProcessingImages(true);
      try {
        const added: PendingAttachment[] = [];
        for (const file of targets) {
          try {
            const compressed = await compressImageFile(file);
            added.push({
              localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              dataUrl: compressed.dataUrl,
              byteSize: compressed.byteSize,
            });
          } catch (err) {
            setAttachError(
              err instanceof Error ? err.message : '이미지 처리 중 오류가 발생했습니다.'
            );
          }
        }
        if (added.length > 0) {
          if (postFocusAtRef.current === null) {
            postFocusAtRef.current = Date.now();
          }
          setComposerExpanded(true);
          setPendingImages((prev) => [...prev, ...added].slice(0, MAX_BOARD_IMAGES));
        }
      } finally {
        setProcessingImages(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [pendingImages.length]
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (list.length > 0) {
      void addImageFiles(list);
    }
  };

  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    postPasteCountRef.current += 1;
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      // Allow text paste too if clipboard also has plain text; otherwise stop empty paste side-effects
      const hasPlainText = Boolean(e.clipboardData.getData('text/plain'));
      if (!hasPlainText) {
        e.preventDefault();
      }
      void addImageFiles(imageFiles);
    }
  };

  const handleRemovePendingImage = (localId: string) => {
    setPendingImages((prev) => prev.filter((item) => item.localId !== localId));
    setAttachError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if ((!trimmed && pendingImages.length === 0) || submitting || processingImages) return;
    if (honeypot.trim()) {
      // Silently ignore automated honeypot submissions without polluting public board
      setText('');
      setPendingImages([]);
      return;
    }

    const finalNick = nickname.trim().slice(0, 24) || '익명';
    if (nickname.trim()) {
      localStorage.setItem(NICK_KEY, nickname.trim().slice(0, 24));
    }

    const token = makeToken();
    const signals = await collectClientSignals(
      postFocusAtRef.current,
      postKeyCountRef.current,
      postPasteCountRef.current
    );

    setSubmitting(true);
    setAttachError(null);
    try {
      const uploadedImageIds: string[] = [];
      for (const att of pendingImages) {
        const imgId = await uploadBoardImage(att.dataUrl);
        uploadedImageIds.push(imgId);
      }

      const payload: Record<string, unknown> = {
        category: activeTab,
        nickname: finalNick,
        text: trimmed.slice(0, MAX_POST_LENGTH),
        createdAt: Date.now(),
        likes: 0,
        tokenHash: token,
      };
      if (uploadedImageIds.length > 0) {
        payload.imageIds = uploadedImageIds;
      }

      const res = await fetch(`${BOARD_BASE}.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('post failed');
      const created = await res.json();
      if (created?.name) {
        const nextTokens = { ...myTokens, [created.name]: token };
        setMyTokens(nextTokens);
        localStorage.setItem(TOKENS_KEY, JSON.stringify(nextTokens));
        notifyDiscord({ type: 'post', postId: created.name, signals });
      }
      setText('');
      setPendingImages([]);
      setComposerExpanded(false);
      postFocusAtRef.current = null;
      postKeyCountRef.current = 0;
      postPasteCountRef.current = 0;
      trackEvent('board_post', {
        category: activeTab,
        has_nickname: Boolean(nickname.trim()),
        image_count: uploadedImageIds.length,
        text_length: trimmed.length,
      });
      const rtdbEvs = ['board:post'];
      if (activeTab === 'feedback') rtdbEvs.push('board:feedback');
      if (uploadedImageIds.length > 0) rtdbEvs.push('board:post_image');
      trackRtdbEvents(rtdbEvs);
      await fetchPosts();
    } catch (err) {
      alert(
        err instanceof Error && err.message.includes('이미지')
          ? err.message
          : '제보 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReply = async (e: React.FormEvent, postId: string) => {
    e.preventDefault();
    const trimmed = (replyTextMap[postId] || '').trim();
    if (!trimmed || submittingReplyId) return;
    if (honeypot.trim()) {
      setReplyTextMap((prev) => ({ ...prev, [postId]: '' }));
      return;
    }

    const finalNick = nickname.trim().slice(0, 24) || '익명';
    if (nickname.trim()) {
      localStorage.setItem(NICK_KEY, nickname.trim().slice(0, 24));
    }

    const token = makeToken();
    const signals = await collectClientSignals(
      replyFocusAtRef.current[postId] ?? null,
      replyKeyCountRef.current[postId] ?? 0,
      replyPasteCountRef.current[postId] ?? 0
    );
    setSubmittingReplyId(postId);
    try {
      const res = await fetch(`${BOARD_BASE}/${encodeURIComponent(postId)}/replies.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: finalNick,
          text: trimmed.slice(0, 300),
          createdAt: Date.now(),
          tokenHash: token,
        }),
      });
      if (!res.ok) throw new Error('reply failed');
      const created = await res.json();
      if (created?.name) {
        const tokenKey = `${postId}/${created.name}`;
        const nextTokens = { ...myTokens, [tokenKey]: token };
        setMyTokens(nextTokens);
        localStorage.setItem(TOKENS_KEY, JSON.stringify(nextTokens));
        notifyDiscord({ type: 'reply', postId, replyId: created.name, signals });
      }
      setReplyTextMap((prev) => ({ ...prev, [postId]: '' }));
      delete replyFocusAtRef.current[postId];
      delete replyKeyCountRef.current[postId];
      delete replyPasteCountRef.current[postId];
      trackEvent('board_reply', { post_id: postId });
      trackRtdbEvents(['board:reply']);
      await fetchPosts();
    } catch {
      alert('댓글 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSubmittingReplyId(null);
    }
  };

  const handleLike = async (post: BoardPost) => {
    const already = likedIds.includes(post.id);
    const nextLikes = Math.max(0, post.likes + (already ? -1 : 1));
    const nextLikedIds = already
      ? likedIds.filter((id) => id !== post.id)
      : [...likedIds, post.id];
    setLikedIds(nextLikedIds);
    localStorage.setItem(LIKES_KEY, JSON.stringify(nextLikedIds));
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, likes: nextLikes } : p))
    );
    try {
      await fetch(`${BOARD_BASE}/${encodeURIComponent(post.id)}/likes.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextLikes),
      });
    } catch {
      // ignore
    }
  };

  const handleDelete = async (post: BoardPost) => {
    if (!window.confirm('작성한 제보를 삭제하시겠습니까?')) return;
    try {
      const res = await fetch(`${BOARD_BASE}/${encodeURIComponent(post.id)}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deleted: true,
          deletedAt: Date.now(),
          deletedBy: 'author',
        }),
      });
      if (!res.ok) throw new Error('delete failed');
      const nextTokens = { ...myTokens };
      delete nextTokens[post.id];
      setMyTokens(nextTokens);
      localStorage.setItem(TOKENS_KEY, JSON.stringify(nextTokens));
      setPosts((prev) => {
        const next = prev.filter((p) => p.id !== post.id);
        onCountChange?.(next.length);
        return next;
      });
    } catch {
      alert('삭제에 실패했습니다.');
    }
  };

  const handleDeleteReply = async (postId: string, reply: BoardReply) => {
    if (!window.confirm('작성한 댓글을 삭제하시겠습니까?')) return;
    try {
      const res = await fetch(
        `${BOARD_BASE}/${encodeURIComponent(postId)}/replies/${encodeURIComponent(reply.id)}.json`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deleted: true,
            deletedAt: Date.now(),
            deletedBy: 'author',
          }),
        }
      );
      if (!res.ok) throw new Error('delete reply failed');
      const nextTokens = { ...myTokens };
      delete nextTokens[`${postId}/${reply.id}`];
      setMyTokens(nextTokens);
      localStorage.setItem(TOKENS_KEY, JSON.stringify(nextTokens));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, replies: p.replies.filter((r) => r.id !== reply.id) }
            : p
        )
      );
    } catch {
      alert('댓글 삭제에 실패했습니다.');
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxSrc) {
          setLightboxSrc(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, lightboxSrc]);

  if (!open) return null;

  const breachPosts = posts.filter((p) => p.category === 'breach');
  const feedbackPosts = posts.filter((p) => p.category === 'feedback');
  const visiblePosts = activeTab === 'feedback' ? feedbackPosts : breachPosts;
  const isFeedbackTab = activeTab === 'feedback';

  return (
    <div
      className="board-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="유출 제보 및 오류·기능 제안"
    >
      <div className="board-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="board-header">
          <div className="board-title-group">
            <Icon
              name={isFeedbackTab ? 'tools' : 'megaphone'}
              size={18}
              style={{ color: isFeedbackTab ? 'var(--link)' : 'var(--red-soft)' }}
            />
            <div>
              <h2>{isFeedbackTab ? '오류 · 기능 제안' : '유출 제보'}</h2>
              <p>
                {isFeedbackTab
                  ? '잘못된 날짜·깨진 링크·있었으면 하는 기능을 편하게 알려주세요.'
                  : '빠진 유출 사건 제보나 피해 경험, 대응 팁을 자유롭게 남겨주세요.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="board-close"
            onClick={onClose}
            aria-label="제보 창 닫기"
          >
            <Icon name="x-lg" size={20} />
          </button>
        </div>

        <div className="board-tabs" role="tablist" aria-label="제보 유형 선택">
          <button
            type="button"
            role="tab"
            aria-selected={!isFeedbackTab}
            className={`board-tab ${!isFeedbackTab ? 'is-active' : ''}`}
            onClick={() => setActiveTab('breach')}
          >
            <Icon name="megaphone" size={13} />
            <span>유출 제보</span>
            <span className="board-tab-cnt mono">{breachPosts.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isFeedbackTab}
            className={`board-tab is-feedback ${isFeedbackTab ? 'is-active' : ''}`}
            onClick={() => setActiveTab('feedback')}
          >
            <Icon name="tools" size={13} />
            <span>오류·기능 제안</span>
            <span className="board-tab-cnt mono">{feedbackPosts.length}</span>
          </button>
        </div>

        <div className="board-scroll-body">
          <form
            className={`board-form ${composerExpanded ? 'is-expanded' : ''}`}
            onSubmit={handleSubmit}
          >
            <input
              type="text"
              name="website"
              className="board-hp"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
            />
            <div className="board-form-top">
              <input
                type="text"
                className="board-nick-input"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="닉네임 (선택 · 비우면 익명)"
                maxLength={24}
                aria-label="닉네임 (선택)"
              />
              <span
                className={`board-char-count ${text.length >= MAX_POST_LENGTH - 100 ? 'is-near-max' : ''}`}
              >
                {text.length.toLocaleString()}/{MAX_POST_LENGTH.toLocaleString()}
              </span>
            </div>
            <div className="board-form-row">
              <textarea
                ref={textareaRef}
                className="board-textarea"
                value={text}
                onFocus={() => {
                  setComposerExpanded(true);
                  if (postFocusAtRef.current === null) {
                    postFocusAtRef.current = Date.now();
                  }
                }}
                onKeyDown={() => {
                  postKeyCountRef.current += 1;
                }}
                onPaste={handleTextareaPaste}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  isFeedbackTab
                    ? '오류 내용(기업명·잘못된 정보·화면 깨짐)이나 기능 아이디어를 남겨주세요'
                    : '유출 안내 문자·메일 내용이나 상황을 남겨주세요'
                }
                rows={composerExpanded ? 5 : 2}
                maxLength={MAX_POST_LENGTH}
              />
              {!composerExpanded && (
                <button
                  type="submit"
                  className={`board-submit-btn ${isFeedbackTab ? 'is-feedback' : ''}`}
                  disabled={
                    submitting ||
                    processingImages ||
                    (!text.trim() && pendingImages.length === 0)
                  }
                >
                  <Icon name="send" size={14} />
                  {submitting ? '등록 중' : isFeedbackTab ? '등록' : '제보'}
                </button>
              )}
            </div>
            <div className="board-attach-bar">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/heic,image/heif,image/*"
                multiple
                className="board-file-input"
                onChange={handleFileInputChange}
                aria-label="캡쳐 이미지 첨부"
              />
              <button
                type="button"
                className="board-attach-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={
                  processingImages || submitting || pendingImages.length >= MAX_BOARD_IMAGES
                }
              >
                <Icon name="image" size={14} />
                <span>
                  {processingImages
                    ? '캡쳐 압축 중...'
                    : `캡쳐 첨부 (${pendingImages.length}/${MAX_BOARD_IMAGES})`}
                </span>
              </button>
              <span className="board-attach-tip hide-sm">
                {isFeedbackTab
                  ? '오류 화면 캡쳐 선택 또는 Ctrl+V 붙여넣기'
                  : '문자·메일 캡쳐 선택 또는 Ctrl+V 붙여넣기'}
              </span>
              {composerExpanded && (
                <div className="board-form-actions">
                  {!text.trim() && pendingImages.length === 0 && (
                    <button
                      type="button"
                      className="board-collapse-btn"
                      onClick={() => setComposerExpanded(false)}
                    >
                      접기
                    </button>
                  )}
                  <button
                    type="submit"
                    className={`board-submit-btn is-bar ${isFeedbackTab ? 'is-feedback' : ''}`}
                    disabled={
                      submitting ||
                      processingImages ||
                      (!text.trim() && pendingImages.length === 0)
                    }
                  >
                    <Icon name="send" size={14} />
                    {submitting ? '등록 중' : isFeedbackTab ? '등록' : '제보'}
                  </button>
                </div>
              )}
            </div>
            {attachError && <p className="board-attach-error">{attachError}</p>}
            {pendingImages.length > 0 && (
              <div className="board-attach-previews">
                {pendingImages.map((att, idx) => (
                  <div key={att.localId} className="board-preview-chip">
                    <img
                      src={att.dataUrl}
                      alt={`첨부 예정 캡쳐 ${idx + 1}`}
                      onClick={() => setLightboxSrc(att.dataUrl)}
                    />
                    <span className="board-preview-size">{formatFileSizeKb(att.byteSize)}</span>
                    <button
                      type="button"
                      className="board-preview-remove"
                      onClick={() => handleRemovePendingImage(att.localId)}
                      aria-label={`첨부 캡쳐 ${idx + 1} 삭제`}
                      title="첨부 취소"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <p className="board-privacy-hint">
              {isFeedbackTab
                ? '공개 게시판입니다. 오류 화면 캡쳐 첨부 시 개인정보가 보이지 않게 가려주세요.'
                : '공개 게시판입니다. 본문·캡쳐 속 이름·연락처·주민번호 등 개인정보는 꼭 가려주세요.'}
            </p>
          </form>

          <div className="board-list">
          {loading ? (
            <div className="board-empty">불러오는 중...</div>
          ) : visiblePosts.length === 0 ? (
            <div className="board-empty">
              {isFeedbackTab
                ? '아직 등록된 오류·기능 제안이 없습니다. 불편한 점이나 아이디어를 편하게 남겨주세요!'
                : '아직 등록된 유출 제보가 없습니다. 첫 번째 유출 제보를 남겨보세요!'}
            </div>
          ) : (
            visiblePosts.map((post) => {
              const isMine =
                Boolean(myTokens[post.id]) && myTokens[post.id] === post.tokenHash;
              const isLiked = likedIds.includes(post.id);
              const initial = post.nickname.slice(0, 1);
              const isReplyOpen = openReplyPostId === post.id;
              const replyDraft = replyTextMap[post.id] || '';

              return (
                <article key={post.id} className="board-item">
                  <div className="board-item-head">
                    <span
                      className="board-avatar"
                      style={{ background: getAvatarColor(post.nickname) }}
                    >
                      {initial}
                    </span>
                    <div className="board-author-meta">
                      <strong className="board-author">{post.nickname}</strong>
                      <span className="board-time">{formatKoreanTime(post.createdAt)}</span>
                    </div>
                    <div className="board-item-actions">
                      <button
                        type="button"
                        className={`board-reply-toggle ${isReplyOpen ? 'active' : ''}`}
                        onClick={() =>
                          setOpenReplyPostId(isReplyOpen ? null : post.id)
                        }
                        aria-expanded={isReplyOpen}
                        aria-label="댓글 달기"
                      >
                        <Icon name="chat-dots" size={12} />
                        <span>{post.replies.length > 0 ? post.replies.length : '댓글'}</span>
                      </button>
                      <button
                        type="button"
                        className={`board-like-btn ${isLiked ? 'liked' : ''}`}
                        onClick={() => handleLike(post)}
                        aria-label="공감"
                      >
                        <Icon name={isLiked ? 'heart-fill' : 'heart'} size={13} />
                        <span>{post.likes}</span>
                      </button>
                      {isMine && (
                        <button
                          type="button"
                          className="board-del-btn"
                          onClick={() => handleDelete(post)}
                          aria-label="삭제"
                          title="내 제보 삭제"
                        >
                          <Icon name="trash3" size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  {(() => {
                    const isLong = post.text.length > COLLAPSE_TEXT_LENGTH;
                    const isExpanded = Boolean(expandedPostIds[post.id]);
                    const visibleText =
                      isLong && !isExpanded
                        ? `${post.text.slice(0, COLLAPSE_TEXT_LENGTH).trimEnd()}…`
                        : post.text;
                    const hiddenChars = post.text.length - COLLAPSE_TEXT_LENGTH;
                    return (
                      <>
                        {post.text && (
                          <div className="board-item-body">
                            <p className="board-item-text">{visibleText}</p>
                            {isLong && (
                              <button
                                type="button"
                                className="board-expand-btn"
                                aria-expanded={isExpanded}
                                onClick={() =>
                                  setExpandedPostIds((prev) => ({
                                    ...prev,
                                    [post.id]: !prev[post.id],
                                  }))
                                }
                              >
                                <Icon
                                  name={isExpanded ? 'chevron-up' : 'chevron-down'}
                                  size={12}
                                />
                                <span>
                                  {isExpanded
                                    ? '접기'
                                    : `펼쳐보기 (+${hiddenChars.toLocaleString()}자)`}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                        {post.imageIds.length > 0 && (
                          <BoardPostImages
                            imageIds={post.imageIds}
                            onPreview={setLightboxSrc}
                          />
                        )}
                      </>
                    );
                  })()}

                  {/* 1-depth replies list (no nested replies) */}
                  {(post.replies.length > 0 || isReplyOpen) && (
                    <div className="board-replies">
                      {post.replies.map((reply) => {
                        const isMyReply =
                          Boolean(myTokens[`${post.id}/${reply.id}`]) &&
                          myTokens[`${post.id}/${reply.id}`] === reply.tokenHash;
                        return (
                          <div key={reply.id} className="board-reply-item">
                            <div className="board-reply-head">
                              <Icon name="arrow-return-right" size={11} className="board-reply-ico" />
                              <strong className="board-reply-author">{reply.nickname}</strong>
                              <span className="board-time">{formatKoreanTime(reply.createdAt)}</span>
                              {isMyReply && (
                                <button
                                  type="button"
                                  className="board-reply-del"
                                  onClick={() => handleDeleteReply(post.id, reply)}
                                  aria-label="댓글 삭제"
                                  title="내 댓글 삭제"
                                >
                                  <Icon name="trash3" size={11} />
                                </button>
                              )}
                            </div>
                            <p className="board-reply-text">{reply.text}</p>
                          </div>
                        );
                      })}

                      {isReplyOpen && (
                        <form
                          className="board-reply-form"
                          onSubmit={(e) => handleSubmitReply(e, post.id)}
                        >
                          <input
                            type="text"
                            className="board-reply-input"
                            value={replyDraft}
                            onFocus={() => {
                              if (!replyFocusAtRef.current[post.id]) {
                                replyFocusAtRef.current[post.id] = Date.now();
                              }
                            }}
                            onKeyDown={() => {
                              replyKeyCountRef.current[post.id] =
                                (replyKeyCountRef.current[post.id] || 0) + 1;
                            }}
                            onPaste={() => {
                              replyPasteCountRef.current[post.id] =
                                (replyPasteCountRef.current[post.id] || 0) + 1;
                            }}
                            onChange={(e) =>
                              setReplyTextMap((prev) => ({
                                ...prev,
                                [post.id]: e.target.value,
                              }))
                            }
                            placeholder={`${nickname.trim() || '익명'}(으)로 댓글 남기기 (최대 300자)`}
                            maxLength={300}
                            autoFocus
                          />
                          <button
                            type="submit"
                            className="board-reply-submit"
                            disabled={submittingReplyId === post.id || !replyDraft.trim()}
                          >
                            {submittingReplyId === post.id ? '...' : '등록'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
          </div>
        </div>
      </div>

      {lightboxSrc && (
        <div
          className="board-lightbox"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxSrc(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="첨부 캡쳐 크게 보기"
        >
          <button
            type="button"
            className="board-lightbox-close"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxSrc(null);
            }}
            aria-label="이미지 닫기"
          >
            <Icon name="x-lg" size={20} />
          </button>
          <img
            src={lightboxSrc}
            alt="제보 첨부 캡쳐 원본"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
