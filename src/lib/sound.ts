/** Synthesizes loud, crisp cafe alarms via Web Audio API with dynamics compression. */
let audioCtx: AudioContext | null = null;
let compressor: DynamicsCompressorNode | null = null;
let masterGain: GainNode | null = null;
let alarmLoopTimer: number | null = null;

function ensureAudioGraph(): { ctx: AudioContext; out: AudioNode } | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
    compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, audioCtx.currentTime);
    compressor.knee.setValueAtTime(12, audioCtx.currentTime);
    compressor.ratio.setValueAtTime(8, audioCtx.currentTime);
    compressor.attack.setValueAtTime(0.003, audioCtx.currentTime);
    compressor.release.setValueAtTime(0.15, audioCtx.currentTime);

    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(1.0, audioCtx.currentTime);

    compressor.connect(masterGain);
    masterGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return { ctx: audioCtx, out: compressor! };
}

/** Call on first user click/keydown so browsers unlock audio for future timer alarms. */
export function unlockAudio() {
  ensureAudioGraph();
}

function playTone(
  freq: number,
  startOffset: number,
  duration: number,
  volume = 0.45,
  type: OscillatorType = 'triangle',
) {
  const graph = ensureAudioGraph();
  if (!graph) return;
  const { ctx, out } = graph;
  const t0 = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
  gain.gain.setValueAtTime(volume * 0.85, t0 + Math.max(0.02, duration - 0.08));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain);
  gain.connect(out);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

/** Loud, unmistakable multi-burst buzzer/bell alarm for Player Time Up. */
export function playTimeUpChime() {
  // 3 rapid loud urgent alarm bursts layered with bell + sawtooth harmonics
  const bursts = [0, 0.72, 1.44];
  for (const b of bursts) {
    playTone(987.77, b, 0.19, 0.72, 'square'); // B5 crisp buzzer
    playTone(1975.53, b, 0.19, 0.35, 'triangle'); // B6 bell overtone
    playTone(1318.51, b + 0.18, 0.22, 0.75, 'square'); // E6 high alert
    playTone(2637.02, b + 0.18, 0.22, 0.38, 'triangle'); // E7 shimmer
    playTone(1567.98, b + 0.36, 0.28, 0.7, 'sawtooth'); // G6 punch
  }
}

/** Starts repeating the loud player time-up alarm every 3.2s until stopped. */
export function startTimeUpAlarmLoop() {
  stopTimeUpAlarmLoop();
  playTimeUpChime();
  alarmLoopTimer = window.setInterval(() => {
    playTimeUpChime();
  }, 3200);
}

/** Stops the repeating player time-up alarm immediately. */
export function stopTimeUpAlarmLoop() {
  if (alarmLoopTimer != null) {
    window.clearInterval(alarmLoopTimer);
    alarmLoopTimer = null;
  }
}

export function playWarningChime() {
  playTone(587.33, 0, 0.22, 0.42, 'triangle');
  playTone(880, 0.22, 0.32, 0.48, 'triangle');
  playTone(587.33, 0.62, 0.22, 0.42, 'triangle');
  playTone(880, 0.84, 0.38, 0.48, 'triangle');
}

export function playSuccessChime() {
  playTone(659.25, 0, 0.12, 0.18, 'sine');
  playTone(987.77, 0.1, 0.22, 0.18, 'sine');
}
