import { useCallback, useEffect, useState } from 'react';
import { Icon } from './Icon';
import { trackEvent } from '../utils/analytics';

const BOARD_BASE =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked/board/posts';

const NICK_KEY = 'today-leaked:board:nickname';
const TOKENS_KEY = 'today-leaked:board:tokens';
const LIKES_KEY = 'today-leaked:board:likes';
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const AVATAR_COLORS = ['#d9261c', '#0b7a6c', '#2563eb', '#c25e00', '#7c3aed', '#334155'];

export interface BoardPost {
  id: string;
  nickname: string;
  text: string;
  createdAt: number;
  likes: number;
  tokenHash: string;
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

export function BoardModal({ open, onClose, onCountChange }: BoardModalProps) {
  const [posts, setPosts] = useState<BoardPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [nickname, setNickname] = useState(() => localStorage.getItem(NICK_KEY) || '');
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [myTokens, setMyTokens] = useState<Record<string, string>>(() => loadMap(TOKENS_KEY));
  const [likedIds, setLikedIds] = useState<string[]>(() => loadArr(LIKES_KEY));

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
        .filter(([, v]) => v && typeof v === 'object')
        .map(([id, v]) => {
          const row = v as Partial<BoardPost>;
          return {
            id,
            nickname: row.nickname || '익명',
            text: row.text || '',
            createdAt: typeof row.createdAt === 'number' ? row.createdAt : 0,
            likes: typeof row.likes === 'number' ? row.likes : 0,
            tokenHash: row.tokenHash || '',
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
      fetchPosts();
    }
  }, [open, fetchPosts]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting) return;

    const finalNick = nickname.trim().slice(0, 24) || '익명';
    if (nickname.trim()) {
      localStorage.setItem(NICK_KEY, nickname.trim().slice(0, 24));
    }

    const token =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 16)
        : `t${Date.now()}${Math.random().toString(36).slice(2, 8)}`;

    setSubmitting(true);
    try {
      const res = await fetch(`${BOARD_BASE}.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: finalNick,
          text: trimmed.slice(0, 400),
          createdAt: Date.now(),
          likes: 0,
          tokenHash: token,
        }),
      });
      if (!res.ok) throw new Error('post failed');
      const created = await res.json();
      if (created?.name) {
        const nextTokens = { ...myTokens, [created.name]: token };
        setMyTokens(nextTokens);
        localStorage.setItem(TOKENS_KEY, JSON.stringify(nextTokens));
      }
      setText('');
      trackEvent('board_post', { has_nickname: Boolean(nickname.trim()) });
      await fetchPosts();
    } catch {
      alert('글 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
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
    if (!window.confirm('작성한 글을 삭제하시겠습니까?')) return;
    try {
      const res = await fetch(`${BOARD_BASE}/${encodeURIComponent(post.id)}.json`, {
        method: 'DELETE',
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

  if (!open) return null;

  return (
    <div
      className="board-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="유출 제보·자유 게시판"
    >
      <div className="board-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="board-header">
          <div className="board-title-group">
            <Icon name="chat-square-text" size={18} style={{ color: '#d9261c' }} />
            <div>
              <h2>유출 제보 · 자유 게시판</h2>
              <p>빠진 유출 사건 제보나 피해 경험, 대응 팁을 자유롭게 남겨주세요.</p>
            </div>
          </div>
          <button
            type="button"
            className="board-close"
            onClick={onClose}
            aria-label="게시판 닫기"
          >
            <Icon name="x-lg" size={20} />
          </button>
        </div>

        <form className="board-form" onSubmit={handleSubmit}>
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
            <span className="board-char-count">{text.length}/400</span>
          </div>
          <div className="board-form-row">
            <textarea
              className="board-textarea"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="예) OO사이트도 오늘 유출 문자 왔네요 / 롯데온 조회해 보니..."
              rows={2}
              maxLength={400}
              required
            />
            <button
              type="submit"
              className="board-submit-btn"
              disabled={submitting || !text.trim()}
            >
              <Icon name="send" size={14} />
              {submitting ? '등록 중' : '등록'}
            </button>
          </div>
        </form>

        <div className="board-list">
          {loading ? (
            <div className="board-empty">게시글을 불러오는 중...</div>
          ) : posts.length === 0 ? (
            <div className="board-empty">
              아직 글이 없습니다. 첫 번째 제보나 소감을 남겨보세요!
            </div>
          ) : (
            posts.map((post) => {
              const isMine =
                Boolean(myTokens[post.id]) && myTokens[post.id] === post.tokenHash;
              const isLiked = likedIds.includes(post.id);
              const initial = post.nickname.slice(0, 1);

              return (
                <article key={post.id} className="board-item">
                  <div className="board-item-head">
                    <span
                      className="board-avatar"
                      style={{ background: getAvatarColor(post.nickname) }}
                    >
                      {initial}
                    </span>
                    <strong className="board-author">{post.nickname}</strong>
                    <span className="board-time">{formatKoreanTime(post.createdAt)}</span>
                    <div className="board-item-actions">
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
                          title="내 글 삭제"
                        >
                          <Icon name="trash3" size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="board-item-text">{post.text}</p>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
