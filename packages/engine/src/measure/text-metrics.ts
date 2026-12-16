/**
 * Bilingual CJK / Latin text metrics.
 *
 * Fixes the Chinese-only bug where stripping spaces underestimated English word count.
 * - CJK scripts (Han, Hiragana, Katakana, Hangul) are counted character-by-character.
 * - Latin and other alphabetic/alphanumeric tokens are counted by whole words WITHOUT stripping spaces.
 */

const CJK_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const WORD_TOKEN_RE = /\b[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*\b/gu;

export interface BilingualTextMetrics {
  cjkChars: number;
  latinWords: number;
  /** Combined reading units (CJK chars + Latin words). */
  totalUnits: number;
  /** Estimated minimum on-screen seconds required to read this text comfortably. */
  readingSeconds: number;
}

export interface ReadingSpeedOptions {
  charsPerSecZh?: number;
  wordsPerSecEn?: number;
  readBufferSec?: number;
}

export const DEFAULT_READING_SPEED: Required<ReadingSpeedOptions> = {
  charsPerSecZh: 4.5,
  wordsPerSecEn: 2.8,
  readBufferSec: 1.5,
};

/**
 * Count CJK characters and Latin/alphanumeric words accurately without stripping spaces.
 */
export function countBilingualText(
  text: string,
  options: ReadingSpeedOptions = {},
): BilingualTextMetrics {
  const raw = String(text ?? "");
  const cjkMatches = raw.match(CJK_CHAR_RE);
  const cjkChars = cjkMatches ? cjkMatches.length : 0;

  // Replace CJK characters with spaces so adjacent CJK+Latin text splits cleanly into words.
  const withoutCjk = raw.replace(CJK_CHAR_RE, " ");
  const wordMatches = withoutCjk.match(WORD_TOKEN_RE);
  const latinWords = wordMatches ? wordMatches.length : 0;

  const charsPerSecZh = options.charsPerSecZh ?? DEFAULT_READING_SPEED.charsPerSecZh;
  const wordsPerSecEn = options.wordsPerSecEn ?? DEFAULT_READING_SPEED.wordsPerSecEn;
  const readBufferSec = options.readBufferSec ?? DEFAULT_READING_SPEED.readBufferSec;

  const totalUnits = cjkChars + latinWords;
  const readingSeconds =
    totalUnits === 0 ? 0 : cjkChars / charsPerSecZh + latinWords / wordsPerSecEn + readBufferSec;

  return {
    cjkChars,
    latinWords,
    totalUnits,
    readingSeconds: Math.round(readingSeconds * 100) / 100,
  };
}
