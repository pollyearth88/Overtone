import {
  InvalidSubmissionError,
  parseAnswers,
  strictRecord,
  type AttemptAnswer,
} from '../ranked/score';

export interface DailySubmission {
  date: string;
  answers: AttemptAnswer[];
}

/** Checks the shape of what the app posts to `/api/daily/submit`. */
export function parseSubmission(body: unknown): DailySubmission {
  const { date, answers } = strictRecord(body, 'The submission', ['date', 'answers']);
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new InvalidSubmissionError('date is not a date');
  }
  return { date, answers: parseAnswers(answers) };
}
