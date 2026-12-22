import { describe, expect, it } from 'vitest';
import { greetingFor, mockHome } from './home';

describe('greetingFor', () => {
  it('greets by time of day', () => {
    expect(greetingFor(new Date(2026, 9, 12, 7, 0))).toBe('Good morning');
    expect(greetingFor(new Date(2026, 9, 12, 13, 30))).toBe('Good afternoon');
    expect(greetingFor(new Date(2026, 9, 12, 21, 15))).toBe('Good evening');
  });

  it('switches on the hour boundaries', () => {
    expect(greetingFor(new Date(2026, 9, 12, 11, 59))).toBe('Good morning');
    expect(greetingFor(new Date(2026, 9, 12, 12, 0))).toBe('Good afternoon');
    expect(greetingFor(new Date(2026, 9, 12, 17, 59))).toBe('Good afternoon');
    expect(greetingFor(new Date(2026, 9, 12, 18, 0))).toBe('Good evening');
  });
});

describe('mockHome', () => {
  it('matches the spec: the daily challenge is 10 questions', () => {
    expect(mockHome.daily.questionCount).toBe(10);
  });
});
