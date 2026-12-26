/* ==========================================================================
   ZERO HOUR / 2027 — tiny generative sound engine
   No audio files. Every whoosh, boom, crackle and chime is synthesised live.
   ========================================================================== */

(function () {
  "use strict";

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.bus = null;
      this.noiseBuffer = null;
      this.enabled = false;
      this.failed = false;
    }

    _init() {
      if (this.ctx || this.failed) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        this.failed = true;
        return;
      }
      try {
        const ctx = new AC();
        this.ctx = ctx;

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -17;
        compressor.knee.value = 16;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.24;

        const master = ctx.createGain();
        master.gain.value = 0;
        compressor.connect(master);
        master.connect(ctx.destination);
        this.bus = compressor;
        this.master = master;

        const length = Math.floor(ctx.sampleRate * 2);
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let last = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          last = last * 0.18 + white * 0.82;
          data[i] = last;
        }
        this.noiseBuffer = buffer;

        window.addEventListener("pagehide", () => {
          if (this.ctx) {
            try {
              this.ctx.suspend();
            } catch (err) {
              /* noop */
            }
          }
        });
      } catch (err) {
        this.failed = true;
        this.ctx = null;
      }
    }

    async enable() {
      this._init();
      if (!this.ctx) return false;
      this.enabled = true;
      try {
        if (this.ctx.state === "suspended") await this.ctx.resume();
        const now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setTargetAtTime(0.92, now, 0.04);
        return true;
      } catch (err) {
        this.enabled = false;
        return false;
      }
    }

    disable() {
      this.enabled = false;
      if (!this.ctx || !this.master) return;
      try {
        const now = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setTargetAtTime(0, now, 0.025);
      } catch (err) {
        /* noop */
      }
    }

    _pan(pan) {
      const ctx = this.ctx;
      if (ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, pan || 0));
        return panner;
      }
      return ctx.createGain();
    }

    _noise() {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      return src;
    }

    /* Rising air + a faint whistle. Called the instant a shell leaves the tube. */
    launch(pan, charge) {
      if (!this.enabled || !this.ctx) return;
      const ctx = this.ctx;
      const t = ctx.currentTime + 0.006;
      const c = charge == null ? 1 : charge;
      const out = this._pan(pan * 0.7);
      out.connect(this.bus);

      const src = this._noise();
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(250, t);
      bp.frequency.exponentialRampToValueAtTime(880 + c * 360, t + 0.44);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07 + c * 0.05, t + 0.055);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62 + c * 0.08);
      src.connect(bp).connect(g).connect(out);
      src.start(t);
      src.stop(t + 0.78);

      const whistle = ctx.createOscillator();
      whistle.type = "sine";
      whistle.frequency.setValueAtTime(520 + c * 140, t);
      whistle.frequency.exponentialRampToValueAtTime(1360 + c * 280, t + 0.52);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, t + 0.04);
      wg.gain.exponentialRampToValueAtTime(0.012 + c * 0.01, t + 0.2);
      wg.gain.exponentialRampToValueAtTime(0.0001, t + 0.64);
      whistle.connect(wg).connect(out);
      whistle.start(t);
      whistle.stop(t + 0.76);
    }

    /* Low thump + airy crack + sizzle. energy: 0..1. */
    boom(pan, energy, type) {
      if (!this.enabled || !this.ctx) return;
      const ctx = this.ctx;
      const t = ctx.currentTime + 0.008;
      const e = Math.max(0.1, energy == null ? 0.55 : energy);
      const out = this._pan(pan);
      out.connect(this.bus);

      const base = type === "willow" ? 70 : type === "ring" ? 88 : 102;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(base + e * 28, t);
      osc.frequency.exponentialRampToValueAtTime(type === "willow" ? 33 : 41, t + 0.42);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(0.34 * e + 0.035, t + 0.012);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.64);
      osc.connect(og).connect(out);
      osc.start(t);
      osc.stop(t + 0.72);

      const src = this._noise();
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = 0.55;
      lp.frequency.setValueAtTime(1450, t);
      lp.frequency.exponentialRampToValueAtTime(230, t + 0.4);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(0.2 * e + 0.018, t + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      src.connect(lp).connect(ng).connect(out);
      src.start(t);
      src.stop(t + 0.72);

      if (type !== "willow" && type !== "crackle") {
        const sizzle = this._noise();
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 3900;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(0.0001, t);
        hg.gain.exponentialRampToValueAtTime(0.026 * e + 0.004, t + 0.035);
        hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
        sizzle.connect(hp).connect(hg).connect(out);
        sizzle.start(t);
        sizzle.stop(t + 0.66);
      }
    }

    /* Delayed high-frequency popcorn. */
    crackle(pan, delay, energy) {
      if (!this.enabled || !this.ctx) return;
      const ctx = this.ctx;
      const e = Math.max(0.1, energy == null ? 0.4 : energy);
      const start = ctx.currentTime + Math.max(0, delay == null ? 0.38 : delay);
      const out = this._pan(pan);
      out.connect(this.bus);

      const src = this._noise();
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 2700;
      const g = ctx.createGain();
      src.connect(hp).connect(g).connect(out);
      g.gain.setValueAtTime(0.0001, start);

      let t = start;
      const hits = 15;
      for (let i = 0; i < hits; i++) {
        t += 0.052 + Math.pow(Math.random(), 1.35) * 0.07;
        const peak = (0.018 + Math.random() * 0.065) * e;
        const decay = 0.018 + Math.random() * 0.028;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(peak, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.004 + decay);
      }
      src.start(start);
      src.stop(t + 0.16);
    }

    /* Glassy bell cluster when the embers lock into the glyph. */
    chime(pan) {
      if (!this.enabled || !this.ctx) return;
      const ctx = this.ctx;
      const t = ctx.currentTime + 0.012;
      const out = this._pan((pan || 0) * 0.72);
      out.connect(this.bus);
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];
      for (let i = 0; i < notes.length; i++) {
        const start = t + i * 0.052;
        const osc = ctx.createOscillator();
        osc.type = i % 2 ? "triangle" : "sine";
        osc.frequency.value = notes[i] * (1 + (Math.random() - 0.5) * 0.0025);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.042 - i * 0.0038, start + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 1.25 - i * 0.07);
        osc.connect(g).connect(out);
        osc.start(start);
        osc.stop(start + 1.4);
      }
    }

    blip(on) {
      if (!this.enabled || !this.ctx) return;
      const ctx = this.ctx;
      const t = ctx.currentTime + 0.008;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(on ? 660 : 440, t);
      if (on) osc.frequency.exponentialRampToValueAtTime(990, t + 0.1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.035, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(g).connect(this.bus);
      osc.start(t);
      osc.stop(t + 0.2);
    }
  }

  window.ZeroHourAudio = AudioEngine;
})();
