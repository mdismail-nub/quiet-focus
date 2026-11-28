import {
  AMBIENT_OPTIONS,
  clampAmbientVolume,
  registerLiveAmbientVolumeUpdater,
} from "./ambient-controls";

export type Ambient = "off" | "rain" | "forest" | "ocean" | "fire" | "white";
export { AMBIENT_OPTIONS, clampAmbientVolume };

let activeAudioCtx: AudioContext | null = null;
let activeMasterGain: GainNode | null = null;

export function updateAmbientVolume(volume: number): void {
  if (!activeAudioCtx || !activeMasterGain || activeAudioCtx.state === "closed") return;
  const clamped = clampAmbientVolume(volume);
  try {
    activeMasterGain.gain.setTargetAtTime(clamped, activeAudioCtx.currentTime, 0.08);
  } catch {
    activeMasterGain.gain.value = clamped;
  }
}

// Ambient sounds are synthesized with Web Audio so nothing needs downloading and all soundscapes work offline.
export function startAmbient(kind: Exclude<Ambient, "off">, volume = 0.7): () => void {
  const AC = typeof window !== "undefined" ? window.AudioContext : undefined;
  if (!AC) return () => {};
  let ac: AudioContext;
  try {
    ac = new AC();
  } catch {
    return () => {};
  }
  if (ac.state === "suspended") {
    ac.resume().catch(() => {});
  }
  const targetVol = clampAmbientVolume(volume);
  const len = ac.sampleRate * 4;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === "fire" || kind === "ocean") {
      last = (last + 0.02 * w) / 1.02; // brown noise
      d[i] = last * 3.5;
    } else if (kind === "forest") {
      // Soft pink noise for rustling leaves and gentle wind
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.14;
    } else {
      d[i] = w;
    }
  }

  const src = ac.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  const master = ac.createGain();
  master.gain.value = 0;
  master.gain.linearRampToValueAtTime(targetVol, ac.currentTime + 1.2);

  activeAudioCtx = ac;
  activeMasterGain = master;
  registerLiveAmbientVolumeUpdater(updateAmbientVolume);

  if (kind === "rain") {
    filter.type = "bandpass";
    filter.frequency.value = 1400;
    filter.Q.value = 0.6;
    gain.gain.value = 0.25;
  } else if (kind === "white") {
    filter.type = "lowpass";
    filter.frequency.value = 9000;
    gain.gain.value = 0.08;
  } else if (kind === "fire") {
    filter.type = "lowpass";
    filter.frequency.value = 600;
    gain.gain.value = 0.5;
  } else if (kind === "ocean") {
    filter.type = "lowpass";
    filter.frequency.value = 500;
    gain.gain.value = 0.35;
    const lfo = ac.createOscillator();
    const lg = ac.createGain();
    lfo.frequency.value = 0.09;
    lg.gain.value = 0.3;
    lfo.connect(lg).connect(gain.gain);
    lfo.start();
  } else if (kind === "forest") {
    filter.type = "bandpass";
    filter.frequency.value = 900;
    filter.Q.value = 0.45;
    gain.gain.value = 0.26;
    // Gentle breeze swell modulation
    const breeze = ac.createOscillator();
    const breezeGain = ac.createGain();
    breeze.frequency.value = 0.12;
    breezeGain.gain.value = 0.1;
    breeze.connect(breezeGain).connect(gain.gain);
    breeze.start();
  }

  src.connect(filter).connect(gain).connect(master).connect(ac.destination);
  src.start();

  let detailTimer: ReturnType<typeof setInterval> | undefined;
  if (kind === "fire") {
    detailTimer = setInterval(() => {
      if (Math.random() > 0.45 || ac.state === "closed") return;
      const o = ac.createBufferSource();
      o.buffer = buf;
      const f = ac.createBiquadFilter();
      f.type = "highpass";
      f.frequency.value = 2500;
      const g = ac.createGain();
      const t = ac.currentTime;
      g.gain.setValueAtTime(0.4 * Math.random(), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      o.connect(f).connect(g).connect(master);
      o.start(t, Math.random() * 3, 0.06);
    }, 180);
  } else if (kind === "forest") {
    // Distant gentle bird-like soft whistle harmonics
    detailTimer = setInterval(() => {
      if (Math.random() > 0.32 || ac.state === "closed") return;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      const t = ac.currentTime;
      const baseFreq = 1850 + Math.random() * 750;
      osc.type = "sine";
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, t + 0.09);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.94, t + 0.19);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.028, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.24);
    }, 1900);
  }

  return () => {
    if (detailTimer) clearInterval(detailTimer);
    if (activeAudioCtx === ac) {
      activeAudioCtx = null;
      activeMasterGain = null;
      registerLiveAmbientVolumeUpdater(null);
    }
    if (ac.state === "closed") return;
    try {
      master.gain.linearRampToValueAtTime(0, ac.currentTime + 0.4);
    } catch {
      // ignore if audio context already closing
    }
    setTimeout(() => {
      if (ac.state !== "closed") ac.close().catch(() => {});
    }, 500);
  };
}
