// Elektronik tarzlar. Tempo makineden, müziğin kendisi elden gelir: el durunca davul susar.
const TEMPO = { electro: 124, beat: 124, techno: 132 };
const LOOKAHEAD = 0.12;
const SCALE = [0, 3, 5, 7, 10]; // minör pentatonik
const ROOT = 146.83; // Re
const ARP = [0, 2, 4, 2, 5, 4, 2, 1];
// Küreler akoru seçer; bas da son vurulan kürenin kökünü izler.
const CHORDS = { A: [0, 3, 7, 10], B: [-4, 0, 3, 8], C: [-2, 2, 5, 10] };
const TECHNO_CHORDS = { A: [0, 3, 7], B: [1, 5, 8], C: [-2, 3, 7] };
const ACID = [0, 0, 12, 0, 3, 0, 10, 12, 0, 0, 7, 12, 3, 0, 10, 1]; // Frig havası
const PAN = { A: -0.4, B: 0.4, C: 0 };

const hz = (semitones) => ROOT * 2 ** (semitones / 12);
const degree = (i) => SCALE[i % SCALE.length] + 12 * Math.floor(i / SCALE.length);

export class Electro {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.style = 'electro'; this.running = false; this.root = 0; this.energy = 0;
    this.hands = {}; this.step = 0; this.next = 0; this.timer = null;

    this.music = ctx.createGain(); // davul vurunca kısılan kanal
    this.drums = ctx.createGain(); this.drums.gain.value = 0.8;
    this.music.connect(out); this.drums.connect(out);

    const delay = ctx.createDelay(1), feedback = ctx.createGain(), tone = ctx.createBiquadFilter();
    this.delay = delay; feedback.gain.value = 0.38;
    tone.type = 'highpass'; tone.frequency.value = 400;
    this.echo = ctx.createGain(); this.echo.gain.value = 0.3;
    this.echo.connect(delay).connect(tone).connect(feedback).connect(delay);
    tone.connect(this.music);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Elin hızını anında duyuran rüzgâr sesi; yalnız tekno tarzında.
    const wind = ctx.createBufferSource(); wind.buffer = this.noise; wind.loop = true;
    this.windTone = ctx.createBiquadFilter(); this.windTone.type = 'bandpass'; this.windTone.Q.value = 2.5;
    this.wind = ctx.createGain(); this.wind.gain.value = 0;
    wind.connect(this.windTone).connect(this.wind).connect(this.music); wind.start();
  }

  get rhythm() { return this.style !== 'electro'; }

  start(style) {
    this.style = style;
    this.stepTime = 60 / TEMPO[style] / 4; // on altılık nota
    this.delay.delayTime.value = this.stepTime * 3;
    this.wind.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    if (this.running) return;
    this.running = true; this.step = 0; this.next = 0;
    this.timer = setInterval(() => this.#schedule(), 25);
  }
  stop() {
    clearInterval(this.timer); this.running = false; this.hands = {};
    this.setMotion(0, 0, false);
  }

  setHand(side, state) { this.hands[side] = state; }
  setMotion(energy, height, visible) {
    this.energy = visible ? energy : 0;
    const t = this.ctx.currentTime, on = this.running && this.style === 'techno';
    this.wind.gain.setTargetAtTime(on ? 0.5 * this.energy ** 1.5 : 0, t, 0.03);
    this.windTone.frequency.setTargetAtTime(400 * 14 ** height, t, 0.04);
  }

  #schedule() {
    const { ctx } = this, now = ctx.currentTime;
    const held = Object.values(this.hands).some(Boolean);
    // Davulun gücü hareketten gelir; parmaklar birleşikken en az orta düzeyde sürer.
    const drive = Math.max(this.energy, held ? 0.35 : 0);
    const beat = this.rhythm && drive > 0.06;
    this.drums.gain.setTargetAtTime(0.35 + 0.55 * drive, now, 0.05);
    if (!beat && !held) { this.step = 0; this.next = 0; return; } // dönüşte ölçü başından gir
    if (this.next < now) this.next = now + 0.02;
    while (this.next < now + LOOKAHEAD) {
      if (beat) this.#beat(this.step, this.next, drive);
      for (const side of ['left', 'right']) if (this.hands[side]) this.#arp(side, this.hands[side], this.step, this.next);
      this.step = (this.step + 1) % 32;
      this.next += this.stepTime;
    }
  }

  // Katmanlar hareketle açılır: önce davul, sonra bas ve zil, en hızlıda alkış.
  #beat(step, t, drive) {
    const s = step % 16;
    if (this.style === 'techno') return this.#techno(s, t, drive);
    if (s % 4 === 0) this.#kick(t);
    if (drive > 0.45 && s % 8 === 4) this.#burst(t, 'bandpass', 1700, 0.16, 0.34);
    if (drive > 0.2 && s % 4 === 2) this.#burst(t, 'highpass', 8000, 0.07, 0.2);
    else if (drive > 0.6) this.#burst(t, 'highpass', 9500, 0.025, 0.07);
    if (s % 4 !== 0) this.#pluck(t, hz(this.root - 24), 260, 0.13, 0.15 + 0.2 * drive, 0, 0);
  }

  #techno(s, t, drive) {
    if (s % 4 === 0) this.#kick(t, 0.22);
    else this.#pluck(t, hz(this.root - 24), 130 + 260 * drive, 0.11, 0.2 + 0.22 * drive, 0, 0); // gürleyen bas
    if (drive > 0.2 && s % 4 === 2) this.#burst(t, 'highpass', 7000, 0.11, 0.26);
    if (drive > 0.45 && s % 8 === 4) this.#burst(t, 'bandpass', 1500, 0.2, 0.42);
    if (drive > 0.6) this.#burst(t, 'highpass', 10000, 0.03, s % 2 ? 0.12 : 0.07);
    if (drive > 0.8 && [3, 6, 11, 14].includes(s)) this.#burst(t, 'bandpass', 900, 0.06, 0.3);
  }

  #arp(side, { height, bright }, step, t) {
    const left = side === 'left';
    if (this.style === 'techno') {
      // Asit hattı: yükseklik perdeyi, yatay konum filtreyi açar.
      const s = step % 16, accent = [2, 6, 10, 15].includes(s);
      if (left && step % 2) return;
      const note = degree(Math.round(height * 6)) + (left ? -12 : 0) + (left ? 0 : ACID[s]);
      return this.#pluck(t, hz(note), 260 * 16 ** bright, accent ? 0.2 : 0.12, (left ? 0.24 : 0.17) * (accent ? 1.35 : 1), left ? -0.25 : 0.25, 1, 17);
    }
    if (left && step % 2) return; // sol el sekizlik ve kalın, sağ el on altılık ve ince
    const note = degree(Math.round(height * 7) + ARP[(left ? step / 2 : step) % ARP.length]);
    this.#pluck(t, hz(note + (left ? -12 : 0)), 500 * 12 ** bright, left ? 0.22 : 0.15, left ? 0.24 : 0.17, left ? -0.3 : 0.3, 1);
  }

  #nodes(peak, pan, t, length, attack = 0.004) {
    const { ctx } = this, g = ctx.createGain(), p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    g.connect(p);
    return { g, p };
  }

  #pluck(t, freq, cutoff, length, peak, pan, echo, resonance = 9) {
    const { ctx } = this, { g, p } = this.#nodes(peak, pan, t, length);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = resonance;
    f.frequency.setValueAtTime(Math.min(12000, cutoff * 3), t);
    f.frequency.exponentialRampToValueAtTime(cutoff * 0.6, t + length);
    f.connect(g); p.connect(this.music); if (echo) p.connect(this.echo);
    this.#saws([freq], [-5, 5], f, t, length, p);
  }

  strike(zone, speed) {
    const { ctx } = this, now = ctx.currentTime;
    const chord = (this.style === 'techno' ? TECHNO_CHORDS : CHORDS)[zone];
    this.root = chord[0];
    // Ritim çalarken vuruş sıradaki otuz ikiliğe oturur: en çok 0,06 sn, elden kopuk duyulmaz.
    let t = now;
    const grid = this.stepTime / 2;
    if (this.rhythm && this.next > now) { t = this.next; while (t - grid > now) t -= grid; }
    const length = this.style === 'techno' ? 0.45 : 0.9, { g, p } = this.#nodes(0.13 + 0.1 * Math.min(1, speed / 1.2), PAN[zone], t, length, 0.008);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(500, t + length);
    f.connect(g); p.connect(this.music); p.connect(this.echo);
    this.#saws(chord.map((n) => hz(n + 12)), [-13, 0, 13], f, t, length, p);
  }

  #saws(freqs, detunes, into, t, length, last) {
    let o;
    for (const freq of freqs) for (const cents of detunes) {
      o = this.ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.value = freq; o.detune.value = cents;
      o.connect(into); o.start(t); o.stop(t + length + 0.02);
    }
    o.onended = () => last.disconnect();
  }

  #kick(t, length = 0.3) {
    const o = this.ctx.createOscillator(), { g, p } = this.#nodes(0.95, 0, t, length, 0.002);
    o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
    o.connect(g); p.connect(this.drums); o.start(t); o.stop(t + 0.32);
    o.onended = () => p.disconnect();
    const duck = this.music.gain; // "pompalama" etkisi
    duck.setValueAtTime(0.3, t); duck.linearRampToValueAtTime(1, t + this.stepTime * 2.6);
  }

  #burst(t, type, frequency, length, peak) {
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    const { g, p } = this.#nodes(peak, 0, t, length, 0.001);
    src.buffer = this.noise; f.type = type; f.frequency.value = frequency;
    src.connect(f).connect(g); p.connect(this.drums);
    src.start(t, Math.random() * 0.7); src.stop(t + length + 0.02);
    src.onended = () => p.disconnect();
  }
}
