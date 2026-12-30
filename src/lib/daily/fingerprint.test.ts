import { createHash } from 'node:crypto';

import { expect, it } from 'vitest';

import type { ModeId } from '../modes/types';
import { scoreAttempt } from '../ranked/score';
import { minimumResponseMs } from '../ranked/timing';
import { dailyQuestions } from './challenge';

/**
 * What one seed comes to, for every mode and level the daily uses.
 *
 * A failure here is not necessarily a bug. It means that deploying this change
 * alters today's questions or scores for anyone partway through, and every open
 * friend challenge with them. If that is intended, update the numbers.
 */
const EXPECTED: [
  mode: ModeId,
  level: number,
  questions: string,
  score: number,
  medianMs: number,
][] = [
  ['scaleDegrees', 1, '1a43eae0c14d1729', 521, 4200],
  ['scaleDegrees', 2, '2bfb0859518ca67f', 521, 4200],
  ['scaleDegrees', 3, 'd993ddbf809d6abc', 521, 4200],
  ['intervals', 1, 'f564cb020ef8ed9e', 521, 5200],
  ['intervals', 2, 'd8f65d1007d6dc34', 521, 5200],
  ['intervals', 3, 'd9a1e59bd8d2fbae', 521, 5200],
  ['chords', 1, '9922ce3568796461', 521, 4200],
  ['chords', 2, '97261e7014ce32e3', 521, 4200],
  ['chords', 3, 'ba240952e064a63c', 521, 4200],
  ['progressions', 1, '441fc729a9e15364', 806, 7501],
  ['progressions', 2, '91c6e2cc0cb69820', 806, 7501],
  ['progressions', 3, '8decc4b8885f31ef', 806, 7501],
  ['dictation', 1, 'ba3279439894e613', 774, 5440],
  ['dictation', 2, '0a2bdce0ea5f3f4b', 819, 6370],
  ['dictation', 3, '94c430b59cdf7617', 819, 6370],
];

it.each(EXPECTED)('asks and scores the same %s set at level %i', (mode, level, hash, score, ms) => {
  const questions = dailyQuestions({
    date: '2026-12-29',
    mode,
    level,
    seed: 'daily-fingerprint',
    questionCount: 10,
  });
  expect(createHash('sha256').update(JSON.stringify(questions)).digest('hex').slice(0, 16)).toBe(
    hash,
  );

  // Every third question wrong in its first part, each a little slower than the last.
  const answers = questions.map((question, index) => {
    const correct = question.parts?.map((part) => part.correctChoiceId) ?? [
      question.correctChoiceId,
    ];
    const other = question.choices.find((choice) => choice.id !== correct[0])!.id;
    return {
      chosen: index % 3 === 0 ? [other, ...correct.slice(1)] : correct,
      responseMs: minimumResponseMs(question) + index * 900,
    };
  });
  expect(scoreAttempt(questions, answers)).toMatchObject({ score, medianMs: ms });
});
