/**
 * Áudio do navegador (webm/ogg/mp4 do MediaRecorder) → WAV 16 kHz mono,
 * que qualquer IA aceita e fica pequeno (≈ 32 KB por segundo).
 */

/** PCM float (-1..1) → arquivo WAV 16-bit. */
export function codificaWav(pcm: Float32Array, taxa: number): Blob {
  const buf = new ArrayBuffer(44 + pcm.length * 2)
  const v = new DataView(buf)
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE')
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, taxa, true); v.setUint32(28, taxa * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  str(36, 'data'); v.setUint32(40, pcm.length * 2, true)
  for (let i = 0; i < pcm.length; i++) {
    const x = Math.max(-1, Math.min(1, pcm[i]))
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true)
  }
  return new Blob([buf], { type: 'audio/wav' })
}

/** Decodifica o que o MediaRecorder gravou e reamostra para 16 kHz mono. */
export async function paraWav16k(gravado: Blob, taxa = 16000): Promise<Blob> {
  const ctx = new AudioContext()
  let dec: AudioBuffer
  try {
    dec = await ctx.decodeAudioData(await gravado.arrayBuffer())
  } finally {
    void ctx.close()
  }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(dec.duration * taxa)), taxa)
  const src = off.createBufferSource()
  src.buffer = dec
  src.connect(off.destination)
  src.start()
  const r = await off.startRendering()
  return codificaWav(r.getChannelData(0), taxa)
}
