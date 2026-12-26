import { useState, useRef, useCallback, useEffect } from "react";

interface AudioChunk {
  audioData: string; // base64 mp3
  text: string;
  isLast: boolean;
}

export interface PlaybackAudioTelemetry {
  isPlaying: boolean;
  /** 0..1 overall vocal energy strictly from interviewer audio output. */
  level: number;
  /** 0..1 jaw/lip openness driven by RMS & F1 speech energy. */
  mouthOpen: number;
  /** 0..1 horizontal vowel spread (E / I / A). */
  lipSpread: number;
  /** 0..1 rounded vowel pucker (O / U / W). */
  lipRound: number;
  /** 0..1 high-frequency consonant / sibilant closure. */
  consonantClosure: number;
}

const ZERO_TELEMETRY: PlaybackAudioTelemetry = {
  isPlaying: false,
  level: 0,
  mouthOpen: 0,
  lipSpread: 0,
  lipRound: 0,
  consonantClosure: 0,
};

const QUESTION_TAG_REGEX = /\[(CODING|THEORY|NON-TECH)\]\s*/gi;

function cleanSpokenText(text: string): string {
  return text.replace(QUESTION_TAG_REGEX, "").trim();
}

function splitWords(text: string): string[] {
  const cleaned = cleanSpokenText(text);
  return cleaned ? cleaned.split(/\s+/) : [];
}

function decodeBase64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes.buffer;
}

/** Light phonetic cue from the word currently being spoken to enrich WebAudio formants. */
function estimateWordVisemeHint(word: string): { open: number; spread: number; round: number; closure: number } {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return { open: 0.5, spread: 0.2, round: 0.1, closure: 0.1 };
  const roundChars = (w.match(/[ouwq]/g) ?? []).length;
  const spreadChars = (w.match(/[eiy]/g) ?? []).length;
  const wideChars = (w.match(/[a]/g) ?? []).length;
  const bilabialChars = (w.match(/[mbpfv]/g) ?? []).length;
  const len = Math.max(1, w.length);
  return {
    open: Math.min(1, 0.42 + (wideChars * 0.45 + spreadChars * 0.22 + roundChars * 0.2) / len),
    spread: Math.min(1, spreadChars / len * 1.45),
    round: Math.min(1, roundChars / len * 1.65),
    closure: Math.min(1, bilabialChars / len * 1.5),
  };
}

const PREFERRED_VOICE_PATTERNS = [
  /aria.*natural/i,
  /jenny.*natural/i,
  /neerja.*natural/i,
  /sonia.*natural/i,
  /natural/i,
  /google uk english female/i,
  /google us english/i,
  /samantha|karen|serena/i,
];

function selectBestVoiceForLang(lang: string): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const target = (lang || "en-US").toLowerCase();
  const baseLang = target.split(/[-_]/)[0];

  const exactMatches = voices.filter((v) => v.lang.toLowerCase().replace("_", "-") === target.replace("_", "-"));
  const prefixMatches = voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
  const pool =
    exactMatches.length > 0
      ? exactMatches
      : prefixMatches.length > 0
        ? prefixMatches
        : baseLang === "en"
          ? voices.filter((v) => /^en[-_]/i.test(v.lang))
          : voices;

  const candidates = pool.length > 0 ? pool : voices;
  for (const pattern of PREFERRED_VOICE_PATTERNS) {
    const match = candidates.find((v) => pattern.test(v.name));
    if (match) return match;
  }
  return candidates[0] ?? null;
}

export function useAudioPlayback() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [amplitude, setAmplitude] = useState(0);
  const [spokenWordCount, setSpokenWordCount] = useState(0);
  const [awaitingMoreChunks, setAwaitingMoreChunks] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const voiceInputRef = useRef<AudioNode | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playbackRateRef = useRef(1);
  const preferredLangRef = useRef("en-US");
  const queueRef = useRef<AudioChunk[]>([]);
  const isProcessingRef = useRef(false);
  const animFrameRef = useRef<number>(0);
  const completedWordsRef = useRef(0);
  const wordTimerRef = useRef<number | null>(null);
  const moreChunksTimerRef = useRef<number | null>(null);
  const freqDataRef = useRef<Uint8Array | null>(null);
  const timeDataRef = useRef<Uint8Array | null>(null);
  const telemetryRef = useRef<PlaybackAudioTelemetry>({ ...ZERO_TELEMETRY });
  const activeWordRef = useRef("");
  const lastAmpCommitAtRef = useRef(0);
  const lastAmpStepRef = useRef(-1);
  const browserSpeechPulseRef = useRef<{ until: number; word: string }>({ until: 0, word: "" });
  const isBrowserSpeakingRef = useRef(false);
  /**
   * The interviewer's voice, as a recordable stream.
   *
   * <p>Recordings captured the microphone and nothing else, so an interview
   * played back as one side of a conversation: a candidate answering
   * questions nobody could hear. The questions survive in the transcript, but
   * a recording of someone responding to silence is close to useless as
   * evidence of how the interview actually went.</p>
   *
   * <p>A second destination hung off the same graph. The speakers keep their
   * own, so tapping this changes nothing about what the candidate hears.</p>
   */
  const recordDestinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      const ctx = new AudioContext();
      audioContextRef.current = ctx;

      // Broadcast voice processing chain: clean -> clear -> smooth -> loud (zero clipping)
      const highpass = ctx.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 75;
      highpass.Q.value = 0.7;

      const presence = ctx.createBiquadFilter();
      presence.type = "peaking";
      presence.frequency.value = 2800;
      presence.Q.value = 0.85;
      presence.gain.value = 1.8;

      // Boost quiet speech BEFORE the compressor/limiter so peaks never clip above 0 dBFS.
      const preGain = ctx.createGain();
      preGain.gain.value = 1.45;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 12;
      compressor.ratio.value = 4.0;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.18;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.42;
      analyserRef.current = analyser;

      highpass.connect(presence);
      presence.connect(preGain);
      preGain.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(ctx.destination);

      voiceInputRef.current = highpass;
      freqDataRef.current = new Uint8Array(analyser.frequencyBinCount);
      timeDataRef.current = new Uint8Array(analyser.fftSize);
      // Branched off the same analyser every spoken chunk already passes
      // through, so anything audible is captured without a second code path
      // to keep in step with the first.
      recordDestinationRef.current = ctx.createMediaStreamDestination();
      analyser.connect(recordDestinationRef.current);
    }
    return audioContextRef.current;
  }, []);

  const updateAmplitude = useCallback(() => {
    if (!isPlaying) {
      telemetryRef.current = { ...ZERO_TELEMETRY };
      setAmplitude(0);
      return;
    }

    const now = performance.now();
    let nextTelemetry: PlaybackAudioTelemetry = { ...ZERO_TELEMETRY, isPlaying: true };

    if (isBrowserSpeakingRef.current) {
      const pulse = browserSpeechPulseRef.current;
      const remaining = Math.max(0, pulse.until - now);
      if (remaining > 0) {
        const env = Math.sin(Math.min(1, remaining / 210) * Math.PI);
        const hint = estimateWordVisemeHint(pulse.word);
        nextTelemetry = {
          isPlaying: true,
          level: env * 0.72,
          mouthOpen: Math.min(1, env * (0.55 + hint.open * 0.45)),
          lipSpread: hint.spread * env,
          lipRound: hint.round * env,
          consonantClosure: hint.closure * (1 - env * 0.5),
        };
      }
    } else if (analyserRef.current && audioContextRef.current) {
      const analyser = analyserRef.current;
      const freqData =
        freqDataRef.current ??
        (freqDataRef.current = new Uint8Array(analyser.frequencyBinCount));
      const timeData =
        timeDataRef.current ??
        (timeDataRef.current = new Uint8Array(analyser.fftSize));

      analyser.getByteFrequencyData(freqData);
      analyser.getByteTimeDomainData(timeData);

      // Instant vocal RMS from time-domain samples so mouth closes tightly on speech pauses.
      let sumSq = 0;
      for (let i = 0; i < timeData.length; i++) {
        const centered = (timeData[i] - 128) / 128;
        sumSq += centered * centered;
      }
      const rms = Math.sqrt(sumSq / timeData.length);
      const gatedRms = rms > 0.012 ? Math.min(1, (rms - 0.012) * 5.8) : 0;

      // Frequency band energy for F1/F2/fricative viseme shaping
      const binHz = audioContextRef.current.sampleRate / analyser.fftSize;
      const bandAvg = (minHz: number, maxHz: number) => {
        const start = Math.max(0, Math.floor(minHz / binHz));
        const end = Math.min(freqData.length - 1, Math.ceil(maxHz / binHz));
        if (end < start) return 0;
        let sum = 0;
        for (let b = start; b <= end; b++) sum += freqData[b];
        return sum / ((end - start + 1) * 255);
      };

      const f1Energy = bandAvg(220, 880);
      const f2Energy = bandAvg(920, 2750);
      const fricativeEnergy = bandAvg(3000, 6500);
      const speechEnergy = Math.min(1, (f1Energy * 1.15 + f2Energy * 0.95) * 1.35);
      const level = Math.min(1, gatedRms * 0.65 + speechEnergy * 0.45);

      if (level > 0.02) {
        const hint = estimateWordVisemeHint(activeWordRef.current);
        const totalFormant = f1Energy + f2Energy + 0.001;
        const audioRound = Math.min(1, (f1Energy / totalFormant) * 1.35);
        const audioSpread = Math.min(1, (f2Energy / totalFormant) * 1.55);
        const audioClosure = Math.min(1, fricativeEnergy * 2.2);

        const prev = telemetryRef.current;
        const targetOpen = Math.min(1, level * 0.85 + hint.open * level * 0.25);
        nextTelemetry = {
          isPlaying: true,
          level,
          mouthOpen: prev.mouthOpen + (targetOpen - prev.mouthOpen) * 0.58,
          lipSpread: prev.lipSpread + ((audioSpread * 0.7 + hint.spread * 0.3) - prev.lipSpread) * 0.45,
          lipRound: prev.lipRound + ((audioRound * 0.7 + hint.round * 0.3) - prev.lipRound) * 0.45,
          consonantClosure: prev.consonantClosure + ((audioClosure * 0.75 + hint.closure * 0.25) - prev.consonantClosure) * 0.45,
        };
      }
    }

    telemetryRef.current = nextTelemetry;

    // Throttle React state updates so 60fps audio tracking never forces 60fps tree re-renders.
    const step = Math.round(nextTelemetry.level * 20);
    if (step !== lastAmpStepRef.current && now - lastAmpCommitAtRef.current >= 65) {
      lastAmpStepRef.current = step;
      lastAmpCommitAtRef.current = now;
      setAmplitude(nextTelemetry.level);
    }

    animFrameRef.current = requestAnimationFrame(updateAmplitude);
  }, [isPlaying]);

  useEffect(() => {
    if (isPlaying) {
      animFrameRef.current = requestAnimationFrame(updateAmplitude);
    }
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [isPlaying, updateAmplitude]);

  /**
   * Which run of the queue is current. Stopping playback starts a new one.
   *
   * Stopping a clip makes the loop playing it wake up and carry on. If a replay had been queued by then, that old
   * loop and the new one both read the same queue, and the old one finished by reporting that nothing was playing
   * while the replay still was. A loop that is no longer the current run now just ends.
   */
  const generationRef = useRef(0);

  const clearWordTimer = useCallback(() => {
    if (wordTimerRef.current !== null) {
      window.clearInterval(wordTimerRef.current);
      wordTimerRef.current = null;
    }
  }, []);

  const clearMoreChunksTimer = useCallback(() => {
    if (moreChunksTimerRef.current !== null) {
      window.clearTimeout(moreChunksTimerRef.current);
      moreChunksTimerRef.current = null;
    }
  }, []);

  const resetSpokenWords = useCallback(() => {
    clearWordTimer();
    clearMoreChunksTimer();
    completedWordsRef.current = 0;
    setSpokenWordCount(0);
    setAwaitingMoreChunks(false);
  }, [clearWordTimer, clearMoreChunksTimer]);

  const speakWithBrowserTTS = useCallback(
    (text: string): Promise<void> => {
      return new Promise((resolve) => {
        const cleaned = cleanSpokenText(text);
        const words = cleaned ? cleaned.split(/\s+/) : [];
        const baseWords = completedWordsRef.current;
        const generation = generationRef.current;
        let boundaryWords = words.length > 0 ? 1 : 0;

        clearWordTimer();
        if (words.length > 0) {
          setSpokenWordCount(baseWords + 1);
          const startMs = performance.now();
          wordTimerRef.current = window.setInterval(() => {
            if (generation !== generationRef.current) {
              clearWordTimer();
              return;
            }
            const timerWords = Math.min(
              words.length,
              1 + Math.floor((performance.now() - startMs) / 330),
            );
            setSpokenWordCount(baseWords + Math.max(boundaryWords, timerWords));
          }, 80);
        }

        const utterance = new SpeechSynthesisUtterance(cleaned || text);
        const preferredLang = preferredLangRef.current || "en-US";
        const preferredVoice = selectBestVoiceForLang(preferredLang);
        if (preferredVoice) utterance.voice = preferredVoice;
        utterance.lang = preferredLang;
        utterance.rate = Math.min(2, Math.max(0.5, playbackRateRef.current));
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        isBrowserSpeakingRef.current = true;
        if (words.length > 0) {
          activeWordRef.current = words[0];
          browserSpeechPulseRef.current = { until: performance.now() + 210, word: words[0] };
        }
        utterance.onboundary = (event) => {
          if (event.name === "word" && words.length > 0) {
            const spokenPrefix = cleaned.slice(0, event.charIndex + 1).trim();
            const count = spokenPrefix ? spokenPrefix.split(/\s+/).length : 1;
            boundaryWords = Math.min(words.length, Math.max(boundaryWords, count));
            const spokenWord = words[boundaryWords - 1] ?? "";
            activeWordRef.current = spokenWord;
            browserSpeechPulseRef.current = { until: performance.now() + 220, word: spokenWord };
            setSpokenWordCount(baseWords + boundaryWords);
          }
        };
        const finish = () => {
          if (finished) return;
          finished = true;
          if (keepAliveTimer !== null) {
            window.clearInterval(keepAliveTimer);
            keepAliveTimer = null;
          }
          window.clearTimeout(safetyTimer);
          clearWordTimer();
          isBrowserSpeakingRef.current = false;
          browserSpeechPulseRef.current = { until: 0, word: "" };
          activeWordRef.current = "";
          if (generation === generationRef.current && words.length > 0) {
            completedWordsRef.current = baseWords + words.length;
            setSpokenWordCount(completedWordsRef.current);
          }
          resolve();
        };
        let finished = false;
        const maxSpeechMs = Math.max(8000, words.length * 650 + 4000);
        const safetyTimer = window.setTimeout(finish, maxSpeechMs);
        // Chrome pauses SpeechSynthesis after ~15s unless nudged periodically.
        let keepAliveTimer: number | null = window.setInterval(() => {
          if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
            window.speechSynthesis.pause();
            window.speechSynthesis.resume();
          }
        }, 10_000);
        utterance.onend = finish;
        utterance.onerror = finish;
        speechSynthesis.speak(utterance);
      });
    },
    [clearWordTimer],
  );

  const processQueue = useCallback(async () => {
    if (isProcessingRef.current || queueRef.current.length === 0) return;

    isProcessingRef.current = true;
    setIsPlaying(true);
    clearMoreChunksTimer();
    setAwaitingMoreChunks(false);
    const generation = generationRef.current;
    let lastProcessedIsLast = true;
    let preDecodedNext: Promise<AudioBuffer | null> | null = null;

    const decodeChunk = (ctx: AudioContext, audioData: string): Promise<AudioBuffer | null> =>
      ctx.decodeAudioData(decodeBase64ToArrayBuffer(audioData)).catch(() => null);

    while (queueRef.current.length > 0) {
      if (generation !== generationRef.current) return;
      const chunk = queueRef.current.shift()!;
      lastProcessedIsLast = chunk.isLast;

      try {
        const ctx = getAudioContext();
        if (ctx.state === "suspended") await ctx.resume();

        const currentBufferPromise = preDecodedNext ?? decodeChunk(ctx, chunk.audioData);
        // Pre-decode the next buffered chunk while decoding/playing the current one to eliminate sentence gaps.
        const upcoming = queueRef.current[0];
        preDecodedNext = upcoming ? decodeChunk(ctx, upcoming.audioData) : null;

        const audioBuffer = await currentBufferPromise;
        if (!audioBuffer) throw new Error("Failed to decode TTS audio buffer");
        if (generation !== generationRef.current) return;

        const words = splitWords(chunk.text);
        const baseWords = completedWordsRef.current;
        const rate = Math.min(2, Math.max(0.5, playbackRateRef.current));
        const durationMs = Math.max(150, (audioBuffer.duration / rate) * 1000);
        if (words.length > 0) activeWordRef.current = words[0];

        await new Promise<void>((resolve) => {
          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.playbackRate.value = rate;

          // Smooth 10ms fade-in/out envelope per chunk to avoid clicks between sentences
          const chunkGain = ctx.createGain();
          const nowTime = ctx.currentTime;
          const durSec = Math.max(0.05, audioBuffer.duration);
          chunkGain.gain.setValueAtTime(0.01, nowTime);
          chunkGain.gain.linearRampToValueAtTime(1.0, nowTime + Math.min(0.012, durSec * 0.2));
          if (durSec > 0.04) {
            chunkGain.gain.setValueAtTime(1.0, nowTime + durSec - 0.012);
            chunkGain.gain.linearRampToValueAtTime(0.01, nowTime + durSec);
          }

          source.connect(chunkGain);
          chunkGain.connect(voiceInputRef.current ?? analyserRef.current!);
          sourceRef.current = source;

          clearWordTimer();
          let fallbackWords = 0;
          if (words.length > 0) {
            setSpokenWordCount(baseWords + 1);
            if (words.length > 1) {
              const startMs = performance.now();
              wordTimerRef.current = window.setInterval(() => {
                if (generation !== generationRef.current) {
                  clearWordTimer();
                  return;
                }
                const elapsed = performance.now() - startMs;
                const progress = Math.min(1, elapsed / (durationMs * 0.92));
                const chunkRevealed = Math.max(
                  1,
                  Math.min(words.length, Math.ceil(progress * words.length)),
                );
                activeWordRef.current = words[chunkRevealed - 1] ?? "";
                setSpokenWordCount(baseWords + chunkRevealed);
              }, 45);
            }
          } else {
            // Chunk arrived without per-chunk text: advance gradually so words still step smoothly.
            fallbackWords = 1;
            setSpokenWordCount(baseWords + fallbackWords);
            wordTimerRef.current = window.setInterval(() => {
              if (generation !== generationRef.current) {
                clearWordTimer();
                return;
              }
              fallbackWords += 1;
              setSpokenWordCount(baseWords + fallbackWords);
            }, 320);
          }

          let settled = false;
          let safetyTimer = 0;
          const finishChunk = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(safetyTimer);
            clearWordTimer();
            sourceRef.current = null;
            if (generation === generationRef.current) {
              completedWordsRef.current =
                baseWords + (words.length > 0 ? words.length : fallbackWords);
              setSpokenWordCount(completedWordsRef.current);
            }
            resolve();
          };

          // Safety guard so a dropped `onended` event never freezes the TTS queue.
          safetyTimer = window.setTimeout(() => {
            try {
              source.stop();
            } catch {
              // Already stopped
            }
            finishChunk();
          }, durationMs + 2500);

          source.onended = finishChunk;

          source.start(0);
        });
      } catch (err) {
        console.error("Error playing audio chunk:", err);
        // Use browser TTS as fallback
        if (chunk.text) {
          await speakWithBrowserTTS(chunk.text);
        }
      }
    }

    if (generation !== generationRef.current) return;
    clearWordTimer();
    activeWordRef.current = "";
    telemetryRef.current = { ...ZERO_TELEMETRY };
    isProcessingRef.current = false;
    setIsPlaying(false);
    setAmplitude(0);
    if (!lastProcessedIsLast) {
      setAwaitingMoreChunks(true);
      clearMoreChunksTimer();
      moreChunksTimerRef.current = window.setTimeout(() => {
        moreChunksTimerRef.current = null;
        setAwaitingMoreChunks(false);
      }, 8000);
    } else {
      setAwaitingMoreChunks(false);
    }
  }, [getAudioContext, clearWordTimer, clearMoreChunksTimer, speakWithBrowserTTS]);

  const enqueueAudio = useCallback(
    (audioData: string, text: string, isLast: boolean) => {
      clearMoreChunksTimer();
      setAwaitingMoreChunks(false);
      queueRef.current.push({ audioData, text, isLast });
      processQueue();
    },
    [processQueue, clearMoreChunksTimer],
  );

  const stopPlayback = useCallback(() => {
    generationRef.current += 1;
    queueRef.current = [];
    clearWordTimer();
    clearMoreChunksTimer();
    if (sourceRef.current) {
      try {
        sourceRef.current.stop();
      } catch {
        // Already stopped
      }
      sourceRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    isBrowserSpeakingRef.current = false;
    browserSpeechPulseRef.current = { until: 0, word: "" };
    activeWordRef.current = "";
    telemetryRef.current = { ...ZERO_TELEMETRY };
    lastAmpStepRef.current = -1;
    completedWordsRef.current = 0;
    setSpokenWordCount(0);
    setAwaitingMoreChunks(false);
    isProcessingRef.current = false;
    setIsPlaying(false);
    setAmplitude(0);
  }, [clearWordTimer, clearMoreChunksTimer]);

  const playBrowserTTS = useCallback(
    async (text: string) => {
      setIsPlaying(true);
      await speakWithBrowserTTS(text);
      setIsPlaying(false);
    },
    [speakWithBrowserTTS],
  );

  useEffect(() => {
    return () => {
      stopPlayback();
      try {
        if (
          audioContextRef.current &&
          audioContextRef.current.state !== "closed"
        ) {
          // close() returns a promise; swallow any errors on unmount
          audioContextRef.current.close().catch(() => {});
        }
      } catch {
        // ignore
      }
    };
  }, [stopPlayback]);

  /**
   * The interviewer's voice for mixing into a recording. The graph is built on the first request if no
   * audio has played yet, so a recording that starts before the first question still carries it.
   *
   * <p>Covers only audio played through this graph. Where TTS falls back to
   * the browser's own speech synthesis, the sound goes straight to the
   * operating system and cannot be captured from a web page at all.</p>
   */
  const getInterviewerAudioStream = useCallback(() => {
    // Built here if nothing has played yet. The screen share is taken and recorded before the first
    // question is spoken, so asking for the stream only after audio existed meant it was always null at
    // that moment: the recording was started with the microphone alone and kept that way to the end,
    // which is a recording of the candidate answering questions nobody can hear.
    try {
      getAudioContext();
    } catch {
      return null;
    }
    return recordDestinationRef.current?.stream ?? null;
  }, [getAudioContext]);

  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.min(2, Math.max(0.5, rate));
    playbackRateRef.current = clamped;
    if (sourceRef.current) {
      try {
        sourceRef.current.playbackRate.value = clamped;
      } catch {
        // Ignore if source already ended
      }
    }
  }, []);

  const setPreferredLang = useCallback((lang: string) => {
    preferredLangRef.current = lang || "en-US";
  }, []);

  return {
    isPlaying,
    amplitude,
    telemetryRef,
    spokenWordCount,
    awaitingMoreChunks,
    enqueueAudio,
    stopPlayback,
    playBrowserTTS,
    resetSpokenWords,
    getInterviewerAudioStream,
    setPlaybackRate,
    setPreferredLang,
  };
}
