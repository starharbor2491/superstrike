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
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
        this.reverbNode = this.createIndoorReverb(this.ctx);
        this.reverbNode.connect(this.sfxGain);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.unlocked = true;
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
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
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
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 1850 : 620, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2650 : 280, now + 0.055);
    gain.gain.setValueAtTime(headshot ? 0.34 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (kill ? 0.11 : 0.065));
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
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

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
