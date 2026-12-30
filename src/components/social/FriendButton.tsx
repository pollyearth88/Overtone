import { Button, type ButtonProps } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

/**
 * A button that ignores presses while its work is under way. `aria-disabled`
 * rather than `disabled`, which would drop keyboard focus halfway through.
 */
export function FriendButton({
  busy = false,
  onClick,
  className,
  ...props
}: ButtonProps & { busy?: boolean }) {
  return (
    <Button
      {...props}
      aria-disabled={busy || undefined}
      onClick={(event) => {
        if (busy) event.preventDefault();
        else onClick?.(event);
      }}
      className={cn('aria-disabled:cursor-not-allowed aria-disabled:opacity-50', className)}
    />
  );
}
