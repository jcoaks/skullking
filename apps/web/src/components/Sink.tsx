import { useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { Card } from './Card';
import type { Lying } from './Gather';

/** The whole sinking, in seconds, and how long before the next trick it starts. */
const TOTAL_S = 3.4;
export const SINK_LEAD_MS = 3600;

type Point = { x: number; y: number };
type Box = { left: number; top: number; width: number; height: number };

const TAU = Math.PI * 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Progress of `t` between two moments, eased at both ends. */
const span = (t: number, from: number, to: number) => {
  const p = clamp((t - from) / (to - from));
  return p * p * (3 - 2 * p);
};

/** The sea seen from above: deep in the middle, with foam turning around the whirlpool. */
function drawWater(ctx: CanvasRenderingContext2D, w: number, h: number, c: Point, t: number) {
  const open = span(t, 0, 0.75);
  const close = span(t, 2.85, TOTAL_S);
  const reach = Math.hypot(Math.max(c.x, w - c.x), Math.max(c.y, h - c.y)) * 1.12;
  const radius = reach * open * (1 - close);
  ctx.clearRect(0, 0, w, h);
  if (radius < 1) return;
  const edge = (extra: number) => {
    ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * TAU;
      const wave = 1 + 0.035 * Math.sin(a * 5 + t * 3) + 0.025 * Math.sin(a * 9 - t * 4);
      const r = Math.max(0, radius * wave + extra);
      ctx.lineTo(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
    }
    ctx.closePath();
  };
  // Wet rim on the paper, then foam, then the water itself.
  edge(9);
  ctx.fillStyle = 'rgba(28, 43, 54, 0.25)';
  ctx.fill();
  edge(4);
  ctx.fillStyle = '#e9f1ea';
  ctx.fill();
  ctx.save();
  edge(0);
  ctx.clip();
  const sea = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, reach);
  sea.addColorStop(0, '#04161f');
  sea.addColorStop(0.22, '#0a3340');
  sea.addColorStop(0.55, '#17596a');
  sea.addColorStop(1, '#2f7f8c');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, w, h);
  // Spiral streaks: each one drifts inwards as it turns.
  ctx.lineCap = 'round';
  for (let i = 0; i < 84; i++) {
    const seed = (i * 0.754878) % 1;
    const drift = (seed + t * 0.16) % 1;
    const r = reach * (1 - drift) + 14;
    const a = i * 2.39996 + t * (0.5 + 70 / (r + 40));
    const sweep = 0.16 + 0.3 * ((i * 0.37) % 1);
    ctx.beginPath();
    for (let k = 0; k <= 10; k++) {
      const q = k / 10;
      const rr = r * (1 - q * sweep * 0.22);
      ctx.lineTo(c.x + Math.cos(a + q * sweep) * rr, c.y + Math.sin(a + q * sweep) * rr);
    }
    const light = Math.sin(drift * Math.PI);
    ctx.strokeStyle =
      i % 3 === 0 ? `rgba(4, 22, 31, ${0.3 * light})` : `rgba(214, 238, 232, ${0.34 * light})`;
    ctx.lineWidth = 1 + 2.4 * ((i * 0.71) % 1);
    ctx.stroke();
  }
  ctx.restore();
}

/** A broken, uneven line of foam around a point. */
function foam(ctx: CanvasRenderingContext2D, c: Point, r: number, seed: number) {
  for (let k = 0; k < 5; k++) {
    const from = seed * 2.3 + (k / 5) * TAU;
    const sweep = 0.55 + 0.5 * ((seed * 3.7 + k * 0.618) % 1);
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) {
      const a = from + (i / 14) * sweep;
      const rr = r * (1 + 0.05 * Math.sin(a * 3 + seed * 5) + 0.03 * Math.sin(a * 7 + seed));
      ctx.lineTo(c.x + Math.cos(a) * rr, c.y + Math.sin(a) * rr);
    }
    ctx.stroke();
  }
}

/** The painted arm, straight and tip up (scripts/art/post.py `arm_strips`). */
const CELL = { w: 148, h: 800 };
let sheetArt: HTMLImageElement | undefined;
/** Loads the arm ahead of time, so it is there when the Kraken shows up. */
export function preloadArms(): HTMLImageElement {
  if (!sheetArt) {
    sheetArt = new Image();
    sheetArt.src = '/art/efectos/tentaculo.webp';
  }
  return sheetArt;
}

type Arm = {
  /** Where it comes out, around the cards, and how far from them (1 = on the ring). */
  angle: number;
  far: number;
  /** Which way it bends: the suckers, painted on the right, stay inside the curl. */
  side: 1 | -1;
  delay: number;
  /** Length beyond the middle of the cards, in card heights, and width against its painting. */
  extra: number;
  wide: number;
  /** From which part of its length it curls, and how much it turns in all (radians). */
  from: number;
  turn: number;
  /** Turn of the stretch before the curl, how much it snakes and how fast. */
  lean: number;
  wave: number;
  speed: number;
  /** Comes up turned this much away and whips down on the cards. */
  whip: number;
  /** How much it curls and uncurls while it is out. */
  pulse: number;
};

/** Arms of one animal, each busy with its own gesture. Drawn from the bottom to the top. */
const ARMS: Arm[] = [
  // Feels around at the edge without ever reaching the cards.
  {
    angle: 2.25,
    far: 1.22,
    side: 1,
    delay: 0.3,
    extra: -0.35,
    wide: 0.95,
    from: 0.2,
    turn: 3.2,
    lean: 0.9,
    wave: 1,
    speed: 3,
    whip: 0,
    pulse: 0.9,
  },
  // Lies down across the cards, heavy and slow.
  {
    angle: 1.45,
    far: 1.04,
    side: -1,
    delay: 0.04,
    extra: 0.6,
    wide: 1.05,
    from: 0.6,
    turn: 1,
    lean: 0.35,
    wave: 0.3,
    speed: 1.8,
    whip: 0,
    pulse: 0,
  },
  // Snakes in fast.
  {
    angle: 0.3,
    far: 1.16,
    side: -1,
    delay: 0.14,
    extra: 0.9,
    wide: 1,
    from: 0.55,
    turn: 2.2,
    lean: -0.5,
    wave: 3.4,
    speed: 7,
    whip: 0.4,
    pulse: 0.2,
  },
  // Hooks the pile from the other side and tugs.
  {
    angle: 4.5,
    far: 1.1,
    side: 1,
    delay: 0.16,
    extra: 1,
    wide: 1,
    from: 0.45,
    turn: 3.8,
    lean: 0.5,
    wave: 0.8,
    speed: 3.4,
    whip: 0,
    pulse: 0.45,
  },
  // The biggest one wraps around everything.
  {
    angle: 2.95,
    far: 1.12,
    side: 1,
    delay: 0,
    extra: 1.2,
    wide: 1.1,
    from: 0.5,
    turn: 3,
    lean: 0.55,
    wave: 0.5,
    speed: 2.6,
    whip: 0,
    pulse: 0,
  },
  // Rises high and slaps the pile last.
  {
    angle: 5.8,
    far: 1.16,
    side: -1,
    delay: 0.1,
    extra: 0.5,
    wide: 0.95,
    from: 0.35,
    turn: 1.1,
    lean: 0.1,
    wave: 0.7,
    speed: 4,
    whip: 1.7,
    pulse: 0,
  },
];

/** One arm, sliding out of the water at its base and bent along its curve, slice by slice. */
function drawArm(
  ctx: CanvasRenderingContext2D,
  art: HTMLImageElement,
  arm: Arm,
  c: Point,
  ring: { rx: number; ry: number },
  size: number,
  t: number,
) {
  const grown = span(t, 0.45 + arm.delay, 1.3 + arm.delay);
  if (grown <= 0.02) return;
  const grip = span(t, 1.1, 1.65);
  const base = {
    x: c.x + Math.cos(arm.angle) * ring.rx * arm.far,
    y: c.y + Math.sin(arm.angle) * ring.ry * arm.far,
  };
  const inward = Math.atan2(c.y - base.y, c.x - base.x);
  const length = Math.hypot(c.x - base.x, c.y - base.y) + size * arm.extra;
  const width = length * (CELL.w / CELL.h) * arm.wide;
  const steps = 72;
  const step = length / steps;
  const shown = Math.max(2, Math.round(steps * grown));
  const strike = 1 - span(t, 1.2, 1.42);

  let { x, y } = base;
  let a = inward - arm.side * (arm.lean * 0.6 + arm.whip * strike);
  // How the turn is spread along the curl: gentle first, tight at the tip.
  const curled = steps * (1 - arm.from);
  const turn =
    arm.turn * (0.55 + 0.45 * grip) * (1 + arm.pulse * 0.6 * Math.sin(t * arm.speed * 1.3));
  const { e, f } = ctx.getTransform();
  const k = ctx.getTransform().a;
  for (let i = 0; i < shown; i++) {
    const s = i / steps;
    const curl = s > arm.from ? (2 * (s - arm.from)) / (1 - arm.from) / curled : 0;
    const da =
      arm.side * curl * turn +
      (arm.side * arm.lean) / steps +
      Math.sin(s * 8 - t * arm.speed + arm.angle * 1.7) * 0.016 * arm.wave * (1 - grip * 0.5);
    // Frame of this slice: x across the arm, y back towards the base; mirrored to bend the other way.
    const cos = Math.cos(a + Math.PI / 2) * k;
    const sin = Math.sin(a + Math.PI / 2) * k;
    ctx.setTransform(cos * arm.side, sin * arm.side, -sin, cos, x * k + e, y * k + f);
    // The tip comes out first. Slices overlap a little more where the arm bends, to leave no gaps.
    const q = 1 - grown + (i / shown) * grown;
    const slice = (CELL.h * grown) / shown;
    const lap = 1 + Math.abs(da) * width * 0.5;
    const over = (lap / step) * slice;
    const sy = Math.max(0, CELL.h * (1 - q) - slice - over);
    const sh = Math.min(CELL.h - sy, slice + over);
    ctx.drawImage(art, 0, sy, CELL.w, sh, -width / 2, -step - lap, width, (sh / slice) * step);
    a += da;
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
  }
  ctx.setTransform(k, 0, 0, k, e, f);

  // The base is still under water: it dissolves into the sea, with foam where it breaks the surface.
  const thick = width * 0.5;
  ctx.globalCompositeOperation = 'destination-out';
  const deep = ctx.createRadialGradient(base.x, base.y, 0, base.x, base.y, thick * 2.4);
  deep.addColorStop(0, 'rgba(0, 0, 0, 1)');
  deep.addColorStop(0.4, 'rgba(0, 0, 0, 0.9)');
  deep.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = deep;
  ctx.fillRect(base.x - thick * 2.4, base.y - thick * 2.4, thick * 4.8, thick * 4.8);
  ctx.globalCompositeOperation = 'source-over';
  const out = { x: base.x + Math.cos(inward) * thick, y: base.y + Math.sin(inward) * thick };
  ctx.lineCap = 'round';
  for (let n = 0; n < 2; n++) {
    const q = (t * 0.9 + n * 0.5 + arm.angle) % 1;
    ctx.strokeStyle = `rgba(226, 243, 237, ${0.6 * (1 - q) * grown})`;
    ctx.lineWidth = 2.4 * (1 - q) + 0.4;
    foam(ctx, out, thick * (0.95 + q), arm.angle + n);
  }
}

/** Rings, bubbles and the last splash, over the cards. */
function drawSurface(ctx: CanvasRenderingContext2D, c: Point, size: number, t: number) {
  const under = span(t, 1.6, 2.6);
  const gone = span(t, 2.75, 3.2);
  if (under <= 0 || gone >= 1) return;
  ctx.globalAlpha = 1 - gone;
  // The water closing over the cards.
  const r = size * 1.15;
  const dark = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
  dark.addColorStop(0, `rgba(5, 32, 42, ${0.85 * under})`);
  dark.addColorStop(0.6, `rgba(8, 44, 56, ${0.6 * under})`);
  dark.addColorStop(1, 'rgba(8, 44, 56, 0)');
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    const p = clamp((t - 1.75 - i * 0.24) / 0.95);
    if (p <= 0 || p >= 1) continue;
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(226, 243, 237, ${0.6 * Math.min(1, p * 5) * (1 - p)})`;
    ctx.lineWidth = 3.2 * (1 - p) + 0.5;
    foam(ctx, c, size * (0.25 + p * 1.15), i * 1.3 + 0.4);
  }
  for (let i = 0; i < 26; i++) {
    const p = clamp((t - 1.8 - ((i * 0.618) % 1) * 0.8) / 0.6);
    if (p <= 0 || p >= 1) continue;
    const a = i * 2.4;
    const d = size * (0.08 + 0.5 * ((i * 0.37) % 1)) * (0.6 + p * 0.5);
    ctx.strokeStyle = `rgba(232, 247, 242, ${0.9 * Math.sin(p * Math.PI)})`;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, 1.5 + 4 * ((i * 0.71) % 1) * p, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * A destroyed trick, seen from above: the table turns into sea, the cards whirl together and the
 * Kraken's arms close over them and drag them under. Without the Kraken (a White Whale that only
 * had special cards to eat) the sea swallows them on its own. Calls `onDone` when it is over.
 */
export function TrickSink({
  cards,
  table,
  centre,
  arms,
  onDone,
}: {
  cards: Lying[];
  /** The felt the sea covers. */
  table: Box;
  /** The middle of the cards on the table. */
  centre: Point;
  arms: boolean;
  onDone: () => void;
}) {
  const scope = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const root = scope.current;
    const [back, front] = root?.querySelectorAll('canvas') ?? [];
    const water = back?.getContext('2d');
    const above = front?.getContext('2d');
    if (reduce || !root || !back || !front || !water || !above) {
      done.current();
      return;
    }
    // Each arm is drawn apart, so that dissolving its base leaves the others alone.
    const sheet = document.createElement('canvas');
    const single = sheet.getContext('2d');
    if (!single) {
      done.current();
      return;
    }
    const art = preloadArms();
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    for (const cv of [back, front, sheet]) {
      cv.width = Math.round(table.width * dpr);
      cv.height = Math.round(table.height * dpr);
    }
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('.clon'));
    const c = { x: centre.x - table.left, y: centre.y - table.top };
    const size = cards[0]?.rect.height ?? 120;
    const ring = {
      rx: Math.min(table.width * 0.42, size * 1.55),
      ry: Math.min(table.height * 0.43, size * 1.15),
    };
    const half = (cards.length - 1) / 2;
    const start = performance.now();
    const scroll = { x: window.scrollX, y: window.scrollY };
    let raf = 0;

    const frame = (now: number) => {
      const t = (now - start) / 1000;
      if (t >= TOTAL_S) {
        done.current();
        return;
      }
      const depth = span(t, 1.6, 2.75);
      // Everything here is fixed to the window: follow the table if the page scrolls.
      const shift = `${scroll.x - window.scrollX}px ${scroll.y - window.scrollY}px`;
      for (const el of [back, front, ...nodes]) el.style.translate = shift;
      water.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawWater(water, table.width, table.height, c, t);

      above.setTransform(dpr, 0, 0, dpr, 0, 0);
      above.clearRect(0, 0, table.width, table.height);
      if (arms && art.complete && art.naturalWidth > 0 && depth < 1) {
        above.save();
        // Arms and cards go down together: smaller, turning, bluer and dimmer.
        above.translate(c.x, c.y);
        above.rotate(depth * 0.5);
        above.scale(1 - depth * 0.55, 1 - depth * 0.55);
        above.translate(-c.x, -c.y);
        for (const arm of ARMS) {
          single.setTransform(dpr, 0, 0, dpr, 0, 0);
          single.clearRect(0, 0, table.width, table.height);
          drawArm(single, art, arm, c, ring, size, t);
          above.shadowColor = 'rgba(2, 9, 13, 0.5)';
          above.shadowOffsetX = 5 * dpr;
          above.shadowOffsetY = 8 * dpr;
          above.drawImage(sheet, 0, 0, table.width, table.height);
          above.shadowColor = 'transparent';
        }
        above.restore();
        above.globalCompositeOperation = 'source-atop';
        above.fillStyle = `rgba(8, 44, 56, ${0.8 * depth})`;
        above.fillRect(0, 0, table.width, table.height);
        above.globalCompositeOperation = 'destination-out';
        above.fillStyle = `rgba(0, 0, 0, ${depth ** 2.2})`;
        above.fillRect(0, 0, table.width, table.height);
        above.globalCompositeOperation = 'source-over';
      }
      drawSurface(above, c, size, t);

      const gather = span(t, 0.35, 1.2);
      const tug = span(t, 1.25, 1.4) * (1 - depth);
      nodes.forEach((el, i) => {
        const r = cards[i]?.rect;
        if (!r) return;
        const from = { x: r.left + r.width / 2 - centre.x, y: r.top + r.height / 2 - centre.y };
        // Round the whirlpool on the way in, then down with the arms.
        const turn = gather * 0.9 * (1 - gather) * 2 + depth * 0.5;
        const pull = 1 - gather;
        const fan = { x: (i - half) * 8 * gather, y: (i - half) * 2 * gather };
        const px = (from.x * pull + fan.x) * (1 - depth * 0.55);
        const py = (from.y * pull + fan.y) * (1 - depth * 0.55);
        const x = px * Math.cos(turn) - py * Math.sin(turn) + Math.sin(t * 46) * 2.2 * tug;
        const y = px * Math.sin(turn) + py * Math.cos(turn) + Math.cos(t * 39) * 1.8 * tug;
        const bob = Math.sin(t * 5 + i) * 2.5 * (1 - gather) * clamp(t * 3);
        const rot = (i - half) * 6 * gather + (turn * 180) / Math.PI + bob;
        const scale = 1 - 0.06 * gather - 0.55 * depth;
        el.style.transform = `translate(${x - from.x}px, ${y - from.y}px) rotate(${rot}deg) scale(${scale})`;
        el.style.filter = `brightness(${1 - 0.6 * depth}) saturate(${1 - 0.5 * depth}) blur(${2.5 * depth}px)`;
        el.style.opacity = String(1 - depth ** 2.4);
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reduce, cards, table, centre, arms]);

  const box = { left: table.left, top: table.top, width: table.width, height: table.height };
  return (
    <div ref={scope} aria-hidden="true">
      <canvas className="vuelo mar" style={box} />
      {cards.map((c) => (
        <div
          key={c.card.id}
          className="vuelo clon"
          style={{
            left: c.rect.left,
            top: c.rect.top,
            width: c.rect.width,
            height: c.rect.height,
            ['--fs' as string]: `${c.rect.width / 6}px`,
          }}
        >
          <Card card={c.card} tigressAs={c.tigressAs} />
        </div>
      ))}
      <canvas className="vuelo mar" style={box} />
    </div>
  );
}
