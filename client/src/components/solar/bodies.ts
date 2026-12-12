import type { Planet } from '@shared/schemas';
import * as THREE from 'three';

export const EARTH_YEAR = 28; // seconds one Earth orbit takes on screen
export const EARTH_DAY = 6; // seconds one Earth turn takes on screen

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export interface Body {
  radius: number;
  orbit: number;
  period: number; // in Earth years
  tilt: number; // axial tilt
  spin: number; // turns per Earth turn; negative is retrograde
  inclination: number; // tilt of the orbit against the ecliptic
  node: number; // where that tilt pivots
  phase: number; // where the body starts
  reach: number; // how far beyond the surface the rings or glow extend, in radii
}

interface Motion {
  reach: number;
  period: number;
  tilt: number;
  spin: number;
  inclination: number;
  node: number;
  phase: number;
}

// Distances are compressed so the whole system fits one frame. The order is the real one,
// with a dedicated gap between Mars (6.2) and Jupiter (8.8) for the Asteroid Belt.
export const ORBITS = [0, 2.5, 3.6, 4.9, 6.2, 8.8, 11.4, 13.8, 15.6];

// Real orbital periods, axial tilts and orbital inclinations. The two slow rotators are nudged up so their turn can be seen.
const SOLAR: Record<string, Motion> = {
  mercury: { reach: 1, period: 0.2408, tilt: 0.03 * DEG, spin: 0.13, inclination: 7.0 * DEG, node: 48.3 * DEG, phase: 0.6 },
  venus: { reach: 1, period: 0.6152, tilt: 2.6 * DEG, spin: -0.064, inclination: 3.39 * DEG, node: 76.7 * DEG, phase: 2.4 },
  earth: { reach: 1, period: 1, tilt: 23.44 * DEG, spin: 1, inclination: 0, node: 0, phase: 4.1 },
  mars: { reach: 1, period: 1.8808, tilt: 25.19 * DEG, spin: 0.985, inclination: 1.85 * DEG, node: 49.6 * DEG, phase: 5.3 },
  jupiter: { reach: 1, period: 11.862, tilt: 3.13 * DEG, spin: 2.4, inclination: 1.3 * DEG, node: 100.5 * DEG, phase: 1.3 },
  saturn: { reach: 2, period: 29.457, tilt: 26.73 * DEG, spin: 2.25, inclination: 2.49 * DEG, node: 113.7 * DEG, phase: 3.3 },
  uranus: { reach: 2, period: 84.01, tilt: 97.77 * DEG, spin: 1.39, inclination: 0.77 * DEG, node: 74.0 * DEG, phase: 0.2 },
  neptune: { reach: 1, period: 164.8, tilt: 28.32 * DEG, spin: 1.49, inclination: 1.77 * DEG, node: 131.8 * DEG, phase: 2.9 },
};

export function orbitRadius(orbit: number): number {
  const last = ORBITS.length - 1;
  return ORBITS[orbit] ?? ORBITS[last] + (orbit - last) * 1.3;
}

export function bodyOf(planet: Planet): Body {
  const orbit = orbitRadius(planet.orbit);
  const radius = planet.size * 0.5;
  const known = SOLAR[planet.id];
  if (known) return { radius, orbit, ...known };
  // Anything the club adds follows Kepler's third law on the distances drawn here.
  return {
    radius,
    orbit,
    period: (orbit / ORBITS[3]) ** 1.5,
    tilt: 0.35,
    spin: 0.6,
    inclination: 0.03,
    node: planet.orbit * 0.7,
    phase: planet.orbit * 1.9,
    reach: 1,
  };
}

export function orbitAngle(body: Body, time: number): number {
  const effectivePeriod = body.period <= 1 ? body.period : body.period ** 0.52;
  return body.phase + (time * TAU) / (EARTH_YEAR * effectivePeriod);
}

// Seen from above the north pole every planet travels counter-clockwise.
export function orbitPointAt(body: Body, angle: number, out: THREE.Vector3): THREE.Vector3 {
  const x = Math.cos(angle) * body.orbit;
  const z = -Math.sin(angle) * body.orbit;
  const c = Math.cos(body.node);
  const s = Math.sin(body.node);
  const x1 = x * c - z * s;
  const z1 = x * s + z * c;
  const z2 = z1 * Math.cos(body.inclination);
  return out.set(x1 * c + z2 * s, -z1 * Math.sin(body.inclination), -x1 * s + z2 * c);
}

export function orbitPoint(body: Body, time: number, out: THREE.Vector3): THREE.Vector3 {
  return orbitPointAt(body, orbitAngle(body, time), out);
}
