(() => {
  "use strict";

  const MAX_RECORD_SECONDS = 8;
  const MIN_RECORD_MS = 600;

  const STYLES = {
    pop: {
      name: "POP",
      bpm: 112,
      duration: 25,
      scale: [0, 2, 4, 7, 9, 12],
      melody: [0, 4, 7, 9, 7, 4, 2, 0, 7, 12, 9, 7, 4, 2, 0, -3],
      chords: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]],
      roots: [0, 9, 5, 7],
      swing: 0.018,
      vocalMix: 0.8
    },
    rock: {
      name: "ROCK",
      bpm: 136,
      duration: 26,
      scale: [0, 3, 5, 7, 10, 12],
      melody: [0, 3, 7, 10, 7, 5, 3, 0, 12, 10, 7, 5, 3, 0, -5, 0],
      chords: [[0, 7, 12], [10, 17, 22], [5, 12, 17], [7, 14, 19]],
      roots: [0, 10, 5, 7],
      swing: 0,
      vocalMix: 0.86
    },
    lofi: {
      name: "LOFI",
      bpm: 86,
      duration: 28,
      scale: [0, 2, 3, 7, 10, 12],
      melody: [0, 3, 7, 10, 7, 3, 2, 0, 5, 7, 10, 7, 3, 2, 0, -2],
      chords: [[0, 3, 7, 10], [10, 14, 17, 21], [5, 8, 12, 15], [7, 10, 14, 17]],
      roots: [0, 10, 5, 7],
      swing: 0.055,
      vocalMix: 0.72
    },
    bit: {
      name: "8-BIT",
      bpm: 124,
      duration: 24,
      scale: [0, 2, 4, 7, 9, 12],
      melody: [12, 7, 4, 7, 12, 9, 7, 4, 0, 4, 7, 9, 12, 16, 14, 12],
      chords: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]],
      roots: [0, 7, 9, 5],
      swing: 0,
      vocalMix: 0.78
    }
  };

  const els = {
    takeCounter: document.querySelector("#takeCounter"),
    mainStatus: document.querySelector("#mainStatus"),
    recordButton: document.querySelector("#recordButton"),
    recordLabel: document.querySelector("#recordLabel"),
    inputLevel: document.querySelector("#inputLevel"),
    levelHint: document.querySelector("#levelHint"),
    demoButton: document.querySelector("#demoButton"),
    resetButtonTop: document.querySelector("#resetButtonTop"),
    progressPips: document.querySelector("#progressPips"),
    takesList: document.querySelector("#takesList"),
    vibeButtons: [...document.querySelectorAll(".vibe-button")],
    makeButton: document.querySelector("#makeButton"),
    playButton: document.querySelector("#playButton"),
    stopButton: document.querySelector("#stopButton"),
    remixButton: document.querySelector("#remixButton"),
    resetButton: document.querySelector("#resetButton"),
    songTitle: document.querySelector("#songTitle"),
    songLength: document.querySelector("#songLength"),
    timelineFill: document.querySelector("#timelineFill"),
    trackList: document.querySelector("#trackList")
  };

  const state = {
    audioContext: null,
    stream: null,
    mediaRecorder: null,
    chunks: [],
    recordStartedAt: 0,
    recordTimer: 0,
    levelRaf: 0,
    analyser: null,
    micSource: null,
    meterData: null,
    isRecording: false,
    take: null,
    style: "pop",
    arrangement: null,
    remixNumber: 0,
    sources: [],
    endTimer: 0,
    raf: 0,
    isPlaying: false,
    startedAt: 0,
    master: null
  };

  function init() {
    renderPips();
    renderTake();
    renderState();
    bindEvents();
  }

  function bindEvents() {
    els.recordButton.addEventListener("click", () => state.isRecording ? stopRecording() : startRecording());
    els.demoButton.addEventListener("click", loadDemoTake);
    els.resetButton.addEventListener("click", resetAll);
    els.resetButtonTop.addEventListener("click", resetAll);
    els.makeButton.addEventListener("click", makeSong);
    els.playButton.addEventListener("click", playSong);
    els.stopButton.addEventListener("click", stopSong);
    els.remixButton.addEventListener("click", remixSong);

    els.vibeButtons.forEach((button) => {
      button.addEventListener("click", () => {
        state.style = button.dataset.vibe;
        state.arrangement = null;
        els.vibeButtons.forEach((item) => {
          const active = item === button;
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-checked", String(active));
        });
        renderState();
      });
    });
  }

  async function ensureAudio() {
    if (!state.audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      state.audioContext = new AudioContextClass();
    }
    if (state.audioContext.state === "suspended") await state.audioContext.resume();
    return state.audioContext;
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("This browser cannot access the microphone. Use Chrome on localhost, or press Demo voice.");
      return;
    }

    stopSong();
    await ensureAudio();

    try {
      if (!state.stream) {
        state.stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true }
        });
      }

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "";

      state.chunks = [];
      state.mediaRecorder = new MediaRecorder(state.stream, mimeType ? { mimeType } : undefined);
      state.mediaRecorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) state.chunks.push(event.data);
      });
      state.mediaRecorder.addEventListener("stop", finishRecording, { once: true });
      state.recordStartedAt = performance.now();
      state.isRecording = true;
      state.mediaRecorder.start();
      startLevelMeter();
      state.recordTimer = window.setTimeout(stopRecording, MAX_RECORD_SECONDS * 1000);
      renderState();
    } catch (error) {
      console.error(error);
      state.isRecording = false;
      stopLevelMeter();
      toast("Microphone permission failed. Press Demo voice to test it.");
      renderState();
    }
  }

  function stopRecording() {
    if (!state.isRecording || !state.mediaRecorder) return;
    window.clearTimeout(state.recordTimer);
    if (performance.now() - state.recordStartedAt < MIN_RECORD_MS) {
      toast("Record at least half a second.");
    }
    state.mediaRecorder.stop();
  }

  async function finishRecording() {
    state.isRecording = false;
    stopLevelMeter();
    window.clearTimeout(state.recordTimer);

    try {
      const blob = new Blob(state.chunks, { type: state.chunks[0]?.type || "audio/webm" });
      const arrayBuffer = await blob.arrayBuffer();
      const decoded = await state.audioContext.decodeAudioData(arrayBuffer);
      state.take = makeTake(normalizeTakeBuffer(trimBuffer(normalizeTakeBuffer(decoded))), false);
      state.arrangement = null;
      renderTake();
      renderState();
    } catch (error) {
      console.error(error);
      toast("Recording decoded badly. Try again, or press Demo voice.");
      renderState();
    }
  }

  function makeTake(buffer, demo) {
    return {
      buffer,
      demo,
      duration: buffer.duration,
      rms: bufferRms(buffer),
      peak: bufferPeak(buffer),
      regions: analyzeVoiceRegions(buffer)
    };
  }

  function renderPips() {
    els.progressPips.innerHTML = '<span class="pip is-current"></span>';
  }

  function renderTake() {
    const label = state.take
      ? `${state.take.demo ? "Demo voice" : "Recorded"} - ${state.take.duration.toFixed(1)}s - ${loudnessLabel(state.take.rms, state.take.peak)}`
      : "Empty";
    els.takesList.innerHTML = `
      <article class="take-card${state.take ? " is-ready" : ""}">
        <strong>Voice take</strong>
        <p>${label}</p>
        <button type="button">${state.take ? "Re-record" : "Record voice"}</button>
      </article>
    `;
    els.takesList.querySelector("button").addEventListener("click", () => {
      state.arrangement = null;
      startRecording();
    });
  }

  function renderState() {
    const ready = Boolean(state.take);
    const style = STYLES[state.style];
    const hasSong = Boolean(state.arrangement);

    els.takeCounter.textContent = ready ? "Voice ready" : "Record 1 voice";
    els.mainStatus.textContent = state.isRecording
      ? "Listening. Click again to save."
      : ready
        ? hasSong ? "AutoTune melody ready. Press Play." : "Pick a backing track, then make the song."
        : "Say one phrase, hum, or shout. One take is enough.";

    els.recordButton.classList.toggle("is-recording", state.isRecording);
    els.recordLabel.textContent = state.isRecording ? "Stop & save" : state.take ? "Re-record voice" : "Record one voice";

    [...els.progressPips.children].forEach((pip) => {
      pip.classList.toggle("is-done", ready);
      pip.classList.toggle("is-current", !ready);
    });

    els.makeButton.disabled = !ready;
    els.makeButton.textContent = hasSong ? `Remake ${style.name}` : "Make autotune song";
    els.playButton.disabled = !hasSong;
    els.stopButton.disabled = !state.isPlaying;
    els.remixButton.disabled = !ready;

    els.songTitle.textContent = hasSong
      ? `${style.name} AutoTune ${state.remixNumber}`
      : ready
        ? `${style.name} backing is ready`
        : "Waiting for one voice";
    els.songLength.textContent = ready ? `${style.duration}s` : "--s";
  }

  async function makeSong() {
    if (!state.take) return;
    await ensureAudio();
    stopSong();
    const style = STYLES[state.style];
    state.arrangement = {
      style: state.style,
      duration: style.duration,
      seed: `${state.style}-${Date.now()}-${Math.random().toString(16).slice(2)}`
    };
    state.remixNumber += 1;
    els.timelineFill.style.width = "0%";
    renderState();
    toast("Background made. Your voice is mapped into an AutoTune melody.");
  }

  async function remixSong() {
    await makeSong();
  }

  async function playSong() {
    if (!state.arrangement) await makeSong();
    if (!state.arrangement || !state.take) return;

    const context = await ensureAudio();
    stopSong();
    const style = STYLES[state.arrangement.style];
    const rng = mulberry32(hashString(state.arrangement.seed));

    state.isPlaying = true;
    state.startedAt = context.currentTime + 0.08;
    state.master = createMaster(context);

    scheduleBacking(context, state.startedAt, style, rng);
    scheduleAutotuneVocal(context, state.startedAt, style, rng);

    state.endTimer = window.setTimeout(stopSong, (style.duration + 0.4) * 1000);
    setTracksLive(true);
    tickProgress();
    renderState();
  }

  function stopSong() {
    state.sources.forEach((source) => {
      try {
        source.onended = null;
        source.stop();
      } catch {
        // Already stopped.
      }
    });
    state.sources = [];
    window.clearTimeout(state.endTimer);
    window.cancelAnimationFrame(state.raf);
    state.endTimer = 0;
    state.raf = 0;
    state.isPlaying = false;
    state.master = null;
    els.timelineFill.style.width = "0%";
    setTracksLive(false);
    renderState();
  }

  function resetAll() {
    stopSong();
    if (state.stream) state.stream.getTracks().forEach((track) => track.stop());
    state.stream = null;
    state.mediaRecorder = null;
    state.take = null;
    state.chunks = [];
    state.arrangement = null;
    state.remixNumber = 0;
    renderTake();
    renderState();
  }

  function createMaster(context) {
    const master = context.createGain();
    master.gain.value = 0.86;

    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -2.5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.05;

    const reverb = context.createConvolver();
    reverb.buffer = createImpulse(context, 1.15, 2.8);
    const reverbGain = context.createGain();
    reverbGain.gain.value = 0.12;

    master.connect(limiter);
    limiter.connect(context.destination);
    reverb.connect(reverbGain);
    reverbGain.connect(limiter);
    return { master, reverb };
  }

  function scheduleBacking(context, startAt, style, rng) {
    const beat = 60 / style.bpm;
    const bars = Math.ceil(style.duration / (beat * 4));

    for (let bar = 0; bar < bars; bar += 1) {
      const barStart = startAt + bar * beat * 4;
      const chord = style.chords[bar % style.chords.length];
      const root = style.roots[bar % style.roots.length];
      scheduleChord(context, barStart, beat * 4, chord, style);
      scheduleBass(context, barStart, beat, root, style);
    }

    for (let t = 0; t < style.duration; t += beat / 2) {
      const step = Math.round(t / (beat / 2));
      const at = startAt + t + (step % 2 ? style.swing : 0);
      const chorus = t >= 16;
      if (step % 4 === 0 || (style.name === "ROCK" && step % 8 === 6)) scheduleKick(context, at, chorus ? 0.95 : 0.78);
      if (step % 8 === 4 || (style.name === "ROCK" && step % 8 === 0 && t > 8)) scheduleSnare(context, at, chorus ? 0.72 : 0.56);
      if (t > 3.8) scheduleHat(context, at, style.name === "LOFI" ? 0.18 : 0.25);
    }

    if (style.name === "8-BIT") {
      for (let t = 4; t < style.duration; t += beat / 2) {
        const note = style.melody[Math.floor(t / (beat / 2)) % style.melody.length] + 12;
        scheduleTone(context, startAt + t, beat * 0.35, note, "square", 0.08, bitLeadChain);
      }
    }
  }

  function scheduleAutotuneVocal(context, startAt, style, rng) {
    const beat = 60 / style.bpm;
    const phrases = [
      { start: 4, end: 12, gain: style.vocalMix * 0.76, step: beat },
      { start: 16, end: style.duration - 0.4, gain: style.vocalMix * 0.92, step: beat * 0.75 }
    ];

    phrases.forEach((phrase) => {
      let index = 0;
      for (let t = phrase.start; t < phrase.end; t += phrase.step) {
        const semitone = style.melody[index % style.melody.length];
        const duration = clamp(phrase.step * randomRange(0.72, 1.08, rng), 0.22, 0.7);
        scheduleVocalSlice(context, {
          at: startAt + t + (index % 2 ? style.swing : 0),
          semitone,
          duration,
          gain: phrase.gain,
          rng
        });

        if (t >= 16 && index % 4 === 0) {
          scheduleVocalSlice(context, {
            at: startAt + t + 0.018,
            semitone: semitone + 12,
            duration: duration * 0.92,
            gain: phrase.gain * 0.22,
            rng
          });
        }
        index += 1;
      }
    });
  }

  function scheduleVocalSlice(context, options) {
    const source = context.createBufferSource();
    source.buffer = state.take.buffer;
    source.playbackRate.value = semitoneRate(options.semitone);

    const highpass = context.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 120;
    const presence = context.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.value = 2600;
    presence.Q.value = 0.8;
    presence.gain.value = 3.5;
    const envelope = context.createGain();
    const send = context.createGain();
    send.gain.value = 0.18;

    const at = options.at;
    const release = 0.08;
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.linearRampToValueAtTime(options.gain, at + 0.018);
    envelope.gain.setValueAtTime(options.gain, at + Math.max(0.03, options.duration - release));
    envelope.gain.linearRampToValueAtTime(0.0001, at + options.duration + release);

    source.connect(highpass);
    highpass.connect(presence);
    presence.connect(envelope);
    envelope.connect(state.master.master);
    envelope.connect(send);
    send.connect(state.master.reverb);

    const offset = pickVoiceOffset(state.take, 0.14, options.rng);
    const sourceDur = Math.min(state.take.buffer.duration - offset, (options.duration + release) * source.playbackRate.value);
    source.start(at, offset, Math.max(0.04, sourceDur));
    source.stop(at + options.duration + release + 0.03);
    state.sources.push(source);
  }

  function scheduleChord(context, at, duration, chord, style) {
    chord.forEach((semitone, index) => {
      scheduleTone(context, at, duration * 0.96, semitone, style.name === "8-BIT" ? "square" : "triangle", 0.08 / chord.length, padChain);
      if (style.name !== "LOFI") {
        scheduleTone(context, at + 0.01 * index, duration * 0.9, semitone + 12, "sine", 0.035 / chord.length, padChain);
      }
    });
  }

  function scheduleBass(context, at, beat, root, style) {
    const pattern = style.name === "LOFI" ? [0, 0, 7, 0] : [0, 0, 5, 7];
    pattern.forEach((offset, index) => {
      scheduleTone(context, at + index * beat, beat * 0.78, root + offset - 24, style.name === "8-BIT" ? "square" : "sawtooth", 0.18, bassChain);
    });
  }

  function scheduleTone(context, at, duration, semitone, type, gainValue, chainFactory) {
    const osc = context.createOscillator();
    const env = context.createGain();
    const chain = chainFactory(context);
    osc.type = type;
    osc.frequency.value = 220 * semitoneRate(semitone);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(gainValue, at + 0.015);
    env.gain.setValueAtTime(gainValue, at + Math.max(0.02, duration - 0.05));
    env.gain.linearRampToValueAtTime(0.0001, at + duration);
    osc.connect(chain.input);
    chain.output.connect(env);
    env.connect(state.master.master);
    osc.start(at);
    osc.stop(at + duration + 0.03);
    state.sources.push(osc);
  }

  function scheduleKick(context, at, gainValue) {
    const osc = context.createOscillator();
    const env = context.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(120, at);
    osc.frequency.exponentialRampToValueAtTime(44, at + 0.16);
    env.gain.setValueAtTime(gainValue, at);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    osc.connect(env).connect(state.master.master);
    osc.start(at);
    osc.stop(at + 0.24);
    state.sources.push(osc);
  }

  function scheduleSnare(context, at, gainValue) {
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer(context, 0.18);
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1500;
    const env = context.createGain();
    env.gain.setValueAtTime(gainValue, at);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.15);
    noise.connect(filter).connect(env).connect(state.master.master);
    noise.start(at);
    noise.stop(at + 0.17);
    state.sources.push(noise);
  }

  function scheduleHat(context, at, gainValue) {
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer(context, 0.05);
    const filter = context.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 6200;
    const env = context.createGain();
    env.gain.setValueAtTime(gainValue, at);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
    noise.connect(filter).connect(env).connect(state.master.master);
    noise.start(at);
    noise.stop(at + 0.055);
    state.sources.push(noise);
  }

  function padChain(context) {
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1700;
    return { input: filter, output: filter };
  }

  function bassChain(context) {
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 180;
    return { input: filter, output: filter };
  }

  function bitLeadChain(context) {
    const gain = context.createGain();
    return { input: gain, output: gain };
  }

  function startLevelMeter() {
    if (!state.stream || !state.audioContext) return;
    try {
      if (!state.analyser) {
        state.micSource = state.audioContext.createMediaStreamSource(state.stream);
        state.analyser = state.audioContext.createAnalyser();
        state.analyser.fftSize = 1024;
        state.meterData = new Float32Array(state.analyser.fftSize);
        state.micSource.connect(state.analyser);
      }

      const tick = () => {
        state.analyser.getFloatTimeDomainData(state.meterData);
        let sum = 0;
        let peak = 0;
        for (let i = 0; i < state.meterData.length; i += 1) {
          const value = state.meterData[i];
          sum += value * value;
          peak = Math.max(peak, Math.abs(value));
        }
        updateLevelUi(Math.sqrt(sum / state.meterData.length), peak);
        state.levelRaf = window.requestAnimationFrame(tick);
      };
      tick();
    } catch (error) {
      console.warn("Level meter unavailable", error);
    }
  }

  function stopLevelMeter() {
    window.cancelAnimationFrame(state.levelRaf);
    updateLevelUi(0, 0);
  }

  function updateLevelUi(rms, peak) {
    const level = clamp(Math.sqrt(rms) * 160, 0, 100);
    els.inputLevel.style.width = `${level}%`;
    els.inputLevel.classList.toggle("is-good", rms >= 0.035 && peak < 0.92);
    els.inputLevel.classList.toggle("is-hot", peak >= 0.92);
    els.levelHint.textContent = state.isRecording
      ? peak >= 0.92
        ? "A little too loud."
        : rms >= 0.035
          ? "Good level."
          : "Too quiet. Move closer or speak louder."
      : "Aim for green. Loud talking is perfect.";
  }

  function trimBuffer(buffer) {
    const threshold = clamp(bufferRms(buffer) * 0.22, 0.0025, 0.012);
    const channel = buffer.getChannelData(0);
    let start = 0;
    let end = channel.length - 1;
    while (start < channel.length && Math.abs(channel[start]) < threshold) start += 1;
    while (end > start && Math.abs(channel[end]) < threshold) end -= 1;
    const padding = Math.floor(buffer.sampleRate * 0.04);
    start = Math.max(0, start - padding);
    end = Math.min(channel.length - 1, end + padding);
    if (end - start < buffer.sampleRate * 0.18) return buffer;
    const trimmed = state.audioContext.createBuffer(buffer.numberOfChannels, end - start, buffer.sampleRate);
    for (let c = 0; c < buffer.numberOfChannels; c += 1) {
      trimmed.copyToChannel(buffer.getChannelData(c).slice(start, end), c);
    }
    return trimmed;
  }

  function normalizeTakeBuffer(buffer) {
    const sourcePeak = bufferPeak(buffer);
    const sourceRms = bufferRms(buffer);
    if (sourcePeak < 0.002 || sourceRms < 0.0006) return buffer;
    const gain = clamp(Math.min(0.13 / sourceRms, 0.82 / sourcePeak), 1, 12);
    if (gain <= 1.02) return buffer;
    const normalized = state.audioContext.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    for (let c = 0; c < buffer.numberOfChannels; c += 1) {
      const input = buffer.getChannelData(c);
      const output = normalized.getChannelData(c);
      for (let i = 0; i < input.length; i += 1) output[i] = clamp(input[i] * gain, -0.9, 0.9);
    }
    return normalized;
  }

  function analyzeVoiceRegions(buffer) {
    const data = buffer.getChannelData(0);
    const frame = Math.max(256, Math.floor(buffer.sampleRate * 0.03));
    const threshold = Math.max(0.006, bufferRms(buffer) * 0.25);
    const regions = [];
    let activeStart = null;

    for (let i = 0; i < data.length; i += frame) {
      let sum = 0;
      const end = Math.min(data.length, i + frame);
      for (let j = i; j < end; j += 1) sum += data[j] * data[j];
      const active = Math.sqrt(sum / (end - i)) > threshold;
      const time = i / buffer.sampleRate;
      if (active && activeStart === null) {
        activeStart = Math.max(0, time - 0.04);
      } else if (!active && activeStart !== null) {
        if (time - activeStart > 0.08) regions.push({ start: activeStart, end: Math.min(buffer.duration, time + 0.04) });
        activeStart = null;
      }
    }

    if (activeStart !== null) regions.push({ start: activeStart, end: buffer.duration });
    return regions.length ? regions : [{ start: 0, end: buffer.duration }];
  }

  function pickVoiceOffset(take, minWindow, rng) {
    if (!take?.buffer || take.buffer.duration <= minWindow + 0.05) return 0;
    const regions = take.regions.filter((region) => region.end - region.start >= minWindow);
    if (!regions.length) return randomRange(0, Math.max(0, take.buffer.duration - minWindow), rng);
    const region = randomChoice(regions, rng);
    return randomRange(region.start, Math.max(region.start, region.end - minWindow), rng);
  }

  async function loadDemoTake() {
    await ensureAudio();
    stopSong();
    state.take = makeTake(createDemoVoiceBuffer(), true);
    state.arrangement = null;
    state.remixNumber = 0;
    renderTake();
    renderState();
    toast("Demo voice loaded. Pick a backing and make the song.");
  }

  function createDemoVoiceBuffer() {
    const context = state.audioContext;
    const seconds = 4.2;
    const length = Math.floor(context.sampleRate * seconds);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    const syllables = [0.05, 0.42, 0.9, 1.28, 1.78, 2.25, 2.74, 3.25, 3.7];
    for (let i = 0; i < length; i += 1) {
      const t = i / context.sampleRate;
      const env = syllables.reduce((acc, onset) => {
        const d = Math.max(0, t - onset);
        return Math.max(acc, Math.exp(-d * 8) * (d < 0.22 ? 1 : 0.22));
      }, 0);
      const pitch = 150 + Math.sin(t * 7.2) * 12;
      let sample = Math.sin(2 * Math.PI * pitch * t) * 0.46;
      sample += Math.sin(2 * Math.PI * 720 * t) * 0.19;
      sample += Math.sin(2 * Math.PI * 1300 * t) * 0.12;
      sample += (Math.random() * 2 - 1) * 0.02;
      data[i] = sample * (0.22 + env * 0.9);
    }
    return normalizeTakeBuffer(buffer);
  }

  function noiseBuffer(context, seconds) {
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * seconds), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function createImpulse(context, seconds, decay) {
    const impulse = context.createBuffer(2, Math.floor(context.sampleRate * seconds), context.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < data.length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * ((1 - i / data.length) ** decay);
      }
    }
    return impulse;
  }

  function tickProgress() {
    if (!state.isPlaying || !state.arrangement || !state.audioContext) return;
    const elapsed = state.audioContext.currentTime - state.startedAt;
    els.timelineFill.style.width = `${clamp((elapsed / state.arrangement.duration) * 100, 0, 100)}%`;
    state.raf = window.requestAnimationFrame(tickProgress);
  }

  function setTracksLive(live) {
    [...els.trackList.children].forEach((track) => track.classList.toggle("is-live", live));
  }

  function semitoneRate(semitones) {
    return 2 ** (semitones / 12);
  }

  function randomRange(min, max, rng) {
    return min + (max - min) * rng();
  }

  function randomChoice(values, rng) {
    return values[Math.floor(rng() * values.length)];
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function loudnessLabel(rms, peak) {
    if (peak >= 0.9) return "hot";
    if (rms >= 0.085) return "good";
    if (rms >= 0.035) return "usable";
    return "quiet";
  }

  function bufferPeak(buffer) {
    let peak = 0;
    for (let c = 0; c < buffer.numberOfChannels; c += 1) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i += 1) peak = Math.max(peak, Math.abs(data[i]));
    }
    return peak;
  }

  function bufferRms(buffer) {
    let sum = 0;
    let count = 0;
    for (let c = 0; c < buffer.numberOfChannels; c += 1) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i += 128) {
        sum += data[i] * data[i];
        count += 1;
      }
    }
    return Math.sqrt(sum / Math.max(1, count));
  }

  function hashString(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function mulberry32(seed) {
    return () => {
      let t = seed += 0x6d2b79f5;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function toast(message) {
    const existing = document.querySelector(".toast");
    if (existing) existing.remove();
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 2800);
  }

  window.__voicebandDebug = {
    getState: () => ({
      hasVoice: Boolean(state.take),
      hasSong: Boolean(state.arrangement),
      songDuration: state.arrangement?.duration || 0,
      playingSources: state.sources.length,
      style: state.style
    })
  };

  init();
})();
