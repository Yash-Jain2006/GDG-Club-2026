import type { Planet, PublicEvent } from '@shared/schemas';
import { Link } from 'react-router-dom';
import { bodyOf, orbitAngle, orbitRadius } from '@/components/solar/bodies';

interface OrbitProps {
  planets: Planet[];
  events: PublicEvent[];
}

const TILT = 0.58;
const OUTER = orbitRadius(8);
const ring = (orbit: number) => (orbitRadius(orbit) / OUTER) * 86;

export function PlanetOrbitFallback({ planets, events }: OrbitProps) {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[460px]">
      <div className="absolute left-1/2 top-1/2 size-9 -translate-x-1/2 -translate-y-1/2 rounded-full bg-g-yellow shadow-[0_0_48px_rgba(251,188,4,0.55)]" />
      {planets.map((planet) => {
        const size = ring(planet.orbit);
        const angle = orbitAngle(bodyOf(planet), 0);
        const left = 50 + Math.cos(angle) * (size / 2);
        const top = 50 - Math.sin(angle) * (size / 2) * TILT;
        const event = events.find((item) => item.planetId === planet.id);
        const label = event ? (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-panel px-2 py-0.5 text-[11px] font-semibold text-paper shadow-sm">
            <span className="size-1.5 rounded-full" style={{ backgroundColor: planet.color }} />
            {event.name}
          </span>
        ) : (
          <span className="whitespace-nowrap text-[11px] font-medium text-muted">{planet.name}</span>
        );
        const dot = (
          <span
            className="block rounded-full"
            style={{
              width: `${planet.size * 15}px`,
              height: `${planet.size * 15}px`,
              backgroundColor: planet.color,
              boxShadow: 'inset -3px -4px 8px rgba(0, 0, 0, 0.2), inset 2px 3px 6px rgba(255, 255, 255, 0.4)',
            }}
          />
        );
        return (
          <div key={planet.id}>
            <div
              className="absolute rounded-full border border-muted/30"
              style={{ width: `${size}%`, height: `${size * TILT}%`, left: `${50 - size / 2}%`, top: `${50 - (size * TILT) / 2}%` }}
            />
            <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${left}%`, top: `${top}%` }}>
              <span className="absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2">{label}</span>
              {event ? (
                <Link to={`/events/${event.slug}`} aria-label={event.name}>
                  {dot}
                </Link>
              ) : (
                dot
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
