'use strict';
/* 簡單的音效（用程式產生，不用下載聲音檔） */
const Sound = {
  ctx: null, on: true,
  unlock() { if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  tone(f0, f1, dur, type = 'sine', vol = 0.18, delay = 0) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  },
  jump() { this.tone(300, 900, 0.25, 'triangle'); },
  plop() { this.tone(500, 180, 0.18, 'sine', 0.22); this.tone(800, 400, 0.1, 'sine', 0.08, 0.05); },
  chomp() { this.tone(160, 60, 0.18, 'square', 0.12); this.tone(140, 50, 0.18, 'square', 0.12, 0.2); },
  tick() { this.tone(900, 700, 0.04, 'square', 0.05); },
  click() { this.tone(660, 880, 0.06, 'triangle', 0.1); },
  error() { this.tone(220, 160, 0.2, 'sawtooth', 0.08); },
  turn() { this.tone(520, 520, 0.1, 'triangle', 0.12); this.tone(780, 780, 0.14, 'triangle', 0.12, 0.1); },
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.22, 'triangle', 0.16, i * 0.14)); this.tone(1047, 1568, 0.5, 'triangle', 0.14, 0.6); },
  lose() { [392, 349, 311].forEach((f, i) => this.tone(f, f * 0.98, 0.3, 'triangle', 0.12, i * 0.25)); },
};
