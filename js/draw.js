// Kamera karesinin üstüne ince iskeleti, eklem eksenlerini ve küreleri çizer.
import { BONES, TIPS, WRIST, MIDDLE_KNUCKLE, THUMB_TIP, INDEX_TIP } from './hands.js';

const HAND_COLOR = { left: [70, 232, 186], right: [250, 214, 202] };
const AXES = [[236, 96, 104], [92, 236, 150], [104, 160, 250]];
const AXIS_M = 0.013;
const SEGMENTS = 72;
const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

export class Painter {
  constructor(ctx) { this.ctx = ctx; this.ripples = []; }

  begin(view, pitchDeg) {
    this.view = view;
    this.px = view.height / 1080; // çizgi kalınlığı görüntü boyuna göre ölçeklenir
    const a = (pitchDeg * Math.PI) / 180;
    this.cos = Math.cos(a); this.sin = Math.sin(a);
  }

  project([x, y, z]) {
    const { width, height, focal } = this.view, d = Math.max(z, 0.02);
    return [width / 2 + (x / d) * focal, height / 2 + (y / d) * focal];
  }

  line(a, b, style, width) {
    const { ctx } = this, p = this.project(a), q = this.project(b);
    ctx.strokeStyle = style; ctx.lineWidth = width * this.px;
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
  }

  dot(p, radius, style) {
    const { ctx } = this, [x, y] = this.project(p);
    ctx.fillStyle = style;
    ctx.beginPath(); ctx.arc(x, y, radius * this.px, 0, Math.PI * 2); ctx.fill();
  }

  // Kamera aşağı baktığı için kürenin "yukarı" ekseni görüntüde hafif yatık durur.
  // Küçük yatay dönüş, boylam çizgisinin düz çubuğa dönüşmesini önler.
  tilt([x0, y, z0]) {
    const x = x0 * 0.97 + z0 * 0.24, z = z0 * 0.97 - x0 * 0.24;
    return [x, y * this.cos - z * this.sin, y * this.sin + z * this.cos];
  }

  circle(center, radius, axis, color, alpha, width) {
    let prev = null;
    for (let i = 0; i <= SEGMENTS; i++) {
      const t = (i / SEGMENTS) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const n = this.tilt(axis === 0 ? [c, s, 0] : axis === 1 ? [c, 0, s] : [0, c, s]);
      const p = [center[0] + n[0] * radius, center[1] + n[1] * radius, center[2] + n[2] * radius];
      // Arkada kalan yay daha soluk; tel küre hacimli görünür.
      if (prev) this.line(prev, p, rgba(color, alpha * (0.72 - 0.28 * n[2])), width);
      prev = p;
    }
  }

  zone(zone, active) {
    for (let axis = 0; axis < 3; axis++) {
      this.circle(zone.center, zone.radius, axis, zone.color, active ? 0.95 : 0.46, active ? 2 : 1.3);
    }
    this.dot(zone.center, active ? 4 : 2.4, rgba(zone.color, active ? 0.95 : 0.5));
  }

  ripple(zone, now) { this.ripples.push({ zone, start: now }); }
  drawRipples(now) {
    this.ripples = this.ripples.filter((r) => now - r.start < 700);
    for (const { zone, start } of this.ripples) {
      const t = (now - start) / 700, ease = 1 - (1 - t) ** 3;
      this.circle(zone.center, zone.radius * (1 + ease * 0.45), 1, zone.color, 0.9 * (1 - t), 1.6);
    }
  }

  hand(side, hand) {
    const { ctx } = this, P = hand.positions, color = HAND_COLOR[side];
    ctx.save();
    ctx.globalAlpha = hand.alpha;
    ctx.lineCap = 'round';
    for (const [a, b] of BONES) this.line(P[a], P[b], rgba(color, 0.92), 1.7);
    this.#axes(P);
    for (let i = 0; i < P.length; i++) {
      const tip = TIPS.has(i);
      this.dot(P[i], tip ? 4.2 : 3.1, tip ? 'rgba(255,255,244,1)' : rgba(color.map((c) => (c + 255) / 2), 0.95));
    }
    if (hand.pinching) {
      const a = this.project(P[THUMB_TIP]), b = this.project(P[INDEX_TIP]);
      ctx.strokeStyle = 'rgba(255,255,244,.9)'; ctx.lineWidth = 1.6 * this.px;
      ctx.beginPath();
      ctx.arc((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 20 * this.px, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Her eklemde kemiğin yönünü gösteren üç küçük eksen.
  #axes(P) {
    const normal = unit(cross(sub(P[6], P[WRIST]), sub(P[21], P[WRIST])));
    for (let i = 0; i < P.length; i++) {
      const from = i === WRIST ? P[WRIST] : P[i - (i % 5 === 0 ? 0 : 1)];
      const to = i === WRIST ? P[MIDDLE_KNUCKLE] : i % 5 === 0 ? P[i + 1] : P[i];
      const along = unit(sub(to, from)), across = unit(cross(normal, along)), up = cross(along, across);
      [across, up, along].forEach((dir, k) => {
        const end = P[i].map((v, j) => v + dir[j] * AXIS_M);
        this.line(P[i], end, rgba(AXES[k], 0.5), 1.1);
      });
    }
  }
}
