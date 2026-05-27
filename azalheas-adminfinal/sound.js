/* ═══════════════════════════════════════════
   SOUND.JS — Order chime & sound toggle
═══════════════════════════════════════════ */

let soundEnabled = true;
let audioCtx     = null;

function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

function playOrderChime() {
  if (!soundEnabled) return;
  try {
    const ctx = getAudioCtx();
    if (ctx.state === 'suspended') ctx.resume();

    const notes = [
      { freq: 880, start: 0,    dur: 0.35, gain: 0.5  },  // A5 — ding
      { freq: 659, start: 0.28, dur: 0.50, gain: 0.45 },  // E5 — dong
      { freq: 523, start: 0.55, dur: 0.60, gain: 0.35 },  // C5 — resonance
    ];

    notes.forEach(({ freq, start, dur, gain }) => {
      const osc  = ctx.createOscillator();
      const envG = ctx.createGain();
      osc.connect(envG);
      envG.connect(ctx.destination);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + start);

      envG.gain.setValueAtTime(0, ctx.currentTime + start);
      envG.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.02);
      envG.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);

      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + dur + 0.05);
    });
  } catch (e) {
    console.warn('[Sound] Could not play chime:', e.message);
  }
}

/* ── Sound toggle button ── */
document.getElementById('soundToggleBtn').addEventListener('click', function () {
  soundEnabled = !soundEnabled;
  document.getElementById('soundLabel').textContent = soundEnabled ? 'Sound: ON' : 'Sound: OFF';
  this.style.background = soundEnabled ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.04)';
  this.style.opacity    = soundEnabled ? '1' : '0.55';
  if (soundEnabled) playOrderChime();
  try { getAudioCtx(); } catch (e) {}
});
