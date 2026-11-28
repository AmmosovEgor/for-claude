/** Tiny procedural sound effects via WebAudio (no audio assets). */
type Sfx = 'hit' | 'crit' | 'shoot' | 'dash' | 'faint' | 'levelup' | 'potion' | 'click' | 'thunder' | 'win' | 'lose' | 'explode' | 'spawn' | 'super' | 'coin';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private last: Record<string, number> = {};
  muted = false;
  volume = 0.35;

  private ensure() {
    if (this.ctx) return this.ctx;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume * 0.6;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume * 0.6;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, filter = 1200) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filter;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(this.master!);
    src.start();
  }

  play(s: Sfx) {
    if (this.muted || this.volume <= 0) return;
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const now = performance.now();
    const gap = s === 'hit' || s === 'shoot' ? 45 : 70;
    if (now - (this.last[s] ?? 0) < gap) return;
    this.last[s] = now;
    switch (s) {
      case 'hit': this.noise(0.08, 0.35, 1800); this.tone(180, 0.08, 'square', 0.08, -80); break;
      case 'crit': this.noise(0.12, 0.45, 3000); this.tone(520, 0.12, 'square', 0.12, 300); break;
      case 'super': this.tone(660, 0.1, 'triangle', 0.15, 400); break;
      case 'shoot': this.tone(700, 0.06, 'triangle', 0.06, -300); break;
      case 'dash': this.noise(0.12, 0.2, 800); break;
      case 'faint': this.tone(400, 0.5, 'sawtooth', 0.12, -320); break;
      case 'levelup': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.15, 0, i * 0.08)); break;
      case 'potion': this.tone(880, 0.15, 'sine', 0.15, 400); this.tone(1320, 0.12, 'sine', 0.1, 200, 0.08); break;
      case 'click': this.tone(900, 0.04, 'square', 0.05); break;
      case 'coin': this.tone(988, 0.07, 'square', 0.07); this.tone(1319, 0.12, 'square', 0.07, 0, 0.07); break;
      case 'thunder': this.noise(0.6, 0.5, 400); break;
      case 'explode': this.noise(0.35, 0.45, 600); this.tone(90, 0.3, 'sine', 0.2, -50); break;
      case 'spawn': this.tone(300, 0.2, 'triangle', 0.1, 500); break;
      case 'win': [523, 659, 784, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.15, 0, i * 0.11)); break;
      case 'lose': [392, 349, 311, 262].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.15, 0, i * 0.18)); break;
    }
  }
}

export const audio = new AudioEngine();
