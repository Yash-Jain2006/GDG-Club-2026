import { useReducedMotion } from 'motion/react';
import { useRef, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface TiltProps {
  children: ReactNode;
  className?: string;
  max?: number;
}

export function Tilt({ children, className, max = 4 }: TiltProps) {
  const reducedMotion = useReducedMotion() ?? false;
  const card = useRef<HTMLDivElement>(null);

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const node = card.current;
    if (!node || reducedMotion || event.pointerType === 'touch') return;
    const box = node.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    node.style.setProperty('--tilt-x', `${(-y * max * 2).toFixed(2)}deg`);
    node.style.setProperty('--tilt-y', `${(x * max * 2).toFixed(2)}deg`);
  };

  const rest = () => {
    const node = card.current;
    if (!node) return;
    node.style.setProperty('--tilt-x', '0deg');
    node.style.setProperty('--tilt-y', '0deg');
  };

  return (
    <div ref={card} onPointerMove={move} onPointerLeave={rest} onPointerCancel={rest} className={cn('tilt-card', className)}>
      {children}
    </div>
  );
}
