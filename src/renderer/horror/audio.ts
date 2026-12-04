// Synthesised horror audio (Web Audio). No sound files ship; everything is generated, so it works offline.
// Nothing plays unless the user enabled audio in the Haunted Experience settings.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let spatial = false;
let loops: Array<{ stop: () => void }> = [];

export function configureAudio(enabled: boolean, volume: number, spatialOn: boolean): void {
  spatial = spatialOn;
  if (!enabled) { stopAll(); return; }
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  master!.gain.value = 0.55 * volume;
  if (ctx.state === 'suspended') void ctx.resume();
}

export const audioReady = () => !!ctx && !!master;

export function stopAll(): void {
  for (const l of loops) l.stop();
  loops = [];
}

function noiseBuffer(seconds: number, kind: 'white' | 'brown' = 'white'): AudioBuffer {
  const b = ctx!.createBuffer(1, Math.floor(ctx!.sampleRate * seconds), ctx!.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
  }
  return b;
}

/** Output path with optional spatial position (x: -1 left … 1 right, z: depth). */
function out(x = 0, z = -1): AudioNode {
  if (spatial && 'createPanner' in ctx!) {
    const p = ctx!.createPanner();
    p.panningModel = 'HRTF';
    p.positionX.value = x * 3; p.positionY.value = 0; p.positionZ.value = z;
    p.connect(master!);
    return p;
  }
  const s = ctx!.createStereoPanner();
  s.pan.value = Math.max(-1, Math.min(1, x));
  s.connect(master!);
  return s;
}

export function rainLoop(): void {
  if (!audioReady()) return;
  const src = ctx!.createBufferSource();
  src.buffer = noiseBuffer(4);
  src.loop = true;
  const hp = ctx!.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
  const lp = ctx!.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
  const g = ctx!.createGain(); g.gain.value = 0.05;
  src.connect(hp).connect(lp).connect(g).connect(out(0));
  src.start();
  loops.push({ stop: () => { try { src.stop(); } catch { /* already stopped */ } } });
}

export function droneLoop(depth = 0.5): void {
  if (!audioReady()) return;
  const g = ctx!.createGain(); g.gain.value = 0;
  g.gain.linearRampToValueAtTime(0.06 * depth, ctx!.currentTime + 4);
  const o1 = ctx!.createOscillator(); o1.type = 'sine'; o1.frequency.value = 43.6;
  const o2 = ctx!.createOscillator(); o2.type = 'sine'; o2.frequency.value = 44.3; // slow beating
  const lfo = ctx!.createOscillator(); lfo.frequency.value = 0.07;
  const lfoG = ctx!.createGain(); lfoG.gain.value = 0.03 * depth;
  lfo.connect(lfoG).connect(g.gain);
  o1.connect(g); o2.connect(g); g.connect(out(0));
  o1.start(); o2.start(); lfo.start();
  loops.push({ stop: () => { const t = ctx!.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.3); setTimeout(() => { o1.stop(); o2.stop(); lfo.stop(); }, 1500); } });
}

/** A knock on wood: short filtered noise thump plus a resonant body. */
export function knock(x = 0, when = 0): void {
  if (!audioReady()) return;
  const t = ctx!.currentTime + when;
  const src = ctx!.createBufferSource(); src.buffer = noiseBuffer(0.25, 'brown');
  const bp = ctx!.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 180; bp.Q.value = 3;
  const g = ctx!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.4, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  src.connect(bp).connect(g).connect(out(x, -2));
  src.start(t);
}

/** Close breathing, as if just behind the listener. */
export function breath(seconds = 3, x = 0.3): void {
  if (!audioReady()) return;
  const t = ctx!.currentTime;
  const src = ctx!.createBufferSource(); src.buffer = noiseBuffer(seconds);
  const bp = ctx!.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 0.8;
  const g = ctx!.createGain(); g.gain.value = 0;
  for (let i = 0; i < seconds / 1.6; i++) {
    const s = t + i * 1.6;
    g.gain.linearRampToValueAtTime(0.16, s + 0.6); g.gain.linearRampToValueAtTime(0.01, s + 1.5);
  }
  src.connect(bp).connect(g).connect(out(x, 0.3));
  src.start(t);
}

/** The stinger: a clipped screech of detuned saws and noise, with a sub hit. */
export function stinger(): void {
  if (!audioReady()) return;
  const t = ctx!.currentTime;
  const g = ctx!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
  const shaper = ctx!.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = (i / 512) - 1; curve[i] = Math.tanh(4 * x); }
  shaper.curve = curve;
  for (const f of [523, 554, 740, 1108]) {
    const o = ctx!.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.42, t + 1.3);
    o.connect(shaper); o.start(t); o.stop(t + 1.5);
  }
  const n = ctx!.createBufferSource(); n.buffer = noiseBuffer(1.4); n.connect(shaper); n.start(t);
  const sub = ctx!.createOscillator(); sub.frequency.setValueAtTime(70, t); sub.frequency.exponentialRampToValueAtTime(30, t + 0.6);
  const sg = ctx!.createGain(); sg.gain.setValueAtTime(1, t); sg.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
  sub.connect(sg).connect(master!); sub.start(t); sub.stop(t + 0.8);
  shaper.connect(g).connect(out(0, -0.2));
}

/** Low, unintelligible whispering that drifts across the stereo field. */
export function whisper(seconds = 2.5): void {
  if (!audioReady()) return;
  const t = ctx!.currentTime;
  const src = ctx!.createBufferSource(); src.buffer = noiseBuffer(seconds);
  const bp = ctx!.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6;
  for (let i = 0; i < seconds * 8; i++) bp.frequency.setValueAtTime(1200 + Math.random() * 2400, t + i / 8);
  const g = ctx!.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.5); g.gain.linearRampToValueAtTime(0, t + seconds);
  const pan = ctx!.createStereoPanner(); pan.pan.setValueAtTime(-0.8, t); pan.pan.linearRampToValueAtTime(0.8, t + seconds);
  src.connect(bp).connect(g).connect(pan).connect(master!);
  src.start(t);
}

/** Radio static, used by the wireless and the Static scare. */
export function staticBurst(seconds = 1, level = 0.15): () => void {
  if (!audioReady()) return () => undefined;
  const src = ctx!.createBufferSource(); src.buffer = noiseBuffer(seconds + 0.1); src.loop = seconds > 3;
  const g = ctx!.createGain(); g.gain.value = level;
  const hp = ctx!.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 400;
  src.connect(hp).connect(g).connect(out(0));
  src.start();
  return () => { try { src.stop(); } catch { /* done */ } };
}

export function heartbeat(beats = 6, bpm = 70): void {
  if (!audioReady()) return;
  for (let i = 0; i < beats; i++) {
    const t = ctx!.currentTime + (i * 60) / bpm;
    for (const [dt, v] of [[0, 1], [0.18, 0.6]] as const) {
      const o = ctx!.createOscillator(); o.frequency.value = 52;
      const g = ctx!.createGain(); g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(0.6 * v, t + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.18);
      o.connect(g).connect(master!); o.start(t + dt); o.stop(t + dt + 0.2);
    }
  }
}
