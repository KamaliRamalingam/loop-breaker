// Procedural Web Audio: one AudioContext for the whole session, layered dynamic soundtrack.
type Settings = { muted: boolean; music: number; sfx: number };
const KEY = "maanaadu-audio";
const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

// D Phrygian-dominant flavour: Dm | Bb | C | A (harmonic turn) — loops every 4 bars.
const CHORDS = [[50, 53, 57], [46, 50, 53], [48, 52, 55], [45, 49, 52]];
const VICTORY_CHORDS = [[50, 54, 57], [55, 59, 62], [57, 61, 64], [50, 54, 57]];
// 16-step lead motif (semitones above chord root, -1 = rest)
const MOTIF = [12, -1, 15, 12, 10, -1, 7, -1, 12, -1, 15, 17, 15, -1, 12, 10];
const ARP = [0, 7, 12, 7, 3, 12, 15, 12];

class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode; musicBus!: GainNode; sfxBus!: GainNode; duck!: GainNode; reverbSend!: GainNode; delaySend!: GainNode;
  noise!: AudioBuffer;
  settings: Settings = { muted: false, music: 0.6, sfx: 0.8 };
  intensity = 0; danger = 0; playing = false; victoryMode = false; finalCountdown = false; dashing = false;
  private step = 0; private nextTime = 0; private timer: number | null = null; private hbT = 0;
  private dangerGain: GainNode | null = null; private dangerFilter: BiquadFilterNode | null = null;
  private rewinding = 0;

  load() {
    try { const s = localStorage.getItem(KEY); if (s) this.settings = { ...this.settings, ...JSON.parse(s) }; } catch { /* ignore */ }
    return this.settings;
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* ignore */ } this.apply(); }
  apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.muted ? 0 : 0.85, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.settings.music * 0.55, t, 0.08);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx, t, 0.05);
  }
  init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0; this.musicBus.connect(comp);
    this.sfxBus = ctx.createGain(); this.sfxBus.connect(comp);
    this.duck = ctx.createGain(); this.duck.connect(this.musicBus);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // reverb (generated impulse) and tempo delay
    const verb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    verb.buffer = ir;
    const verbOut = ctx.createGain(); verbOut.gain.value = 0.35; verb.connect(verbOut); verbOut.connect(this.musicBus);
    this.reverbSend = ctx.createGain(); this.reverbSend.connect(verb);
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.36;
    const fb = ctx.createGain(); fb.gain.value = 0.32; const dl = ctx.createBiquadFilter(); dl.frequency.value = 2500;
    delay.connect(dl); dl.connect(fb); fb.connect(delay); dl.connect(this.musicBus); dl.connect(this.reverbSend);
    this.delaySend = ctx.createGain(); this.delaySend.connect(delay);
    // danger layer: tremolo strings, faded by DCP proximity
    this.dangerGain = ctx.createGain(); this.dangerGain.gain.value = 0;
    this.dangerFilter = ctx.createBiquadFilter(); this.dangerFilter.type = "lowpass"; this.dangerFilter.frequency.value = 1200;
    const trem = ctx.createGain(); const lfo = ctx.createOscillator(); const lfoG = ctx.createGain();
    lfo.frequency.value = 9; lfoG.gain.value = 0.5; lfo.connect(lfoG); lfoG.connect(trem.gain); trem.gain.value = 0.5;
    for (const n of [62, 63, 74]) { for (const det of [-8, 8]) { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz(n); o.detune.value = det; o.connect(trem); o.start(); } }
    lfo.start(); trem.connect(this.dangerFilter); this.dangerFilter.connect(this.dangerGain); this.dangerGain.connect(this.musicBus); this.dangerGain.connect(this.reverbSend);
    this.apply();
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  private env(g: GainNode, t: number, a: number, peak: number, dur: number) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  private osc(freq: number, dur: number, type: OscillatorType, vol: number, dest: AudioNode, at: number, opts: { slideTo?: number; attack?: number; detune?: number; filter?: number; send?: number; delay?: number } = {}) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, at); if (opts.detune) o.detune.value = opts.detune;
    if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, at + dur);
    this.env(g, at, opts.attack ?? 0.005, vol, dur);
    let node: AudioNode = o;
    if (opts.filter) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = opts.filter; f.Q.value = 2; o.connect(f); node = f; }
    node.connect(g); g.connect(dest);
    if (opts.send) { const s = ctx.createGain(); s.gain.value = opts.send; g.connect(s); s.connect(this.reverbSend); }
    if (opts.delay) { const s = ctx.createGain(); s.gain.value = opts.delay; g.connect(s); s.connect(this.delaySend); }
    o.start(at); o.stop(at + dur + 0.05);
  }
  private noiseHit(dur: number, vol: number, freq: number, dest: AudioNode, at: number, type: BiquadFilterType = "highpass", send = 0, q = 1) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); this.env(g, at, 0.002, vol, dur);
    s.connect(f); f.connect(g); g.connect(dest);
    if (send) { const r = ctx.createGain(); r.gain.value = send; g.connect(r); r.connect(this.reverbSend); }
    s.start(at, Math.random() * 1.5); s.stop(at + dur + 0.05);
  }
  private kick(t: number, vol = 1) {
    this.osc(160, 0.32, "sine", vol, this.musicBus, t, { slideTo: 38 });
    this.noiseHit(0.02, 0.3 * vol, 3000, this.musicBus, t);
    // sidechain pump on pads/bass
    this.duck.gain.cancelScheduledValues(t); this.duck.gain.setValueAtTime(0.35, t); this.duck.gain.linearRampToValueAtTime(1, t + 0.22);
  }

  private schedule() {
    const ctx = this.ctx; if (!ctx) return;
    const now = ctx.currentTime;
    if (this.dangerGain && this.dangerFilter) {
      const dg = this.playing ? Math.max(0, this.danger - 0.2) * 0.12 : 0;
      this.dangerGain.gain.setTargetAtTime(dg, now, 0.15);
      this.dangerFilter.frequency.setTargetAtTime(800 + this.danger * 3500, now, 0.2);
    }
    if (!this.playing) { this.nextTime = now + 0.05; return; }
    const I = this.victoryMode ? 0.55 : this.intensity;
    const bpm = this.victoryMode ? 128 : 124 + I * 26;
    const six = 60 / bpm / 4;
    while (this.nextTime < now + 0.12) {
      const s = this.step % 16, bar = Math.floor(this.step / 16) % 4, t = this.nextTime;
      const chord = (this.victoryMode ? VICTORY_CHORDS : CHORDS)[bar]!;
      const root = chord[0]!;
      const rew = now < this.rewinding;
      if (!rew) {
        // drums
        if (s % 4 === 0) this.kick(t);
        if (I > 0.8 && (s === 14 || s === 7)) this.kick(t, 0.6);
        if (s === 4 || s === 12) { this.noiseHit(0.2, 0.5, 1800, this.musicBus, t, "bandpass", 0.4, 0.8); this.osc(190, 0.12, "triangle", 0.35, this.musicBus, t, { slideTo: 120 }); }
        if (I > 0.25 && (s === 4 || s === 12)) for (const off of [0, 0.012, 0.024]) this.noiseHit(0.1, 0.25, 1200, this.musicBus, t + off, "bandpass", 0.3, 1.5); // clap
        if (s % 2 === 0 || I > 0.5) this.noiseHit(0.035, s % 4 === 2 ? 0.22 : 0.12, 8000, this.musicBus, t);
        if (I > 0.5 && s % 4 === 2) this.noiseHit(0.22, 0.14, 7000, this.musicBus, t);
        // thavil / tabla-style pitched percussion
        if (I > 0.45 && [3, 6, 10, 11, 14].includes(s)) this.osc(s % 2 ? 330 : 240, 0.14, "triangle", 0.28, this.musicBus, t, { slideTo: s % 2 ? 200 : 150 });
        if (I > 0.7 && bar === 3 && s >= 12) this.osc(260 - (s - 12) * 30, 0.16, "sine", 0.5, this.musicBus, t, { slideTo: 80 }); // tom fill
        // bass: offbeat octaves, ducked
        if (s % 2 === 0 && s % 4 !== 0) this.osc(hz(root - 12), six * 1.6, "sawtooth", 0.3, this.duck, t, { filter: 380 + I * 700 });
        if (s % 4 === 0) this.osc(hz(root - 24), six * 3, "sine", 0.45, this.duck, t);
      }
      // A generated crowd bed sits below the music; no remote audio files are required.
      if (s === 0 && !this.victoryMode) {
        this.noiseHit(six * 16, 0.035 + I * 0.025, 900, this.musicBus, t, "bandpass", 0.25, 0.5);
        this.noiseHit(six * 12, 0.018, 2100, this.musicBus, t + six * 2, "bandpass", 0.2, 0.8);
      }
      // pad chord each bar: detuned saws, slow attack
      if (s === 0) for (const n of chord) for (const det of [-10, 10]) this.osc(hz(n), six * 16, "sawtooth", 0.045, this.duck, t, { attack: 0.25, detune: det, filter: 700 + I * 1400, send: 0.6 });
      if (!rew) {
        // arpeggio with delay
        if (I > 0.15 || this.victoryMode) { const n = root + 12 + (ARP[s % 8] ?? 0); this.osc(hz(n), six * 0.9, "square", 0.05, this.duck, t, { filter: 1500 + I * 3000, delay: 0.4 }); }
        // lead motif — the memorable hook
        if (I > 0.6 || this.victoryMode) { const m = MOTIF[s]!; if (m >= 0) { this.osc(hz(root + m + 12), six * 1.8, "sawtooth", 0.06, this.musicBus, t, { filter: 2600, send: 0.5, delay: 0.3 }); this.osc(hz(root + m + 12), six * 1.8, "square", 0.03, this.musicBus, t, { detune: 7 }); } }
        // final countdown: urgent high ticks + per-beat riser
        if (this.finalCountdown) {
          if (s % 2 === 0) this.osc(hz(86), 0.05, "square", 0.06, this.musicBus, t);
          if (s % 4 === 0) this.noiseHit(six * 4, 0.12, 600 + s * 200, this.musicBus, t, "bandpass", 0.2, 3);
        }
        if (this.victoryMode && s % 2 === 0) this.osc(hz(root + 24 + (ARP[s % 8] ?? 0)), 0.5, "triangle", 0.07, this.musicBus, t, { send: 0.7 });
      }
      this.nextTime += six; this.step++;
    }
    // heartbeat when the DCP is near
    if (this.danger > 0.3 && now > this.hbT) {
      this.osc(62, 0.16, "sine", 0.7 * this.danger, this.sfxBus, now, { slideTo: 38 });
      this.osc(56, 0.16, "sine", 0.5 * this.danger, this.sfxBus, now + 0.17, { slideTo: 36 });
      this.hbT = now + 0.85 - this.danger * 0.45;
    }
  }

  /** Freeze all sound (pause) / continue. */
  suspend() { void this.ctx?.suspend(); }
  resume() { void this.ctx?.resume(); }
  sfx(name: string) {
    const ctx = this.ctx; if (!ctx) return;
    const b = this.sfxBus, t = ctx.currentTime;
    switch (name) {
      case "step": this.noiseHit(0.05, 0.14, 350, b, t, "lowpass"); break;
      case "jump": this.osc(260, 0.2, "square", 0.12, b, t, { slideTo: 720, filter: 2000 }); this.noiseHit(0.12, 0.15, 2000, b, t); break;
      case "land": this.noiseHit(0.12, 0.35, 220, b, t, "lowpass"); this.osc(90, 0.1, "sine", 0.3, b, t, { slideTo: 50 }); break;
      case "slide": this.noiseHit(0.45, 0.28, 1100, b, t, "bandpass", 0, 0.7); break;
      case "dash":
        this.noiseHit(0.5, 0.45, 2600, b, t, "bandpass", 0.3, 0.8);
        this.osc(180, 0.35, "sawtooth", 0.1, b, t, { slideTo: 1100, filter: 3000 });
        this.osc(55, 0.4, "sine", 0.6, b, t, { slideTo: 30 }); // musical impact
        this.osc(hz(74), 0.3, "square", 0.06, b, t + 0.05, { send: 0.5 }); this.osc(hz(81), 0.3, "square", 0.06, b, t + 0.12, { send: 0.5 });
        break;
      case "lane": this.noiseHit(0.12, 0.22, 3200, b, t); this.osc(hz(69), 0.12, "triangle", 0.18, b, t, { slideTo: hz(76) }); break;
      case "pass": this.osc(hz(86), 0.06, "triangle", 0.06, b, t); break;
      case "skill": this.osc(hz(81), 0.08, "triangle", 0.12, b, t); this.osc(hz(88), 0.12, "triangle", 0.12, b, t + 0.06); break;
      case "key": [0, 4, 7, 12, 16, 19].forEach((n, i) => this.osc(880 * Math.pow(2, n / 12), 0.45, "triangle", 0.22, b, t + i * 0.055, { send: 0.6 })); break;
      case "hit": case "gate": case "tuthit":
        this.osc(120, 0.5, "sawtooth", 0.35, b, t, { slideTo: 40, filter: 900 }); this.noiseHit(0.4, 0.6, 500, b, t, "lowpass");
        if (name === "gate") { this.osc(880, 0.25, "square", 0.1, b, t); this.osc(880, 0.25, "square", 0.1, b, t + 0.3); }
        break;
      case "rewind": {
        this.rewinding = t + 2.4;
        // reverse-style: swelling noise + downward tape-stop sweep, then a snap
        const s = ctx.createBufferSource(); s.buffer = this.noise; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 4;
        f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(5000, t + 0.9);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.9); g.gain.linearRampToValueAtTime(0, t + 0.95);
        s.connect(f); f.connect(g); g.connect(b); s.start(t); s.stop(t + 1);
        this.osc(1400, 0.9, "sawtooth", 0.12, b, t, { slideTo: 60, filter: 2500 });
        this.osc(hz(62), 0.9, "triangle", 0.15, b, t, { slideTo: hz(38), send: 0.8 });
        this.osc(60, 0.3, "sine", 0.6, b, t + 0.95, { slideTo: 200 });
        this.noiseHit(0.08, 0.5, 2000, b, t + 0.95);
        break;
      }
      case "tick": this.osc(1250, 0.05, "square", 0.07, b, t); break;
      case "final": this.osc(1700, 0.08, "square", 0.16, b, t); this.osc(850, 0.18, "sawtooth", 0.07, b, t + 0.09); break;
      case "sprint": this.osc(900, 0.25, "sawtooth", 0.1, b, t, { slideTo: 1300 }); this.osc(1300, 0.25, "sawtooth", 0.1, b, t + 0.25, { slideTo: 900 }); break;
      case "evade": this.noiseHit(0.6, 0.2, 800, b, t, "bandpass"); this.osc(hz(79), 0.3, "triangle", 0.12, b, t, { send: 0.5 }); break;
      case "capture": this.osc(420, 1.3, "sawtooth", 0.28, b, t, { slideTo: 45, filter: 1500 }); [0, 0.25, 0.5].forEach((d) => this.osc(600, 0.15, "square", 0.15, b, t + d)); this.osc(hz(38), 2, "sine", 0.5, b, t + 0.3); break;
      case "gameover": this.osc(220, 1.7, "sawtooth", 0.3, b, t, { slideTo: 38, filter: 700, send: 0.7 }); this.osc(110, 1.9, "sine", 0.4, b, t + 0.12, { slideTo: 28 }); this.noiseHit(1.3, 0.28, 320, b, t, "lowpass", 0.5); break;
      case "victory": [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((n, i) => this.osc(587 * Math.pow(2, n / 12), 0.5, "triangle", 0.22, b, t + i * 0.1, { send: 0.6 })); this.crowd(3); break;
      case "tutdone": [0, 4, 7, 12].forEach((n, i) => this.osc(587 * Math.pow(2, n / 12), 0.4, "triangle", 0.2, b, t + i * 0.09, { send: 0.5 })); break;
      case "tutstep": this.osc(hz(81), 0.12, "triangle", 0.12, b, t); this.osc(hz(86), 0.18, "triangle", 0.12, b, t + 0.08); break;
      case "start": this.crowd(1.6); break;
      case "loop": this.osc(hz(62), 0.3, "triangle", 0.18, b, t, { send: 0.5 }); this.osc(hz(74), 0.5, "triangle", 0.16, b, t + 0.12, { send: 0.6 }); break;
      case "lights": this.osc(hz(79), 0.16, "triangle", 0.08, b, t, { send: 0.5 }); break;
      case "signal": [0, 0.12, 0.24].forEach((d) => this.osc(1320, 0.08, "square", 0.1, b, t + d)); break;
      case "cable": this.osc(180, 0.45, "sawtooth", 0.08, b, t, { slideTo: 420, filter: 1300, send: 0.5 }); break;
      case "incident": this.osc(90, 0.8, "sawtooth", 0.16, b, t, { slideTo: 45, filter: 800 }); break;
      case "echo": [0, 7, 12].forEach((n, i) => this.osc(hz(74 + n), 0.35, "sine", 0.13, b, t + i * 0.08, { send: 0.8 })); break;
      case "decoy": this.osc(260, 0.55, "sine", 0.18, b, t, { slideTo: 1040, send: 0.8 }); this.noiseHit(0.3, 0.16, 4200, b, t, "bandpass", 0.5); break;
      case "decoyed": [0, 4, 7, 12].forEach((n, i) => this.osc(hz(74 + n), 0.35, "triangle", 0.16, b, t + i * 0.07, { send: 0.6 })); break;
      case "recover": this.osc(hz(62), 0.22, "triangle", 0.12, b, t); this.osc(hz(69), 0.3, "triangle", 0.12, b, t + 0.1); break;
      case "checkpoint": this.osc(hz(81), 0.12, "sine", 0.08, b, t, { send: 0.5 }); break;
      case "memory": this.osc(hz(50), 0.8, "sawtooth", 0.18, b, t, { filter: 800, send: 0.6 }); this.osc(hz(57), 0.8, "sawtooth", 0.12, b, t + 0.15, { filter: 800, send: 0.6 }); break;
      case "warn": this.noiseHit(0.22, 0.12, 2600, b, t, "bandpass", 0.2, 2); [0, 0.18, 0.36].forEach((d) => this.osc(1046, 0.12, "square", 0.12, b, t + d)); break;
      case "unlock": [0, 7, 12, 19, 24].forEach((n, i) => this.osc(440 * Math.pow(2, n / 12), 0.6, "sawtooth", 0.12, b, t + i * 0.08, { filter: 3000, send: 0.7 })); break;
      case "firework": this.noiseHit(0.7, 0.3, 500, b, t, "lowpass", 0.5); break;
    }
  }
  crowd(dur: number) { if (this.ctx) { const t = this.ctx.currentTime; this.noiseHit(dur, 0.25, 1100, this.sfxBus, t, "bandpass", 0.4, 0.6); this.noiseHit(dur * 0.8, 0.15, 2400, this.sfxBus, t + 0.1, "bandpass", 0.4, 0.8); } }
}

export const audio = new AudioEngine();
