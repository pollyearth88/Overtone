import type { ComponentProps } from 'react';
import Link from 'next/link';

import { buttonClass, type ButtonSize, type ButtonVariant } from './Button';

/** A link that looks like a button. One element, so one Tab stop. */
export function ButtonLink({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className,
  ...props
}: ComponentProps<typeof Link> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}) {
  return <Link className={buttonClass({ variant, size, fullWidth, className })} {...props} />;
}
