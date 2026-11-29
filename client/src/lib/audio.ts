// Audio engine.
// All synthesized sounds run through a single AudioContext whose output is
// captured into a MediaStream and played by a hidden <audio> element. Uploaded
// files play through their own <audio> elements. Every element supports
// HTMLMediaElement.setSinkId(), which lets Firefox (116+) and Google Chrome route
// audio to a specific output: USB-C DAC/headset, HDMI/DisplayPort monitor or TV,
// Bluetooth speaker, etc. AirPlay: in Safari a native picker is offered; in
// Firefox, choose AirPlay as the macOS system output and use "System default".

type Listener = () => void;

export interface PlayingSound { key: string; name: string; loop: boolean; vol: number; stop: (now?: boolean) => void; startedAt: number }

class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  outEl: HTMLAudioElement | null = null;
  sinkId = "";
  masterVolume = 0.8;
  playing = new Map<string, PlayingSound>();
  fileEls = new Set<HTMLAudioElement>();
  listeners = new Set<Listener>();
  noiseBuf: AudioBuffer | null = null;

  on(fn: Listener) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  emit() { this.listeners.forEach((l) => l()); }

  ensure() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return this.ctx; }
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = this.masterVolume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 4;
    master.connect(comp);
    const dest = ctx.createMediaStreamDestination();
    comp.connect(dest);
    const el = new Audio();
    el.setAttribute("x-webkit-airplay", "allow");
    el.srcObject = dest.stream;
    el.autoplay = true;
    el.play().catch(() => {});
    this.ctx = ctx; this.master = master; this.outEl = el;
    if (this.sinkId) this.applySink(el);
    return ctx;
  }

  get sinkSupported() { return typeof (HTMLMediaElement.prototype as any).setSinkId === "function"; }
  get selectSupported() { return !!(navigator.mediaDevices as any)?.selectAudioOutput; }
  get airplaySupported() { return typeof (window as any).WebKitPlaybackTargetAvailabilityEvent !== "undefined"; }

  async applySink(el: HTMLAudioElement) {
    if (!this.sinkSupported) return;
    try { await (el as any).setSinkId(this.sinkId); } catch (e) { console.warn("setSinkId failed", e); }
  }

  async setSink(id: string) {
    this.sinkId = id;
    const els = [this.outEl, ...Array.from(this.fileEls)].filter(Boolean) as HTMLAudioElement[];
    await Promise.all(els.map((e) => this.applySink(e)));
    this.emit();
  }

  /** Firefox: prompts the user to choose an output (required before devices are listed). */
  async chooseOutput(): Promise<MediaDeviceInfo | null> {
    const md: any = navigator.mediaDevices;
    if (!md?.selectAudioOutput) return null;
    const dev = await md.selectAudioOutput();
    await this.setSink(dev.deviceId);
    return dev;
  }

  /**
   * Chrome has no output picker of its own: it only lists speakers after the page has
   * been allowed to use the microphone. Ask once, then drop the stream straight away.
   */
  async unlockOutputs(): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
  }

  async listOutputs(): Promise<MediaDeviceInfo[]> {
    try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput"); } catch { return []; }
  }

  showAirPlay() {
    this.ensure();
    const el: any = this.outEl;
    el?.webkitShowPlaybackTargetPicker?.();
  }

  setMaster(v: number) {
    this.masterVolume = v;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    this.fileEls.forEach((el) => { el.volume = Math.min(1, ((el as any)._vol ?? 1) * v * ((el as any)._fade ?? 1)); });
    this.emit();
  }

  noise(): AudioBuffer {
    const ctx = this.ensure();
    if (this.noiseBuf) return this.noiseBuf;
    const len = ctx.sampleRate * 4;
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = b;
    return b;
  }

  register(key: string, name: string, loop: boolean, stop: (now?: boolean) => void, vol = 1) {
    this.playing.get(key)?.stop();
    const entry: PlayingSound = { key, name, loop, vol, startedAt: Date.now(), stop: (now) => { stop(now); if (this.playing.get(key) === entry) { this.playing.delete(key); this.emit(); } } };
    this.playing.set(key, entry);
    this.emit();
    return entry;
  }

  isPlaying(key: string) { return this.playing.has(key); }
  /** Stop a sound; `now` cuts it off instead of fading it out */
  stop(key: string, now = false) { this.playing.get(key)?.stop(now); }
  stopAll() { Array.from(this.playing.values()).forEach((p) => p.stop(true)); }
  /** A button was pressed: pressing a playing sound cuts it off, and starting a loop ends every other loop */
  press(key: string, loop: boolean, start: () => void) {
    if (this.playing.has(key)) { this.stop(key, true); return; }
    if (loop) Array.from(this.playing.values()).forEach((p) => { if (p.loop) p.stop(); });
    start();
  }

  /**
   * Smoothly ramp an element towards (_vol * master * k). One ramp per element, driven by a
   * timer rather than animation frames, so a fade still finishes while the window is hidden.
   */
  private ramp(el: HTMLAudioElement, from: number, to: number, ms: number, done?: () => void) {
    clearInterval((el as any)._ramp);
    const t0 = performance.now();
    (el as any)._fade = from;
    const id = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / Math.max(1, ms));
      const f = from + (to - from) * k;
      (el as any)._fade = f;
      el.volume = Math.max(0, Math.min(1, ((el as any)._vol ?? 1) * this.masterVolume * f));
      if (k >= 1) { clearInterval(id); done?.(); }
    }, 25);
    (el as any)._ramp = id;
  }

  playFile(key: string, name: string, url: string, loop: boolean, vol = 1, opts: { fadeIn?: number; fadeOut?: number } = {}) {
    this.ensure();
    const el = new Audio();
    el.crossOrigin = "anonymous";
    el.preload = "auto";
    el.src = url;
    el.loop = loop;
    (el as any)._vol = vol;
    (el as any)._key = key;
    el.volume = opts.fadeIn ? 0 : Math.min(1, vol * this.masterVolume);
    if (opts.fadeIn) (el as any)._fade = 0;
    this.fileEls.add(el);
    if (this.sinkId) this.applySink(el);
    const fadeOut = opts.fadeOut ?? (loop ? 900 : 0);
    const cleanup = (now?: boolean) => {
      const kill = () => { clearInterval((el as any)._ramp); el.pause(); el.removeAttribute("src"); el.load(); this.fileEls.delete(el); };
      (el as any)._stopping = true;
      if (!now && fadeOut && !el.paused) this.ramp(el, (el as any)._fade ?? 1, 0, fadeOut, kill); else kill();
    };
    const entry = this.register(key, name, loop, cleanup, vol);
    el.addEventListener("ended", () => entry.stop());
    el.play().then(() => { if (opts.fadeIn && !(el as any)._stopping) this.ramp(el, 0, 1, opts.fadeIn); }).catch((e) => { console.warn(e); entry.stop(); });
    return el;
  }

  /** Change the volume of something already playing (by key) */
  setVolume(key: string, vol: number) {
    const p = this.playing.get(key);
    if (p && p.vol !== vol) { p.vol = vol; this.emit(); }
    this.fileEls.forEach((el) => { if ((el as any)._key === key) { (el as any)._vol = vol; el.volume = Math.min(1, vol * this.masterVolume * ((el as any)._fade ?? 1)); } });
  }

  playSynth(key: string, name: string, loop: boolean, gen: (ctx: AudioContext, out: GainNode) => { stop: () => void; duration?: number }, vol = 1) {
    const ctx = this.ensure();
    const g = ctx.createGain();
    g.gain.value = vol;
    g.connect(this.master!);
    const h = gen(ctx, g);
    const stop = (now?: boolean) => {
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setTargetAtTime(0, ctx.currentTime, now ? 0.004 : 0.15);
      setTimeout(() => { try { h.stop(); } catch {} g.disconnect(); }, now ? 30 : 600);
    };
    const entry = this.register(key, name, loop, stop, vol);
    if (!loop && h.duration) setTimeout(() => entry.stop(), h.duration * 1000 + 50);
    return entry;
  }
}

export const audio = new AudioEngine();

// ---------------- Procedural sound library ----------------
type Gen = (ctx: AudioContext, out: GainNode) => { stop: () => void; duration?: number };

function noiseSrc(ctx: AudioContext, loop = true) {
  const s = ctx.createBufferSource();
  s.buffer = audio.noise();
  s.loop = loop;
  s.loopStart = Math.random();
  return s;
}
function env(ctx: AudioContext, g: AudioParam, t: number, a: number, peak: number, d: number) {
  g.setValueAtTime(0.0001, t);
  g.exponentialRampToValueAtTime(peak, t + a);
  g.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function lfo(ctx: AudioContext, rate: number, depth: number, target: AudioParam) {
  const o = ctx.createOscillator(); o.frequency.value = rate;
  const g = ctx.createGain(); g.gain.value = depth;
  o.connect(g); g.connect(target); o.start();
  return o;
}

const rain: Gen = (ctx, out) => {
  const n = noiseSrc(ctx);
  const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 900;
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 7000;
  const g = ctx.createGain(); g.gain.value = 0.35;
  n.connect(hp); hp.connect(lp); lp.connect(g); g.connect(out);
  const l = lfo(ctx, 0.13, 0.08, g.gain);
  n.start();
  // droplets
  const iv = setInterval(() => {
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(1800 + Math.random() * 2500, t);
    o.frequency.exponentialRampToValueAtTime(600, t + 0.04);
    const og = ctx.createGain(); env(ctx, og.gain, t, 0.002, 0.05 * Math.random(), 0.05);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.1);
  }, 45);
  return { stop: () => { n.stop(); l.stop(); clearInterval(iv); } };
};

const wind: Gen = (ctx, out) => {
  const n = noiseSrc(ctx);
  const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 500; bp.Q.value = 1.4;
  const g = ctx.createGain(); g.gain.value = 0.5;
  n.connect(bp); bp.connect(g); g.connect(out);
  const l1 = lfo(ctx, 0.09, 320, bp.frequency);
  const l2 = lfo(ctx, 0.21, 0.3, g.gain);
  n.start();
  return { stop: () => { n.stop(); l1.stop(); l2.stop(); } };
};

const fire: Gen = (ctx, out) => {
  const n = noiseSrc(ctx);
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 600;
  const g = ctx.createGain(); g.gain.value = 0.35;
  n.connect(lp); lp.connect(g); g.connect(out);
  const l = lfo(ctx, 0.5, 0.12, g.gain);
  n.start();
  const iv = setInterval(() => {
    const k = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < k; i++) {
      const t = ctx.currentTime + Math.random() * 0.15;
      const s = noiseSrc(ctx, false);
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1500 + Math.random() * 3000;
      const sg = ctx.createGain(); env(ctx, sg.gain, t, 0.001, 0.25 + Math.random() * 0.5, 0.02 + Math.random() * 0.04);
      s.connect(hp); hp.connect(sg); sg.connect(out); s.start(t); s.stop(t + 0.1);
    }
  }, 160);
  return { stop: () => { n.stop(); l.stop(); clearInterval(iv); } };
};

const cave: Gen = (ctx, out) => {
  const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = 55;
  const o2 = ctx.createOscillator(); o2.type = "sine"; o2.frequency.value = 55.7;
  const g = ctx.createGain(); g.gain.value = 0.12;
  o.connect(g); o2.connect(g); g.connect(out);
  const n = noiseSrc(ctx); const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 180;
  const ng = ctx.createGain(); ng.gain.value = 0.25; n.connect(lp); lp.connect(ng); ng.connect(out);
  o.start(); o2.start(); n.start();
  const delay = ctx.createDelay(1.5); delay.delayTime.value = 0.42;
  const fb = ctx.createGain(); fb.gain.value = 0.45; delay.connect(fb); fb.connect(delay); delay.connect(out);
  const iv = setInterval(() => {
    if (Math.random() < 0.5) return;
    const t = ctx.currentTime;
    const d = ctx.createOscillator(); d.type = "sine";
    const f = 900 + Math.random() * 1400;
    d.frequency.setValueAtTime(f, t); d.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.05);
    const dg = ctx.createGain(); env(ctx, dg.gain, t, 0.003, 0.18, 0.12);
    d.connect(dg); dg.connect(out); dg.connect(delay); d.start(t); d.stop(t + 0.2);
  }, 900);
  return { stop: () => { o.stop(); o2.stop(); n.stop(); clearInterval(iv); } };
};

const ocean: Gen = (ctx, out) => {
  const n = noiseSrc(ctx);
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 800;
  const g = ctx.createGain(); g.gain.value = 0.25;
  n.connect(lp); lp.connect(g); g.connect(out);
  const l = lfo(ctx, 0.1, 0.22, g.gain);
  const l2 = lfo(ctx, 0.1, 500, lp.frequency);
  n.start();
  return { stop: () => { n.stop(); l.stop(); l2.stop(); } };
};

const tavern: Gen = (ctx, out) => {
  // murmuring crowd: several formant-filtered noise voices + occasional clinks
  const voices: AudioScheduledSourceNode[] = [];
  for (let i = 0; i < 6; i++) {
    const n = noiseSrc(ctx);
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 300 + i * 120; bp.Q.value = 6;
    const g = ctx.createGain(); g.gain.value = 0.25;
    n.connect(bp); bp.connect(g); g.connect(out);
    voices.push(n, lfo(ctx, 2 + Math.random() * 3, 0.2, g.gain), lfo(ctx, 0.3 + Math.random(), 120, bp.frequency));
    n.start();
  }
  const iv = setInterval(() => {
    if (Math.random() < 0.6) return;
    const t = ctx.currentTime;
    [2400, 3170, 4300].forEach((f) => {
      const o = ctx.createOscillator(); o.frequency.value = f * (0.95 + Math.random() * 0.1);
      const og = ctx.createGain(); env(ctx, og.gain, t, 0.001, 0.04, 0.35);
      o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.5);
    });
  }, 1400);
  return { stop: () => { voices.forEach((v) => v.stop()); clearInterval(iv); } };
};

const forest: Gen = (ctx, out) => {
  const w = wind(ctx, out);
  const iv = setInterval(() => {
    if (Math.random() < 0.45) return;
    const t = ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < notes; i++) {
      const s = t + i * 0.12;
      const o = ctx.createOscillator(); o.type = "sine";
      const f = 2500 + Math.random() * 1500;
      o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(f * (Math.random() > 0.5 ? 1.3 : 0.75), s + 0.09);
      const og = ctx.createGain(); env(ctx, og.gain, s, 0.01, 0.08, 0.08);
      o.connect(og); og.connect(out); o.start(s); o.stop(s + 0.2);
    }
  }, 1100);
  return { stop: () => { w.stop(); clearInterval(iv); } };
};

const dread: Gen = (ctx, out) => {
  const freqs = [55, 58.3, 82.4, 87.3];
  const oscs = freqs.map((f) => { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; return o; });
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 300; lp.Q.value = 4;
  const g = ctx.createGain(); g.gain.value = 0.08;
  oscs.forEach((o) => { o.connect(lp); o.start(); });
  lp.connect(g); g.connect(out);
  const l = lfo(ctx, 0.07, 200, lp.frequency);
  return { stop: () => { oscs.forEach((o) => o.stop()); l.stop(); } };
};

const battleDrums: Gen = (ctx, out) => {
  let step = 0;
  const pattern = [1, 0, 0.5, 0, 1, 0.6, 0.5, 0, 1, 0, 0.5, 0, 1, 0.8, 0.9, 0.9];
  const iv = setInterval(() => {
    const v = pattern[step++ % pattern.length];
    if (!v) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.25);
    const og = ctx.createGain(); env(ctx, og.gain, t, 0.002, 0.9 * v, 0.35);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.5);
    const n = noiseSrc(ctx, false); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1200;
    const ng = ctx.createGain(); env(ctx, ng.gain, t, 0.001, 0.25 * v, 0.08);
    n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t); n.stop(t + 0.2);
  }, 150);
  return { stop: () => clearInterval(iv) };
};

// ---- one-shots ----
const thunder: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  const n = noiseSrc(ctx, false);
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(3000, t); lp.frequency.exponentialRampToValueAtTime(120, t + 3);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.2, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.6); g.gain.exponentialRampToValueAtTime(0.7, t + 1.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 4);
  n.connect(lp); lp.connect(g); g.connect(out); n.start(t); n.stop(t + 4.2);
  return { stop: () => n.stop(), duration: 4.2 };
};
const swordClash: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  const partials = [1250, 2390, 3517, 5100, 7020];
  const oscs = partials.map((f) => {
    const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = f;
    const g = ctx.createGain(); env(ctx, g.gain, t, 0.001, 0.12, 0.9 + Math.random() * 0.5);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.6); return o;
  });
  const n = noiseSrc(ctx, false); const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 3000;
  const ng = ctx.createGain(); env(ctx, ng.gain, t, 0.001, 0.6, 0.12); n.connect(hp); hp.connect(ng); ng.connect(out); n.start(t); n.stop(t + 0.3);
  return { stop: () => oscs.forEach((o) => o.stop()), duration: 1.6 };
};
const arrow: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  const n = noiseSrc(ctx, false);
  const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 3; bp.frequency.setValueAtTime(5000, t); bp.frequency.exponentialRampToValueAtTime(900, t + 0.45);
  const g = ctx.createGain(); env(ctx, g.gain, t, 0.05, 0.6, 0.4);
  n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t + 0.6);
  const o = ctx.createOscillator(); o.frequency.value = 160; const og = ctx.createGain(); env(ctx, og.gain, t + 0.5, 0.002, 0.6, 0.12);
  o.connect(og); og.connect(out); o.start(t + 0.5); o.stop(t + 0.7);
  return { stop: () => n.stop(), duration: 0.8 };
};
const explosion: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  const n = noiseSrc(ctx, false);
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(80, t + 2.5);
  const g = ctx.createGain(); env(ctx, g.gain, t, 0.005, 1.5, 2.6);
  n.connect(lp); lp.connect(g); g.connect(out); n.start(t); n.stop(t + 3);
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 1);
  const og = ctx.createGain(); env(ctx, og.gain, t, 0.005, 1, 1.2); o.connect(og); og.connect(out); o.start(t); o.stop(t + 1.3);
  return { stop: () => { n.stop(); o.stop(); }, duration: 3 };
};
const magic: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
  notes.forEach((f, i) => {
    const s = t + i * 0.07;
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = "sine"; o2.frequency.value = f * 2.01;
    const g = ctx.createGain(); env(ctx, g.gain, s, 0.01, 0.15, 1.4);
    o.connect(g); o2.connect(g); g.connect(out); o.start(s); o2.start(s); o.stop(s + 1.6); o2.stop(s + 1.6);
  });
  return { stop: () => {}, duration: 2.1 };
};
const heal: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  [392, 493.88, 587.33, 783.99].forEach((f, i) => {
    const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = f;
    const g = ctx.createGain(); env(ctx, g.gain, t + i * 0.12, 0.08, 0.15, 1.2);
    o.connect(g); g.connect(out); o.start(t + i * 0.12); o.stop(t + 2);
  });
  return { stop: () => {}, duration: 2 };
};
const door: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = "sawtooth";
  o.frequency.setValueAtTime(180, t); o.frequency.linearRampToValueAtTime(260, t + 0.6); o.frequency.linearRampToValueAtTime(140, t + 1.5);
  const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900; bp.Q.value = 8;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
  const trem = lfo(ctx, 28, 0.15, g.gain);
  o.connect(bp); bp.connect(g); g.connect(out); o.start(t); o.stop(t + 1.7);
  const thud = ctx.createOscillator(); thud.frequency.setValueAtTime(90, t + 1.6); thud.frequency.exponentialRampToValueAtTime(40, t + 1.9);
  const tg = ctx.createGain(); env(ctx, tg.gain, t + 1.6, 0.003, 0.9, 0.3); thud.connect(tg); tg.connect(out); thud.start(t + 1.6); thud.stop(t + 2.1);
  return { stop: () => { o.stop(); trem.stop(); }, duration: 2.2 };
};
const bell: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  [1, 2.0, 2.4, 3.0, 4.5, 5.33].forEach((r, i) => {
    const o = ctx.createOscillator(); o.frequency.value = 220 * r;
    const g = ctx.createGain(); env(ctx, g.gain, t, 0.003, 0.25 / (i + 1), 4 - i * 0.4);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 4.5);
  });
  return { stop: () => {}, duration: 4.5 };
};
const roar: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = "sawtooth";
  o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(110, t + 0.5); o.frequency.exponentialRampToValueAtTime(45, t + 2.5);
  const n = noiseSrc(ctx, false);
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(400, t); lp.frequency.linearRampToValueAtTime(1400, t + 0.5); lp.frequency.exponentialRampToValueAtTime(200, t + 2.5);
  const ws = ctx.createWaveShaper(); const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 4); } ws.curve = curve;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.8, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
  const ng = ctx.createGain(); ng.gain.value = 0.5;
  o.connect(ws); n.connect(ng); ng.connect(ws); ws.connect(lp); lp.connect(g); g.connect(out);
  const vib = lfo(ctx, 9, 8, o.frequency);
  o.start(t); n.start(t); o.stop(t + 3); n.stop(t + 3);
  return { stop: () => { o.stop(); n.stop(); vib.stop(); }, duration: 3 };
};
const heartbeat: Gen = (ctx, out) => {
  const beat = () => {
    const t = ctx.currentTime;
    [0, 0.22].forEach((off, i) => {
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(60, t + off); o.frequency.exponentialRampToValueAtTime(35, t + off + 0.15);
      const g = ctx.createGain(); env(ctx, g.gain, t + off, 0.005, i ? 0.6 : 1, 0.18);
      o.connect(g); g.connect(out); o.start(t + off); o.stop(t + off + 0.3);
    });
  };
  beat();
  const iv = setInterval(beat, 900);
  return { stop: () => clearInterval(iv) };
};
const coins: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  for (let i = 0; i < 14; i++) {
    const s = t + Math.random() * 0.9;
    const o = ctx.createOscillator(); o.frequency.value = 3000 + Math.random() * 3500;
    const g = ctx.createGain(); env(ctx, g.gain, s, 0.001, 0.08, 0.15);
    o.connect(g); g.connect(out); o.start(s); o.stop(s + 0.3);
  }
  return { stop: () => {}, duration: 1.3 };
};
const fanfare: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  const seq: [number, number, number][] = [[392, 0, 0.15], [392, 0.16, 0.15], [392, 0.32, 0.15], [523.25, 0.5, 0.9]];
  seq.forEach(([f, s, d]) => {
    [1, 2, 3].forEach((h) => {
      const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = f * h;
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2500;
      const g = ctx.createGain(); env(ctx, g.gain, t + s, 0.02, 0.1 / h, d);
      o.connect(lp); lp.connect(g); g.connect(out); o.start(t + s); o.stop(t + s + d + 0.1);
    });
  });
  return { stop: () => {}, duration: 1.6 };
};
const fumble: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  [[311, 0], [293.66, 0.35], [277.18, 0.7], [261.63, 1.05]].forEach(([f, s], i) => {
    const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(f, t + s);
    if (i === 3) o.frequency.linearRampToValueAtTime(f * 0.94, t + s + 0.9);
    const g = ctx.createGain(); env(ctx, g.gain, t + s, 0.02, 0.25, i === 3 ? 1 : 0.3);
    o.connect(g); g.connect(out); o.start(t + s); o.stop(t + s + 1.1);
  });
  return { stop: () => {}, duration: 2.2 };
};
const alarm: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  for (let i = 0; i < 3; i++) {
    const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = 880;
    const g = ctx.createGain(); env(ctx, g.gain, t + i * 0.35, 0.01, 0.35, 0.25);
    o.connect(g); g.connect(out); o.start(t + i * 0.35); o.stop(t + i * 0.35 + 0.3);
  }
  return { stop: () => {}, duration: 1.2 };
};
const gong: Gen = (ctx, out) => {
  const t = ctx.currentTime;
  [1, 1.47, 1.98, 2.53, 3.1].forEach((r, i) => {
    const o = ctx.createOscillator(); o.frequency.value = 110 * r;
    const g = ctx.createGain(); env(ctx, g.gain, t, 0.02, 0.35 / (i + 1), 5);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 5.5);
  });
  return { stop: () => {}, duration: 5.5 };
};

export interface BuiltinSound { id: string; name: string; group: "Ambience" | "Combat" | "Magic" | "Effects"; loop: boolean; gen: Gen; hotkey?: string }
export const BUILTIN_SOUNDS: BuiltinSound[] = [
  { id: "rain", name: "Rainstorm", group: "Ambience", loop: true, gen: rain },
  { id: "wind", name: "Howling Wind", group: "Ambience", loop: true, gen: wind },
  { id: "fire", name: "Campfire", group: "Ambience", loop: true, gen: fire },
  { id: "tavern", name: "Tavern Crowd", group: "Ambience", loop: true, gen: tavern },
  { id: "forest", name: "Forest", group: "Ambience", loop: true, gen: forest },
  { id: "cave", name: "Dripping Cave", group: "Ambience", loop: true, gen: cave },
  { id: "ocean", name: "Ocean Surf", group: "Ambience", loop: true, gen: ocean },
  { id: "dread", name: "Creeping Dread", group: "Ambience", loop: true, gen: dread },
  { id: "drums", name: "War Drums", group: "Combat", loop: true, gen: battleDrums },
  { id: "sword", name: "Sword Clash", group: "Combat", loop: false, gen: swordClash },
  { id: "arrow", name: "Arrow Volley", group: "Combat", loop: false, gen: arrow },
  { id: "roar", name: "Monster Roar", group: "Combat", loop: false, gen: roar },
  { id: "heartbeat", name: "Heartbeat", group: "Combat", loop: true, gen: heartbeat },
  { id: "magic", name: "Arcane Shimmer", group: "Magic", loop: false, gen: magic },
  { id: "heal", name: "Healing Light", group: "Magic", loop: false, gen: heal },
  { id: "explosion", name: "Fireball", group: "Magic", loop: false, gen: explosion },
  { id: "thunder", name: "Thunderclap", group: "Effects", loop: false, gen: thunder },
  { id: "door", name: "Creaking Door", group: "Effects", loop: false, gen: door },
  { id: "bell", name: "Church Bell", group: "Effects", loop: false, gen: bell },
  { id: "gong", name: "Gong", group: "Effects", loop: false, gen: gong },
  { id: "coins", name: "Coin Pouch", group: "Effects", loop: false, gen: coins },
  { id: "fanfare", name: "Victory Fanfare", group: "Effects", loop: false, gen: fanfare },
  { id: "fumble", name: "Sad Trombone", group: "Effects", loop: false, gen: fumble },
  { id: "alarm", name: "Alert Chime", group: "Effects", loop: false, gen: alarm },
];

export function playBuiltin(id: string, vol = 1) {
  const s = BUILTIN_SOUNDS.find((b) => b.id === id);
  if (!s) return;
  if (s.loop && audio.isPlaying(`b:${id}`)) { audio.stop(`b:${id}`); return; }
  audio.playSynth(`b:${id}`, s.name, s.loop, s.gen, vol);
}
