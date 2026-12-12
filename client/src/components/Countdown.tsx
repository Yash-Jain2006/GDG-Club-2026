import { useEffect, useRef, useState } from 'react';
import { countdownTo, pad } from '@/lib/format';

interface CountdownProps {
  target: string;
  onDone?: () => void;
  compact?: boolean;
}

export function Countdown({ target, onDone, compact = false }: CountdownProps) {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  const parts = countdownTo(target, now);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (parts.done && !fired.current) {
      fired.current = true;
      onDone?.();
    }
  }, [parts.done, onDone]);

  const cells: [string, number][] = [
    ['Days', parts.days],
    ['Hours', parts.hours],
    ['Mins', parts.minutes],
    ['Secs', parts.seconds],
  ];

  if (compact) {
    return (
      <span className="font-mono text-sm font-bold tabular-nums text-link">
        {parts.days > 0 ? `${parts.days}d ` : ''}
        {pad(parts.hours)}:{pad(parts.minutes)}:{pad(parts.seconds)}
      </span>
    );
  }

  return (
    <div className="grid grid-cols-4 divide-x divide-line rounded-2xl border border-line bg-panel py-3" role="timer" aria-label="Time until the details are revealed">
      {cells.map(([label, value]) => (
        <div key={label} className="px-2 text-center">
          <div className="font-display text-2xl font-bold tabular-nums leading-none text-paper sm:text-3xl">
            <span key={value} className="tick inline-block">
              {pad(value)}
            </span>
          </div>
          <div className="eyebrow mt-1.5 text-[10px]">{label}</div>
        </div>
      ))}
    </div>
  );
}
