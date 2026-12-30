import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import AboutPage from '@/app/about/page';
import PrivacyPage from '@/app/privacy/page';
import TermsPage from '@/app/terms/page';
import { SAMPLES } from '@/lib/legal/credits';
import { ACCOUNT_DATA, DEVICE_DATA } from '@/lib/legal/data';
import { CONTACT_EMAIL, JURISDICTION, MINIMUM_AGE, OPERATOR } from '@/lib/legal/placeholders';

const text = () => screen.getByRole('main').textContent ?? '';

describe.each([
  ['Privacy policy', PrivacyPage, [OPERATOR, CONTACT_EMAIL, MINIMUM_AGE]],
  ['Terms', TermsPage, [OPERATOR, CONTACT_EMAIL, MINIMUM_AGE, JURISDICTION]],
] as const)('%s', (title, Page, placeholders) => {
  it('has one h1, the draft notice, the date and its placeholders', () => {
    render(<Page />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(within(screen.getByRole('note')).getByText('Draft for review')).toBeInTheDocument();
    expect(screen.getByText('December 30, 2026')).toBeInTheDocument();
    for (const placeholder of placeholders) expect(text()).toContain(placeholder);
  });

  it('links every line of the contents to a heading', () => {
    render(<Page />);
    const links = within(screen.getByRole('navigation', { name: 'On this page' })).getAllByRole(
      'link',
    );
    expect(links.length).toBeGreaterThan(5);
    for (const link of links) {
      const target = document.getElementById(link.getAttribute('href')?.slice(1) ?? '');
      expect(target?.textContent).toBe(link.textContent);
    }
  });
});

describe('Privacy policy', () => {
  it('describes everything on the lists', () => {
    render(<PrivacyPage />);
    for (const { what } of [...ACCOUNT_DATA, ...DEVICE_DATA]) expect(text()).toContain(what);
  });
});

describe('About', () => {
  it('has one h1, a contact, and a linked source for every instrument', () => {
    render(<AboutPage />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByText('Draft for review')).not.toBeInTheDocument();
    expect(text()).toContain(CONTACT_EMAIL);
    for (const { source } of SAMPLES) {
      expect(screen.getAllByRole('link', { name: source.name })[0]).toHaveAttribute(
        'href',
        source.url,
      );
    }
    expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms');
  });
});
