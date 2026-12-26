/*
 * 以 Web Audio API 即時合成音效，不需要任何外部音檔。
 * 所有播放方法在沒有音訊環境時都會安靜地忽略。
 */
(function () {
  'use strict';

  window.JC = window.JC || {};

  function Sound() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.chargeOsc = null;
    this.chargeGain = null;
    this.chargeFilter = null;
  }

  Sound.prototype.ensure = function () {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.9;
        this.master.connect(this.ctx.destination);
      } catch (err) {
        this.ctx = null;
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      try { this.ctx.resume(); } catch (err) { /* 忽略 */ }
    }
    return this.ctx;
  };

  Sound.prototype.setMuted = function (muted) {
    this.muted = !!muted;
    if (this.master && this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, t, 0.02);
    }
  };

  Sound.prototype.tone = function (opts) {
    if (!this.ctx || !this.master) return;
    try {
      const ctx = this.ctx;
      const now = ctx.currentTime + (opts.delay || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = opts.type || 'sine';
      const f0 = Math.max(20, opts.freq);
      const f1 = Math.max(20, opts.endFreq || opts.freq);
      osc.frequency.setValueAtTime(f0, now);
      if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, now + opts.dur);
      const vol = Math.max(0.0001, opts.vol || 0.1);
      const attack = opts.attack || 0.006;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol, now + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + opts.dur + 0.03);
    } catch (err) { /* 忽略 */ }
  };

  Sound.prototype.noise = function (opts) {
    if (!this.ctx || !this.master) return;
    try {
      const ctx = this.ctx;
      const dur = opts.dur || 0.15;
      const now = ctx.currentTime + (opts.delay || 0);
      const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = opts.filter || 'lowpass';
      filter.frequency.setValueAtTime(opts.freq || 800, now);
      if (opts.endFreq) filter.frequency.exponentialRampToValueAtTime(opts.endFreq, now + dur);
      filter.Q.value = opts.q || 0.8;
      const gain = ctx.createGain();
      const vol = Math.max(0.0001, opts.vol || 0.1);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(now);
      src.stop(now + dur + 0.02);
    } catch (err) { /* 忽略 */ }
  };

  // ── 遊戲音效 ──────────────────────────────────────────────────
  Sound.prototype.click = function () {
    this.tone({ freq: 620, endFreq: 760, dur: 0.055, type: 'triangle', vol: 0.09 });
  };

  Sound.prototype.jump = function (power) {
    const p = JC.clamp(power || 0, 0, 1);
    this.tone({ freq: 230 + p * 170, endFreq: 430 + p * 330, dur: 0.15, type: 'triangle', vol: 0.16 });
    this.noise({ dur: 0.1, vol: 0.05 + p * 0.04, freq: 700 + p * 600, filter: 'bandpass', q: 1.1 });
  };

  Sound.prototype.fullCharge = function () {
    this.tone({ freq: 880, dur: 0.1, type: 'sine', vol: 0.06 });
    this.tone({ freq: 1320, dur: 0.14, type: 'sine', vol: 0.05, delay: 0.055 });
  };

  Sound.prototype.chargeStart = function () {
    if (!this.ctx || !this.master) return;
    this.stopCharge();
    try {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.035, now + 0.09);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      this.chargeOsc = osc;
      this.chargeGain = gain;
    } catch (err) { /* 忽略 */ }
  };

  Sound.prototype.setCharge = function (v) {
    if (!this.chargeOsc || !this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      const c = JC.clamp(v, 0, 1);
      this.chargeOsc.frequency.setTargetAtTime(110 + c * 360, t, 0.03);
      this.chargeGain.gain.setTargetAtTime(0.035 + c * 0.025, t, 0.05);
    } catch (err) { /* 忽略 */ }
  };

  Sound.prototype.stopCharge = function () {
    if (!this.chargeOsc) return;
    try {
      const osc = this.chargeOsc;
      const gain = this.chargeGain;
      const t = this.ctx.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(0.0001, t, 0.025);
      osc.stop(t + 0.12);
    } catch (err) { /* 忽略 */ }
    this.chargeOsc = null;
    this.chargeGain = null;
  };

  Sound.prototype.land = function (impact, tierLevel) {
    const power = JC.clamp((impact || 600) / 1400, 0.2, 1);
    const lv = JC.clamp(tierLevel || 0, 0, 5);
    this.noise({ dur: 0.12 + lv * 0.03, vol: 0.07 + power * 0.10 + lv * 0.028, freq: 260 - lv * 20, endFreq: 90 - lv * 7, filter: 'lowpass' });
    this.tone({ freq: 105 - lv * 7, endFreq: 58 - lv * 6, dur: 0.1 + lv * 0.035, type: 'sine', vol: 0.06 + power * 0.07 + lv * 0.022 });
    if (lv >= 2) this.tone({ freq: 70, endFreq: 34, dur: 0.26 + lv * 0.04, type: 'triangle', vol: 0.05 + lv * 0.02, delay: 0.015 });
    if (lv >= 4) this.noise({ dur: 0.34, vol: 0.10 + lv * 0.015, freq: 160, endFreq: 55, filter: 'lowpass', delay: 0.04 });
  };

  Sound.prototype.hurt = function () {
    this.tone({ freq: 190, endFreq: 65, dur: 0.3, type: 'sawtooth', vol: 0.18 });
    this.noise({ dur: 0.2, vol: 0.13, freq: 500, endFreq: 180, filter: 'lowpass' });
  };

  Sound.prototype.coin = function () {
    this.tone({ freq: 1047, dur: 0.09, type: 'sine', vol: 0.1 });
    this.tone({ freq: 1568, dur: 0.16, type: 'sine', vol: 0.09, delay: 0.055 });
  };

  Sound.prototype.bounce = function () {
    this.tone({ freq: 190, endFreq: 560, dur: 0.13, type: 'triangle', vol: 0.16 });
    this.tone({ freq: 540, endFreq: 250, dur: 0.14, type: 'triangle', vol: 0.11, delay: 0.095 });
  };

  Sound.prototype.doubleJump = function () {
    this.tone({ freq: 520, endFreq: 960, dur: 0.13, type: 'triangle', vol: 0.13 });
    this.tone({ freq: 960, endFreq: 760, dur: 0.12, type: 'sine', vol: 0.07, delay: 0.07 });
  };

  Sound.prototype.wallJump = function () {
    this.noise({ dur: 0.08, vol: 0.07, freq: 1400, filter: 'bandpass', q: 1.4 });
    this.tone({ freq: 280, endFreq: 590, dur: 0.13, type: 'triangle', vol: 0.13 });
  };

  Sound.prototype.crumble = function () {
    this.noise({ dur: 0.32, vol: 0.15, freq: 520, endFreq: 140, filter: 'lowpass' });
    this.tone({ freq: 160, endFreq: 62, dur: 0.22, type: 'sine', vol: 0.1 });
  };

  Sound.prototype.camp = function () {
    const notes = [392, 523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) {
      this.tone({ freq: notes[i], dur: 0.3, type: 'sine', vol: 0.09, delay: i * 0.085 });
      this.tone({ freq: notes[i] * 2, dur: 0.2, type: 'triangle', vol: 0.035, delay: i * 0.085 });
    }
  };

  Sound.prototype.select = function () {
    this.tone({ freq: 659.25, endFreq: 987.77, dur: 0.14, type: 'triangle', vol: 0.12 });
    this.tone({ freq: 1318.5, dur: 0.25, type: 'sine', vol: 0.07, delay: 0.08 });
  };

  Sound.prototype.phoenix = function () {
    this.tone({ freq: 180, endFreq: 900, dur: 0.55, type: 'sawtooth', vol: 0.1 });
    this.tone({ freq: 360, endFreq: 1440, dur: 0.65, type: 'sine', vol: 0.08, delay: 0.04 });
    this.noise({ dur: 0.6, vol: 0.08, freq: 500, endFreq: 3200, filter: 'bandpass', q: 0.7 });
  };

  Sound.prototype.death = function () {
    const notes = [392, 329.63, 261.63, 196];
    for (let i = 0; i < notes.length; i++) {
      this.tone({ freq: notes[i], dur: 0.35, type: 'triangle', vol: 0.1, delay: i * 0.17 });
    }
    this.noise({ dur: 0.5, vol: 0.07, freq: 300, endFreq: 70, filter: 'lowpass', delay: 0.25 });
  };

  Sound.prototype.victory = function () {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    for (let i = 0; i < notes.length; i++) {
      this.tone({ freq: notes[i], dur: 0.36, type: 'triangle', vol: 0.11, delay: i * 0.13 });
      this.tone({ freq: notes[i] / 2, dur: 0.42, type: 'sine', vol: 0.07, delay: i * 0.13 });
    }
    this.tone({ freq: 1568, dur: 0.9, type: 'sine', vol: 0.06, delay: 0.7 });
    this.tone({ freq: 2093, dur: 0.9, type: 'sine', vol: 0.04, delay: 0.7 });
  };

  Sound.prototype.bottleBreak = function () {
    this.noise({ dur: 0.26, vol: 0.2, freq: 1900, endFreq: 520, filter: 'bandpass', q: 0.9 });
    this.noise({ dur: 0.36, vol: 0.15, freq: 380, endFreq: 110, filter: 'lowpass', delay: 0.03 });
    this.tone({ freq: 240, endFreq: 72, dur: 0.3, type: 'triangle', vol: 0.16 });
    this.tone({ freq: 760, endFreq: 190, dur: 0.2, type: 'sawtooth', vol: 0.06, delay: 0.05 });
  };

  Sound.prototype.uiDeny = function () {
    this.tone({ freq: 180, endFreq: 130, dur: 0.12, type: 'sawtooth', vol: 0.06 });
  };

  JC.Sound = Sound;
})();
