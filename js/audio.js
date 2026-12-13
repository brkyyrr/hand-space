// Tarayıcı içi ses: kürelere girince vuruş, parmak birleştirince süren ses.
// Çan tarzı burada, elektronik tarz electro.js'te.
import { Electro } from './electro.js';

export const STYLES = { bell: 'çan', electro: 'elektro', beat: 'elektro + ritim', techno: 'tekno' };
const ZONE_NOTES = { A: [220, 329.63], B: [293.66, 440], C: [392, 587.33] };
const ZONE_PAN = { A: -0.5, B: 0.5, C: 0 };
const SCALE = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23, 392, 440, 523.25, 587.33]; // Re minör pentatonik

export class HandSynth {
  constructor() { this.ctx = null; this.muted = false; this.voices = {}; this.style = 'bell'; }

  // Kullanıcı tıklamasının içinde çağrılmalı; tarayıcı sesi ancak öyle açar.
  start() {
    if (this.ctx) return this.ctx.resume();
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.7;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14; limiter.ratio.value = 12; limiter.attack.value = 0.003;
    this.bus = ctx.createGain();
    const reverb = ctx.createConvolver(); reverb.buffer = this.#impulse(2.6);
    const wet = ctx.createGain(); wet.gain.value = 0.35;
    this.bus.connect(this.master);
    this.bus.connect(reverb).connect(wet).connect(this.master);
    this.master.connect(limiter);
    limiter.connect(ctx.destination);
    this.recordTap = ctx.createMediaStreamDestination(); // video kaydına giden kopya
    limiter.connect(this.recordTap);
    for (const side of ['left', 'right']) this.voices[side] = this.#voice(side === 'left' ? -0.35 : 0.35);
    this.electro = new Electro(ctx, this.master);
    this.setStyle(this.style);
    return ctx.resume();
  }

  setStyle(style) {
    this.style = style;
    if (!this.ctx) return;
    for (const side of ['left', 'right']) this.hold(side, false);
    if (style === 'bell') this.electro.stop(); else this.electro.start(style);
  }

  // Her karede: hareket enerjisi 0..1, en hızlı elin yüksekliği 0..1, görünen el var mı.
  motion(energy, height, visible) { this.electro?.setMotion(energy, height, visible); }

  #impulse(seconds) {
    const { sampleRate } = this.ctx, n = Math.floor(sampleRate * seconds);
    const buf = this.ctx.createBuffer(2, n, sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2;
    }
    return buf;
  }

  #voice(panValue) {
    const { ctx } = this;
    const gain = ctx.createGain(); gain.gain.value = 0;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 700; filter.Q.value = 2;
    const pan = ctx.createStereoPanner(); pan.pan.value = panValue;
    const oscs = [['sawtooth', -6, 0.16], ['sawtooth', 6, 0.16], ['sine', 0, 0.5]].map(([type, detune, level]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.detune.value = detune; g.gain.value = level;
      o.connect(g).connect(filter); o.start();
      return o;
    });
    filter.connect(gain).connect(pan).connect(this.bus);
    return { gain, filter, oscs, on: false, step: -1 };
  }

  setMuted(muted) {
    this.muted = muted;
    this.master?.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.02);
  }

  strike(zone, speed) {
    if (!this.ctx) return;
    if (this.style !== 'bell') return this.electro.strike(zone, speed);
    const { ctx } = this, t = ctx.currentTime, peak = 0.12 + 0.22 * Math.min(1, speed / 1.2);
    const pan = ctx.createStereoPanner(); pan.pan.value = ZONE_PAN[zone]; pan.connect(this.bus);
    let last;
    for (const base of ZONE_NOTES[zone]) {
      for (const [ratio, level, decay] of [[1, 1, 2.2], [2.76, 0.28, 0.9], [5.4, 0.1, 0.35]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = base * ratio;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(peak * level * 0.5, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
        o.connect(g).connect(pan); o.start(t); o.stop(t + decay + 0.05);
        if (decay === 2.2) last = o;
      }
    }
    last.onended = () => pan.disconnect();
  }

  // height ve bright 0..1: elin yüksekliği notayı, yatay konumu tınıyı seçer.
  hold(side, active, height = 0, bright = 0) {
    const v = this.voices[side];
    if (!v) return;
    if (this.style !== 'bell') {
      this.electro.setHand(side, active ? { height, bright } : null);
      active = false; // çan tarzından kalan ton varsa söner
    }
    const t = this.ctx.currentTime;
    if (active) {
      const pos = height * (SCALE.length - 1);
      // Nota sınırında titrememesi için yarım adımdan fazla uzaklaşınca değişir.
      if (!v.on || Math.abs(pos - v.step) > 0.65) v.step = Math.round(pos);
      for (const o of v.oscs) o.frequency.setTargetAtTime(SCALE[v.step], t, v.on ? 0.035 : 0.001);
      v.filter.frequency.setTargetAtTime(350 * 12 ** bright, t, 0.05);
    }
    if (active !== v.on) v.gain.gain.setTargetAtTime(active ? 0.28 : 0, t, active ? 0.03 : 0.14);
    v.on = active;
  }
}
