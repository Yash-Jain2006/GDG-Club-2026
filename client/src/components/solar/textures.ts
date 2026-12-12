import type { Planet } from '@shared/schemas';
import * as THREE from 'three';

const W = 512;
const H = 256;

export interface Surface {
  map: THREE.Texture;
  clouds: THREE.Texture | null;
  glow: THREE.Texture | null;
  atmosphere: string | null;
  haze: number;
  ring: 'saturn' | 'uranus' | null;
  roughness: number;
}

type Random = () => number;
type Ctx = CanvasRenderingContext2D;

const ROUGHNESS: Record<Planet['texture'], number> = { gas: 0.92, rocky: 0.96, ice: 0.4, lava: 0.82, ocean: 0.5, circuit: 0.56 };

export function seeded(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shade(hex: string, amount: number): string {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const part = (value >> shift) & 255;
    const mixed = amount < 0 ? part * (1 + amount) : part + (255 - part) * amount;
    return Math.round(Math.max(0, Math.min(255, mixed)))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

function rgba(hex: string, alpha: number): string {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha.toFixed(3)})`;
}

function makeCanvas(): { canvas: HTMLCanvasElement; ctx: Ctx | null } {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  return { canvas, ctx: canvas.getContext('2d') };
}

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// A soft patch that wraps around the left and right edges, so the map has no seam. `core` keeps the middle solid.
function blotch(ctx: Ctx, x: number, y: number, rx: number, ry: number, colour: string, alpha: number, core = 0): void {
  for (const shift of [-W, 0, W]) {
    const cx = x + shift;
    if (cx + rx < 0 || cx - rx > W) continue;
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(1, ry / rx);
    const patch = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    patch.addColorStop(0, rgba(colour, alpha));
    if (core > 0) patch.addColorStop(core, rgba(colour, alpha));
    patch.addColorStop(1, rgba(colour, 0));
    ctx.fillStyle = patch;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  }
}

function crater(ctx: Ctx, x: number, y: number, r: number, floor: string, rim: string): void {
  for (const shift of [-W, 0, W]) {
    const cx = x + shift;
    if (cx + r < 0 || cx - r > W) continue;
    ctx.fillStyle = floor;
    ctx.beginPath();
    ctx.arc(cx, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rim;
    ctx.lineWidth = Math.max(0.6, r * 0.24);
    ctx.beginPath();
    ctx.arc(cx, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// A wavy line across the whole map. Whole waves keep the two ends at the same height.
function streak(ctx: Ctx, y0: number, phase: number, amp: number, waves: number, colour: string, alpha: number, width: number): void {
  ctx.strokeStyle = rgba(colour, alpha);
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) {
    const y = y0 + Math.sin((x / W) * Math.PI * 2 * waves + phase) * amp;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function polarCap(ctx: Ctx, top: boolean, height: number, colour: string, random: Random): void {
  const phase = random() * 6.28;
  const edge = (x: number) => height * (1 + 0.3 * Math.sin((x / W) * Math.PI * 2 * 3 + phase)) + (random() - 0.5) * height * 0.3;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, top ? 0 : H);
  for (let x = 0; x <= W; x += 8) ctx.lineTo(x, top ? edge(x) : H - edge(x));
  ctx.lineTo(W, top ? 0 : H);
  ctx.closePath();
  ctx.fill();
}

type Band = [number, number, string];

// Horizontal belts with rippled edges, as on a gas giant.
function bands(ctx: Ctx, stops: Band[], amplitude: number, random: Random): void {
  for (const [from, to, colour] of stops) {
    const phase = random() * 6.28;
    const waves = 1 + Math.floor(random() * 3);
    const amp = amplitude * (0.6 + random() * 0.8);
    const top = (x: number) => from * H + Math.sin((x / W) * Math.PI * 2 * waves + phase) * amp;
    const bottom = (x: number) => to * H + Math.sin((x / W) * Math.PI * 2 * waves + phase + 1.7) * amp;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, top(0));
    for (let x = 4; x <= W; x += 4) ctx.lineTo(x, top(x));
    for (let x = W; x >= 0; x -= 4) ctx.lineTo(x, bottom(x));
    ctx.closePath();
    ctx.fill();
  }
}

function polarShade(ctx: Ctx, colour: string, alpha: number, height: number): void {
  for (const [y0, y1] of [
    [0, height],
    [H, H - height],
  ]) {
    const fade = ctx.createLinearGradient(0, y0, 0, y1);
    fade.addColorStop(0, rgba(colour, alpha));
    fade.addColorStop(1, rgba(colour, 0));
    ctx.fillStyle = fade;
    ctx.fillRect(0, Math.min(y0, y1), W, height);
  }
}

function paintMercury(ctx: Ctx, random: Random): void {
  ctx.fillStyle = '#8b8882';
  ctx.fillRect(0, 0, W, H);
  for (let index = 0; index < 46; index += 1) {
    blotch(ctx, random() * W, random() * H, 18 + random() * 56, 8 + random() * 24, random() > 0.5 ? '#6b6863' : '#aaa7a0', 0.1 + random() * 0.18);
  }
  for (let index = 0; index < 90; index += 1) {
    const r = 1.5 + random() ** 2 * 9;
    crater(ctx, random() * W, 14 + random() * (H - 28), r, rgba('#55524d', 0.35 + random() * 0.3), rgba('#c8c5bd', 0.32));
  }
}

function paintVenus(ctx: Ctx, random: Random): void {
  ctx.fillStyle = '#e2c98f';
  ctx.fillRect(0, 0, W, H);
  for (let index = 0; index < 36; index += 1) {
    blotch(ctx, random() * W, random() * H, 40 + random() * 110, 10 + random() * 26, random() > 0.45 ? '#f3e6c2' : '#c59d58', 0.12 + random() * 0.2);
  }
  for (let index = 0; index < 22; index += 1) {
    streak(ctx, random() * H, random() * 6.28, 4 + random() * 6, 1 + (index % 3), random() > 0.5 ? '#b98d48' : '#f6ead0', 0.1 + random() * 0.18, 1.5 + random() * 4);
  }
}

function paintEarth(ctx: Ctx, random: Random): void {
  ctx.fillStyle = '#17489a';
  ctx.fillRect(0, 0, W, H);
  for (let index = 0; index < 20; index += 1) blotch(ctx, random() * W, random() * H, 40 + random() * 90, 18 + random() * 44, '#0e2f6c', 0.22 + random() * 0.25);
  for (let index = 0; index < 12; index += 1) blotch(ctx, random() * W, random() * H, 30 + random() * 60, 12 + random() * 26, '#2a6cc6', 0.16 + random() * 0.2);
  const land = ['#3d7a3c', '#4c8a45', '#7c8f45', '#a58b58'];
  for (let index = 0; index < 9; index += 1) {
    const cx = random() * W;
    const cy = H * (0.2 + random() * 0.6);
    const size = 15 + random() * 24;
    const colour = land[Math.floor(random() * land.length)];
    for (let patch = 0; patch < 8; patch += 1) {
      blotch(ctx, cx + (random() - 0.5) * size * 1.9, cy + (random() - 0.5) * size * 1.2, size * (0.45 + random() * 0.6), size * (0.3 + random() * 0.4), colour, 0.96, 0.6);
    }
    blotch(ctx, cx + (random() - 0.5) * size, cy + (random() - 0.5) * size * 0.6, size * 0.5, size * 0.3, '#c4a66c', 0.5, 0.4);
  }
  polarCap(ctx, true, 20, '#f3f7fa', random);
  polarCap(ctx, false, 18, '#f3f7fa', random);
}

function paintClouds(ctx: Ctx, random: Random): void {
  for (let index = 0; index < 34; index += 1) blotch(ctx, random() * W, random() * H, 26 + random() * 80, 5 + random() * 14, '#ffffff', 0.3 + random() * 0.5);
  for (let index = 0; index < 12; index += 1) streak(ctx, random() * H, random() * 6.28, 3 + random() * 6, 1 + (index % 3), '#ffffff', 0.2 + random() * 0.3, 2 + random() * 5);
}

function paintMars(ctx: Ctx, random: Random): void {
  ctx.fillStyle = '#bf5a2d';
  ctx.fillRect(0, 0, W, H);
  for (let index = 0; index < 22; index += 1) blotch(ctx, random() * W, random() * H, 30 + random() * 70, 14 + random() * 30, '#7a3419', 0.2 + random() * 0.2);
  for (let index = 0; index < 16; index += 1) blotch(ctx, random() * W, random() * H, 24 + random() * 60, 10 + random() * 24, '#dc9362', 0.15 + random() * 0.15);
  blotch(ctx, W * 0.36, H * 0.53, 62, 4, '#5e2813', 0.5, 0.6);
  for (let index = 0; index < 30; index += 1) {
    const r = 1.5 + random() ** 2 * 5;
    crater(ctx, random() * W, 16 + random() * (H - 32), r, rgba('#6e2f17', 0.4), rgba('#e3a47a', 0.28));
  }
  polarCap(ctx, true, 9, '#f2ece6', random);
  polarCap(ctx, false, 7, '#f2ece6', random);
}

const JUPITER_BANDS: Band[] = [
  [-0.03, 0.07, '#8f7d68'],
  [0.07, 0.16, '#e6d8bc'],
  [0.16, 0.24, '#c0945f'],
  [0.24, 0.33, '#efe3ca'],
  [0.33, 0.42, '#b4733c'],
  [0.42, 0.52, '#f1e6d0'],
  [0.52, 0.6, '#c79a66'],
  [0.6, 0.7, '#eadcc0'],
  [0.7, 0.78, '#a3623a'],
  [0.78, 0.87, '#e1d1b2'],
  [0.87, 0.94, '#ad8a64'],
  [0.94, 1.03, '#867564'],
];

function paintJupiter(ctx: Ctx, random: Random): void {
  ctx.fillStyle = '#c9a67a';
  ctx.fillRect(0, 0, W, H);
  bands(ctx, JUPITER_BANDS, 3.2, random);
  for (let index = 0; index < 60; index += 1) {
    const band = JUPITER_BANDS[1 + Math.floor(random() * (JUPITER_BANDS.length - 2))];
    blotch(ctx, random() * W, (band[0] + random() * (band[1] - band[0])) * H, 6 + random() * 20, 2 + random() * 4, random() > 0.5 ? '#f4ead6' : '#9a6a44', 0.18 + random() * 0.22);
  }
  const gx = W * 0.63;
  const gy = H * 0.655;
  blotch(ctx, gx, gy, 36, 19, '#f0d9b4', 0.55, 0.7);
  blotch(ctx, gx, gy, 27, 13.5, '#b9502f', 0.95, 0.75);
  blotch(ctx, gx - 4, gy - 2, 12, 6, '#d06a45', 0.6);
  polarShade(ctx, '#5f5a58', 0.45, H * 0.14);
}

const SATURN_BANDS: Band[] = [
  [-0.03, 0.08, '#b3a078'],
  [0.08, 0.2, '#e4d4a4'],
  [0.2, 0.3, '#d2bb83'],
  [0.3, 0.42, '#ebdeb3'],
  [0.42, 0.5, '#cbb178'],
  [0.5, 0.6, '#e8dbae'],
  [0.6, 0.72, '#d0b880'],
  [0.72, 0.84, '#e2d2a1'],
  [0.84, 0.93, '#c2a972'],
  [0.93, 1.03, '#a4926a'],
];

function paintSaturn(ctx: Ctx, random: Random): void {
  ctx.fillStyle = '#d8c490';
  ctx.fillRect(0, 0, W, H);
  bands(ctx, SATURN_BANDS, 1.6, random);
  for (let index = 0; index < 30; index += 1) blotch(ctx, random() * W, random() * H, 20 + random() * 50, 3 + random() * 6, random() > 0.5 ? '#f3e8c4' : '#b39a66', 0.08 + random() * 0.08);
  polarShade(ctx, '#8f8468', 0.35, H * 0.12);
}

const URANUS_BANDS: Band[] = [
  [-0.03, 0.2, '#b1e3ea'],
  [0.2, 0.4, '#a1d8e2'],
  [0.4, 0.6, '#acdfe8'],
  [0.6, 0.8, '#9fd6e1'],
  [0.8, 1.03, '#aee1e9'],
];

function paintUranus(ctx: Ctx, random: Random): void {
  ctx.fillStyle = '#a4dbe5';
  ctx.fillRect(0, 0, W, H);
  bands(ctx, URANUS_BANDS, 1.2, random);
  blotch(ctx, W * 0.5, 0, 150, 44, '#d3f1f4', 0.5);
}

const NEPTUNE_BANDS: Band[] = [
  [-0.03, 0.15, '#2146a8'],
  [0.15, 0.32, '#2f5fd4'],
  [0.32, 0.48, '#254db5'],
  [0.48, 0.64, '#3163d8'],
  [0.64, 0.8, '#264fb8'],
  [0.8, 1.03, '#1e409c'],
];

function paintNeptune(ctx: Ctx, random: Random): void {
  ctx.fillStyle = '#2a57cb';
  ctx.fillRect(0, 0, W, H);
  bands(ctx, NEPTUNE_BANDS, 2.2, random);
  blotch(ctx, W * 0.4, H * 0.6, 26, 13, '#17307f', 0.85, 0.7);
  for (let index = 0; index < 12; index += 1) blotch(ctx, random() * W, random() * H, 18 + random() * 30, 2 + random() * 2.5, '#d9e6ff', 0.35 + random() * 0.3);
}

interface Look {
  paint: (ctx: Ctx, random: Random) => void;
  clouds?: (ctx: Ctx, random: Random) => void;
  atmosphere: string | null;
  haze: number;
  ring: 'saturn' | 'uranus' | null;
  roughness: number;
}

// What each world really looks like: grey cratered rock, a yellow cloud deck, blue oceans under white cloud, rust desert, banded giants.
const LOOKS: Record<string, Look> = {
  mercury: { paint: paintMercury, atmosphere: null, haze: 0, ring: null, roughness: 0.96 },
  venus: { paint: paintVenus, atmosphere: '#f1dda6', haze: 0.6, ring: null, roughness: 0.8 },
  earth: { paint: paintEarth, clouds: paintClouds, atmosphere: '#7fb2ff', haze: 0.9, ring: null, roughness: 0.55 },
  mars: { paint: paintMars, atmosphere: '#e8a47c', haze: 0.25, ring: null, roughness: 0.94 },
  jupiter: { paint: paintJupiter, atmosphere: '#e6d0a6', haze: 0.2, ring: null, roughness: 0.85 },
  saturn: { paint: paintSaturn, atmosphere: '#ead9a8', haze: 0.2, ring: 'saturn', roughness: 0.85 },
  uranus: { paint: paintUranus, atmosphere: '#b9eef2', haze: 0.35, ring: 'uranus', roughness: 0.7 },
  neptune: { paint: paintNeptune, atmosphere: '#6f9bff', haze: 0.45, ring: null, roughness: 0.7 },
};

// Worlds the club adds itself keep the old made-up looks, tinted with their own colour.
function paintCustom(planet: Planet, random: Random): { canvas: HTMLCanvasElement; glow: HTMLCanvasElement | null } {
  const base = makeCanvas();
  const glow = makeCanvas();
  const ctx = base.ctx;
  const glowCtx = glow.ctx;
  if (ctx) {
    const dark = shade(planet.color, -0.55);
    const deep = shade(planet.color, -0.28);
    const light = shade(planet.accent, 0.35);
    const caps = (alpha: number, height: number) => {
      for (const [y0, y1] of [
        [0, height],
        [H, H - height],
      ]) {
        const cap = ctx.createLinearGradient(0, y0, 0, y1);
        cap.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
        cap.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = cap;
        ctx.fillRect(0, Math.min(y0, y1), W, height);
      }
    };

    ctx.fillStyle = planet.texture === 'lava' ? shade(planet.color, -0.34) : planet.texture === 'circuit' ? shade(planet.color, -0.08) : planet.color;
    ctx.fillRect(0, 0, W, H);

    if (planet.texture === 'gas') {
      for (let y = -12; y < H; ) {
        const height = 10 + random() * 26;
        const tone = random();
        const colour = tone > 0.6 ? planet.accent : tone > 0.28 ? dark : deep;
        const band = ctx.createLinearGradient(0, y, 0, y + height);
        band.addColorStop(0, rgba(colour, 0));
        band.addColorStop(0.5, rgba(colour, 0.16 + random() * 0.3));
        band.addColorStop(1, rgba(colour, 0));
        ctx.fillStyle = band;
        ctx.fillRect(0, y, W, height);
        y += height * (0.75 + random() * 0.6);
      }
      for (let index = 0; index < 7; index += 1) blotch(ctx, random() * W, 46 + random() * 164, 16 + random() * 30, 5 + random() * 9, light, 0.5);
    } else if (planet.texture === 'rocky') {
      for (let index = 0; index < 46; index += 1) {
        blotch(ctx, random() * W, 30 + random() * 196, 20 + random() * 60, 10 + random() * 26, random() > 0.45 ? dark : planet.accent, 0.1 + random() * 0.2);
      }
      for (let index = 0; index < 22; index += 1) {
        const x = random() * W;
        const y = 40 + random() * 176;
        const r = 2 + random() * 6;
        ctx.fillStyle = rgba(dark, 0.34);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = rgba(light, 0.3);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, r + 0.6, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (planet.texture === 'ice') {
      ctx.fillStyle = shade(planet.color, 0.2);
      ctx.fillRect(0, 0, W, H);
      for (let index = 0; index < 30; index += 1) {
        blotch(ctx, random() * W, random() * H, 30 + random() * 70, 12 + random() * 26, random() > 0.5 ? planet.accent : '#ffffff', 0.08 + random() * 0.14);
      }
      for (let index = 0; index < 40; index += 1) {
        let x = random() * W;
        let y = 24 + random() * 208;
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.16 + random() * 0.3).toFixed(3)})`;
        ctx.lineWidth = 0.6 + random() * 1.1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let step = 0; step < 4; step += 1) {
          x += (random() - 0.35) * 46;
          y += (random() - 0.5) * 16;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      caps(0.7, 46);
    } else if (planet.texture === 'lava') {
      for (let index = 0; index < 26; index += 1) {
        blotch(ctx, random() * W, random() * H, 30 + random() * 70, 14 + random() * 30, random() > 0.5 ? dark : deep, 0.14 + random() * 0.18);
      }
      if (glowCtx) {
        glowCtx.fillStyle = '#000000';
        glowCtx.fillRect(0, 0, W, H);
        glowCtx.lineCap = 'round';
        glowCtx.lineJoin = 'round';
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let index = 0; index < 34; index += 1) {
        let x = random() * W;
        let y = 20 + random() * 216;
        const points: [number, number][] = [[x, y]];
        for (let step = 0; step < 5; step += 1) {
          x += (random() - 0.5) * 74;
          y += (random() - 0.5) * 46;
          points.push([x, y]);
        }
        const width = 0.8 + random() * 1.5;
        const alpha = 0.55 + random() * 0.4;
        const stroke = (target: Ctx, colour: string, shadow: boolean) => {
          target.strokeStyle = colour;
          target.lineWidth = width;
          target.globalAlpha = alpha;
          target.shadowColor = shadow ? planet.accent : 'transparent';
          target.shadowBlur = shadow ? 9 : 0;
          target.beginPath();
          target.moveTo(points[0][0], points[0][1]);
          for (const [px, py] of points.slice(1)) target.lineTo(px, py);
          target.stroke();
        };
        stroke(ctx, index % 3 === 0 ? light : planet.accent, true);
        if (glowCtx) stroke(glowCtx, index % 3 === 0 ? '#ffe2c4' : planet.accent, false);
      }
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    } else if (planet.texture === 'ocean') {
      for (let index = 0; index < 26; index += 1) {
        blotch(ctx, random() * W, random() * H, 40 + random() * 70, 10 + random() * 16, random() > 0.5 ? deep : planet.accent, 0.1 + random() * 0.14);
      }
      for (let index = 0; index < 26; index += 1) {
        streak(ctx, random() * H, random() * 6.28, 3 + random() * 5, 1 + (index % 3), random() > 0.6 ? light : planet.accent, 0.16 + random() * 0.24, 0.8 + random() * 1.4);
      }
      caps(0.42, 34);
    } else {
      for (let index = 0; index < 18; index += 1) {
        blotch(ctx, random() * W, random() * H, 50 + random() * 80, 16 + random() * 30, random() > 0.5 ? dark : deep, 0.1 + random() * 0.12);
      }
      ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 32) {
        ctx.strokeStyle = rgba(planet.accent, 0.1 + random() * 0.1);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y < H; y += 32) {
        ctx.strokeStyle = rgba(planet.accent, 0.1 + random() * 0.1);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let index = 0; index < 16; index += 1) {
        const points: [number, number][] = [[Math.floor(random() * 16) * 32, 32 + Math.floor(random() * 6) * 32]];
        for (let step = 0; step < 3 + Math.floor(random() * 3); step += 1) {
          const [px, py] = points[points.length - 1];
          const turn = random();
          if (turn < 0.4) points.push([px + 32, py]);
          else if (turn < 0.7) points.push([px, py + (random() > 0.5 ? 32 : -32)]);
          else points.push([px + 32, py + (random() > 0.5 ? 32 : -32)]);
        }
        for (const shift of [-W, 0, W]) {
          ctx.strokeStyle = rgba(planet.accent, 0.62);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(points[0][0] + shift, points[0][1]);
          for (const [px, py] of points.slice(1)) ctx.lineTo(px + shift, py);
          ctx.stroke();
          for (const end of [points[0], points[points.length - 1]]) {
            ctx.fillStyle = rgba(light, 0.92);
            ctx.beginPath();
            ctx.arc(end[0] + shift, end[1], 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }
  return { canvas: base.canvas, glow: planet.texture === 'lava' ? glow.canvas : null };
}

export function paintBody(planet: Planet): Surface {
  const random = seeded(planet.id.split('').reduce((total, character) => total * 31 + character.charCodeAt(0), 7));
  const look = LOOKS[planet.id];
  if (!look) {
    const custom = paintCustom(planet, random);
    return { map: toTexture(custom.canvas), clouds: null, glow: custom.glow ? toTexture(custom.glow) : null, atmosphere: null, haze: 0, ring: null, roughness: ROUGHNESS[planet.texture] };
  }
  const base = makeCanvas();
  if (base.ctx) look.paint(base.ctx, random);
  let clouds: THREE.Texture | null = null;
  if (look.clouds) {
    const layer = makeCanvas();
    if (layer.ctx) look.clouds(layer.ctx, random);
    clouds = toTexture(layer.canvas);
  }
  return { map: toTexture(base.canvas), clouds, glow: null, atmosphere: look.atmosphere, haze: look.haze, ring: look.ring, roughness: look.roughness };
}

// The photosphere: bright cells, darker lanes, and a few sunspots.
export function paintSun(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas();
  if (ctx) {
    const random = seeded(20261206);
    ctx.fillStyle = '#ffe08a';
    ctx.fillRect(0, 0, W, H);
    for (let index = 0; index < 900; index += 1) {
      blotch(ctx, random() * W, random() * H, 2 + random() * 7, 2 + random() * 5, random() > 0.5 ? '#fff7d6' : '#f6a92a', 0.18 + random() * 0.3);
    }
    for (let index = 0; index < 7; index += 1) {
      const x = random() * W;
      const y = H * (0.3 + random() * 0.4);
      const r = 5 + random() * 6;
      blotch(ctx, x, y, r + 5, r + 4, '#f0b04a', 0.6, 0.5);
      blotch(ctx, x, y, r, r * 0.8, '#8a4a12', 0.8, 0.6);
    }
  }
  return toTexture(canvas);
}
