import { BookIcon, CardsIcon, ChartIcon, TargetIcon, TrophyIcon, type IconProps } from './icons';

export interface Tab {
  href: string;
  label: string;
  /** The full name, when `label` is shortened to fit the tab bar. Must contain `label`. */
  name?: string;
  Icon: (props: IconProps) => React.JSX.Element;
  /** Screens elsewhere in the address that belong to this tab. */
  also?: readonly string[];
}

/** The main screens, for the phone's tab bar and the desktop's side navigation. */
export const TABS: readonly Tab[] = [
  { href: '/learn', label: 'Learn', Icon: BookIcon, also: ['/listen'] },
  { href: '/practice', label: 'Practice', Icon: TargetIcon, also: ['/drill', '/placement'] },
  { href: '/chord-flashcards', label: 'Flashcards', name: 'Chord Flashcards', Icon: CardsIcon },
  {
    href: '/play',
    label: 'Play',
    Icon: TrophyIcon,
    also: ['/leaderboard', '/challenge', '/daily'],
  },
  { href: '/stats', label: 'Stats', Icon: ChartIcon },
];

export function isActiveTab({ href, also = [] }: Tab, pathname: string): boolean {
  return [href, ...also].some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
