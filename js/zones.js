// Havadaki üç küre: yerleşim ve giriş/çıkış mantığı. DOM yok; Node ile test edilir.

const LAYOUT = [
  { id: 'A', x: -1, y: 0.30, depth: 1.0, r: 0.32, color: [86, 226, 190] },
  { id: 'B', x: 1, y: 0.30, depth: 1.0, r: 0.32, color: [240, 196, 176] },
  { id: 'C', x: 0, y: -0.12, depth: 1.18, r: 0.27, color: [156, 196, 244] },
];

// Küreleri görüş alanına oranla, ellerin bulunduğu derinliğe yerleştirir.
export function layoutZones(view, handDepth) {
  const spread = Math.min(0.85, (view.width / view.height) * 0.62);
  return LAYOUT.map((z) => {
    const d = handDepth * z.depth;
    const half = (view.height / 2 / view.focal) * d;
    return { ...z, center: [z.x * spread * half, z.y * half, d], radius: z.r * half };
  });
}

export class ZoneEngine {
  constructor({ dwellMs = 34 } = {}) {
    this.dwellMs = dwellMs;
    this.states = new Map();
  }
  reset() { this.states.clear(); }
  isActive(id) { return ['left', 'right'].some((s) => this.states.get(s + id)?.inside); }

  // point null ise takip kopmuştur: çıkış olayı uydurulmaz, yalnız durum sıfırlanır.
  update(side, point, zones, now) {
    const events = [];
    for (const z of zones) {
      const key = side + z.id;
      if (!point) { this.states.delete(key); continue; }
      const s = this.states.get(key) ?? { inside: false, since: null };
      this.states.set(key, s);
      // Tek kameranın derinlik tahmini oynaktır. Parmak ekranda kürenin içindeyse içeride sayılır.
      const k = z.center[2] / point[2];
      const d = Math.hypot(point[0] * k - z.center[0], point[1] * k - z.center[1]) / z.radius;
      const want = s.inside ? d < 1.1 : d < 0.93;
      if (want === s.inside) { s.since = null; continue; }
      s.since ??= now;
      if (now - s.since >= this.dwellMs) {
        s.inside = want; s.since = null;
        events.push({ type: want ? 'enter' : 'exit', zone: z.id, side });
      }
    }
    return events;
  }
}
