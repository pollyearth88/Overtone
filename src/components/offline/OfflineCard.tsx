import type { ReactNode } from 'react';
import Link from 'next/link';

import { Card } from '@/components/ui/Card';

/** In place of something that can't work without a connection. */
export function OfflineCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="font-medium">{title}</h2>
      <p className="text-muted mt-1 text-sm">{children}</p>
      <Link
        href="/practice"
        className="border-border hover:bg-track/60 rounded-control mt-3 inline-flex min-h-11 items-center border px-4 text-[15px] font-medium"
      >
        Go to Practice
      </Link>
    </Card>
  );
}
