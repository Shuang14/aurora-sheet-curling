// Procedural WebAudio rink sound engine: speed-reactive granite slide rumble, broom swishes, velocity-scaled stone clacks, board thuds, and scoring cheers.

export function createRinkAudio() {
  return {
    ctx: null,
    muted: false,
    ready: false,
    noiseBuffer: null,
    slideGain: null,
    slideFilter: null,
    slideHumGain: null,
    slideHumOsc: null,
    sweepGain: null,
    sweepFilter: null,
    sweepPhase: 0,
  };
}

function buildNoiseBuffer(audioCtx) {
  const sampleRate = audioCtx.sampleRate;
  const length = sampleRate * 2;
  const buffer = audioCtx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.08 * white) / 1.08;
    data[i] = Math.max(-1, Math.min(1, last * 2.8 + white * 0.35));
  }
  return buffer;
}

export function unlockRinkAudio(audio) {
  if (audio.ready) {
    if (audio.ctx && audio.ctx.state === 'suspended') {
      audio.ctx.resume().catch(() => {});
    }
    return;
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    audio.ctx = ctx;
    audio.noiseBuffer = buildNoiseBuffer(ctx);

    // Continuous granite-on-pebbled-ice slide bed.
    const slideSrc = ctx.createBufferSource();
    slideSrc.buffer = audio.noiseBuffer;
    slideSrc.loop = true;

    const slideFilter = ctx.createBiquadFilter();
    slideFilter.type = 'bandpass';
    slideFilter.frequency.value = 340;
    slideFilter.Q.value = 1.2;

    const slideGain = ctx.createGain();
    slideGain.gain.value = 0;

    slideSrc.connect(slideFilter);
    slideFilter.connect(slideGain);
    slideGain.connect(ctx.destination);
    slideSrc.start();

    // Low resonant granite pebble rumble oscillator.
    const humOsc = ctx.createOscillator();
    humOsc.type = 'triangle';
    humOsc.frequency.value = 62;
    const humGain = ctx.createGain();
    humGain.gain.value = 0;
    humOsc.connect(humGain);
    humGain.connect(ctx.destination);
    humOsc.start();

    // Continuous broom swish bed modulated rhythmically during sweeping.
    const sweepSrc = ctx.createBufferSource();
    sweepSrc.buffer = audio.noiseBuffer;
    sweepSrc.loop = true;

    const sweepFilter = ctx.createBiquadFilter();
    sweepFilter.type = 'highpass';
    sweepFilter.frequency.value = 1750;
    sweepFilter.Q.value = 0.9;

    const sweepGain = ctx.createGain();
    sweepGain.gain.value = 0;

    sweepSrc.connect(sweepFilter);
    sweepFilter.connect(sweepGain);
    sweepGain.connect(ctx.destination);
    sweepSrc.start();

    audio.slideFilter = slideFilter;
    audio.slideGain = slideGain;
    audio.slideHumOsc = humOsc;
    audio.slideHumGain = humGain;
    audio.sweepFilter = sweepFilter;
    audio.sweepGain = sweepGain;
    audio.ready = true;
  } catch {
    audio.ready = false;
  }
}

export function setAudioMuted(audio, muted) {
  audio.muted = Boolean(muted);
  if (audio.muted && audio.ready && audio.ctx) {
    const now = audio.ctx.currentTime;
    audio.slideGain.gain.setTargetAtTime(0, now, 0.03);
    audio.slideHumGain.gain.setTargetAtTime(0, now, 0.03);
    audio.sweepGain.gain.setTargetAtTime(0, now, 0.03);
  }
}

export function updateSlideAndSweepSound(audio, maxSpeed, isSweeping, dt) {
  if (!audio.ready || !audio.ctx) return;
  const now = audio.ctx.currentTime;

  if (audio.muted || maxSpeed < 5) {
    audio.slideGain.gain.setTargetAtTime(0, now, 0.05);
    audio.slideHumGain.gain.setTargetAtTime(0, now, 0.05);
    audio.sweepGain.gain.setTargetAtTime(0, now, 0.04);
    return;
  }

  const speedNorm = Math.min(1, maxSpeed / 560);
  const targetSlideGain = 0.035 + speedNorm * 0.14;
  const targetFreq = 220 + speedNorm * 780;

  audio.slideGain.gain.setTargetAtTime(targetSlideGain, now, 0.05);
  audio.slideFilter.frequency.setTargetAtTime(targetFreq, now, 0.05);
  audio.slideHumGain.gain.setTargetAtTime(0.014 + speedNorm * 0.032, now, 0.06);
  audio.slideHumOsc.frequency.setTargetAtTime(48 + speedNorm * 42, now, 0.06);

  if (isSweeping) {
    audio.sweepPhase += dt * 22;
    const pulse = 0.45 + 0.55 * Math.abs(Math.sin(audio.sweepPhase));
    audio.sweepGain.gain.setTargetAtTime(0.11 * pulse, now, 0.025);
    audio.sweepFilter.frequency.setTargetAtTime(1400 + pulse * 1300, now, 0.025);
  } else {
    audio.sweepGain.gain.setTargetAtTime(0, now, 0.04);
  }
}

export function playStoneClack(audio, impactSpeed) {
  if (!audio.ready || !audio.ctx || audio.muted) return;
  const ctx = audio.ctx;
  const now = ctx.currentTime;
  const strength = Math.min(1, Math.max(0.12, impactSpeed / 440));

  // Resonant Scottish granite clack harmonics.
  const partials = [
    { freq: 1480 + Math.random() * 140, dur: 0.075, amp: 0.24 },
    { freq: 2740 + Math.random() * 220, dur: 0.052, amp: 0.18 },
    { freq: 4320 + Math.random() * 300, dur: 0.032, amp: 0.11 },
  ];

  for (const p of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(p.freq, now);
    osc.frequency.exponentialRampToValueAtTime(p.freq * 0.86, now + p.dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(p.amp * strength, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + p.dur + 0.01);
  }

  // Sharp granite strike click burst.
  if (audio.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = audio.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2200;
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.055);
  }
}

export function playBoardThud(audio, speed = 180) {
  if (!audio.ready || !audio.ctx || audio.muted) return;
  const ctx = audio.ctx;
  const now = ctx.currentTime;
  const strength = Math.min(1, Math.max(0.2, speed / 340));

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(112, now);
  osc.frequency.exponentialRampToValueAtTime(44, now + 0.14);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.26 * strength, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.17);
}

export function playReleaseWhoosh(audio) {
  if (!audio.ready || !audio.ctx || audio.muted) return;
  const ctx = audio.ctx;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(210, now);
  osc.frequency.exponentialRampToValueAtTime(340, now + 0.11);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.08, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.14);
}

export function playCrowdCheer(audio, big = false) {
  if (!audio.ready || !audio.ctx || audio.muted) return;
  const ctx = audio.ctx;
  const now = ctx.currentTime;

  // Warm rink applause swell.
  if (audio.noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = audio.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, now);
    bp.frequency.linearRampToValueAtTime(1450, now + 0.55);
    bp.Q.value = 0.7;

    const g = ctx.createGain();
    const peak = big ? 0.16 : 0.1;
    const dur = big ? 1.55 : 0.95;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  // Championship bell / aurora chime chord.
  const notes = big ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + idx * 0.065);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now + idx * 0.065);
    g.gain.linearRampToValueAtTime(0.075, now + idx * 0.065 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.065 + 0.65);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now + idx * 0.065);
    osc.stop(now + idx * 0.065 + 0.68);
  });
}

export function playUiClick(audio, pitch = 640) {
  if (!audio.ready || !audio.ctx || audio.muted) return;
  const ctx = audio.ctx;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(pitch, now);
  osc.frequency.exponentialRampToValueAtTime(pitch * 0.72, now + 0.045);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.065, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.055);
}
