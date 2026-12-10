const SFX_STORAGE_KEY = 'footbras_sfx_prefs_v1';

export interface SfxPrefs {
  enabled: boolean;
  volume: number; // 0..100
}

let cachedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!cachedCtx) {
    cachedCtx = new AudioCtx();
  }
  if (cachedCtx.state === 'suspended') {
    void cachedCtx.resume().catch(() => {});
  }
  return cachedCtx;
}

export function loadSfxPrefs(): SfxPrefs {
  try {
    const raw = localStorage.getItem(SFX_STORAGE_KEY);
    if (!raw) return { enabled: true, volume: 60 };
    const parsed = JSON.parse(raw) as Partial<SfxPrefs>;
    return {
      enabled: parsed.enabled !== false,
      volume:
        typeof parsed.volume === 'number'
          ? Math.max(0, Math.min(100, Math.round(parsed.volume)))
          : 60,
    };
  } catch {
    return { enabled: true, volume: 60 };
  }
}

export function saveSfxPrefs(prefs: SfxPrefs): void {
  try {
    localStorage.setItem(SFX_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function playWhistleTone(
  ctx: AudioContext,
  startTime: number,
  duration: number,
  gainLevel: number,
): void {
  const osc = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const mainGain = ctx.createGain();

  // Pea-whistle trill around 2780 Hz
  osc.type = 'sine';
  osc.frequency.setValueAtTime(2780, startTime);
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(34, startTime);
  lfoGain.gain.setValueAtTime(110, startTime);

  lfo.connect(lfoGain);
  lfoGain.connect(osc.frequency);

  mainGain.gain.setValueAtTime(0.0001, startTime);
  mainGain.gain.linearRampToValueAtTime(gainLevel * 0.22, startTime + 0.025);
  mainGain.gain.setValueAtTime(gainLevel * 0.2, startTime + Math.max(0.03, duration - 0.04));
  mainGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(mainGain);
  mainGain.connect(ctx.destination);

  osc.start(startTime);
  lfo.start(startTime);
  osc.stop(startTime + duration + 0.02);
  lfo.stop(startTime + duration + 0.02);
}

export function playWhistle(kind: 'START' | 'HALFTIME' | 'FULLTIME'): void {
  const prefs = loadSfxPrefs();
  if (!prefs.enabled || prefs.volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const g = prefs.volume / 100;
  const now = ctx.currentTime + 0.01;
  if (kind === 'START') {
    playWhistleTone(ctx, now, 0.32, g);
  } else if (kind === 'HALFTIME') {
    playWhistleTone(ctx, now, 0.22, g);
    playWhistleTone(ctx, now + 0.3, 0.38, g);
  } else {
    playWhistleTone(ctx, now, 0.18, g);
    playWhistleTone(ctx, now + 0.24, 0.18, g);
    playWhistleTone(ctx, now + 0.48, 0.52, g);
  }
}

export function playGoalSound(): void {
  const prefs = loadSfxPrefs();
  if (!prefs.enabled || prefs.volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const g = prefs.volume / 100;
  const now = ctx.currentTime + 0.01;

  // Bright stadium goal chime (C5 -> E5 -> G5 -> C6)
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = now + idx * 0.085;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(g * 0.25, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.45);
  });

  // Short filtered crowd roar burst
  const bufferSize = Math.floor(ctx.sampleRate * 0.9);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * 0.5;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(950, now);
  filter.Q.setValueAtTime(0.7, now);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, now);
  noiseGain.gain.linearRampToValueAtTime(g * 0.22, now + 0.14);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.88);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(now);
  noise.stop(now + 0.9);
}

export function playConcededGoalSound(): void {
  const prefs = loadSfxPrefs();
  if (!prefs.enabled || prefs.volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const g = prefs.volume / 100;
  const now = ctx.currentTime + 0.01;

  // Classic sad descending trombone ("wah-wah-wah-waaaah": D4 -> C#4 -> C4 -> B3)
  const steps = [
    { freq: 293.66, start: 0, dur: 0.24 },
    { freq: 277.18, start: 0.26, dur: 0.24 },
    { freq: 261.63, start: 0.52, dur: 0.24 },
    { freq: 246.94, start: 0.78, dur: 0.62, slideTo: 226.0 },
  ];

  for (const s of steps) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const t = now + s.start;

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(s.freq, t);
    if (s.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(s.slideTo, t + s.dur);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(720, t);
    filter.frequency.exponentialRampToValueAtTime(340, t + s.dur);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(g * 0.22, t + 0.03);
    gain.gain.setValueAtTime(g * 0.19, t + Math.max(0.04, s.dur - 0.08));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + s.dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + s.dur + 0.03);
  }
}

export function playCardSound(): void {
  const prefs = loadSfxPrefs();
  if (!prefs.enabled || prefs.volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const g = prefs.volume / 100;
  const now = ctx.currentTime + 0.01;
  playWhistleTone(ctx, now, 0.14, g * 0.75);
}
