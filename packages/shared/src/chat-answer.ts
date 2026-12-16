import type { CitationDto } from './dto/chat';
import { CHAT_HISTORY_MESSAGES } from './schemas/chat';

export const CHAT_REFUSAL_TEXT = 'The notice does not say. Check the documents on TED.';

const REFUSAL_PHRASE = 'the notice does not say';
export const CITATION_MARKER = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
const SENTENCE_BREAK = /(?<=[.!?])\s+|\n+/;
const MIN_WORD_LENGTH = 4;
const MAX_QUOTE_CHARS = 240;

export interface ChatChunk {
  id: string;
  section: string;
  content: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export function isRefusalAnswer(text: string): boolean {
  return text.toLowerCase().replace(/\s+/g, ' ').includes(REFUSAL_PHRASE);
}

function words(text: string): Set<string> {
  const found = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(found.filter((word) => word.length >= MIN_WORD_LENGTH));
}

function sentencesOf(text: string): string[] {
  return text
    .split(SENTENCE_BREAK)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

function claimAround(answer: string, index: number): string {
  const parts: Array<{ text: string; start: number }> = [];
  let offset = 0;
  for (const text of answer.split(/(?<=[.!?])\s+/)) {
    const start = answer.indexOf(text, offset);
    parts.push({ text, start });
    offset = start + text.length;
  }
  const at = parts.findIndex(
    (part) => index >= part.start && index <= part.start + part.text.length,
  );
  if (at < 0) return answer;
  const strip = (text: string): string => text.replace(CITATION_MARKER, '').trim();
  const current = strip(parts[at]?.text ?? '');
  if (current === '' && at > 0) return strip(parts[at - 1]?.text ?? '');
  return current;
}

function bestSentence(content: string, claim: string): string {
  const candidates = sentencesOf(content);
  const claimWords = words(claim);
  let best = candidates[0] ?? content.trim();
  let bestScore = 0;
  for (const sentence of candidates) {
    const sentenceWords = words(sentence);
    let score = 0;
    for (const word of claimWords) if (sentenceWords.has(word)) score += 1;
    if (score > bestScore) {
      best = sentence;
      bestScore = score;
    }
  }
  return best.slice(0, MAX_QUOTE_CHARS).trim();
}

export function mapCitations(answer: string, chunks: readonly ChatChunk[]): CitationDto[] {
  const citations: CitationDto[] = [];
  const seen = new Set<number>();
  for (const match of answer.matchAll(CITATION_MARKER)) {
    const claim = claimAround(answer, match.index ?? 0);
    for (const raw of (match[1] ?? '').split(',')) {
      const n = Number(raw.trim());
      const chunk = chunks[n - 1];
      if (!chunk || seen.has(n)) continue;
      seen.add(n);
      citations.push({
        n,
        passageId: chunk.id,
        quote: bestSentence(chunk.content, claim),
        section: chunk.section,
      });
    }
  }
  return citations;
}

export function buildChatHistory(turns: readonly ChatTurn[]): string {
  const recent = turns.slice(-CHAT_HISTORY_MESSAGES);
  if (recent.length === 0) return 'none';
  return recent.map((turn) => `${turn.role}: ${turn.text.replace(/\s+/g, ' ').trim()}`).join('\n');
}

export interface SuggestionInput {
  duration: string | null;
  awardCriteria: string | null;
  keyDates: readonly { label: string }[];
  eligibility: readonly string[];
}

const MAX_SUGGESTIONS = 4;

export function suggestedQuestions(input: SuggestionInput): string[] {
  const questions: string[] = [];
  if (input.awardCriteria) questions.push('How are bids scored?');
  if (input.eligibility.length > 0)
    questions.push('Which eligibility requirements must a bidder meet?');
  if (input.duration) questions.push('How long does the contract run?');
  if (input.keyDates.some((date) => /question|clarif/i.test(date.label))) {
    questions.push('Until when can bidders ask clarification questions?');
  }
  const fallbacks = [
    'What does the buyer want delivered?',
    'What is the deadline for submitting a bid?',
    'Is there a budget cap?',
    'Which documents must be submitted with the bid?',
  ];
  for (const question of fallbacks) {
    if (questions.length >= 3) break;
    questions.push(question);
  }
  return [...new Set(questions)].slice(0, MAX_SUGGESTIONS);
}
