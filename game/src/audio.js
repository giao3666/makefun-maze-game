(function (global) {
  "use strict";

  var Lanterndeep = (global.Lanterndeep = global.Lanterndeep || {});

  var ctx = null;
  var muted = false;
  var noiseBuffer = null;
  var lastBlockedAt = 0;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume();
    }
    return ctx;
  }

  function getNoiseBuffer(audioCtx) {
    if (noiseBuffer) return noiseBuffer;
    var length = audioCtx.sampleRate * 0.6;
    var buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buffer;
    return buffer;
  }

  function playTone(audioCtx, freq, startTime, duration, type, peakGain, endFreq) {
    var osc = audioCtx.createOscillator();
    var gain = audioCtx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.025, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  function playStep() {
    var audioCtx = ensureContext();
    if (!audioCtx) return;
    var now = audioCtx.currentTime;

    // Damp stone tap (filtered noise burst)
    var src = audioCtx.createBufferSource();
    src.buffer = getNoiseBuffer(audioCtx);

    var filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(420 + Math.random() * 190, now);
    filter.Q.setValueAtTime(2.6, now);

    var gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    src.start(now);
    src.stop(now + 0.09);

    // Subtle hollow stone resonance
    playTone(audioCtx, 115 + Math.random() * 22, now, 0.065, "triangle", 0.038, 72);
  }

  function playBlocked() {
    var audioCtx = ensureContext();
    if (!audioCtx) return;
    var now = audioCtx.currentTime;
    if (now - lastBlockedAt < 0.22) return;
    lastBlockedAt = now;
    playTone(audioCtx, 96, now, 0.09, "sine", 0.05, 58);
  }

  function playShard(collectedCount, totalCount) {
    var audioCtx = ensureContext();
    if (!audioCtx) return;
    var now = audioCtx.currentTime;
    var ratio = totalCount > 1 ? (collectedCount - 1) / (totalCount - 1) : 1;
    var base = 440 * Math.pow(1.06, Math.round(ratio * 7));

    playTone(audioCtx, base, now, 0.34, "triangle", 0.11, base * 1.005);
    playTone(audioCtx, base * 1.5, now + 0.055, 0.42, "sine", 0.09, base * 1.505);
    playTone(audioCtx, base * 2.0, now + 0.11, 0.48, "sine", 0.065, base * 2.01);
  }

  function playPulse() {
    var audioCtx = ensureContext();
    if (!audioCtx) return;
    var now = audioCtx.currentTime;

    // Submarine lantern sonar bloom
    playTone(audioCtx, 310, now, 0.85, "sine", 0.11, 130);
    playTone(audioCtx, 620, now + 0.02, 0.65, "triangle", 0.055, 465);
    playTone(audioCtx, 930, now + 0.06, 0.52, "sine", 0.032, 740);

    // Shimmering water wash
    var src = audioCtx.createBufferSource();
    src.buffer = getNoiseBuffer(audioCtx);
    var filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.55);
    filter.Q.setValueAtTime(3.2, now);

    var gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    src.start(now);
    src.stop(now + 0.58);
  }

  function playDoorOpen() {
    var audioCtx = ensureContext();
    if (!audioCtx) return;
    var now = audioCtx.currentTime;

    // Deep resonant gate unseal rumble
    playTone(audioCtx, 110, now, 0.95, "triangle", 0.11, 82.4);
    playTone(audioCtx, 164.8, now + 0.04, 0.9, "sine", 0.07, 164.8);

    // Luminous cyan harmonic arpeggio (D minor 9 -> luminous Dorian lift)
    var notes = [293.66, 369.99, 440.0, 554.37, 659.25, 880.0];
    for (var i = 0; i < notes.length; i++) {
      playTone(audioCtx, notes[i], now + 0.07 + i * 0.085, 0.72, "sine", 0.075);
      playTone(audioCtx, notes[i] * 2, now + 0.07 + i * 0.085, 0.36, "triangle", 0.022);
    }
  }

  function playLevelClear() {
    var audioCtx = ensureContext();
    if (!audioCtx) return;
    var now = audioCtx.currentTime;

    var notes = [329.63, 440.0, 523.25, 659.25, 783.99];
    for (var i = 0; i < notes.length; i++) {
      var t = now + i * 0.095;
      playTone(audioCtx, notes[i], t, 0.62, "triangle", 0.085);
      playTone(audioCtx, notes[i] * 0.5, t, 0.75, "sine", 0.045);
    }
  }

  function playVictory() {
    var audioCtx = ensureContext();
    if (!audioCtx) return;
    var now = audioCtx.currentTime;

    var seq = [293.66, 369.99, 440.0, 587.33, 659.25, 739.99, 880.0];
    for (var i = 0; i < seq.length; i++) {
      var t = now + i * 0.11;
      playTone(audioCtx, seq[i], t, 0.95, "triangle", 0.085);
      playTone(audioCtx, seq[i] * 0.5, t, 1.05, "sine", 0.05);
    }
  }

  function playClick() {
    var audioCtx = ensureContext();
    if (!audioCtx) return;
    var now = audioCtx.currentTime;
    playTone(audioCtx, 660, now, 0.055, "triangle", 0.045, 520);
  }

  function toggleMute() {
    muted = !muted;
    if (!muted) {
      playClick();
    }
    return muted;
  }

  function isMuted() {
    return muted;
  }

  Lanterndeep.Audio = {
    playStep: playStep,
    playBlocked: playBlocked,
    playShard: playShard,
    playPulse: playPulse,
    playDoorOpen: playDoorOpen,
    playLevelClear: playLevelClear,
    playVictory: playVictory,
    playClick: playClick,
    toggleMute: toggleMute,
    isMuted: isMuted
  };
})(window);
