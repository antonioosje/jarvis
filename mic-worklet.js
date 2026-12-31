// Convierte el micro (a la frecuencia del móvil) a PCM de 16 bits y 16 kHz, en trozos de 40 ms.
class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / 16000;
    this.acc = 0; this.sum = 0; this.n = 0;
    this.out = new Int16Array(640); this.i = 0;
  }
  process(inputs) {
    const ch = inputs[0][0];
    if (!ch) return true;
    for (const s of ch) {
      this.sum += s; this.n++; this.acc++;
      if (this.acc >= this.step) {
        this.acc -= this.step;
        const v = Math.max(-1, Math.min(1, this.sum / this.n));
        this.sum = 0; this.n = 0;
        this.out[this.i++] = v * 32767;
        if (this.i === this.out.length) {
          this.port.postMessage(this.out.buffer, [this.out.buffer]);
          this.out = new Int16Array(640); this.i = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('mic', Mic);
