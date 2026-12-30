'use client';

import { useEffect, useState } from 'react';

import { formatTimeLeft } from '@/lib/challenges/client';

/** `6d 4h left`, kept current. Not for a challenge that has expired. */
export function TimeLeft({ expiresAt }: { expiresAt: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return <span className="font-mono whitespace-nowrap">{formatTimeLeft(expiresAt, now)} left</span>;
}
