/** Mono and narrow, like the pinhole mic on an old digicam. */
export async function digicamMic() {
  const asking = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false } })
  // Long enough to answer the permission question. After that, record without sound instead of locking up.
  let late = false
  asking.then(s => { if (late) s.getTracks().forEach(t => t.stop()) }, () => {})
  const mic = await Promise.race([asking, new Promise<never>((_, no) => setTimeout(() => { late = true; no(new Error('The microphone did not answer')) }, 15000))])
  const ctx = new AudioContext(), out = new MediaStreamAudioDestinationNode(ctx, { channelCount: 1 })
  const cut = (type: BiquadFilterType, frequency: number) => new BiquadFilterNode(ctx, { type, frequency })
  ctx.createMediaStreamSource(mic).connect(cut('highpass', 250)).connect(cut('lowpass', 3800)).connect(new DynamicsCompressorNode(ctx, { threshold: -30, ratio: 6 })).connect(out)
  void ctx.resume() // never wait for this: without a recent tap it can stay paused
  return { ctx, mic, out: out.stream, close: () => { mic.getTracks().forEach(t => t.stop()); void ctx.close() } }
}
