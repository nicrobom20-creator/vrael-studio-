// Звук: ветер (фильтрованный шум) и сердцебиение, синхронное с пульсом. Web Audio, без файлов.
import { S, seg } from "./store";

let ctx: AudioContext | null = null;
let master: GainNode, windGain: GainNode, windFilter: BiquadFilterNode, heartGain: GainNode;
let nextBeat = 0;
let raf = 0;

function noiseBuffer(c: AudioContext) {
  const len = c.sampleRate * 4; const b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } }
  return b;
}

function thump(at: number, f0: number, gain: number) {
  if (!ctx) return;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = "sine"; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, at + 0.16);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
  o.connect(g).connect(heartGain); o.start(at); o.stop(at + 0.25);
}

function tick() {
  if (!ctx) return;
  const now = ctx.currentTime;
  const p = S.p;
  const under = seg(p, 0.52, 0.6) * (1 - seg(p, 0.9, 0.96));
  const sky = 1 - seg(p, 0.1, 0.3);
  // ветер: в лесу громче и ярче, под снегом — глухо
  windGain.gain.setTargetAtTime(0.5 * (1 - under * 0.75) + sky * 0.15, now, 0.4);
  windFilter.frequency.setTargetAtTime(380 + 520 * (1 - under) * (0.6 + 0.4 * Math.sin(now * 0.23)), now, 0.5);
  // сердце: слышно у гнезда; интервал = 60 / пульс (≈190 → ≈14 уд./мин)
  const heartOn = seg(p, 0.55, 0.6) * (1 - seg(p, 0.9, 0.95));
  heartGain.gain.setTargetAtTime(0.9 * heartOn, now, 0.3);
  if (heartOn > 0.02) {
    if (nextBeat < now) nextBeat = now + 0.05;
    while (nextBeat < now + 0.15) {
      const interval = 60 / Math.max(10, S.vitals.pulse);
      thump(nextBeat, 62, 0.8); if (interval > 0.45) thump(nextBeat + 0.16, 50, 0.45);
      nextBeat += interval;
    }
  }
  raf = requestAnimationFrame(tick);
}

export function setAudio(on: boolean) {
  S.audioOn = on;
  if (on) {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain(); master.gain.value = 0.0001; master.connect(ctx.destination);
      const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx); src.loop = true;
      windFilter = ctx.createBiquadFilter(); windFilter.type = "bandpass"; windFilter.Q.value = 0.6; windFilter.frequency.value = 600;
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2200;
      windGain = ctx.createGain(); windGain.gain.value = 0.4;
      src.connect(windFilter).connect(lp).connect(windGain).connect(master); src.start();
      heartGain = ctx.createGain(); heartGain.gain.value = 0;
      const hl = ctx.createBiquadFilter(); hl.type = "lowpass"; hl.frequency.value = 180;
      heartGain.connect(hl).connect(master);
    }
    ctx.resume();
    master.gain.setTargetAtTime(0.7, ctx.currentTime, 0.6);
    cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  } else if (ctx) {
    master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.25);
    cancelAnimationFrame(raf);
  }
}
