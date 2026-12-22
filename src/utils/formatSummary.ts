const CLAUSE_BREAK_RE =
  /(?:했으며|였으며|됐으며|었으며|았으며|했으나|였으나|됐으나|었으나|았으나|됐고|였고|했고|었고|았고),\s+/g;

function splitLongSentence(sentence: string): string[] {
  if (sentence.length <= 165) return [sentence];

  const mid = sentence.length / 2;
  let bestIdx = -1;
  let bestDist = Infinity;

  CLAUSE_BREAK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CLAUSE_BREAK_RE.exec(sentence)) !== null) {
    const splitPos = match.index + match[0].length;
    const leftLen = splitPos;
    const rightLen = sentence.length - splitPos;
    if (leftLen >= 55 && rightLen >= 55) {
      const dist = Math.abs(splitPos - mid);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = splitPos;
      }
    }
  }

  if (bestIdx === -1) return [sentence];
  return [sentence.slice(0, bestIdx).trim(), sentence.slice(bestIdx).trim()].filter(Boolean);
}

/**
 * Splits dense Korean incident summaries into readable paragraphs on sentence boundaries
 * (and natural clause breaks only when a single sentence exceeds 165 characters).
 */
export function formatSummaryParagraphs(summary: string): string[] {
  if (!summary) return [];
  const normalized = summary.trim();
  if (!normalized) return [];

  const blocks = normalized
    .split(/\n+/)
    .flatMap((block) =>
      block
        .trim()
        .replace(/([다요음함됨임중]\.)\s+/g, '$1\n')
        .split('\n')
    )
    .map((s) => s.trim())
    .filter(Boolean);

  return blocks.flatMap(splitLongSentence);
}
