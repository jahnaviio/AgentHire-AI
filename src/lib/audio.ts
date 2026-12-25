/** Real microphone level measurement (dBFS) from the live stream. Audio is analysed in memory and never recorded or stored. */
export class LevelMeter {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private buf: Float32Array<ArrayBuffer> | null = null;
  private src: MediaStreamAudioSourceNode | null = null;

  attach(stream: MediaStream): boolean {
    try {
      if (!stream.getAudioTracks().length) return false;
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new Ctx();
      this.analyser = this.ctx.createAnalyser(); this.analyser.fftSize = 1024;
      this.src = this.ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
      this.src.connect(this.analyser);
      this.buf = new Float32Array(this.analyser.fftSize) as Float32Array<ArrayBuffer>;
      return true;
    } catch { return false; }
  }

  /** current RMS level in dBFS (about -90 = silence, -20 = loud) */
  read(): number {
    if (!this.analyser || !this.buf) return -100;
    this.analyser.getFloatTimeDomainData(this.buf);
    let sum = 0; for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i];
    const rms = Math.sqrt(sum / this.buf.length);
    return rms > 0 ? Math.max(-100, 20 * Math.log10(rms)) : -100;
  }

  close() { try { this.src?.disconnect(); this.ctx?.close(); } catch { /* ignore */ } this.ctx = null; this.analyser = null; this.src = null; }
}
