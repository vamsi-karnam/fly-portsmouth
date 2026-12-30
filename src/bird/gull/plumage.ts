/** Paints the plumage of an adult herring gull into one texture atlas, plus a height map for the feather relief. */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, SRGBColorSpace } from 'three';
import { Rng } from '../../core/rng';
import { ATLAS, bodyColumn, clamp01, FEATHER_SLOT, lerp, REGION, slotX, slotY, smooth, WING_IN, WING_OUT } from './shape';

type Rgb = readonly [number, number, number];
const WHITE: Rgb = [230, 229, 224];
const GREY: Rgb = [131, 140, 151];
const BLACK: Rgb = [30, 31, 35];
const STREAK: Rgb = [128, 114, 98];

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const css = (c: Rgb, alpha = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;

export interface Plumage {
  map: CanvasTexture;
  bump: CanvasTexture | null;
}

/**
 * @param winter birds from October to February have fine grey-brown streaks on the head and neck
 * @param scale 1 = 2048 x 1024, 0.5 = half of that for phones
 */
export function paintPlumage(winter: boolean, scale: number, relief: boolean): Plumage {
  const colour = canvas(scale);
  const height = canvas(scale / 2);
  const c = colour.ctx;
  const h = height.ctx;
  c.fillStyle = css(WHITE);
  c.fillRect(0, 0, ATLAS.width, ATLAS.height);
  h.fillStyle = 'rgb(128,128,128)';
  h.fillRect(0, 0, ATLAS.width, ATLAS.height);

  paintBody(c, h, winter);
  paintCoverts(c, h);
  paintFeathers(c, h);
  paintDetails(c);

  return { map: texture(colour.element, true), bump: relief ? texture(height.element, false) : null };
}

function canvas(scale: number): { element: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const element = document.createElement('canvas');
  element.width = ATLAS.width * scale;
  element.height = ATLAS.height * scale;
  const ctx = element.getContext('2d')!;
  ctx.scale(scale, scale);
  return { element, ctx };
}

function texture(element: HTMLCanvasElement, colour: boolean): CanvasTexture {
  const t = new CanvasTexture(element);
  t.flipY = false;
  t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 4;
  return t;
}

/**
 * One small body feather. It points along +x. Feathers in front lie on the feathers behind them, so
 * the callers paint from the rear row to the front row.
 */
function scale(c: CanvasRenderingContext2D, h: CanvasRenderingContext2D, x: number, y: number, length: number, half: number, base: Rgb, edge: Rgb, contrast: number): void {
  c.beginPath();
  c.moveTo(x - length * 0.5, y - half);
  c.lineTo(x + length * 0.1, y - half);
  c.bezierCurveTo(x + length * 0.42, y - half * 0.95, x + length * 0.5, y - half * 0.4, x + length * 0.5, y);
  c.bezierCurveTo(x + length * 0.5, y + half * 0.4, x + length * 0.42, y + half * 0.95, x + length * 0.1, y + half);
  c.lineTo(x - length * 0.5, y + half);
  c.closePath();
  const g = c.createLinearGradient(x - length * 0.5, 0, x + length * 0.5, 0);
  const dark = mix(base, BLACK, 0.20 * contrast);
  g.addColorStop(0, css(dark));
  g.addColorStop(0.55, css(base));
  g.addColorStop(0.9, css(mix(base, edge, 0.5)));
  g.addColorStop(1, css(edge));
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = css(mix(base, BLACK, 0.5), 0.16 * contrast);
  c.lineWidth = Math.max(0.7, half * 0.07);
  c.stroke();

  const k = h.createLinearGradient(x - length * 0.5, 0, x + length * 0.5, 0);
  k.addColorStop(0, 'rgb(96,96,96)');
  k.addColorStop(0.75, 'rgb(160,160,160)');
  k.addColorStop(1, 'rgb(150,150,150)');
  h.fillStyle = k;
  h.beginPath();
  h.ellipse(x, y, length * 0.5, half, 0, 0, Math.PI * 2);
  h.fill();
}

/** Upper edge of the white under parts: above this share of the half circle the body is grey (the mantle). */
function mantleEdge(z: number): number {
  const front = smooth(-0.092, -0.060, z);
  const rear = 1 - smooth(0.085, 0.128, z);
  return lerp(1.12, 0.605, Math.min(front, rear));
}

function paintBody(c: CanvasRenderingContext2D, h: CanvasRenderingContext2D, winter: boolean): void {
  const r = REGION.body;
  const rng = new Rng(11);
  c.save();
  c.beginPath();
  c.rect(r.x, r.y, r.w, r.h);
  c.clip();
  // Rear to front. Feathers are small on the head and large on the back.
  for (let z = 0.245; z > -0.256;) {
    const size = z < -0.16 ? 0.0042 : lerp(0.0055, 0.0165, smooth(-0.16, 0.02, z));
    const sx = r.x + bodyColumn(Math.max(-0.252, Math.min(0.238, z))) * r.w;
    const perMetre = z < -0.16 ? 4230 : z < -0.09 ? 2487 : 1405;
    const round = z < -0.1 ? 0.11 + (z + 0.25) * 0.45 : 0.19 - Math.max(0, z - 0.05) * 0.7;
    const half = ((size * 0.62) / Math.max(0.05, round)) * r.h;
    const length = size * 2.1 * perMetre;
    const shift = rng.next() * half;
    const edge = mantleEdge(z);
    for (let y = r.y - half + shift; y < r.y + r.h + half; y += half * 1.55) {
      const back = (y - r.y) / r.h;
      const jitter = rng.range(-0.5, 0.5);
      if (back > edge + jitter * 0.03) {
        const base = mix(GREY, WHITE, 0.03 + jitter * 0.05);
        scale(c, h, sx + jitter * 3, y, length, half, base, mix(GREY, WHITE, 0.26), 0.62);
      } else {
        // A cool shade towards the belly keeps the white parts from looking flat.
        const cool = smooth(0.55, 0.05, back) * 0.05;
        const base = mix(mix(WHITE, GREY, cool + 0.015), WHITE, 0.5 + jitter);
        scale(c, h, sx + jitter * 3, y, length, half, base, WHITE, z < -0.12 ? 0.10 : 0.20);
      }
    }
    z -= size * 0.72;
  }

  if (winter) {
    // Streaks follow the feathers. They are dense behind the eye and on the hind neck, thin on throat and forehead.
    for (let i = 0; i < 1250; i++) {
      const z = -0.243 + rng.next() ** 0.8 * 0.165;
      const back = rng.range(0.22, 1);
      const zone = smooth(0.2, 0.6, back) * (1 - smooth(-0.115, -0.078, z)) * (0.45 + 0.55 * smooth(-0.245, -0.205, z));
      if (rng.next() > zone) continue;
      const x = r.x + bodyColumn(z) * r.w;
      const y = r.y + back * r.h;
      const l = lerp(9, 26, rng.next()) * (z < -0.16 ? 1 : 0.95);
      const w = lerp(1.3, 3.4, rng.next());
      c.strokeStyle = css(mix(STREAK, WHITE, rng.range(0, 0.35)), rng.range(0.28, 0.72));
      c.lineWidth = w;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + l * 0.5, y + rng.range(-1.5, 1.5), x + l, y + rng.range(-3, 3));
      c.stroke();
    }
  }
  // A faint grey smudge in front of the eye gives the stern look at a distance.
  const ex = r.x + bodyColumn(-0.2235) * r.w;
  const ey = r.y + (108 / 180) * r.h;
  const smudge = c.createRadialGradient(ex, ey, 2, ex, ey, 42);
  smudge.addColorStop(0, css([92, 90, 88], winter ? 0.42 : 0.24));
  smudge.addColorStop(1, css([92, 90, 88], 0));
  c.fillStyle = smudge;
  c.fillRect(ex - 44, ey - 44, 88, 88);
  c.restore();
}

function paintCoverts(c: CanvasRenderingContext2D, h: CanvasRenderingContext2D): void {
  const rng = new Rng(23);
  const span = WING_OUT - WING_IN;
  for (const upper of [true, false]) {
    const r = upper ? REGION.wingUp : REGION.wingLow;
    c.save();
    c.beginPath();
    c.rect(r.x, r.y, r.w, r.h);
    c.clip();
    h.save();
    h.beginPath();
    h.rect(r.x, r.y, r.w, r.h);
    h.clip();
    c.fillStyle = css(upper ? GREY : WHITE);
    c.fillRect(r.x, r.y, r.w, r.h);
    // Feathers of the wing point to the rear edge, so the drawing is turned by 90 degrees.
    // [first row at this share of the chord, feather length, half width, rows, step]
    const rows: [number, number, number][] = [[0.86, 0.46, 0.0066]];
    for (let v = 0.60; v > 0.36; v -= 0.105) rows.push([v, 0.25, 0.0056]);
    for (let v = 0.34; v > -0.02; v -= 0.052) rows.push([v, 0.125, 0.0043]);
    for (const [v, length, half] of rows) {
      const w = (half / span) * r.w;
      const start = rng.next() * w;
      for (let x = r.x - w + start; x < r.x + r.w + w; x += w * 1.6) {
        const u = (x - r.x) / r.w;
        const jitter = rng.range(-0.5, 0.5);
        const lean = (u - 0.4) * 0.35;
        const base = upper
          ? mix(mix(GREY, WHITE, 0.02 + jitter * 0.05), WHITE, smooth(0.05, 0.0, v) * 0.85)
          : mix(WHITE, GREY, 0.05 + 0.13 * smooth(0.5, 0.95, v) + jitter * 0.03);
        c.save();
        c.translate(x, r.y + v * r.h);
        c.rotate(Math.PI / 2 - lean);
        h.save();
        h.translate(x, r.y + v * r.h);
        h.rotate(Math.PI / 2 - lean);
        scale(c, h, 0, 0, length * r.h, w, base, upper ? mix(GREY, WHITE, v > 0.8 ? 0.2 : 0.28) : WHITE, upper ? 0.68 : 0.3);
        c.restore();
        h.restore();
      }
    }
    c.restore();
    h.restore();
  }
}

/** Share of the length where the black starts, mirror position and size, for each primary from the inside to the wing tip. */
const PRIMARY: readonly { black: number; mirror: number; size: number; tip: number }[] = [
  { black: 2, mirror: 0, size: 0, tip: 0.10 },
  { black: 2, mirror: 0, size: 0, tip: 0.10 },
  { black: 2, mirror: 0, size: 0, tip: 0.10 },
  { black: 2, mirror: 0, size: 0, tip: 0.09 },
  { black: 0.83, mirror: 0, size: 0, tip: 0.065 },
  { black: 0.70, mirror: 0, size: 0, tip: 0.060 },
  { black: 0.56, mirror: 0, size: 0, tip: 0.052 },
  { black: 0.42, mirror: 0, size: 0, tip: 0.046 },
  { black: 0.30, mirror: 0.80, size: 0.075, tip: 0.040 },
  { black: 0.20, mirror: 0.80, size: 0.135, tip: 0.034 },
];

function paintFeathers(c: CanvasRenderingContext2D, h: CanvasRenderingContext2D): void {
  const rng = new Rng(37);
  const { w, h: height, under } = FEATHER_SLOT;
  for (let slot = 0; slot < 13; slot++) {
    for (const below of [false, true]) {
      const x = slotX(slot);
      const y = slotY(slot) + (below ? under : 0);
      const isTail = slot === 12;
      const body: Rgb = isTail ? mix(WHITE, GREY, below ? 0.10 : 0.03) : below ? mix(GREY, WHITE, 0.68) : mix(GREY, WHITE, 0.02);
      c.save();
      c.beginPath();
      c.rect(x, y - 3, w, height + 6);
      c.clip();
      c.fillStyle = css(body);
      c.fillRect(x, y - 3, w, height + 6);
      if (!isTail) {
        // The hidden inner vane is paler than the vane in the light.
        const vane = c.createLinearGradient(0, y, 0, y + height);
        vane.addColorStop(0, css(mix(body, WHITE, 0.10)));
        vane.addColorStop(0.4, css(body));
        vane.addColorStop(1, css(mix(body, below ? WHITE : BLACK, 0.12)));
        c.fillStyle = vane;
        c.fillRect(x, y, w, height);
      }
      const p = PRIMARY[slot];
      const black = below ? mix(BLACK, GREY, 0.30) : BLACK;
      if (p) {
        if (p.black < 1) {
          // The black runs further back on the front vane, so the border is a slanted tongue.
          const bx = x + p.black * w;
          const soft = 10;
          for (let row = 0; row < height; row += 2) {
            const q = row / height;
            const start = bx + 46 * smooth(0.25, 0.75, q) * (p.black < 0.7 ? 1 : 0.35);
            const g = c.createLinearGradient(start - soft, 0, start + soft, 0);
            g.addColorStop(0, css(black, 0));
            g.addColorStop(1, css(black));
            c.fillStyle = g;
            c.fillRect(start - soft, y + row, w, 2);
          }
          if (p.size > 0) {
            c.fillStyle = css(WHITE, below ? 0.92 : 1);
            c.beginPath();
            c.ellipse(x + p.mirror * w, y + height * 0.5, p.size * w * 0.5, height * (slot === 9 ? 0.6 : 0.44), 0, 0, Math.PI * 2);
            c.fill();
          }
        }
        const tip = x + w - p.tip * w;
        c.fillStyle = css(WHITE);
        c.beginPath();
        c.moveTo(tip, y - 2);
        c.quadraticCurveTo(tip + p.tip * w * 0.7, y + height * 0.5, tip, y + height + 2);
        c.lineTo(x + w, y + height + 2);
        c.lineTo(x + w, y - 2);
        c.fill();
      } else if (!isTail) {
        // White tips of the secondaries make the white rear edge of the wing, those of the tertials the white crescent.
        const share = slot === 11 ? 0.17 : 0.145;
        const g = c.createLinearGradient(x + w * (1 - share - 0.05), 0, x + w * (1 - share + 0.03), 0);
        g.addColorStop(0, css(WHITE, 0));
        g.addColorStop(1, css(WHITE));
        c.fillStyle = g;
        c.fillRect(x + w * (1 - share - 0.05), y - 3, w, height + 6);
      }
      // Barbs and shaft.
      const shaft = y + height * (isTail || slot === 11 ? 0.5 : slot === 10 ? 0.44 : 0.34);
      c.lineWidth = 0.8;
      for (let k = 0; k < 72; k++) {
        const bx = x + (k / 72) * w * 1.05 - 8;
        c.strokeStyle = rng.next() > 0.5 ? 'rgba(20,24,30,0.055)' : 'rgba(255,255,255,0.07)';
        c.beginPath();
        c.moveTo(bx, shaft);
        c.lineTo(bx + 22, y - 2);
        c.moveTo(bx, shaft);
        c.lineTo(bx + 26, y + height + 2);
        c.stroke();
      }
      c.strokeStyle = isTail ? 'rgba(150,150,150,0.28)' : 'rgba(24,26,32,0.42)';
      c.lineWidth = 2.1;
      c.beginPath();
      c.moveTo(x, shaft);
      c.lineTo(x + w * 0.95, shaft);
      c.stroke();
      // A darker line on both edges keeps neighbouring feathers apart.
      const g = c.createLinearGradient(0, y, 0, y + height);
      const line = isTail ? 0.10 : 0.26;
      g.addColorStop(0, `rgba(26,30,38,${line})`);
      g.addColorStop(0.1, 'rgba(26,30,38,0)');
      g.addColorStop(0.86, 'rgba(26,30,38,0)');
      g.addColorStop(1, `rgba(26,30,38,${line * 1.2})`);
      c.fillStyle = g;
      c.fillRect(x, y, w * 0.93, height);
      c.restore();

      const k = h.createLinearGradient(0, y, 0, y + height);
      k.addColorStop(0, 'rgb(70,70,70)');
      k.addColorStop(clamp01((shaft - y) / height - 0.04), 'rgb(140,140,140)');
      k.addColorStop(clamp01((shaft - y) / height), 'rgb(190,190,190)');
      k.addColorStop(clamp01((shaft - y) / height + 0.04), 'rgb(140,140,140)');
      k.addColorStop(1, 'rgb(90,90,90)');
      h.fillStyle = k;
      h.fillRect(x, y, w, height);
    }
  }
}

function paintDetails(c: CanvasRenderingContext2D): void {
  // Bill: 0 = base, 1 = tip along x. Upper half in rows 0 to 31, lower half in rows 32 to 63.
  const b = REGION.bill;
  const g = c.createLinearGradient(b.x, 0, b.x + b.w, 0);
  g.addColorStop(0, '#c79a3c');
  g.addColorStop(0.25, '#dd9f1c');
  g.addColorStop(0.75, '#e2a51e');
  g.addColorStop(1, '#dcbf6a');
  c.fillStyle = g;
  c.fillRect(b.x, b.y, b.w, b.h);
  const ridge = c.createLinearGradient(0, b.y, 0, b.y + 32);
  ridge.addColorStop(0.4, 'rgba(255,246,200,0)');
  ridge.addColorStop(1, 'rgba(255,246,200,0.35)');
  c.fillStyle = ridge;
  c.fillRect(b.x, b.y, b.w, 32);
  // Inner faces, seen when the bill is open.
  c.fillStyle = '#b4513c';
  c.fillRect(b.x, b.y, b.w * 0.94, 11);
  c.fillRect(b.x, b.y + 53, b.w * 0.94, 11);
  // Nostril slit.
  c.strokeStyle = 'rgba(70,48,18,0.85)';
  c.lineWidth = 3;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(b.x + b.w * 0.36, b.y + 18);
  c.lineTo(b.x + b.w * 0.49, b.y + 16);
  c.stroke();
  // The red spot near the tip of the lower half. Chicks peck at it to ask for food.
  const sx = b.x + b.w * 0.70;
  const sy = b.y + 42;
  const spot = c.createRadialGradient(sx, sy, 2, sx, sy, 25);
  spot.addColorStop(0, '#cf2115');
  spot.addColorStop(0.66, 'rgba(210,38,22,0.96)');
  spot.addColorStop(1, 'rgba(214,60,30,0)');
  c.fillStyle = spot;
  c.save();
  c.beginPath();
  c.rect(b.x, b.y + 32, b.w, 32);
  c.clip();
  c.fillRect(sx - 26, sy - 26, 52, 52);
  c.restore();

  const e = REGION.eye;
  const cx = e.x + 32;
  const cy = e.y + 32;
  c.fillStyle = '#2a2119';
  c.fillRect(e.x, e.y, e.w, e.h);
  const iris = c.createRadialGradient(cx, cy, 5, cx, cy, 21);
  iris.addColorStop(0, '#d8c46a');
  iris.addColorStop(0.35, '#f0e3a0');
  iris.addColorStop(0.85, '#e8d68a');
  iris.addColorStop(1, '#6e5a2c');
  c.fillStyle = iris;
  disc(c, cx, cy, 21);
  c.fillStyle = '#07070a';
  disc(c, cx, cy, 6.6);
  c.fillStyle = 'rgba(255,255,255,0.95)';
  disc(c, cx - 4, cy - 6, 2.1);

  const l = REGION.leg;
  const legs = c.createLinearGradient(l.x, 0, l.x + l.w, 0);
  legs.addColorStop(0, '#d79a94');
  legs.addColorStop(1, '#dfa8a0');
  c.fillStyle = legs;
  c.fillRect(l.x, l.y, l.w, l.h);
  c.strokeStyle = 'rgba(150,84,82,0.30)';
  c.lineWidth = 1.5;
  for (let k = 0; k < 40; k++) {
    c.beginPath();
    c.moveTo(l.x + k * 6.4, l.y);
    c.lineTo(l.x + k * 6.4 + 3, l.y + l.h);
    c.stroke();
  }
  for (const [region, colour] of [[REGION.mouth, '#b4513c'], [REGION.claw, '#2b2523'], [REGION.ring, '#d98a2c'], [REGION.white, css(WHITE)]] as const) {
    c.fillStyle = colour;
    c.fillRect(region.x - 4, region.y - 4, region.w + 8, region.h + 8);
  }
}

function disc(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
