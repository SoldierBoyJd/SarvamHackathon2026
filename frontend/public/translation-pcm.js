// Run on the audio thread. Average native-rate mono samples down to 16 kHz
// and transfer 80 ms of little-endian PCM at a time. Output remains silent.
class TranslationPCM extends AudioWorkletProcessor {
  phase = 0;
  sum = 0;
  count = 0;
  offset = 0;
  frame = new DataView(new ArrayBuffer(2560));

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      this.sum += sample;
      this.count++;
      this.phase += 16000;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      const pcm = Math.max(-1, Math.min(1, this.sum / this.count));
      this.sum = this.count = 0;
      this.frame.setInt16(this.offset, Math.round(pcm * 32767), true);
      this.offset += 2;
      if (this.offset === this.frame.byteLength) {
        const buffer = this.frame.buffer;
        this.port.postMessage(buffer, [buffer]);
        this.frame = new DataView(new ArrayBuffer(2560));
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('translation-pcm', TranslationPCM);
