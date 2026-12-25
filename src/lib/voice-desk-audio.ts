// Signal Desk browser audio: microphone capture as 24 kHz PCM16 and ordered playback of the assistant's audio.
// Browser-only at call time (nothing runs on import). No audio is stored anywhere.
export const DESK_RATE = 24000;

/** Averages neighbouring samples down to 24 kHz. Input already at 24 kHz is returned untouched. */
export function downsample(input: Float32Array, inputRate: number, outputRate = DESK_RATE): Float32Array {
  if (inputRate <= outputRate) return input;
  const ratio = inputRate / outputRate, out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio), end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0; for (let j = start; j < end; j++) sum += input[j];
    out[i] = sum / (end - start);
  }
  return out;
}
export function floatToPcm16Base64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2), view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i])); view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  let binary = ""; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
export function pcm16Base64ToFloat(base64: string): Float32Array {
  const binary = atob(base64), view = new DataView(new ArrayBuffer(binary.length - (binary.length % 2)));
  for (let i = 0; i < view.byteLength; i++) view.setUint8(i, binary.charCodeAt(i));
  const out = new Float32Array(view.byteLength / 2);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 0x8000;
  return out;
}

const audioContext = (options?: AudioContextOptions): AudioContext => {
  const Ctor: typeof AudioContext = window.AudioContext ?? (window as any).webkitAudioContext;
  try { return new Ctor(options); } catch { return new Ctor(); }
};

export type DeskMic = { stop: () => void };
/** Opens the microphone (the browser asks for permission) and reports ~85–170 ms chunks. Rejects when access is refused. */
export async function createMic(onChunk: (base64: string, milliseconds: number) => void): Promise<DeskMic> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = audioContext(), source = ctx.createMediaStreamSource(stream), processor = ctx.createScriptProcessor(4096, 1, 1), silent = ctx.createGain();
  silent.gain.value = 0; // the processor must reach the output to run, but the member must not hear themselves
  processor.onaudioprocess = (e) => {
    const samples = downsample(e.inputBuffer.getChannelData(0), ctx.sampleRate);
    if (samples.length) onChunk(floatToPcm16Base64(samples), (samples.length / Math.min(ctx.sampleRate, DESK_RATE)) * 1000);
  };
  source.connect(processor); processor.connect(silent); silent.connect(ctx.destination);
  void ctx.resume();
  return { stop: () => { processor.onaudioprocess = null; try { source.disconnect(); processor.disconnect(); } catch { /* already gone */ } stream.getTracks().forEach(t => t.stop()); void ctx.close().catch(() => {}); } };
}

export type DeskPlayer = { enqueue: (base64: string) => void; stop: () => void; isPlaying: () => boolean; level: () => number; setMuted: (muted: boolean) => void; close: () => void };
/** Plays audio chunks back to back. Create it inside a tap so the browser allows sound. */
export function createPlayer(onIdle: () => void): DeskPlayer {
  const ctx = audioContext(), gain = ctx.createGain(), analyser = ctx.createAnalyser();
  analyser.fftSize = 256; gain.connect(analyser); analyser.connect(ctx.destination);
  const wave = new Uint8Array(analyser.fftSize), live = new Set<AudioBufferSourceNode>();
  let next = 0, closed = false;
  void ctx.resume();
  return {
    enqueue(base64) {
      if (closed) return;
      const samples = pcm16Base64ToFloat(base64); if (!samples.length) return;
      const buffer = ctx.createBuffer(1, samples.length, DESK_RATE); buffer.getChannelData(0).set(samples);
      const node = ctx.createBufferSource(); node.buffer = buffer; node.connect(gain);
      next = Math.max(next, ctx.currentTime + 0.03); node.start(next); next += buffer.duration;
      live.add(node);
      node.onended = () => { live.delete(node); if (!live.size && !closed) onIdle(); };
    },
    stop() { const had = live.size > 0; for (const n of live) { n.onended = null; try { n.stop(); } catch { /* not started */ } } live.clear(); next = 0; if (had && !closed) onIdle(); },
    isPlaying: () => live.size > 0,
    level() {
      if (!live.size) return 0;
      analyser.getByteTimeDomainData(wave);
      let sum = 0; for (const v of wave) { const x = (v - 128) / 128; sum += x * x; }
      return Math.min(1, Math.sqrt(sum / wave.length) * 3.2);
    },
    setMuted(muted) { gain.gain.value = muted ? 0 : 1; },
    close() { closed = true; for (const n of live) { n.onended = null; try { n.stop(); } catch { /* not started */ } } live.clear(); void ctx.close().catch(() => {}); },
  };
}
