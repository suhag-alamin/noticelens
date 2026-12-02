import type { ChatScriptEntry, Passage } from '@noticelens/shared';

export const SUGGESTED_QUESTIONS: readonly string[] = [
  'Do they require references from public sector clients?',
  'How are bids scored?',
  'What is the contract duration?',
  'Is there a budget cap?',
];

export const REFUSAL_TEXT =
  'I could not find that in this notice. I only answer from the notice text, so I will not guess. You can check the buyer documents on TED.';

export function buildChatScript(passages: readonly Passage[]): ChatScriptEntry[] {
  const [scope, eligibility, award] = passages;
  if (!scope || !eligibility || !award) return [];
  return [
    {
      question: SUGGESTED_QUESTIONS[0] ?? '',
      answer:
        'Yes. Bidders must show at least two references for comparable public sector projects from the last three years [1].',
      citations: [
        {
          n: 1,
          passageId: eligibility.id,
          quote: eligibility.translation,
          section: eligibility.section,
        },
      ],
      refused: false,
    },
    {
      question: SUGGESTED_QUESTIONS[1] ?? '',
      answer:
        'The most economically advantageous tender wins. Quality counts for 60 percent and price for 40 percent [1].',
      citations: [{ n: 1, passageId: award.id, quote: award.translation, section: award.section }],
      refused: false,
    },
    {
      question: SUGGESTED_QUESTIONS[2] ?? '',
      answer:
        'The notice describes design, development and rollout including training and documentation [1]. The exact duration is listed in the summary on the Overview tab.',
      citations: [{ n: 1, passageId: scope.id, quote: scope.translation, section: scope.section }],
      refused: false,
    },
    {
      question: SUGGESTED_QUESTIONS[3] ?? '',
      answer: REFUSAL_TEXT,
      citations: [],
      refused: true,
    },
  ];
}

export function answerFor(question: string, script: readonly ChatScriptEntry[]): ChatScriptEntry {
  const normalized = question.trim().toLowerCase();
  const exact = script.find((entry) => entry.question.toLowerCase() === normalized);
  if (exact) return exact;
  const keyword = script.find((entry) =>
    ['reference', 'score', 'scored', 'duration', 'long'].some(
      (word) =>
        normalized.includes(word) && entry.question.toLowerCase().includes(word.slice(0, 5)),
    ),
  );
  return keyword ?? { question, answer: REFUSAL_TEXT, citations: [], refused: true };
}
