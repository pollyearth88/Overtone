import { Button } from './Button';
import { Card } from './Card';

/** Where a list would be, when it couldn't be read. */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Card className="flex flex-col items-start gap-3">
      <p role="alert" className="text-sm">
        {what} didn’t load. Check your connection and try again.
      </p>
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </Card>
  );
}
