const musicTracks = [import.meta.env.VITE_AMBIENT_AUDIO_URL].filter(Boolean);
let lastTrackIndex = -1;

export class AmbientSound {
  private audio: HTMLAudioElement | null = null;
  private fadeInterval: ReturnType<typeof setInterval> | null = null;
  private targetVolume = 0.5;
  private keepAliveInterval: ReturnType<typeof setInterval> | null = null;

  fadeIn(duration: number) {
    if (!musicTracks.length) return;
    lastTrackIndex = (lastTrackIndex + 1) % musicTracks.length;
    this.audio = new Audio(musicTracks[lastTrackIndex]);
    this.audio.loop = true;
    this.audio.preload = "auto";
    this.audio.volume = 0;

    this.audio.addEventListener("ended", () => {
      if (this.audio) {
        this.audio.currentTime = 0;
        this.audio.play().catch(() => {});
      }
    });

    this.audio.addEventListener("pause", () => {
      if (this.audio && !this.audio.ended && this.keepAliveInterval) {
        this.audio.play().catch(() => {});
      }
    });

    this.audio.play().catch(() => {});

    const steps = 60;
    const stepTime = (duration * 1000) / steps;
    let currentStep = 0;

    this.fadeInterval = setInterval(() => {
      currentStep++;
      if (this.audio) {
        this.audio.volume = Math.min(
          this.targetVolume,
          (currentStep / steps) * this.targetVolume
        );
      }
      if (currentStep >= steps) {
        if (this.fadeInterval) clearInterval(this.fadeInterval);
        this.fadeInterval = null;
      }
    }, stepTime);

    this.keepAliveInterval = setInterval(() => {
      if (this.audio && this.audio.paused && !this.audio.ended) {
        this.audio.play().catch(() => {});
      }
    }, 3000);
  }

  fadeOut(duration: number) {
    if (!this.audio) return;
    if (this.keepAliveInterval) {
      clearInterval(this.keepAliveInterval);
      this.keepAliveInterval = null;
    }
    if (this.fadeInterval) {
      clearInterval(this.fadeInterval);
      this.fadeInterval = null;
    }

    const startVolume = this.audio.volume;
    const steps = 60;
    const stepTime = (duration * 1000) / steps;
    let currentStep = 0;
    const audio = this.audio;

    this.fadeInterval = setInterval(() => {
      currentStep++;
      audio.volume = Math.max(0, startVolume * (1 - currentStep / steps));
      if (currentStep >= steps) {
        if (this.fadeInterval) clearInterval(this.fadeInterval);
        this.fadeInterval = null;
        audio.pause();
        audio.currentTime = 0;
      }
    }, stepTime);

    this.audio = null;
  }

  pause() {
    if (this.keepAliveInterval) {
      clearInterval(this.keepAliveInterval);
      this.keepAliveInterval = null;
    }
    if (this.audio) {
      this.audio.pause();
    }
  }

  resume() {
    if (this.audio) {
      this.audio.play().catch(() => {});
      this.keepAliveInterval = setInterval(() => {
        if (this.audio && this.audio.paused && !this.audio.ended) {
          this.audio.play().catch(() => {});
        }
      }, 3000);
    }
  }

  stop() {
    if (this.keepAliveInterval) {
      clearInterval(this.keepAliveInterval);
      this.keepAliveInterval = null;
    }
    if (this.fadeInterval) {
      clearInterval(this.fadeInterval);
      this.fadeInterval = null;
    }
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio = null;
    }
  }
}

export const VOICE_OPTIONS = [
  { id: "aura-athena-en", name: "Athena", gender: "Female" },
  { id: "aura-arcas-en", name: "Arcas", gender: "Male" },
] as const;

export type VoiceModelId = (typeof VOICE_OPTIONS)[number]["id"];

const ttsCache = new Map<string, string>();
let currentPreviewAudio: HTMLAudioElement | null = null;
let activeModel: VoiceModelId = "aura-athena-en";

function cacheKey(text: string, model: VoiceModelId) {
  return `${model}::${text}`;
}

async function fetchTTS(text: string, model: VoiceModelId): Promise<string> {
  const key = cacheKey(text, model);
  const cached = ttsCache.get(key);
  if (cached) return cached;

  const response = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, model }),
  });

  if (!response.ok) throw new Error("TTS request failed");

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  ttsCache.set(key, url);
  return url;
}

export function setActiveVoiceModel(model: VoiceModelId) {
  activeModel = model;
}

export async function warmupTTSCache(model?: VoiceModelId) {
  const m = model || activeModel;
  await Promise.all([
    fetchTTS("Inhale", m),
    fetchTTS("Exhale", m),
    fetchTTS("In", m),
    fetchTTS("Out", m),
  ]);
}

export async function previewVoice(model?: VoiceModelId) {
  const m = model || activeModel;
  if (currentPreviewAudio) {
    currentPreviewAudio.pause();
    currentPreviewAudio = null;
  }

  try {
    const inhaleUrl = await fetchTTS("Inhale", m);
    const inhaleAudio = new Audio(inhaleUrl);
    inhaleAudio.volume = 0.9;
    currentPreviewAudio = inhaleAudio;

    inhaleAudio.onended = () => {
      setTimeout(async () => {
        try {
          const exhaleUrl = await fetchTTS("Exhale", m);
          const exhaleAudio = new Audio(exhaleUrl);
          exhaleAudio.volume = 0.9;
          currentPreviewAudio = exhaleAudio;
          exhaleAudio.play().catch(() => {});
        } catch {}
      }, 800);
    };

    inhaleAudio.play().catch(() => {});
  } catch {}
}

export async function playPreMadeVoice(text: string, model?: VoiceModelId) {
  const m = model || activeModel;
  try {
    const url = await fetchTTS(text, m);
    const audio = new Audio(url);
    audio.volume = 0.9;
    audio.play().catch(() => {});
  } catch {}
}

export function playCustomVoice(url: string) {
  const audio = new Audio(url);
  audio.volume = 0.9;
  audio.play().catch(() => {});
}

export async function trimSilence(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  const arrayBuffer = await blob.arrayBuffer();
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

  const channelData = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  const threshold = 0.015;
  const paddingSamples = Math.floor(sampleRate * 0.05);

  let start = 0;
  for (let i = 0; i < channelData.length; i++) {
    if (Math.abs(channelData[i]) > threshold) {
      start = Math.max(0, i - paddingSamples);
      break;
    }
  }

  let end = channelData.length - 1;
  for (let i = channelData.length - 1; i >= 0; i--) {
    if (Math.abs(channelData[i]) > threshold) {
      end = Math.min(channelData.length - 1, i + paddingSamples);
      break;
    }
  }

  if (start >= end) {
    ctx.close();
    return blob;
  }

  const trimmedLength = end - start + 1;
  const trimmedBuffer = ctx.createBuffer(
    audioBuffer.numberOfChannels,
    trimmedLength,
    sampleRate
  );

  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
    const source = audioBuffer.getChannelData(ch);
    const dest = trimmedBuffer.getChannelData(ch);
    for (let i = 0; i < trimmedLength; i++) {
      dest[i] = source[start + i];
    }
  }

  const offlineCtx = new OfflineAudioContext(
    trimmedBuffer.numberOfChannels,
    trimmedBuffer.length,
    sampleRate
  );
  const bufferSource = offlineCtx.createBufferSource();
  bufferSource.buffer = trimmedBuffer;
  bufferSource.connect(offlineCtx.destination);
  bufferSource.start(0);
  const renderedBuffer = await offlineCtx.startRendering();

  const wavBlob = audioBufferToWav(renderedBuffer);
  ctx.close();
  return wavBlob;
}

function audioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataLength = buffer.length * blockAlign;
  const headerLength = 44;
  const totalLength = headerLength + dataLength;

  const arrayBuffer = new ArrayBuffer(totalLength);
  const view = new DataView(arrayBuffer);

  function writeString(offset: number, str: string) {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  }

  writeString(0, "RIFF");
  view.setUint32(4, totalLength - 8, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, "data");
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true
      );
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}
