'use client';

import { useSearchParams } from 'next/navigation';

import { ListenMode } from './ListenMode';
import { parseLevel } from '@/lib/modes/scaleDegrees';

export function ListenRoute() {
  return <ListenMode level={parseLevel(useSearchParams().get('level') ?? undefined)} />;
}
