import Link from 'next/link';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

export function PlacementSetting() {
  return (
    <Card>
      <h2 className="font-medium">Placement test</h2>
      <p className="text-muted mt-1 text-sm">
        About three minutes. It suggests a level for each skill and never moves you down.
      </p>
      <Link href="/placement" className="mt-3 block">
        <Button fullWidth variant="outline">
          Take the placement test
        </Button>
      </Link>
    </Card>
  );
}
