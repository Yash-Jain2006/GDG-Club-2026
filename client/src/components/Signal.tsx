import { cn } from '@/lib/utils';

interface SignalProps {
  color?: string;
  className?: string;
}

// A small live dot: the outer ring keeps pulsing outward, so a classified item reads as "incoming".
export function Signal({ color = '#fbbc04', className }: SignalProps) {
  return (
    <span className={cn('relative flex size-1.5 shrink-0', className)} aria-hidden="true">
      <span className="absolute inline-flex size-full animate-ping rounded-full opacity-75" style={{ backgroundColor: color }} />
      <span className="relative inline-flex size-full rounded-full" style={{ backgroundColor: color }} />
    </span>
  );
}
