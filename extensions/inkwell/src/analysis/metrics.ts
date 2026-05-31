export interface ManuscriptMetrics {
  words: number;
  sentences: number;
  paragraphs: number;
  avgSentenceLength: number;
  sentenceLengthStdDev: number;
  dialogueWords: number;
  dialogueRatio: number;
  longestSentence: number;
  shortestSentence: number;
  adverbCount: number;
  passiveHints: number;
  fillerWordCount: number;
  readingTimeMinutes: number;
}

const FILLER_WORDS = new Set([
  'just', 'really', 'very', 'quite', 'rather', 'somewhat', 'somehow',
  'actually', 'basically', 'literally', 'simply', 'merely',
  'started to', 'began to', 'seemed to'
]);

const PASSIVE_HINTS = /\b(was|were|been|being|is|are|be)\s+\w+ed\b/gi;

export function countWords(text: string): number {
  const stripped = text.replace(/[#*_>`~\-]/g, ' ');
  const matches = stripped.match(/\b[\p{L}'\-]+\b/gu);
  return matches ? matches.length : 0;
}

export function computeMetrics(text: string): ManuscriptMetrics {
  const stripped = stripMarkdown(text);
  const words = countWords(stripped);

  const sentences = stripped
    .split(/(?<=[.!?])(?:\s+|$)/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
  const sentenceLengths = sentences.map(s => countWords(s));
  const avg = sentenceLengths.length ? sentenceLengths.reduce((a, b) => a + b, 0) / sentenceLengths.length : 0;
  const variance = sentenceLengths.length
    ? sentenceLengths.reduce((acc, n) => acc + (n - avg) ** 2, 0) / sentenceLengths.length
    : 0;
  const stdDev = Math.sqrt(variance);

  const paragraphs = stripped.split(/\n\s*\n/).filter(p => p.trim().length > 0).length;

  // Dialogue: anything inside double quotes (straight or curly)
  const dialogueMatches = stripped.match(/[""][^""\n]+[""]/g) || [];
  const dialogueText = dialogueMatches.join(' ');
  const dialogueWords = countWords(dialogueText);
  const dialogueRatio = words > 0 ? dialogueWords / words : 0;

  const adverbCount = (stripped.match(/\b\w+ly\b/gi) || []).length;
  const passiveHints = (stripped.match(PASSIVE_HINTS) || []).length;

  let fillerCount = 0;
  const lower = stripped.toLowerCase();
  for (const w of FILLER_WORDS) {
    const re = new RegExp(`\\b${w.replace(/ /g, '\\s+')}\\b`, 'g');
    fillerCount += (lower.match(re) || []).length;
  }

  return {
    words,
    sentences: sentences.length,
    paragraphs,
    avgSentenceLength: avg,
    sentenceLengthStdDev: stdDev,
    dialogueWords,
    dialogueRatio,
    longestSentence: sentenceLengths.length ? Math.max(...sentenceLengths) : 0,
    shortestSentence: sentenceLengths.length ? Math.min(...sentenceLengths) : 0,
    adverbCount,
    passiveHints,
    fillerWordCount: fillerCount,
    readingTimeMinutes: words / 250
  };
}

export function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]*`/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s+/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1');
}
