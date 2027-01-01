import type { WeaponSpec } from '../weapons/weaponData';

/**
 * Procedural tactical audio synthesizer using Web Audio API buses
 * (Master -> SFX + Ambience) with per-shot pitch variation, indoor reverb tail,
 * suppressed/unsuppressed profiles, shell casing clinks, reloads, and hitmarkers.
 * Designed to integrate seamlessly with our Portal Acoustic Graph in M4.
 */
export class TacticalAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private reverbNode: ConvolverNode | null = null;
  private masterVol = 0.8;
  private sfxVol = 0.85;
  private unlocked = false;
  private combatBuffersScheduled = false;

  private ensureCombatBuffers(): void {
    if (!this.ctx || !this.sfxGain) return;
    if (!this.noiseBuffer) {
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (!this.reverbNode) {
      this.reverbNode = this.createIndoorReverb(this.ctx);
      this.reverbNode.connect(this.sfxGain);
    }
  }

  public unlock(): void {
    if (this.unlocked && this.ctx && this.ctx.state === 'running') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.masterGain.gain.value = this.masterVol * this.masterVol;
        this.sfxGain.gain.value = this.sfxVol * this.sfxVol;
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.unlocked = true;
      if (!this.combatBuffersScheduled && (!this.noiseBuffer || !this.reverbNode)) {
        this.combatBuffersScheduled = true;
        window.setTimeout(() => {
          try {
            this.ensureCombatBuffers();
          } catch {
            // Ignore optional headless audio buffer errors
          }
        }, 120);
      }
    } catch {
      // Headless browsers without audio output gracefully stay muted
    }
  }

  public setVolumes(master: number, sfx: number): void {
    this.masterVol = Math.max(0, Math.min(1, master));
    this.sfxVol = Math.max(0, Math.min(1, sfx));
    if (this.masterGain) {
      this.masterGain.gain.value = this.masterVol * this.masterVol;
    }
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.sfxVol * this.sfxVol;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private createIndoorReverb(ctx: AudioContext): ConvolverNode {
    const len = Math.floor(ctx.sampleRate * 0.45);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const decay = Math.exp((-6.5 * i) / len);
        d[i] = (Math.random() * 2 - 1) * decay * 0.35;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    return conv;
  }

  public playGunshot(weapon: WeaponSpec, suppressed: boolean): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!this.noiseBuffer || !this.reverbNode) this.ensureCombatBuffers();
    if (!this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;
    const { baseFreqHz, crackGain, tailMs } = weapon.audioProfile;

    // 1. Sub-bass thump / bolt impulse
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = suppressed ? 'sine' : 'triangle';
    const startFreq = (suppressed ? baseFreqHz * 1.4 : baseFreqHz) * pitchJitter;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (suppressed ? 0.055 : 0.095));

    oscGain.gain.setValueAtTime(suppressed ? 0.22 : 0.45 * crackGain, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (suppressed ? 0.065 : 0.11));

    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);

    // 2. High-energy ballistic crack (filtered noise burst)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = suppressed ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(suppressed ? 1650 * pitchJitter : 4200 * pitchJitter, now);
    filter.frequency.exponentialRampToValueAtTime(suppressed ? 620 : 520, now + tailMs * 0.001);
    filter.Q.value = suppressed ? 1.8 : 0.8;

    const nGain = this.ctx.createGain();
    const peak = suppressed ? 0.24 : 0.52 * crackGain;
    nGain.gain.setValueAtTime(peak, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (suppressed ? 0.09 : tailMs * 0.001));

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    if (!suppressed && this.reverbNode) {
      const send = this.ctx.createGain();
      send.gain.value = 0.28;
      nGain.connect(send);
      send.connect(this.reverbNode);
    }

    noise.start(now);
    noise.stop(now + Math.max(0.12, tailMs * 0.001 + 0.05));
  }

  public playShellClink(isShotgunHull: boolean): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isShotgunHull ? 'triangle' : 'sine';
    const f = isShotgunHull ? 950 + Math.random() * 240 : 4800 + Math.random() * 1400;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.82, now + 0.045);

    gain.gain.setValueAtTime(isShotgunHull ? 0.055 : 0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.05);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playHitmarker(headshot: boolean, kill: boolean): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // 1) Immediate tactile hit tick (crisp high-mid snap on body, bright metallic dink on headshot)
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 1950 : 640, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2950 : 290, now + 0.055);
    gain.gain.setValueAtTime(headshot ? 0.36 : 0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (kill ? 0.12 : 0.065));
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);

    // 2) AAA Kill-Confirm layer: crisp resonant harmonic chime + tight sub-thump punch!
    if (kill) {
      const thump = this.ctx.createOscillator();
      const thumpGain = this.ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(headshot ? 165 : 132, now + 0.012);
      thump.frequency.exponentialRampToValueAtTime(52, now + 0.16);
      thumpGain.gain.setValueAtTime(0.32, now + 0.012);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      thump.connect(thumpGain);
      thumpGain.connect(this.sfxGain);
      thump.start(now + 0.012);
      thump.stop(now + 0.18);

      const chime = this.ctx.createOscillator();
      const chimeGain = this.ctx.createGain();
      chime.type = 'triangle';
      chime.frequency.setValueAtTime(headshot ? 2480 : 1280, now + 0.02);
      chime.frequency.exponentialRampToValueAtTime(headshot ? 3240 : 1620, now + 0.14);
      chimeGain.gain.setValueAtTime(headshot ? 0.24 : 0.16, now + 0.02);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      chime.connect(chimeGain);
      chimeGain.connect(this.sfxGain);
      chime.start(now + 0.02);
      chime.stop(now + 0.17);
    }
  }

  public playMechanicalClick(type: 'dry_fire' | 'mag_out' | 'mag_in' | 'bolt_rack'): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const freqs = { dry_fire: 1400, mag_out: 480, mag_in: 720, bolt_rack: 1120 };
    osc.type = 'square';
    osc.frequency.setValueAtTime(freqs[type], now);
    osc.frequency.exponentialRampToValueAtTime(freqs[type] * 0.45, now + 0.045);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playFootstep(volume: number): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 340 + Math.random() * 140;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(flt);
    flt.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.095);
  }

  public playExplosion(intensity = 1.0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0.25, Math.min(1.2, intensity));

    // Sub-bass shockwave boom
    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(108, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.42);
    oGain.gain.setValueAtTime(0.68 * clamped, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.55);

    // Filtered blast roar + indoor reverb tail
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(1600, now);
    flt.frequency.exponentialRampToValueAtTime(160, now + 0.55);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.62 * clamped, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    noise.connect(flt);
    flt.connect(nGain);
    nGain.connect(this.sfxGain);
    if (this.reverbNode) {
      const send = this.ctx.createGain();
      send.gain.value = 0.48;
      nGain.connect(send);
      send.connect(this.reverbNode);
    }
    noise.start(now);
    noise.stop(now + 0.6);
  }

  public playGlassShatter(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freqs = [3100, 4450, 5920, 7100];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + i * 0.018;
      osc.frequency.setValueAtTime(freqs[i] * (0.92 + Math.random() * 0.16), t0);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.65, t0 + 0.09);
      g.gain.setValueAtTime(0.08, t0);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.1);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.11);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.20, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.18);
  }

  public playWoodSplinter(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1150 + Math.random() * 350, now);
    bp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playDrywallBreak(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(860 + Math.random() * 220, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.14);
  }

  public playMeleeSwing(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.frequency.exponentialRampToValueAtTime(220, now + 0.14);
    bp.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.17);
  }

  public playMetalRicochet(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    const start = 2400 + Math.random() * 900;
    osc.frequency.setValueAtTime(start, now);
    osc.frequency.exponentialRampToValueAtTime(start * 0.42, now + 0.11);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.12);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playExtinguisherHiss(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(3400, now);
    hp.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 1.45);
  }

  public playUiHover(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1680, now);
    osc.frequency.exponentialRampToValueAtTime(2240, now + 0.022);
    g.gain.setValueAtTime(0.028, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.026);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  public playUiClick(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(940, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.038);
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.042);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.048);
  }

  public playUiEquip(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // Low mechanical latch body
    const body = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(240, now);
    body.frequency.exponentialRampToValueAtTime(92, now + 0.065);
    bg.gain.setValueAtTime(0.12, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
    body.connect(bg);
    bg.connect(this.sfxGain);
    body.start(now);
    body.stop(now + 0.08);
    // Crisp metallic slide snap
    const snap = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    snap.type = 'sine';
    snap.frequency.setValueAtTime(1540, now + 0.018);
    snap.frequency.exponentialRampToValueAtTime(860, now + 0.075);
    sg.gain.setValueAtTime(0.07, now + 0.018);
    sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
    snap.connect(sg);
    sg.connect(this.sfxGain);
    snap.start(now + 0.018);
    snap.stop(now + 0.085);
  }

  public playUiConfirm(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freqs = [660, 990];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const t0 = now + i * 0.045;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], t0);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 1.04, t0 + 0.08);
      g.gain.setValueAtTime(0.085, t0);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.095);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.10);
    }
  }

  public playGunGameTierUp(isFinalTier: boolean): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    if (!isFinalTier) {
      // Crisp ascending metallic harmonic triad (C5 -> E5 -> G5 + G6 sheen)
      const notes = [523.25, 659.25, 783.99];
      for (let i = 0; i < notes.length; i++) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const t0 = now + i * 0.045;
        osc.type = i === 2 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(notes[i], t0);
        osc.frequency.exponentialRampToValueAtTime(notes[i] * 1.015, t0 + 0.14);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(i === 2 ? 0.16 : 0.12, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.19);
        osc.connect(g);
        g.connect(this.sfxGain);
        if (this.reverbNode && i === 2) {
          const send = this.ctx.createGain();
          send.gain.value = 0.22;
          g.connect(send);
          send.connect(this.reverbNode);
        }
        osc.start(t0);
        osc.stop(t0 + 0.21);
      }

      const ping = this.ctx.createOscillator();
      const pg = this.ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(1567.98, now + 0.09);
      ping.frequency.exponentialRampToValueAtTime(1588.0, now + 0.24);
      pg.gain.setValueAtTime(0.07, now + 0.09);
      pg.gain.exponentialRampToValueAtTime(0.0006, now + 0.26);
      ping.connect(pg);
      pg.connect(this.sfxGain);
      ping.start(now + 0.09);
      ping.stop(now + 0.28);
      return;
    }

    // Final Melee Tier: dramatic gold ascending fanfare + sub impact + detuned shimmer tail
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(120, now);
    sub.frequency.exponentialRampToValueAtTime(48, now + 0.34);
    sg.gain.setValueAtTime(0.28, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.38);

    const fanfare = [587.33, 880.0, 1174.66, 1760.0];
    for (let i = 0; i < fanfare.length; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const t0 = now + i * 0.06;
      const isPeak = i === fanfare.length - 1;
      osc.type = isPeak ? 'triangle' : 'sawtooth';
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(isPeak ? 5400 : 2800, t0);
      osc.frequency.setValueAtTime(fanfare[i], t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(isPeak ? 0.18 : 0.11, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + (isPeak ? 0.44 : 0.22));
      osc.connect(flt);
      flt.connect(g);
      g.connect(this.sfxGain);
      if (this.reverbNode) {
        const send = this.ctx.createGain();
        send.gain.value = isPeak ? 0.42 : 0.20;
        g.connect(send);
        send.connect(this.reverbNode);
      }
      osc.start(t0);
      osc.stop(t0 + (isPeak ? 0.48 : 0.25));
    }

    const shimmerFreqs = [2349.32, 2358.5];
    for (let i = 0; i < shimmerFreqs.length; i++) {
      const shim = this.ctx.createOscillator();
      const shg = this.ctx.createGain();
      shim.type = 'sine';
      shim.frequency.setValueAtTime(shimmerFreqs[i], now + 0.18);
      shg.gain.setValueAtTime(0.001, now + 0.18);
      shg.gain.linearRampToValueAtTime(0.065, now + 0.22);
      shg.gain.exponentialRampToValueAtTime(0.0005, now + 0.62);
      shim.connect(shg);
      shg.connect(this.sfxGain);
      shim.start(now + 0.18);
      shim.stop(now + 0.65);
    }
  }

  public playGunGameDemote(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Punchy descending warning drop (tritone + octave drop) for melee humiliation
    const steps = [
      { f0: 440, f1: 311.13, t: 0, dur: 0.14, gain: 0.17 },
      { f0: 293.66, f1: 155.56, t: 0.11, dur: 0.22, gain: 0.20 },
    ];
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      const osc = this.ctx.createOscillator();
      const flt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      const t0 = now + st.t;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(st.f0, t0);
      osc.frequency.exponentialRampToValueAtTime(st.f1, t0 + st.dur);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(1600, t0);
      flt.frequency.exponentialRampToValueAtTime(380, t0 + st.dur);
      g.gain.setValueAtTime(st.gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + st.dur + 0.02);
      osc.connect(flt);
      flt.connect(g);
      g.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + st.dur + 0.04);
    }

    const buzz = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    buzz.type = 'triangle';
    buzz.frequency.setValueAtTime(132, now);
    buzz.frequency.exponentialRampToValueAtTime(58, now + 0.30);
    bg.gain.setValueAtTime(0.24, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    buzz.connect(bg);
    bg.connect(this.sfxGain);
    buzz.start(now);
    buzz.stop(now + 0.34);
  }

  /** Deep slow-motion cinematic bass drop + supersonic crack when the Final Kill Bullet-Cam fires. */
  public playBulletCamLaunch(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // 1. Sub-bass time-dilation dive (145 Hz -> 34 Hz)
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.95);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.32, now + 0.04);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 1.2);

    // 2. Band-passed air rush / supersonic whoosh sweep
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.4;
      bp.frequency.setValueAtTime(2200, now);
      bp.frequency.exponentialRampToValueAtTime(320, now + 0.75);
      bp.frequency.exponentialRampToValueAtTime(880, now + 1.65);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.18, now + 0.03);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 1.7);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 1.75);
    }

    // 3. Sharp mechanical muzzle transient
    const crack = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    crack.type = 'sawtooth';
    crack.frequency.setValueAtTime(520, now);
    crack.frequency.exponentialRampToValueAtTime(92, now + 0.16);
    cg.gain.setValueAtTime(0.19, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    crack.connect(cg);
    cg.connect(this.sfxGain);
    crack.start(now);
    crack.stop(now + 0.2);
  }

  /** Heavy slow-motion terminal bullet impact thump + resonant metallic ring. */
  public playBulletCamImpact(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(118, now);
    thump.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    tg.gain.setValueAtTime(0.36, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    thump.connect(tg);
    tg.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.48);

    const ring = this.ctx.createOscillator();
    const rg = this.ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(1046.5, now);
    ring.frequency.exponentialRampToValueAtTime(784, now + 0.55);
    rg.gain.setValueAtTime(0.09, now);
    rg.gain.exponentialRampToValueAtTime(0.0008, now + 0.62);
    ring.connect(rg);
    rg.connect(this.sfxGain);
    if (this.reverbNode) {
      const send = this.ctx.createGain();
      send.gain.value = 0.35;
      rg.connect(send);
      send.connect(this.reverbNode);
    }
    ring.start(now);
    ring.stop(now + 0.65);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
