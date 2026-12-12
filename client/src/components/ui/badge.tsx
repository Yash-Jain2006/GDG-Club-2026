import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = cva('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold', {
  variants: {
    variant: {
      default: 'border-g-yellow/40 bg-g-yellow-soft text-g-yellow-dark',
      blue: 'border-g-blue/30 bg-g-blue-soft text-g-blue-dark',
      red: 'border-g-red/30 bg-g-red-soft text-g-red-dark',
      green: 'border-g-green/30 bg-g-green-soft text-g-green-dark',
      outline: 'border-line bg-transparent text-muted',
      muted: 'border-line bg-panel-2 text-muted',
    },
  },
  defaultVariants: { variant: 'default' },
});

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
