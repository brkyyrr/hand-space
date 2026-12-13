// El hareketini müziği yöneten 0..1 enerjiye çevirir. DOM yok; Node ile test edilir.
const STILL = 0.15, FULL = 1.5; // ekran boyu / saniye
const RISE = 0.06, FALL = 0.45; // saniye

export class Motion {
  constructor() { this.energy = 0; this.prev = {}; this.last = null; this.speed = { left: 0, right: 0 }; }

  // points: { left: [x, y] | null, right: ... }, ekran boyuna oranla.
  update(points, now) {
    const dt = this.last === null ? 0.033 : Math.min(0.2, Math.max(0.004, (now - this.last) / 1000));
    this.last = now;
    let fastest = 0;
    for (const side of ['left', 'right']) {
      const p = points[side], q = this.prev[side];
      let v = p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) / dt : 0;
      if (v > 8) v = 0; // el sıçraması hareket değil, takip hatasıdır
      this.speed[side] += (1 - Math.exp(-dt / 0.05)) * (v - this.speed[side]);
      this.prev[side] = p;
      fastest = Math.max(fastest, this.speed[side]);
    }
    const target = Math.min(1, Math.max(0, (fastest - STILL) / (FULL - STILL)));
    this.energy += (1 - Math.exp(-dt / (target > this.energy ? RISE : FALL))) * (target - this.energy);
    return this.energy;
  }
}

// Ayna görüntüsünde sol el solda durur. Sürekli sağda kalıyorsa kamera göz hizasındadır
// (göz hizası kipinde de kural aynıdır: sol el sağdaysa kamera karşıdadır).
export class ViewGuess {
  constructor(frames = 40) { this.frames = frames; this.count = 0; }
  isWrong(hands) {
    if (!hands.left?.fresh || !hands.right?.fresh) return false;
    const x = (h) => h.positions[0][0] / h.positions[0][2];
    this.count = x(hands.left) > x(hands.right) + 0.05 ? this.count + 1 : 0;
    return this.count >= this.frames;
  }
}
