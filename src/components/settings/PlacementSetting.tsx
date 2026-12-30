import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';

export function PlacementSetting() {
  return (
    <Card>
      <h2 className="font-medium">Placement test</h2>
      <p className="text-muted mt-1 text-sm">
        About three minutes. It suggests a level for each skill and never moves you down.
      </p>
      <ButtonLink href="/placement" fullWidth variant="outline" className="mt-3">
        Take the placement test
      </ButtonLink>
    </Card>
  );
}
