/**
 * `safeNextPath` is a security control, not a convenience.
 *
 * An auth callback that forwards to an arbitrary URL is a phishing primitive:
 * the link is on the real domain, carries a real sign-in, and lands the user
 * wherever the attacker chose. So the hostile inputs are tested first and at
 * length, and "it passes a normal path through" is almost an afterthought.
 */

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SIGNED_IN_PATH,
  nextCookie,
  originFrom,
  safeNextPath,
  signInWithError,
} from './redirects';

describe('safeNextPath', () => {
  it('passes through a same-origin path', () => {
    expect(safeNextPath('/learn')).toBe('/learn');
    expect(safeNextPath('/drill/scale-degrees?level=4&kind=test')).toBe(
      '/drill/scale-degrees?level=4&kind=test',
    );
    expect(safeNextPath('/stats#weakest')).toBe('/stats#weakest');
  });

  it('falls back when nothing is asked for', () => {
    expect(safeNextPath(null)).toBe(DEFAULT_SIGNED_IN_PATH);
    expect(safeNextPath(undefined)).toBe(DEFAULT_SIGNED_IN_PATH);
    expect(safeNextPath('')).toBe(DEFAULT_SIGNED_IN_PATH);
  });

  it('refuses an absolute URL', () => {
    expect(safeNextPath('https://evil.example/steal')).toBe(DEFAULT_SIGNED_IN_PATH);
    expect(safeNextPath('http://evil.example')).toBe(DEFAULT_SIGNED_IN_PATH);
  });

  it('refuses a protocol-relative URL', () => {
    // The dangerous one: it starts with a slash, so a naive `startsWith('/')`
    // check waves it through, and the browser reads it as another origin.
    expect(safeNextPath('//evil.example')).toBe(DEFAULT_SIGNED_IN_PATH);
    expect(safeNextPath('//evil.example/path')).toBe(DEFAULT_SIGNED_IN_PATH);
  });

  it('refuses a backslash-prefixed path', () => {
    // Some parsers normalise `/\` to `//`, which is the case above again.
    expect(safeNextPath('/\\evil.example')).toBe(DEFAULT_SIGNED_IN_PATH);
  });

  it('refuses a scheme that is not http', () => {
    expect(safeNextPath('javascript:alert(1)')).toBe(DEFAULT_SIGNED_IN_PATH);
    expect(safeNextPath('data:text/html,<script>alert(1)</script>')).toBe(DEFAULT_SIGNED_IN_PATH);
    expect(safeNextPath('mailto:someone@example.com')).toBe(DEFAULT_SIGNED_IN_PATH);
  });

  it('refuses a bare relative path', () => {
    // Harmless in itself, but it is not what the callers build URLs from, and
    // allowing it would mean reasoning about the base path too.
    expect(safeNextPath('learn')).toBe(DEFAULT_SIGNED_IN_PATH);
    expect(safeNextPath('../admin')).toBe(DEFAULT_SIGNED_IN_PATH);
  });
});

describe('originFrom', () => {
  it('uses the request origin when there is no proxy', () => {
    const request = new Request('https://overtone.app/auth/callback?code=x');
    expect(originFrom(request)).toBe('https://overtone.app');
  });

  it('prefers the forwarded host behind a proxy', () => {
    // On Vercel the request arrives at an internal host, so a redirect built
    // from `request.url` would point somewhere the browser cannot resolve.
    const request = new Request('https://internal-host.vercel.internal/auth/callback', {
      headers: { 'x-forwarded-host': 'overtone.app', 'x-forwarded-proto': 'https' },
    });
    expect(originFrom(request)).toBe('https://overtone.app');
  });

  it('assumes https when the proxy does not say', () => {
    const request = new Request('http://internal/auth/callback', {
      headers: { 'x-forwarded-host': 'overtone.app' },
    });
    expect(originFrom(request)).toBe('https://overtone.app');
  });

  it('keeps http when the proxy says so, for local development', () => {
    const request = new Request('http://internal/auth/callback', {
      headers: { 'x-forwarded-host': 'localhost:3000', 'x-forwarded-proto': 'http' },
    });
    expect(originFrom(request)).toBe('http://localhost:3000');
  });
});

describe('signInWithError', () => {
  it('carries the message back to the form', () => {
    const url = new URL(signInWithError('https://overtone.app', 'That link expired.'));
    expect(url.pathname).toBe('/auth/sign-in');
    expect(url.searchParams.get('error')).toBe('That link expired.');
    expect(url.searchParams.has('next')).toBe(false);
  });

  it('preserves a destination worth returning to', () => {
    const url = new URL(signInWithError('https://overtone.app', 'Nope', '/stats'));
    expect(url.searchParams.get('next')).toBe('/stats');
  });

  it('omits a destination that is only the default', () => {
    const url = new URL(signInWithError('https://overtone.app', 'Nope', '/'));
    expect(url.searchParams.has('next')).toBe(false);
  });
});

describe('safeNextPath, against what a browser strips', () => {
  it.each([
    '/.//evil.example',
    '/..//evil.example',
    '/%2e%2e//evil.example',
    '/x/..//evil.example',
  ])('refuses %s, which folds to another site', (path) => {
    expect(safeNextPath(path)).toBe(DEFAULT_SIGNED_IN_PATH);
  });

  it.each(['/\t/evil.example', '/\n/evil.example', '/\r\n/evil.example', '/\t\\evil.example'])(
    'refuses %j',
    (path) => {
      expect(safeNextPath(path)).toBe(DEFAULT_SIGNED_IN_PATH);
    },
  );
});

describe('nextCookie', () => {
  it('remembers a destination for as long as the link lasts', () => {
    expect(nextCookie('/challenge/abc?x=1', true)).toBe(
      'overtone-next=%2Fchallenge%2Fabc%3Fx%3D1; Path=/auth; Max-Age=3600; SameSite=Lax; Secure',
    );
  });

  it('forgets an earlier one when there is nowhere to go back to', () => {
    expect(nextCookie('/', false)).toContain('Max-Age=0');
  });
});
