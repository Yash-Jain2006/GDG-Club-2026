import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { Planet, PublicEvent } from '@shared/schemas';
import { Check } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import * as THREE from 'three';
import { PlanetOrbitFallback } from '@/components/PlanetOrbitFallback';
import { Signal } from '@/components/Signal';
import { bodyOf, EARTH_DAY, orbitAngle, orbitPoint, orbitPointAt, type Body } from '@/components/solar/bodies';
import { paintBody, paintSun } from '@/components/solar/textures';
import { useTheme } from '@/components/Theme';
import { cn } from '@/lib/utils';

interface SceneProps {
  planets: Planet[];
  events: PublicEvent[];
}

type Nodes = MutableRefObject<Record<string, HTMLDivElement | null>>;
type Time = MutableRefObject<number>;
type Hover = MutableRefObject<string | null>;
type Scales = MutableRefObject<Record<string, number>>;
type Depth = { near: { value: number }; far: { value: number } };

const FOV = 38;
const ELEVATION = (42 * Math.PI) / 180;
const UP_Y = Math.cos(ELEVATION);
const UP_Z = -Math.sin(ELEVATION);
const SUN_RADIUS = 1.45;
const SUN_HALO = 5.6;
const STAR_COUNT = 900;
const ASTEROID_COUNT = 360;
const ROGUE_ASTEROID_COUNT = 12;
const SHOOTING_STAR_COUNT = 6;
const LABEL_GAP = 4;
const TRAIL_SPREAD = (56 * Math.PI) / 180;

// Signals for events that have not opened yet: a ripple leaving the planet, and a pulse running ahead of it along its orbit.
const PING_PERIOD = 3.4;
const SWEEP_PERIOD = 7;
const SWEEP_SPREAD = (50 * Math.PI) / 180;

// No tone mapping: a lit planet shows exactly the colour that was painted for it.
// These stay constant: a new object on every render would make the renderer re-apply the camera and undo the framing.
const GL = { antialias: true, alpha: true, powerPreference: 'high-performance' as const, toneMapping: THREE.NoToneMapping };
const CAMERA = { position: [0, 9, 14] as [number, number, number], fov: FOV, near: 0.1, far: 200 };
const DPR: [number, number] = [1, 2];

const HALO_INNER: Record<'light' | 'dark', [number, number, number]> = { light: [255, 236, 190], dark: [255, 210, 120] };
const HALO_OUTER: Record<'light' | 'dark', [number, number, number]> = { light: [251, 172, 30], dark: [255, 150, 40] };

// The sun lights the side that faces it. A strong fill keeps the far side at about a third of that, so a planet in front of
// the sun still shows its own colour. The falloff is gentler than the inverse-square law so the outer planets stay readable.
const LOOK = {
  light: { orbit: '#5f6368', orbitOpacity: 0.24, ambient: 0.85, sun: 3.6, rim: 0.55, ring: '#c8b68a', trail: 0.42 },
  dark: { orbit: '#c4cad6', orbitOpacity: 0.32, ambient: 0.34, sun: 4.6, rim: 1.15, ring: '#e6d8b0', trail: 0.6 },
};

const RIBBON_VERT = /* glsl */ `
  attribute float aAcross;
  attribute float aAlong;
  varying float vAcross;
  varying float vAlong;
  varying float vDepth;
  void main() {
    vAcross = aAcross;
    vAlong = aAlong;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const RIBBON_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTaper;
  uniform float uNear;
  uniform float uFar;
  uniform float uFarOpacity;
  varying float vAcross;
  varying float vAlong;
  varying float vDepth;
  void main() {
    float edge = smoothstep(0.0, 0.8, 1.0 - abs(vAcross * 2.0 - 1.0));
    float depth = mix(uFarOpacity, 1.0, 1.0 - smoothstep(uNear, uFar, vDepth));
    float taper = mix(1.0, pow(1.0 - vAlong, 1.7), uTaper);
    gl_FragColor = vec4(uColor, uOpacity * edge * depth * taper);
    #include <colorspace_fragment>
  }
`;

const PING_VERT = /* glsl */ `
  varying vec2 vLocal;
  void main() {
    vLocal = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PING_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uRadius;
  uniform float uWidth;
  varying vec2 vLocal;
  void main() {
    float ring = 1.0 - smoothstep(0.0, uWidth, abs(length(vLocal) - uRadius));
    gl_FragColor = vec4(uColor, ring * uOpacity);
    #include <colorspace_fragment>
  }
`;

const SUN_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const SUN_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uCore;
  uniform vec3 uLimb;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    float facing = clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0);
    vec3 surface = texture2D(uMap, vUv).rgb;
    gl_FragColor = vec4(surface * mix(uLimb, uCore, pow(facing, 0.55)), 1.0);
    #include <colorspace_fragment>
  }
`;

const HALO_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

// A thin shell of air: it only shows at the limb, and only on the side the sun reaches.
const HALO_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uStrength;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vWorld);
    float halo = smoothstep(0.0, 0.5, abs(dot(n, v)));
    float day = smoothstep(-0.6, 0.8, dot(n, normalize(-vWorld)));
    gl_FragColor = vec4(uColor, halo * halo * uStrength * mix(0.25, 1.0, day));
    #include <colorspace_fragment>
  }
`;

const RING_VERT = /* glsl */ `
  attribute float aT;
  varying float vT;
  varying vec3 vWorld;
  void main() {
    vT = aT;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const RING_BANDS = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform vec3 uCenter;
  uniform float uRadius;
  varying float vT;
  varying vec3 vWorld;
  float band(float t, float from, float to, float soft) {
    return smoothstep(from - soft, from + soft, t) * (1.0 - smoothstep(to - soft, to + soft, t));
  }
  // The planet blocks the sun, so the stretch of ring behind it falls into shadow.
  float shade() {
    vec3 toSun = normalize(-vWorld);
    vec3 toPlanet = uCenter - vWorld;
    float along = dot(toPlanet, toSun);
    float miss = length(toPlanet - along * toSun);
    return along > 0.0 ? 1.0 - smoothstep(uRadius * 0.94, uRadius * 1.03, miss) : 0.0;
  }
`;

// Saturn: faint C ring, bright B ring, the Cassini division, the A ring with the Encke gap, and the thin F ring.
const SATURN_RING_FRAG = /* glsl */ `
  ${RING_BANDS}
  void main() {
    float alpha = band(vT, 0.075, 0.317, 0.01) * 0.28;
    alpha += band(vT, 0.317, 0.667, 0.008) * 0.95;
    alpha += band(vT, 0.733, 0.933, 0.008) * 0.7;
    alpha -= band(vT, 0.872, 0.888, 0.004) * 0.6;
    alpha += band(vT, 0.966, 0.982, 0.004) * 0.35;
    float ringlets = 0.86 + 0.14 * sin(vT * 210.0) * sin(vT * 83.0 + 1.3);
    gl_FragColor = vec4(uColor * mix(1.0, 0.1, shade()), clamp(alpha * ringlets, 0.0, 1.0) * uOpacity);
    #include <colorspace_fragment>
  }
`;

// Uranus: a few narrow, dim rings, the outermost one the brightest.
const URANUS_RING_FRAG = /* glsl */ `
  ${RING_BANDS}
  void main() {
    float alpha = band(vT, 0.27, 0.3, 0.006) * 0.3;
    alpha += band(vT, 0.43, 0.46, 0.006) * 0.3;
    alpha += band(vT, 0.6, 0.63, 0.006) * 0.35;
    alpha += band(vT, 0.88, 0.95, 0.01) * 0.55;
    gl_FragColor = vec4(uColor * mix(1.0, 0.1, shade()), alpha * uOpacity);
    #include <colorspace_fragment>
  }
`;

const SKY_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  uniform float uTime;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.78 + 0.22 * sin(uTime * (0.7 + fract(aPhase) * 1.1) + aPhase * 6.2831853);
    vAlpha = aAlpha * twinkle;
    vColor = aColor;
    gl_PointSize = aSize * uPixelRatio;
  }
`;

const SKY_FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float core = 1.0 - smoothstep(0.0, 1.0, length(gl_PointCoord - 0.5) * 2.0);
    gl_FragColor = vec4(vColor, core * core * vAlpha);
    #include <colorspace_fragment>
  }
`;

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// A flat band in the orbital plane with a soft cross-section, so thin lines stay smooth at any size.
function ribbon(radius: number, width: number, from: number, to: number, segments: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const across: number[] = [];
  const along: number[] = [];
  const indices: number[] = [];
  for (let step = 0; step <= segments; step += 1) {
    const t = step / segments;
    const angle = from + (to - from) * t;
    for (const side of [0, 1]) {
      const r = radius + (side - 0.5) * width;
      positions.push(Math.cos(angle) * r, 0, Math.sin(angle) * r);
      across.push(side);
      along.push(t);
    }
    if (step < segments) {
      const base = step * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 1));
  geometry.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  geometry.setIndex(indices);
  return geometry;
}

// A flat ring in the planet's own plane; aT runs from the inner edge (0) to the outer edge (1).
function annulus(inner: number, outer: number, segments = 128): THREE.BufferGeometry {
  const positions: number[] = [];
  const ts: number[] = [];
  const indices: number[] = [];
  for (let step = 0; step <= segments; step += 1) {
    const angle = (step / segments) * Math.PI * 2;
    for (const [r, t] of [
      [inner, 0],
      [outer, 1],
    ]) {
      positions.push(Math.cos(angle) * r, 0, Math.sin(angle) * r);
      ts.push(t);
    }
    if (step < segments) {
      const base = step * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aT', new THREE.Float32BufferAttribute(ts, 1));
  geometry.setIndex(indices);
  return geometry;
}

function haloTexture(gain: number, core: number, inner: [number, number, number], dark: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const glow = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    const outer = HALO_OUTER[dark ? 'dark' : 'light'];
    for (let step = 0; step <= 32; step += 1) {
      const t = step / 32;
      const falloff = t <= core ? 1 : Math.exp(-(((t - core) / 0.21) ** 2));
      const k = Math.min(1, (t - core) / (1 - core));
      const colour = inner.map((channel, index) => Math.round(channel + (outer[index] - channel) * k));
      glow.addColorStop(t, `rgba(${colour[0]}, ${colour[1]}, ${colour[2]}, ${(gain * falloff).toFixed(4)})`);
    }
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 256, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function loadTexture(url: string): THREE.Texture {
  const texture = new THREE.TextureLoader().load(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function useDisposable<T extends { dispose: () => void }>(value: T): T {
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

function CameraRig({ planets, nodes }: { planets: Planet[]; nodes: Nodes }) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const bodies = useMemo(() => planets.map(bodyOf), [planets]);

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const halfWidth = size.width / 2;
    const halfHeight = size.height / 2;
    const limitX = size.width < size.height ? 0.86 : 0.9;
    const bounds: { point: THREE.Vector3; maxX: number; maxY: number; minY: number }[] = [];
    const point = new THREE.Vector3();
    planets.forEach((planet, index) => {
      const body = bodies[index];
      const r = body.radius * body.reach;
      const label = nodes.current[planet.id]?.firstElementChild?.getBoundingClientRect();
      const labelWidth = (label?.width ?? 80) / 2 / halfWidth;
      const labelHeight = (label?.height ?? 28) / halfHeight;
      for (let step = 0; step < 48; step += 1) {
        orbitPointAt(body, (step / 48) * Math.PI * 2, point);
        const { x, y, z } = point;
        bounds.push(
          { point: new THREE.Vector3(x + r, y, z), maxX: limitX, maxY: 1, minY: -1 },
          { point: new THREE.Vector3(x - r, y, z), maxX: limitX, maxY: 1, minY: -1 },
          { point: new THREE.Vector3(x, y, z), maxX: 0.96 - labelWidth, maxY: 1, minY: -1 },
          { point: new THREE.Vector3(x, y - r, z), maxX: 1, maxY: 1, minY: -0.88 },
          { point: new THREE.Vector3(x, y + r * UP_Y, z + r * UP_Z), maxX: 1, maxY: 0.95 - labelHeight, minY: -1 },
        );
      }
    });

    const place = (distance: number) => {
      camera.position.set(0, Math.sin(ELEVATION) * distance, Math.cos(ELEVATION) * distance);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    };
    const fits = (distance: number) => {
      place(distance);
      return bounds.every(({ point: sample, maxX, maxY, minY }) => {
        const projected = sample.clone().project(camera);
        return Math.abs(projected.x) <= maxX && projected.y <= maxY && projected.y >= minY;
      });
    };

    let near = 6;
    let far = 120;
    for (let step = 0; step < 22; step += 1) {
      const middle = (near + far) / 2;
      if (fits(middle)) far = middle;
      else near = middle;
    }
    place(far);
  }, [camera, size, planets, bodies, nodes]);

  return null;
}

function Clock({ time, hover, paused }: { time: Time; hover: Hover; paused: boolean }) {
  useFrame((_, delta) => {
    if (!paused && hover.current === null) time.current += Math.min(delta, 0.1);
  });
  return null;
}

function DepthRange({ depth }: { depth: Depth }) {
  useFrame(({ camera }) => {
    const distance = camera.position.length();
    depth.near.value = distance - 5.6;
    depth.far.value = distance + 5.6;
  });
  return null;
}

function Ribbon({ geometry, color, opacity, taper, depth }: { geometry: THREE.BufferGeometry; color: string; opacity: number; taper: number; depth: Depth }) {
  const material = useDisposable(
    useMemo(
      () =>
        new THREE.ShaderMaterial({
          vertexShader: RIBBON_VERT,
          fragmentShader: RIBBON_FRAG,
          uniforms: {
            uColor: { value: new THREE.Color(color) },
            uOpacity: { value: opacity },
            uTaper: { value: taper },
            uNear: depth.near,
            uFar: depth.far,
            uFarOpacity: { value: 0.4 },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      [color, opacity, taper, depth],
    ),
  );
  return <mesh geometry={geometry} material={material} />;
}

function Sun({ dark, animate }: { dark: boolean; animate: boolean }) {
  const mesh = useRef<THREE.Mesh>(null);
  const sprite = useRef<THREE.Sprite>(null);
  const pulse = useRef(0);
  const map = useDisposable(useMemo(() => paintSun(), []));
  const halo = useDisposable(useMemo(() => haloTexture(0.55, SUN_RADIUS / (SUN_HALO / 2), HALO_INNER[dark ? 'dark' : 'light'], dark), [dark]));
  const material = useDisposable(
    useMemo(
      () =>
        new THREE.ShaderMaterial({
          vertexShader: SUN_VERT,
          fragmentShader: SUN_FRAG,
          uniforms: { uMap: { value: map }, uCore: { value: new THREE.Color('#fff8e0') }, uLimb: { value: new THREE.Color('#f59a1b') } },
          toneMapped: false,
        }),
      [map],
    ),
  );

  useFrame((_, delta) => {
    if (!animate) return;
    const step = Math.min(delta, 0.1);
    pulse.current += step;
    if (mesh.current) mesh.current.rotation.y += step * 0.06;
    const size = SUN_HALO * (1 + 0.035 * Math.sin(pulse.current * 1.7));
    sprite.current?.scale.set(size, size, 1);
  });

  return (
    <>
      <mesh ref={mesh} material={material}>
        <sphereGeometry args={[SUN_RADIUS, 64, 48]} />
      </mesh>
      {/* The glow is drawn before everything else, so a planet passing behind the sun is not tinted by it. */}
      <sprite ref={sprite} scale={[SUN_HALO, SUN_HALO, 1]} renderOrder={-1}>
        <spriteMaterial
          map={halo}
          depthWrite={false}
          toneMapped={false}
          blending={THREE.CustomBlending}
          blendSrc={THREE.SrcAlphaFactor}
          blendDst={dark ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor}
          blendSrcAlpha={dark ? THREE.ZeroFactor : THREE.OneFactor}
          blendDstAlpha={dark ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor}
        />
      </sprite>
    </>
  );
}

function Starfield({ animate }: { animate: boolean }) {
  const group = useRef<THREE.Group>(null);
  const geometry = useDisposable(
    useMemo(() => {
      const random = seeded(20260);
      const positions: number[] = [];
      const sizes: number[] = [];
      const alphas: number[] = [];
      const phases: number[] = [];
      const colors: number[] = [];
      const palette = [
        new THREE.Color('#ffffff'),
        new THREE.Color('#cfe4ff'),
        new THREE.Color('#ffe7c2'),
        new THREE.Color('#ffd3a8'),
      ];
      for (let index = 0; index < STAR_COUNT; index += 1) {
        const brightness = random() ** 2.1;
        const u = random() * 2 - 1;
        const theta = random() * Math.PI * 2;
        const radius = 55 + random() * 55;
        const s = Math.sqrt(1 - u * u);
        positions.push(radius * s * Math.cos(theta), radius * u, radius * s * Math.sin(theta));
        sizes.push(1.2 + brightness * 2.1 + random() * 0.6);
        alphas.push(0.25 + brightness * 0.72);
        phases.push(random());
        const tint = palette[Math.floor(random() * palette.length)];
        colors.push(tint.r, tint.g, tint.b);
      }
      const built = new THREE.BufferGeometry();
      built.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      built.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
      built.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));
      built.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
      built.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
      return built;
    }, []),
  );
  const material = useDisposable(
    useMemo(
      () =>
        new THREE.ShaderMaterial({
          vertexShader: SKY_VERT,
          fragmentShader: SKY_FRAG,
          uniforms: { uPixelRatio: { value: 1 }, uTime: { value: 0 } },
          transparent: true,
          depthWrite: false,
        }),
      [],
    ),
  );

  useFrame(({ viewport }, delta) => {
    material.uniforms.uPixelRatio.value = viewport.dpr;
    if (animate) {
      const step = Math.min(delta, 0.1);
      material.uniforms.uTime.value += step;
      if (group.current) group.current.rotation.y += step * 0.004;
    }
  });

  return (
    <group ref={group}>
      <points geometry={geometry} material={material} frustumCulled={false} renderOrder={-2} />
    </group>
  );
}

// Main asteroid belt orbiting between Mars (6.2) and Jupiter (8.8), rendered in a single instanced draw call.
function AsteroidBelt({ time, dark }: { time: Time; dark: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const geometry = useDisposable(useMemo(() => new THREE.DodecahedronGeometry(1, 0), []));
  const material = useDisposable(
    useMemo(
      () =>
        new THREE.MeshStandardMaterial({
          roughness: 0.92,
          metalness: 0.14,
          flatShading: true,
        }),
      [],
    ),
  );

  const rocks = useMemo(() => {
    const random = seeded(40961);
    const tones = dark
      ? ['#9c9186', '#7d746c', '#b3a79a', '#635c55']
      : ['#7c7369', '#615952', '#8f8479', '#524b45'];
    return Array.from({ length: ASTEROID_COUNT }, () => {
      const radius = 6.95 + random() * 1.15;
      const angle = random() * Math.PI * 2;
      const y = (random() - 0.5) * 0.48;
      const base = 0.026 + random() ** 2.2 * 0.055;
      return {
        radius,
        angle,
        y,
        speed: 0.052 + (7.5 / radius) * 0.032,
        sx: base * (0.7 + random() * 0.8),
        sy: base * (0.65 + random() * 0.75),
        sz: base * (0.7 + random() * 0.8),
        rx: random() * Math.PI * 2,
        ry: random() * Math.PI * 2,
        spinX: (random() - 0.5) * 1.4,
        spinY: (random() - 0.5) * 1.4,
        color: new THREE.Color(tones[Math.floor(random() * tones.length)]),
      };
    });
  }, [dark]);

  useEffect(() => {
    const target = mesh.current;
    if (!target) return;
    rocks.forEach((rock, index) => target.setColorAt(index, rock.color));
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
  }, [rocks]);

  useFrame(() => {
    const target = mesh.current;
    if (!target) return;
    const t = time.current;
    for (let i = 0; i < rocks.length; i += 1) {
      const r = rocks[i];
      const a = r.angle + t * r.speed;
      dummy.position.set(Math.cos(a) * r.radius, r.y, -Math.sin(a) * r.radius);
      dummy.rotation.set(r.rx + t * r.spinX, r.ry + t * r.spinY, 0);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      target.setMatrixAt(i, dummy.matrix);
    }
    target.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geometry, material, ASTEROID_COUNT]} frustumCulled={false} />;
}

// Larger, inclined rogue asteroids drifting through the mid and outer system.
function RogueAsteroids({ time, dark }: { time: Time; dark: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const geometry = useDisposable(useMemo(() => new THREE.IcosahedronGeometry(1, 0), []));
  const material = useDisposable(
    useMemo(
      () =>
        new THREE.MeshStandardMaterial({
          roughness: 0.88,
          metalness: 0.18,
          flatShading: true,
        }),
      [],
    ),
  );

  const rogues = useMemo(() => {
    const random = seeded(88213);
    const tone = new THREE.Color(dark ? '#aba093' : '#6c6359');
    return Array.from({ length: ROGUE_ASTEROID_COUNT }, () => {
      const radius = 8.4 + random() * 4.8;
      const base = 0.08 + random() * 0.07;
      return {
        radius,
        angle: random() * Math.PI * 2,
        inclination: (random() - 0.5) * 0.34,
        speed: 0.032 + random() * 0.03,
        sx: base * (0.8 + random() * 0.7),
        sy: base * (0.7 + random() * 0.6),
        sz: base * (0.8 + random() * 0.7),
        spinX: (random() - 0.5) * 1.1,
        spinY: (random() - 0.5) * 1.1,
        color: tone.clone().offsetHSL(0, 0, (random() - 0.5) * 0.12),
      };
    });
  }, [dark]);

  useEffect(() => {
    const target = mesh.current;
    if (!target) return;
    rogues.forEach((rock, index) => target.setColorAt(index, rock.color));
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
  }, [rogues]);

  useFrame(() => {
    const target = mesh.current;
    if (!target) return;
    const t = time.current;
    for (let i = 0; i < rogues.length; i += 1) {
      const r = rogues[i];
      const a = r.angle + t * r.speed;
      const x = Math.cos(a) * r.radius;
      const z = -Math.sin(a) * r.radius;
      dummy.position.set(x, Math.sin(a * 1.5) * r.radius * Math.sin(r.inclination), z);
      dummy.rotation.set(t * r.spinX, t * r.spinY, a * 0.5);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      target.setMatrixAt(i, dummy.matrix);
    }
    target.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geometry, material, ROGUE_ASTEROID_COUNT]} frustumCulled={false} />;
}

// Periodic 3D shooting stars streaking across the deep space backdrop.
function ShootingStars({ animate }: { animate: boolean }) {
  const group = useRef<THREE.Group>(null);
  const clock = useRef(0);
  const meteors = useMemo(() => {
    const random = seeded(99107);
    return Array.from({ length: SHOOTING_STAR_COUNT }, (_, idx) => {
      const start = new THREE.Vector3((random() - 0.5) * 46, 12 + random() * 14, -22 - random() * 26);
      const dir = new THREE.Vector3((random() > 0.5 ? 1 : -1) * (0.75 + random() * 0.6), -0.45 - random() * 0.35, (random() - 0.5) * 0.3).normalize();
      return {
        start,
        dir,
        distance: 28 + random() * 16,
        period: 6.5 + random() * 5.5,
        offset: idx * 1.9,
        duration: 0.75 + random() * 0.35,
      };
    });
  }, []);

  const geometry = useDisposable(useMemo(() => new THREE.CylinderGeometry(0.008, 0.045, 2.4, 6), []));
  const material = useDisposable(
    useMemo(
      () =>
        new THREE.MeshBasicMaterial({
          color: '#e0f2fe',
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      [],
    ),
  );
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  useFrame((_, delta) => {
    if (!animate || !group.current) return;
    clock.current += Math.min(delta, 0.1);
    const children = group.current.children as THREE.Mesh[];
    meteors.forEach((m, idx) => {
      const child = children[idx];
      if (!child) return;
      const cycle = (clock.current + m.offset) % m.period;
      if (cycle > m.duration) {
        child.visible = false;
        return;
      }
      const p = cycle / m.duration;
      child.visible = true;
      child.position.copy(m.start).addScaledVector(m.dir, p * m.distance);
      child.quaternion.setFromUnitVectors(up, m.dir);
      const fade = Math.sin(p * Math.PI);
      child.scale.set(1, 0.5 + fade * 0.9, 1);
    });
  });

  return (
    <group ref={group}>
      {meteors.map((_, idx) => (
        <mesh key={idx} geometry={geometry} material={material} visible={false} renderOrder={-1} />
      ))}
    </group>
  );
}

// A thin ripple that leaves the planet in the orbital plane, fades, and starts again.
function Ping({ radius, color, offset, dark }: { radius: number; color: string; offset: number; dark: boolean }) {
  const clock = useRef(0);
  const reach = radius * 3.4;
  const geometry = useDisposable(useMemo(() => new THREE.CircleGeometry(1, 72), []));
  const material = useDisposable(
    useMemo(
      () =>
        new THREE.ShaderMaterial({
          vertexShader: PING_VERT,
          fragmentShader: PING_FRAG,
          uniforms: {
            uColor: { value: new THREE.Color(color) },
            uOpacity: { value: 0 },
            uRadius: { value: 0.2 },
            uWidth: { value: 0.02 },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending,
        }),
      [color, dark],
    ),
  );

  useFrame((_, delta) => {
    clock.current += Math.min(delta, 0.1);
    const t = (clock.current / PING_PERIOD + offset) % 1;
    const eased = 1 - (1 - t) ** 2;
    material.uniforms.uRadius.value = (radius * 1.35 + eased * (reach - radius * 1.35)) / reach;
    material.uniforms.uWidth.value = 0.045 / reach;
    material.uniforms.uOpacity.value = Math.min(1, t * 12) * (1 - t) ** 1.3 * (dark ? 0.9 : 0.6);
  });

  return <mesh geometry={geometry} material={material} scale={reach} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3} />;
}

// A pulse of light that leaves the planet, runs one lap ahead of it, and comes back.
function Sweep({ body, geometry, time, color, offset, dark, depth }: { body: Body; geometry: THREE.BufferGeometry; time: Time; color: string; offset: number; dark: boolean; depth: Depth }) {
  const group = useRef<THREE.Group>(null);
  const clock = useRef(0);
  const material = useDisposable(
    useMemo(
      () =>
        new THREE.ShaderMaterial({
          vertexShader: RIBBON_VERT,
          fragmentShader: RIBBON_FRAG,
          uniforms: {
            uColor: { value: new THREE.Color(color) },
            uOpacity: { value: 0 },
            uTaper: { value: 1 },
            uNear: depth.near,
            uFar: depth.far,
            uFarOpacity: { value: 0.4 },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending,
        }),
      [color, dark, depth],
    ),
  );

  useFrame((_, delta) => {
    clock.current += Math.min(delta, 0.1);
    const t = (clock.current / SWEEP_PERIOD + offset) % 1;
    const head = orbitAngle(body, time.current) + t * Math.PI * 2;
    group.current?.rotation.set(0, head, 0);
    material.uniforms.uOpacity.value = Math.sin(Math.PI * t) ** 0.6 * (dark ? 1 : 0.85);
  });

  return (
    <group ref={group}>
      <mesh geometry={geometry} material={material} />
    </group>
  );
}

interface PlanetBodyProps {
  planet: Planet;
  event?: PublicEvent;
  time: Time;
  hover: Hover;
  scales: Scales;
  depth: Depth;
  dark: boolean;
  look: (typeof LOOK)['light'];
  reducedMotion: boolean;
  onHover: (id: string | null) => void;
  onOpen: () => void;
}

function PlanetBody({ planet, event, time, hover, scales, depth, dark, look, reducedMotion, onHover, onOpen }: PlanetBodyProps) {
  const orbit = useRef<THREE.Group>(null);
  const trail = useRef<THREE.Group>(null);
  const axis = useRef<THREE.Group>(null);
  const surfaceMesh = useRef<THREE.Mesh>(null);
  const cloudMesh = useRef<THREE.Mesh>(null);
  const body = useMemo(() => bodyOf(planet), [planet]);
  const signalling = event !== undefined && event.phase !== 'past' && (event.phase === 'live' || Object.values(event.reveal).some((shown) => !shown));
  const stagger = (planet.orbit * 0.37) % 1;

  const surface = useMemo(
    () =>
      planet.illustration
        ? { map: loadTexture(planet.illustration), clouds: null, glow: null, atmosphere: null, haze: 0, ring: null, roughness: 0.8 }
        : paintBody(planet),
    [planet],
  );
  const ring = useDisposable(useMemo(() => ribbon(body.orbit, 0.05, 0, Math.PI * 2, 240), [body.orbit]));
  const wake = useDisposable(useMemo(() => ribbon(body.orbit, 0.08, 0, TRAIL_SPREAD, 48), [body.orbit]));
  const sweep = useDisposable(useMemo(() => ribbon(body.orbit, 0.06, 0, SWEEP_SPREAD, 64), [body.orbit]));
  const haze = useMemo(
    () =>
      surface.atmosphere
        ? new THREE.ShaderMaterial({
            vertexShader: HALO_VERT,
            fragmentShader: HALO_FRAG,
            uniforms: { uColor: { value: new THREE.Color(surface.atmosphere) }, uStrength: { value: look.rim * surface.haze } },
            side: THREE.BackSide,
            transparent: true,
            depthWrite: false,
            blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending,
          })
        : null,
    [surface.atmosphere, surface.haze, look.rim, dark],
  );
  const rings = useMemo(() => {
    if (!surface.ring) return null;
    const geometry = annulus(body.radius * (surface.ring === 'saturn' ? 1.2 : 1.55), body.radius * 2);
    const material = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: surface.ring === 'saturn' ? SATURN_RING_FRAG : URANUS_RING_FRAG,
      uniforms: { uColor: { value: new THREE.Color(look.ring) }, uOpacity: { value: 1 }, uCenter: { value: new THREE.Vector3() }, uRadius: { value: body.radius } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return { geometry, material };
  }, [surface.ring, body.radius, look.ring]);

  useEffect(
    () => () => {
      surface.map.dispose();
      surface.clouds?.dispose();
      surface.glow?.dispose();
    },
    [surface],
  );
  useEffect(
    () => () => {
      rings?.geometry.dispose();
      rings?.material.dispose();
    },
    [rings],
  );
  useEffect(() => () => haze?.dispose(), [haze]);
  useEffect(
    () => () => {
      document.body.style.cursor = '';
    },
    [],
  );

  useFrame((_, delta) => {
    const step = Math.min(delta, 0.1);
    const angle = orbitAngle(body, time.current);
    orbit.current?.position.set(Math.cos(angle) * body.orbit, 0, -Math.sin(angle) * body.orbit);
    if (rings) orbitPoint(body, time.current, rings.material.uniforms.uCenter.value);
    if (trail.current) trail.current.rotation.y = angle;
    if (!reducedMotion) {
      const turn = (step * body.spin * Math.PI * 2) / EARTH_DAY;
      if (surfaceMesh.current) surfaceMesh.current.rotation.y += turn;
      if (cloudMesh.current) cloudMesh.current.rotation.y += turn * 1.18;
    }
    // A hovered planet comes forward so its surface can be read; the small ones need more help than the giants.
    const target = hover.current === planet.id ? (body.radius < 0.7 ? 1.45 : 1.2) : 1;
    if (axis.current) {
      axis.current.scale.setScalar(reducedMotion ? target : THREE.MathUtils.lerp(axis.current.scale.x, target, 0.18));
      scales.current[planet.id] = axis.current.scale.x;
    }
  });

  return (
    <group rotation={[0, body.node, 0]}>
      <group rotation={[body.inclination, 0, 0]}>
        <group rotation={[0, -body.node, 0]}>
          <Ribbon geometry={ring} color={look.orbit} opacity={look.orbitOpacity} taper={0} depth={depth} />
          <group ref={trail}>
            <Ribbon geometry={wake} color={planet.color} opacity={look.trail} taper={1} depth={depth} />
          </group>
          {signalling && !reducedMotion && <Sweep body={body} geometry={sweep} time={time} color={dark ? planet.accent : planet.color} offset={stagger} dark={dark} depth={depth} />}
          <group ref={orbit}>
            {signalling && !reducedMotion && <Ping radius={body.radius} color={planet.color} offset={stagger} dark={dark} />}
            <group ref={axis} rotation={[0, 0, body.tilt]}>
              <mesh
                ref={surfaceMesh}
                onPointerOver={() => {
                  hover.current = planet.id;
                  onHover(planet.id);
                  if (event) document.body.style.cursor = 'pointer';
                }}
                onPointerOut={() => {
                  if (hover.current === planet.id) hover.current = null;
                  onHover(null);
                  document.body.style.cursor = '';
                }}
                onClick={onOpen}
              >
                <sphereGeometry args={[body.radius, 64, 48]} />
                <meshStandardMaterial
                  map={surface.map}
                  emissiveMap={surface.glow ?? undefined}
                  emissive={surface.glow ? '#ffffff' : '#000000'}
                  emissiveIntensity={surface.glow ? 0.85 : 0}
                  roughness={surface.roughness}
                  metalness={0}
                />
              </mesh>
              {surface.clouds && (
                <mesh ref={cloudMesh} scale={1.02}>
                  <sphereGeometry args={[body.radius, 48, 32]} />
                  <meshStandardMaterial map={surface.clouds} transparent depthWrite={false} roughness={0.9} metalness={0} />
                </mesh>
              )}
              {haze && (
                <mesh material={haze} scale={1.14} renderOrder={1}>
                  <sphereGeometry args={[body.radius, 48, 32]} />
                </mesh>
              )}
              {rings && <mesh geometry={rings.geometry} material={rings.material} />}
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

interface Disc {
  x: number;
  y: number;
  r: number;
  z: number;
}

type Side = 'above' | 'below';
type Align = 'center' | 'start' | 'end';
type Slot = `${Side}-${Align}`;
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const SLOTS: Slot[] = ['above-center', 'above-start', 'above-end', 'below-center', 'below-start', 'below-end'];
const LABEL_NUDGE = 8;

// Where a tag can sit around its planet. Centred slots read best, the offset ones get out of the way.
function slotRect(slot: Slot, disc: Disc, box: { w: number; h: number }): Rect {
  const [side, align] = slot.split('-') as [Side, Align];
  const x0 = align === 'start' ? disc.x - LABEL_NUDGE : align === 'end' ? disc.x + LABEL_NUDGE - box.w : disc.x - box.w / 2;
  const y0 = side === 'above' ? disc.y - disc.r - LABEL_GAP - box.h : disc.y + disc.r + LABEL_GAP;
  return { x0, x1: x0 + box.w, y0, y1: y0 + box.h };
}

function LabelProjector({ planets, events, nodes, time, scales, active }: { planets: Planet[]; events: PublicEvent[]; nodes: Nodes; time: Time; scales: Scales; active: string | null }) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const point = useMemo(() => new THREE.Vector3(), []);
  const view = useMemo(() => new THREE.Vector3(), []);
  const bodies = useMemo(() => planets.map(bodyOf), [planets]);
  const layout = useRef({ discs: [] as Disc[], slots: {} as Record<string, Slot>, boxes: {} as Record<string, { w: number; h: number }>, frame: 0 });

  useFrame(() => {
    const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : FOV;
    const scale = size.height / 2 / Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    const { discs, slots, boxes } = layout.current;
    layout.current.frame += 1;

    discs.length = 0;
    planets.forEach((planet, index) => {
      orbitPoint(bodies[index], time.current, point);
      const depth = -view.copy(point).applyMatrix4(camera.matrixWorldInverse).z;
      point.project(camera);
      discs.push({
        x: (point.x * size.width) / 2 + size.width / 2,
        y: (-point.y * size.height) / 2 + size.height / 2,
        r: (bodies[index].radius * (scales.current[planet.id] ?? 1) * scale) / Math.max(depth, 0.1),
        z: point.z,
      });
    });

    // The sun sits in the middle of the view and tags should not cover it.
    const sun: Disc = { x: size.width / 2, y: size.height / 2, r: (SUN_RADIUS * scale) / Math.max(camera.position.length(), 0.1), z: 0 };
    discs.push(sun);

    // Every tag that is showing picks one of six spots around its planet. All of them are scored together, so one tag
    // does not take the place that leaves another with nowhere to go.
    const plans = planets.flatMap((planet, index) => {
      const node = nodes.current[planet.id];
      const inner = node?.firstElementChild as HTMLElement | null;
      const disc = discs[index];
      if (!node || !inner) return [];
      if (disc.z > 1 || !(events.some((item) => item.planetId === planet.id) || active === planet.id)) {
        node.style.visibility = 'hidden';
        return [];
      }
      const tag = inner.firstElementChild as HTMLElement | null;
      if (tag && tag.offsetWidth > 0 && (!boxes[planet.id] || layout.current.frame % 45 === 0)) {
        boxes[planet.id] = { w: tag.offsetWidth, h: tag.offsetHeight };
      }
      const box = boxes[planet.id] ?? { w: 80, h: 24 };
      const rects = SLOTS.map((slot) => slotRect(slot, disc, box));
      const costs = SLOTS.map((slot, slotIndex) => {
        const area = rects[slotIndex];
        let value = slot.endsWith('center') ? 0 : 0.25;
        for (const other of discs) {
          if (other === disc) continue;
          const nearX = Math.min(Math.max(other.x, area.x0), area.x1);
          const nearY = Math.min(Math.max(other.y, area.y0), area.y1);
          if (Math.hypot(other.x - nearX, other.y - nearY) < other.r + 2) value += other === sun ? 5 : 2;
        }
        if (area.x0 < 2 || area.x1 > size.width - 2 || area.y0 < 2 || area.y1 > size.height - 2) value += 6;
        return value;
      });
      return [{ planet, node, inner, disc, rects, costs, current: Math.max(0, SLOTS.indexOf(slots[planet.id] ?? 'above-center')) }];
    });

    const clash = (a: Rect, b: Rect) =>
      Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0 ? 4 : 0;
    const total = (picks: number[]) =>
      plans.reduce((sum, plan, i) => {
        let value = sum + plan.costs[picks[i]];
        for (let j = 0; j < i; j += 1) value += clash(plan.rects[picks[i]], plans[j].rects[picks[j]]);
        return value;
      }, 0);

    let best = plans.map((plan) => plan.current);
    let bestTotal = total(best);
    const walk = (i: number, picks: number[], soFar: number) => {
      if (soFar >= bestTotal) return;
      if (i === plans.length) {
        best = [...picks];
        bestTotal = soFar;
        return;
      }
      for (let slotIndex = 0; slotIndex < SLOTS.length; slotIndex += 1) {
        let extra = plans[i].costs[slotIndex];
        for (let j = 0; j < i; j += 1) extra += clash(plans[i].rects[slotIndex], plans[j].rects[picks[j]]);
        picks.push(slotIndex);
        walk(i + 1, picks, soFar + extra);
        picks.pop();
      }
    };
    walk(0, [], 0);

    // Tags only move when the new arrangement is clearly better, so they do not flicker while planets pass each other.
    const current = plans.map((plan) => plan.current);
    const picks = total(best) + 0.75 < total(current) ? best : current;
    plans.forEach((plan, i) => {
      const slot = SLOTS[picks[i]];
      const [side, align] = slot.split('-') as [Side, Align];
      const chosen = plan.rects[picks[i]];
      slots[plan.planet.id] = slot;
      plan.node.style.transform = `translate3d(${plan.disc.x.toFixed(2)}px,${(side === 'above' ? chosen.y1 : chosen.y0).toFixed(2)}px,0)`;
      plan.node.style.visibility = 'visible';
      plan.node.style.zIndex = String(Math.round((1 - plan.disc.z) * 500));
      plan.inner.dataset.side = side;
      plan.inner.dataset.align = align;
    });
  });

  return null;
}

export default function PlanetScene({ planets, events }: SceneProps) {
  const reducedMotion = useReducedMotion() ?? false;
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const look = LOOK[theme];
  const navigate = useNavigate();
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const active = hovered ?? pinned;
  const nodes = useRef<Record<string, HTMLDivElement | null>>({});
  const time = useRef(0);
  const hover = useRef<string | null>(null);
  const scales = useRef<Record<string, number>>({});
  const depth = useMemo<Depth>(() => ({ near: { value: 10 }, far: { value: 30 } }), []);
  const webgl = useMemo(() => {
    try {
      const canvas = document.createElement('canvas');
      return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
    } catch {
      return false;
    }
  }, []);

  if (!webgl) return <PlanetOrbitFallback planets={planets} events={events} />;

  return (
    <div className="relative h-full w-full">
      <Canvas
        className="h-full w-full"
        dpr={DPR}
        camera={CAMERA}
        gl={GL}
        onPointerMissed={() => setPinned(null)}
      >
        <CameraRig planets={planets} nodes={nodes} />
        <OrbitControls
          enableZoom={false}
          enablePan={false}
          enableDamping
          dampingFactor={0.06}
          rotateSpeed={0.55}
          minPolarAngle={0.35}
          maxPolarAngle={1.38}
        />
        <Clock time={time} hover={hover} paused={reducedMotion} />
        <DepthRange depth={depth} />
        <ambientLight intensity={look.ambient} />
        <pointLight position={[0, 0, 0]} intensity={look.sun} decay={0.28} color="#fffaf2" />
        {dark && <Starfield animate={!reducedMotion} />}
        {dark && <ShootingStars animate={!reducedMotion} />}
        <Sun dark={dark} animate={!reducedMotion} />
        <AsteroidBelt time={time} dark={dark} />
        <RogueAsteroids time={time} dark={dark} />
        {planets.map((planet) => {
          const event = events.find((item) => item.planetId === planet.id);
          return (
            <PlanetBody
              key={planet.id}
              planet={planet}
              event={event}
              time={time}
              hover={hover}
              scales={scales}
              depth={depth}
              dark={dark}
              look={look}
              reducedMotion={reducedMotion}
              onHover={setHovered}
              onOpen={() => {
                if (event) navigate(`/events/${event.slug}`);
                else setPinned((value) => (value === planet.id ? null : planet.id));
              }}
            />
          );
        })}
        <LabelProjector planets={planets} events={events} nodes={nodes} time={time} scales={scales} active={active} />
      </Canvas>

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {planets.map((planet) => {
          const event = events.find((item) => item.planetId === planet.id);
          const open = active === planet.id;
          return (
            <div
              key={planet.id}
              ref={(node) => {
                nodes.current[planet.id] = node;
              }}
              className="absolute left-0 top-0"
              style={{ transform: 'translate3d(-9999px,-9999px,0)' }}
            >
              <div className="scene-label" data-side="above">
                {event ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/events/${event.slug}`)}
                    onPointerEnter={() => {
                      hover.current = planet.id;
                      setHovered(planet.id);
                    }}
                    onPointerLeave={() => {
                      if (hover.current === planet.id) hover.current = null;
                      setHovered((value) => (value === planet.id ? null : value));
                    }}
                    className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-panel/95 px-2.5 py-1 text-[11px] font-semibold text-paper shadow-[0_1px_2px_rgba(60,64,67,0.14),0_6px_16px_-6px_rgba(60,64,67,0.2)] transition-colors hover:text-g-blue-dark dark:shadow-[0_1px_2px_rgba(0,0,0,0.5),0_8px_20px_-8px_rgba(0,0,0,0.9)]"
                    style={{ borderColor: open ? planet.color : undefined }}
                  >
                    {event.phase === 'past' ? (
                      <Check className="size-3 text-g-green-dark" />
                    ) : event.phase === 'live' || Object.values(event.reveal).some((shown) => !shown) ? (
                      <Signal color={planet.color} className="size-2" />
                    ) : (
                      <span className="size-1.5 rounded-full" style={{ backgroundColor: planet.color }} />
                    )}
                    {event.name}
                  </button>
                ) : (
                  <span
                    className={cn(
                      'pointer-events-none inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-panel/95 px-2.5 py-1 text-[11px] font-medium text-muted shadow-[0_1px_2px_rgba(60,64,67,0.14),0_6px_16px_-6px_rgba(60,64,67,0.2)] transition-opacity duration-150 dark:shadow-[0_1px_2px_rgba(0,0,0,0.5),0_8px_20px_-8px_rgba(0,0,0,0.9)]',
                      open ? 'opacity-100' : 'opacity-0',
                    )}
                  >
                    <span className="size-1.5 rounded-full" style={{ backgroundColor: planet.color }} />
                    {planet.name}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
