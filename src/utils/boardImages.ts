const BOARD_IMAGES_BASE =
  'https://bearstone202604-default-rtdb.asia-southeast1.firebasedatabase.app/today_leaked/board/images';

export const MAX_BOARD_IMAGES = 3;
export const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024; // 15MB raw input limit
const TARGET_DATA_URL_LEN = 280_000; // ~210KB binary, safely under 350KB RTDB rule cap
const MAX_SAFE_DATA_URL_LEN = 350_000;

const SAFE_IMAGE_RE = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=\s]+$/;
const SAFE_IMG_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export interface CompressedBoardImage {
  dataUrl: string;
  width: number;
  height: number;
  byteSize: number;
}

const imageCache = new Map<string, string>();
const inflightFetches = new Map<string, Promise<string | null>>();

export function isValidImageId(val: unknown): val is string {
  return typeof val === 'string' && SAFE_IMG_ID_RE.test(val);
}

export function isSafeImageDataUrl(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    val.length >= 50 &&
    val.length <= MAX_SAFE_DATA_URL_LEN &&
    SAFE_IMAGE_RE.test(val)
  );
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  return Math.round(((dataUrl.length - commaIdx - 1) * 3) / 4);
}

export function formatFileSizeKb(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function loadImageElement(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('이미지를 불러올 수 없습니다. (PNG/JPG/WebP 형식만 지원)'));
    };
    img.src = objectUrl;
  });
}

let webpSupported: boolean | null = null;
function supportsCanvasWebp(): boolean {
  if (webpSupported !== null) return webpSupported;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    webpSupported = c.toDataURL('image/webp', 0.8).startsWith('data:image/webp;base64,');
  } catch {
    webpSupported = false;
  }
  return webpSupported;
}

export async function compressImageFile(file: File): Promise<CompressedBoardImage> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('이미지 파일(PNG, JPG, WebP 등)만 첨부할 수 있습니다.');
  }
  if (file.type === 'image/svg+xml') {
    throw new Error('보안상 SVG 파일은 첨부할 수 없습니다. 캡쳐 이미지(PNG/JPG)를 올려주세요.');
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error('이미지 용량이 너무 큽니다. (1장당 최대 15MB)');
  }

  let loaded: {
    source: CanvasImageSource;
    width: number;
    height: number;
    cleanup: () => void;
  };

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      loaded = {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      loaded = await loadImageElement(file);
    }
  } else {
    loaded = await loadImageElement(file);
  }

  try {
    const { source, width: origW, height: origH } = loaded;
    if (!origW || !origH) {
      throw new Error('올바르지 않은 이미지 크기입니다.');
    }

    const mime = supportsCanvasWebp() ? 'image/webp' : 'image/jpeg';
    const maxEdges = [1440, 1200, 960, 760];
    const qualities = [0.82, 0.72, 0.60, 0.48];

    let bestDataUrl = '';
    let bestW = origW;
    let bestH = origH;

    for (const maxEdge of maxEdges) {
      const scale = Math.min(1, maxEdge / Math.max(origW, origH));
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('브라우저에서 이미지를 처리할 수 없습니다.');
      }

      // Fill solid white background so transparent PNG screenshots never turn dark-on-dark
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(source, 0, 0, targetW, targetH);

      for (const quality of qualities) {
        const encoded = canvas.toDataURL(mime, quality);
        bestDataUrl = encoded;
        bestW = targetW;
        bestH = targetH;
        if (encoded.length <= TARGET_DATA_URL_LEN && isSafeImageDataUrl(encoded)) {
          return {
            dataUrl: encoded,
            width: targetW,
            height: targetH,
            byteSize: estimateDataUrlBytes(encoded),
          };
        }
      }
    }

    if (isSafeImageDataUrl(bestDataUrl)) {
      return {
        dataUrl: bestDataUrl,
        width: bestW,
        height: bestH,
        byteSize: estimateDataUrlBytes(bestDataUrl),
      };
    }

    throw new Error('이미지 압축 용량 한도를 초과했습니다. 해상도를 조금 줄여 다시 시도해 주세요.');
  } finally {
    loaded.cleanup();
  }
}

function makeImageId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `img_${Date.now().toString(36)}_${rand}`;
}

export async function uploadBoardImage(dataUrl: string): Promise<string> {
  if (!isSafeImageDataUrl(dataUrl)) {
    throw new Error('지원하지 않는 이미지 형식 또는 용량 초과입니다.');
  }
  const imgId = makeImageId();
  const res = await fetch(`${BOARD_IMAGES_BASE}/${encodeURIComponent(imgId)}.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dataUrl,
      createdAt: Date.now(),
    }),
  });
  if (!res.ok) {
    throw new Error(`이미지 업로드 실패 (HTTP ${res.status})`);
  }
  imageCache.set(imgId, dataUrl);
  return imgId;
}

export function getCachedBoardImage(imgId: string): string | null {
  return imageCache.get(imgId) ?? null;
}

export async function fetchBoardImage(imgId: string): Promise<string | null> {
  if (!isValidImageId(imgId)) return null;
  const cached = imageCache.get(imgId);
  if (cached) return cached;

  const existing = inflightFetches.get(imgId);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const res = await fetch(`${BOARD_IMAGES_BASE}/${encodeURIComponent(imgId)}.json`);
      if (!res.ok) return null;
      const data = await res.json();
      if (data && isSafeImageDataUrl(data.dataUrl)) {
        imageCache.set(imgId, data.dataUrl);
        return data.dataUrl;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightFetches.delete(imgId);
    }
  })();

  inflightFetches.set(imgId, promise);
  return promise;
}
