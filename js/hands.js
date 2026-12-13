// MediaPipe el noktalarını metre cinsinden 25 eklemli iskelete çevirir.
// Koordinatlar kamera uzayında: x sağa, y aşağı, z kameradan uzağa.
// Bu dosyada DOM yok; Node ile test edilir.

// 25 eklem sırası WebXR ile aynı: bilek, başparmak (4), diğer parmaklar (5'er).
export const JOINT_COUNT = 25;
export const WRIST = 0, THUMB_TIP = 4, INDEX_TIP = 9, MIDDLE_KNUCKLE = 11;
export const TIPS = new Set([4, 9, 14, 19, 24]);

export const BONES = (() => {
  const bones = [[0, 1], [1, 2], [2, 3], [3, 4]];
  for (const base of [5, 10, 15, 20]) {
    bones.push([0, base]);
    for (let i = 0; i < 4; i++) bones.push([base + i, base + i + 1]);
  }
  bones.push([5, 10], [10, 15], [15, 20]); // avuç içindeki tarak sırası
  return bones;
})();

// MediaPipe 21 nokta verir; dört parmağın tarak kemiği başlangıcı yoktur.
// Onları avuç ekseninin üçte birine, parmak köklerinden biraz dar bir sıra olarak koyuyoruz.
const KNUCKLE = { 5: 5, 10: 9, 15: 13, 20: 17 };
const ROW_HEIGHT = 0.34, ROW_WIDTH = 0.62;

export function expandJoints(points21) {
  const out = points21.slice(0, 5).map((p) => [...p]);
  for (const base of [5, 10, 15, 20]) {
    const knuckle = KNUCKLE[base], w = points21[0], mid = points21[9], k = points21[knuckle];
    out.push(w.map((v, i) => v + (mid[i] - v) * ROW_HEIGHT + (k[i] - mid[i]) * ROW_WIDTH));
    for (let i = 0; i < 4; i++) out.push([...points21[knuckle + i]]);
  }
  return out;
}

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// world: metre cinsinden, el merkezli noktalar. rays: (piksel - merkez) / odak.
// Elin kameraya göre konumunu doğrusal en küçük karelerle bulur.
export function solveTranslation(world, rays) {
  const n = world.length;
  let su = 0, sv = 0, suv = 0, sa = 0, sb = 0, sc = 0;
  for (let i = 0; i < n; i++) {
    const [x, y, z] = world[i], [u, v] = rays[i];
    const a = u * z - x, b = v * z - y;
    su += u; sv += v; suv += u * u + v * v;
    sa += a; sb += b; sc += u * a + v * b;
  }
  const den = suv - (su * su + sv * sv) / n;
  if (den < 1e-9) return null;
  const tz = ((su * sa + sv * sb) / n - sc) / den;
  if (!(tz > 0.05 && tz < 5)) return null;
  return [(sa + su * tz) / n, (sb + sv * tz) / n, tz];
}

// One Euro filtresi: el dururken titremeyi siler, hızlanınca gecikme eklemez.
export class OneEuro {
  constructor(minCutoff, beta) {
    this.minCutoff = minCutoff; this.beta = beta;
    this.x = null; this.dx = 0;
  }
  next(value, dt) {
    if (this.x === null) return (this.x = value);
    const alpha = (cutoff) => { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); };
    const speed = (value - this.x) / dt;
    this.dx += alpha(2) * (speed - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx)) * (value - this.x);
    return this.x;
  }
}

const HOLD_MS = 110;      // kısa kopmalarda son poz solarak kalır
const MIN_PALM = 0.09; // avuç boyu / görüntü boyu
const PINCH_ON_MS = 30, PINCH_OFF_MS = 130; // tek karelik oynamalar sesi açıp kesmesin
const RELABEL_FRAMES = 10; // etiket bu kadar kare ters gelirse sol/sağ düzeltilir

class HandTrack {
  constructor() { this.clear(); }
  clear() {
    this.filters = null; this.depth = null; this.center = null;
    this.hand = null; this.lastSeen = -Infinity; this.mismatch = 0; this.pinching = false; this.pinchSince = null;
  }
  update(det, now, view) {
    if (now - this.lastSeen > HOLD_MS) this.clear();
    const dt = Math.min(0.1, Math.max(0.004, (now - this.lastSeen) / 1000 || 0.033));
    this.filters ??= det.rays.map(() => [new OneEuro(2.2, 26), new OneEuro(2.2, 26), new OneEuro(1.6, 14)]);
    this.depth ??= new OneEuro(1.4, 5);

    const rays = det.rays.map(([u, v], i) =>
      [this.filters[i][0].next(u, dt), this.filters[i][1].next(v, dt)]);
    const tz = this.depth.next(det.translation[2], dt);
    const points = rays.map(([u, v], i) => {
      const z = tz + this.filters[i][2].next(det.world[i][2], dt);
      return [u * z, v * z, z];
    });
    const positions = expandJoints(points);
    // Oran kullanılır; böylece el boyu ve derinlik hatası parmak birleşmesini etkilemez.
    const palm = dist(det.world[0], det.world[9]) || 0.09;
    const pinch = dist(det.world[4], det.world[8]) / palm;
    const want = this.pinching ? pinch < 0.52 : pinch < 0.34;
    if (want === this.pinching) this.pinchSince = null;
    else {
      this.pinchSince ??= now;
      if (now - this.pinchSince >= (want ? PINCH_ON_MS : PINCH_OFF_MS)) { this.pinching = want; this.pinchSince = null; }
    }
    this.center = det.center;
    this.lastSeen = now;
    this.hand = { positions, pinch, pinching: this.pinching, depth: tz, alpha: 1, fresh: true, view };
  }
  age(now) {
    if (!this.hand) return;
    const gone = now - this.lastSeen;
    if (gone > HOLD_MS) return this.clear();
    if (gone > 0) { this.hand.alpha = 1 - gone / HOLD_MS; this.hand.fresh = false; }
  }
}

export class HandTracker {
  constructor() { this.tracks = { left: new HandTrack(), right: new HandTrack() }; }
  reset() { this.tracks.left.clear(); this.tracks.right.clear(); }

  // result: HandLandmarker çıktısı. view: {width, height, focal}.
  // mirrored: görüntü ayna gibi çevrildiyse true. Model (tasks-vision 1.4.0) aynasız görüntüde
  // gerçek eli söyler; örnek videoda ölçüldü. Eski sürümlerin belgeleri tersini yazar.
  update(result, view, mirrored, now) {
    const dets = [];
    for (let h = 0; h < result.landmarks.length; h++) {
      const world = result.worldLandmarks[h].map((p) => [p.x, p.y, p.z]);
      const rays = result.landmarks[h].map((p) =>
        [(p.x - 0.5) * view.width / view.focal, (p.y - 0.5) * view.height / view.focal]);
      // Kameranın gördüğü monitördeki minik eller de algılanır; onları sayma.
      const palm = Math.hypot(rays[9][0] - rays[0][0], rays[9][1] - rays[0][1]) * view.focal / view.height;
      const reach = palm / (dist(world[0], world[9]) || 0.09); // el kameraya dönükken de boyu doğru ölç
      if (Math.max(palm, reach * 0.09) < MIN_PALM) continue;
      const translation = solveTranslation(world, rays);
      if (!translation) continue;
      const cat = result.handedness[h][0];
      const isLeft = (cat.categoryName === 'Left') !== mirrored;
      dets.push({ world, rays, translation, center: rays[9], score: cat.score, side: isLeft ? 'left' : 'right' });
    }
    this.#assign(dets, now, view);
    for (const t of Object.values(this.tracks)) t.age(now);
    return { left: this.tracks.left.hand, right: this.tracks.right.hand };
  }

  #cost(det, side, now) {
    const t = this.tracks[side];
    const label = det.side === side ? 0 : 0.6 * det.score;
    const alive = t.center && now - t.lastSeen <= HOLD_MS && t.mismatch < RELABEL_FRAMES;
    const move = alive ? Math.min(1, Math.hypot(det.center[0] - t.center[0], det.center[1] - t.center[1]) / 0.25) : 0.7;
    return label + move;
  }

  #assign(dets, now, view) {
    const picks = [];
    if (dets.length === 1) {
      const [d] = dets;
      picks.push([d, this.#cost(d, 'left', now) <= this.#cost(d, 'right', now) ? 'left' : 'right']);
    } else if (dets.length >= 2) {
      const [a, b] = dets;
      const straight = this.#cost(a, 'left', now) + this.#cost(b, 'right', now);
      const crossed = this.#cost(a, 'right', now) + this.#cost(b, 'left', now);
      picks.push(...(straight <= crossed ? [[a, 'left'], [b, 'right']] : [[a, 'right'], [b, 'left']]));
    }
    for (const [det, side] of picks) {
      const t = this.tracks[side];
      const jumped = t.center && Math.hypot(det.center[0] - t.center[0], det.center[1] - t.center[1]) > 0.35;
      if (jumped) t.clear(); // başka bir ele geçildi; eski pozdan kaydırma yapma
      const wrong = det.side !== side ? t.mismatch + 1 : 0;
      t.update(det, now, view);
      t.mismatch = wrong;
    }
  }
}
