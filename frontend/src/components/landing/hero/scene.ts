/**
 * Procedural hero: an isometric survey drawing of the example lot that
 * builds itself as `p` goes 0 → 1 (stakes → slab → frame → cladding →
 * windows → dusk). It is the stand-in until the generated video frames are
 * dropped into /public/hero, and it exports the same anchor points the
 * overlay callouts attach to.
 */

export type Pt = { x: number; y: number };
export type V3 = [number, number, number];

const C30 = Math.cos(Math.PI / 6);
export const FOOT = { w: 16, d: 8 };
export const STAKES: V3[] = [
  [0, 0, 0],
  [16, 0, 0],
  [16, 8, 0],
  [0, 8, 0],
];

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function camera(vw: number, vh: number) {
  const wide = vw >= 900;
  const s = Math.min((vw * (wide ? 0.44 : 0.78)) / 20.8, (vh * (wide ? 0.5 : 0.36)) / 19.6);
  return { s, cx: vw * (wide ? 0.62 : 0.5), cy: vh * (wide ? 0.5 : 0.56) };
}

export function project([x, y, z]: V3, vw: number, vh: number): Pt {
  const { s, cx, cy } = camera(vw, vh);
  const X = x - FOOT.w / 2;
  const Y = y - FOOT.d / 2;
  return { x: cx + (X - Y) * C30 * s, y: cy + (X + Y) * 0.5 * s - z * s };
}

/* ───────────── stages ───────────── */
export const STAGE = {
  slab: [0.1, 0.22],
  frameLow: [0.22, 0.44],
  frameUp: [0.42, 0.6],
  clad: [0.6, 0.74],
  windows: [0.72, 0.84],
  dusk: [0.84, 0.98],
} as const;

type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; zTopBack?: number };
const MAIN: Box = { x0: 0, x1: 12, y0: 0, y1: 8, z0: 0.4, z1: 3.4 };
const UPPER: Box = { x0: 0, x1: 9, y0: 0, y1: 8, z0: 3.4, z1: 6.4, zTopBack: 7.5 };
const GARAGE: Box = { x0: 12, x1: 16, y0: 1, y1: 8, z0: 0.4, z1: 3.2 };

/* windows per face: [face, a0, a1, z0, z1] (a = x on y-faces, y on x-faces) */
const WINDOWS: { box: Box; face: "y" | "x"; a: [number, number]; z: [number, number]; glow: boolean }[] = [
  { box: MAIN, face: "y", a: [0.9, 4.1], z: [0.7, 3.0], glow: true },
  { box: MAIN, face: "y", a: [4.8, 8.2], z: [0.7, 3.0], glow: true },
  { box: MAIN, face: "y", a: [9.4, 11.4], z: [1.4, 3.0], glow: true },
  { box: UPPER, face: "y", a: [0.8, 3.6], z: [3.9, 5.9], glow: true },
  { box: UPPER, face: "y", a: [5.2, 8.3], z: [4.6, 5.9], glow: true },
  { box: UPPER, face: "x", a: [1.6, 6.2], z: [4.0, 5.9], glow: true },
  { box: GARAGE, face: "y", a: [12.6, 15.4], z: [0.4, 2.6], glow: false },
];

const TREES: [number, number, number][] = [
  [-6, -9, 9], [-1, -10, 11], [4, -11, 10], [9, -10, 12], [14, -10, 9], [19, -9, 11],
  [24, -6, 8], [-10, -3, 10], [-11, 3, 8], [26, 1, 10], [-3, -14, 12], [12, -15, 13],
];

/* ───────────── drawing helpers ───────────── */
type Ctx = CanvasRenderingContext2D;

function line(ctx: Ctx, a: Pt, b: Pt, frac = 1) {
  if (frac <= 0) return;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(lerp(a.x, b.x, frac), lerp(a.y, b.y, frac));
  ctx.stroke();
}

function poly(ctx: Ctx, pts: Pt[], fill?: string, stroke?: string) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

const vel = (a: number) => `rgba(238,240,236,${a})`;

/** z of the top face at a given y (shed roof slopes up toward the back) */
const topZ = (b: Box, y: number, rise: number) => {
  const top = b.z0 + (b.z1 - b.z0) * rise;
  if (!b.zTopBack) return top;
  const back = b.z0 + (b.zTopBack - b.z0) * rise;
  return lerp(back, top, (y - b.y0) / (b.y1 - b.y0));
};

function drawBox(ctx: Ctx, b: Box, rise: number, clad: number, vw: number, vh: number, studs: boolean) {
  if (rise <= 0) return;
  const P = (x: number, y: number, z: number) => project([x, y, z], vw, vh);
  const zt = (y: number) => topZ(b, y, rise);

  const faceY = [P(b.x0, b.y1, b.z0), P(b.x1, b.y1, b.z0), P(b.x1, b.y1, zt(b.y1)), P(b.x0, b.y1, zt(b.y1))];
  const faceX = [P(b.x1, b.y0, b.z0), P(b.x1, b.y1, b.z0), P(b.x1, b.y1, zt(b.y1)), P(b.x1, b.y0, zt(b.y0))];
  const top = [P(b.x0, b.y0, zt(b.y0)), P(b.x1, b.y0, zt(b.y0)), P(b.x1, b.y1, zt(b.y1)), P(b.x0, b.y1, zt(b.y1))];

  // occlude what is behind once the walls are sheathed
  const a = clamp(clad);
  poly(ctx, faceY, `rgba(26,31,28,${0.35 + a * 0.65})`);
  poly(ctx, faceX, `rgba(20,24,22,${0.35 + a * 0.65})`);
  poly(ctx, top, `rgba(37,43,39,${0.3 + a * 0.7})`);

  // framing studs (fade as cladding goes on)
  if (studs && a < 1) {
    ctx.strokeStyle = vel(0.32 * (1 - a));
    ctx.lineWidth = 1;
    for (let x = b.x0 + 0.8; x < b.x1; x += 0.8) line(ctx, P(x, b.y1, b.z0), P(x, b.y1, zt(b.y1)));
    for (let y = b.y0 + 0.8; y < b.y1; y += 0.8) line(ctx, P(b.x1, y, b.z0), P(b.x1, y, zt(y)));
  }
  // cedar boards on the upper volume
  if (b === UPPER && a > 0) {
    ctx.strokeStyle = `rgba(185,135,78,${0.32 * a})`;
    ctx.lineWidth = 1;
    for (let x = b.x0 + 0.35; x < b.x1; x += 0.35) line(ctx, P(x, b.y1, b.z0), P(x, b.y1, zt(b.y1)));
    for (let y = b.y0 + 0.35; y < b.y1; y += 0.35) line(ctx, P(b.x1, y, b.z0), P(b.x1, y, zt(y)));
  }

  ctx.lineWidth = 1.4;
  ctx.strokeStyle = vel(0.92);
  poly(ctx, faceY, undefined, vel(0.92));
  poly(ctx, faceX, undefined, vel(0.92));
  poly(ctx, top, undefined, vel(0.92));
}

function drawConifer(ctx: Ctx, base: Pt, h: number, s: number, alpha: number) {
  const tiers = 4;
  ctx.strokeStyle = vel(alpha);
  ctx.lineWidth = 1;
  for (let i = 0; i < tiers; i++) {
    const y0 = base.y - (h * s * i) / tiers - h * s * 0.12;
    const y1 = y0 - (h * s) / tiers - h * s * 0.18;
    const w = (h * s * 0.28 * (tiers - i)) / tiers;
    ctx.beginPath();
    ctx.moveTo(base.x - w, y0);
    ctx.lineTo(base.x, y1);
    ctx.lineTo(base.x + w, y0);
    ctx.stroke();
  }
  line(ctx, base, { x: base.x, y: base.y - h * s * 0.14 });
}

/* ───────────── main draw ───────────── */
export function drawScene(ctx: Ctx, vw: number, vh: number, p: number, t: number) {
  const P = (x: number, y: number, z = 0) => project([x, y, z], vw, vh);
  const { s } = camera(vw, vh);
  const dusk = easeOut(seg(p, ...STAGE.dusk));

  // ground: ink with a light pool that warms at dusk
  ctx.fillStyle = "#121614";
  ctx.fillRect(0, 0, vw, vh);
  const c = P(8, 4, 2);
  const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, Math.max(vw, vh) * 0.7);
  g.addColorStop(0, dusk > 0 ? `rgba(${lerp(40, 92, dusk)},${lerp(56, 60, dusk)},${lerp(72, 38, dusk)},0.55)` : "rgba(40,56,72,0.55)");
  g.addColorStop(1, "rgba(18,22,20,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, vw, vh);

  // survey grid inside the parcel
  ctx.lineWidth = 1;
  ctx.strokeStyle = vel(0.06);
  for (let x = -6; x <= 22; x += 2) line(ctx, P(x, -6), P(x, 14));
  for (let y = -6; y <= 14; y += 2) line(ctx, P(-6, y), P(22, y));

  // property line (dashed) and street
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = vel(0.35);
  poly(ctx, [P(-6, -6), P(22, -6), P(22, 14), P(-6, 14)], undefined, vel(0.35));
  ctx.setLineDash([]);
  ctx.strokeStyle = vel(0.18);
  line(ctx, P(-16, 16), P(34, 16));
  line(ctx, P(-16, 21), P(34, 21));
  ctx.setLineDash([14, 12]);
  line(ctx, P(-16, 18.5), P(34, 18.5));
  ctx.setLineDash([]);

  // lawn + driveway + path lights at the end
  const lawn = seg(p, 0.78, 0.92);
  if (lawn > 0) {
    poly(ctx, [P(-6, -6), P(22, -6), P(22, 14), P(-6, 14)], `rgba(43,168,74,${0.07 * lawn})`);
    poly(ctx, [P(12.4, 8), P(15.6, 8), P(15.6, 16), P(12.4, 16)], `rgba(213,216,210,${0.12 * lawn})`, vel(0.25 * lawn));
    line(ctx, P(6.5, 8), P(6.5, 16), lawn);
  }

  // trees behind the lot
  for (const [x, y, h] of [...TREES].sort((a, b) => a[0] + a[1] - (b[0] + b[1]))) {
    drawConifer(ctx, P(x, y), h, s, 0.22 + dusk * 0.06);
  }

  // stakes behind the house go down before it is built in front of them
  const pulled = seg(p, 0.62, 0.7);
  STAKES.forEach((st, i) => {
    if (i === 2 || pulled >= 1) return;
    drawStake(ctx, P(st[0], st[1], 0), s, t + i * 0.9, 1 - pulled);
  });

  // slab
  const slab = easeOut(seg(p, ...STAGE.slab));
  if (slab > 0) {
    drawBox(ctx, { x0: 0, x1: 16, y0: 0, y1: 8, z0: 0, z1: 0.4 }, slab, 1, vw, vh, false);
  }

  const clad = easeOut(seg(p, ...STAGE.clad));
  drawBox(ctx, MAIN, easeOut(seg(p, ...STAGE.frameLow)), clad, vw, vh, true);
  drawBox(ctx, UPPER, easeOut(seg(p, ...STAGE.frameUp)), clad, vw, vh, true);
  drawBox(ctx, GARAGE, easeOut(seg(p, STAGE.frameLow[0] + 0.06, STAGE.frameLow[1] + 0.04)), clad, vw, vh, true);

  // windows: outlines first, then glow at dusk
  const win = easeOut(seg(p, ...STAGE.windows));
  for (const w of WINDOWS) {
    if (win <= 0) break;
    const b = w.box;
    const pts =
      w.face === "y"
        ? [P(w.a[0], b.y1, w.z[0]), P(w.a[1], b.y1, w.z[0]), P(w.a[1], b.y1, w.z[1]), P(w.a[0], b.y1, w.z[1])]
        : [P(b.x1, w.a[0], w.z[0]), P(b.x1, w.a[1], w.z[0]), P(b.x1, w.a[1], w.z[1]), P(b.x1, w.a[0], w.z[1])];
    const lit = w.glow ? dusk : 0;
    ctx.save();
    if (lit > 0) {
      ctx.shadowColor = `rgba(255,176,92,${0.8 * lit})`;
      ctx.shadowBlur = 28 * lit;
    }
    poly(ctx, pts, lit > 0 ? `rgba(255,${lerp(190, 176, lit)},${lerp(140, 92, lit)},${0.12 + 0.82 * lit})` : `rgba(47,107,255,${0.1 * win})`, vel(0.9 * win));
    ctx.restore();
  }
  if (dusk > 0) {
    for (let y = 9; y <= 15; y += 2) {
      const q = P(6.1, y, 0.15);
      ctx.save();
      ctx.shadowColor = "rgba(255,190,110,0.9)";
      ctx.shadowBlur = 12 * dusk;
      ctx.fillStyle = `rgba(255,214,150,${dusk})`;
      ctx.beginPath();
      ctx.arc(q.x, q.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // string lines (pulled at cladding) and the front stake, which stays
  ctx.lineWidth = 1;
  ctx.strokeStyle = vel(0.7 * (1 - pulled));
  if (pulled < 1) {
    for (let i = 0; i < 4; i++) {
      const [a, b] = [STAKES[i], STAKES[(i + 1) % 4]];
      line(ctx, P(a[0], a[1], 0.5), P(b[0], b[1], 0.5));
    }
  }
  drawStake(ctx, P(STAKES[2][0], STAKES[2][1], 0), s, t + 1.8, 1);
}

export function drawStake(ctx: Ctx, base: Pt, s: number, t: number, alpha = 1) {
  const h = Math.max(22, s * 1.6);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = "#b9874e";
  ctx.lineWidth = 3;
  line(ctx, base, { x: base.x, y: base.y - h });
  // tape: two fluttering ribbons
  const sway = Math.sin(t * 2.4) * 0.35;
  ctx.fillStyle = "#ff3e8a";
  for (const k of [0, 1]) {
    const y = base.y - h + 4 + k * 5;
    ctx.beginPath();
    ctx.moveTo(base.x, y);
    ctx.quadraticCurveTo(base.x + h * 0.35, y + h * (0.05 + sway * 0.12), base.x + h * (0.55 + k * 0.08), y + h * (0.22 + sway * 0.2));
    ctx.lineTo(base.x + h * (0.5 + k * 0.08), y + h * (0.28 + sway * 0.2));
    ctx.quadraticCurveTo(base.x + h * 0.3, y + h * (0.12 + sway * 0.1), base.x, y + 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/* ───────────── anchors the overlay attaches to ───────────── */
export type Anchors = {
  stakes: Pt[];
  area: [Pt, Pt]; // dimension along the front façade
  height: [Pt, Pt]; // vertical dimension on the front corner
  roof: Pt;
  stake: Pt; // the stake that stays
};

export function anchors(vw: number, vh: number): Anchors {
  const P = (x: number, y: number, z = 0) => project([x, y, z], vw, vh);
  return {
    stakes: STAKES.map((s) => P(s[0], s[1], 0)),
    area: [P(0, 10.2, 0), P(16, 10.2, 0)],
    height: [P(19, 8, 0), P(19, 8, 6.4)],
    roof: P(4.5, 2, 7.2),
    stake: P(16, 8, 1.5),
  };
}
