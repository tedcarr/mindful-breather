import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { BreathingCircle } from "@/components/breathing-circle";
import {
  Mic,
  Square,
  Play,
  Pause,
  RotateCcw,
  Wind,
  Volume2,
  Check,
  Timer,
  Zap,
  Gauge,
} from "lucide-react";
import { AmbientSound, playPreMadeVoice, playCustomVoice, previewVoice, trimSilence, warmupTTSCache, setActiveVoiceModel, VOICE_OPTIONS, type VoiceModelId } from "@/lib/audio";

const ROUND_DURATION_MS = 5 * 60 * 1000;
const GAPS_MS = [4000, 2500, 1000];
const ROUND_LABELS = ["Slow & Steady", "Building Momentum", "Full Intensity"];

type AppMode = "setup" | "session" | "complete";
type VoiceType = "premade" | "custom";
type Phase = "inhale" | "exhale";

interface BreathingState {
  complete: false;
  currentSet: number;
  currentRound: number;
  phase: Phase;
  gap: number;
  roundTimeRemaining: number;
  totalTimeRemaining: number;
  totalDuration: number;
  overallProgress: number;
}

interface CompleteState {
  complete: true;
}

type SessionState = BreathingState | CompleteState;

function computeState(elapsedMs: number, totalSets: number): SessionState {
  const setDuration = ROUND_DURATION_MS * 3;
  const totalDuration = setDuration * totalSets;

  if (elapsedMs >= totalDuration) {
    return { complete: true };
  }

  const setIndex = Math.floor(elapsedMs / setDuration);
  const inSet = elapsedMs - setIndex * setDuration;
  const roundIndex = Math.min(Math.floor(inSet / ROUND_DURATION_MS), 2);
  const inRound = inSet - roundIndex * ROUND_DURATION_MS;

  const gap = GAPS_MS[roundIndex];
  const cycle = gap * 2;
  const inCycle = inRound % cycle;
  const phase: Phase = inCycle < gap ? "inhale" : "exhale";

  return {
    complete: false,
    currentSet: setIndex + 1,
    currentRound: roundIndex + 1,
    phase,
    gap,
    roundTimeRemaining: ROUND_DURATION_MS - inRound,
    totalTimeRemaining: totalDuration - elapsedMs,
    totalDuration,
    overallProgress: (elapsedMs / totalDuration) * 100,
  };
}

function formatTime(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

function RecordButton({
  label,
  audioUrl,
  onRecorded,
}: {
  label: string;
  audioUrl: string | null;
  onRecorded: (url: string) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [micError, setMicError] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toggle = async () => {
    if (recording) {
      recorderRef.current?.stop();
      if (timerRef.current) clearTimeout(timerRef.current);
      setRecording(false);
      return;
    }

    setMicError(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setProcessing(true);
        try {
          const rawBlob = new Blob(chunks, { type: "audio/webm" });
          const trimmedBlob = await trimSilence(rawBlob);
          onRecorded(URL.createObjectURL(trimmedBlob));
        } catch {
          const rawBlob = new Blob(chunks, { type: "audio/webm" });
          onRecorded(URL.createObjectURL(rawBlob));
        }
        setProcessing(false);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      timerRef.current = setTimeout(() => {
        recorder.stop();
      }, 3000);
    } catch {
      setMicError(true);
    }
  };

  const preview = () => {
    if (audioUrl) new Audio(audioUrl).play();
  };

  return (
    <div className="flex items-center gap-3 p-3 rounded-md bg-accent/50">
      <Button
        data-testid={`button-record-${label.toLowerCase()}`}
        size="icon"
        variant={recording ? "destructive" : "secondary"}
        onClick={toggle}
      >
        {recording ? (
          <Square className="w-4 h-4" />
        ) : (
          <Mic className="w-4 h-4" />
        )}
      </Button>
      <div className="flex-1">
        <p className="text-sm font-medium">
          {processing
            ? "Trimming silence..."
            : recording
              ? `Recording "${label}"...`
              : `Record "${label}"`}
        </p>
        {recording && (
          <p className="text-xs text-muted-foreground">
            Auto-stops in 3 seconds
          </p>
        )}
      </div>
      {recording && (
        <span className="w-2.5 h-2.5 rounded-full bg-destructive animate-pulse" />
      )}
      {audioUrl && !recording && (
        <div className="flex items-center gap-2">
          <Button
            size="icon"
            variant="ghost"
            onClick={preview}
            data-testid={`button-play-${label.toLowerCase()}`}
          >
            <Play className="w-4 h-4" />
          </Button>
          <Badge variant="secondary">
            <Check className="w-3 h-3 mr-1" /> Recorded
          </Badge>
        </div>
      )}
      {micError && (
        <p className="text-xs text-destructive">Microphone access denied</p>
      )}
    </div>
  );
}

function SetupView({
  voiceType,
  setVoiceType,
  voiceModel,
  setVoiceModel,
  inhaleUrl,
  exhaleUrl,
  setInhaleUrl,
  setExhaleUrl,
  totalSets,
  setTotalSets,
  canStart,
  onStart,
}: {
  voiceType: VoiceType;
  setVoiceType: (v: VoiceType) => void;
  voiceModel: VoiceModelId;
  setVoiceModel: (v: VoiceModelId) => void;
  inhaleUrl: string | null;
  exhaleUrl: string | null;
  setInhaleUrl: (u: string) => void;
  setExhaleUrl: (u: string) => void;
  totalSets: number;
  setTotalSets: (n: number) => void;
  canStart: boolean;
  onStart: () => void;
}) {
  const totalMinutes = totalSets * 15;

  return (
    <motion.div
      className="min-h-screen flex flex-col items-center justify-center p-6 relative z-10"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
    >
      <div className="w-full max-w-md space-y-6">
        <motion.div
          className="text-center space-y-3 mb-2"
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.1, duration: 0.6 }}
        >
          <div className="flex items-center justify-center gap-3 mb-4">
            <Wind className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-4xl font-bold tracking-tight" data-testid="text-title">
            Breathwork
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Find your rhythm. Find your calm.
          </p>
        </motion.div>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.2, duration: 0.5 }}
        >
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-primary" />
                Voice Selection
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Tabs
                value={voiceType}
                onValueChange={(v) => setVoiceType(v as VoiceType)}
              >
                <TabsList className="w-full mb-4">
                  <TabsTrigger
                    value="premade"
                    className="flex-1"
                    data-testid="tab-premade"
                  >
                    Pre-made Voice
                  </TabsTrigger>
                  <TabsTrigger
                    value="custom"
                    className="flex-1"
                    data-testid="tab-custom"
                  >
                    Record Your Own
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="premade">
                  <div className="grid grid-cols-2 gap-2">
                    {VOICE_OPTIONS.map((voice) => {
                      const isFemale = voice.gender === "Female";
                      return (
                        <button
                          key={voice.id}
                          onClick={() => setVoiceModel(voice.id)}
                          className={`flex items-center gap-3 p-3 rounded-lg border transition-all text-left ${
                            voiceModel === voice.id
                              ? "border-primary bg-primary/10 ring-1 ring-primary"
                              : "border-border bg-accent/30 hover:bg-accent/50"
                          }`}
                          data-testid={`button-voice-${voice.id}`}
                        >
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 overflow-hidden ${
                            voiceModel === voice.id ? "ring-2 ring-primary" : ""
                          }`}>
                            <svg viewBox="0 0 40 40" className="w-10 h-10">
                              <circle cx="20" cy="20" r="20" fill={isFemale ? "#5b4a6a" : "#3a5068"} />
                              <circle cx="20" cy="16" r="7" fill={isFemale ? "#f0d0b0" : "#d4b896"} />
                              <ellipse cx="20" cy="36" rx="12" ry="10" fill={isFemale ? "#f0d0b0" : "#d4b896"} />
                              <circle cx="17" cy="15" r="1" fill="#3a3a3a" />
                              <circle cx="23" cy="15" r="1" fill="#3a3a3a" />
                              <path d={isFemale
                                ? "M18 18 Q20 20 22 18"
                                : "M18 18 Q20 19.5 22 18"
                              } stroke="#c47a6a" strokeWidth="0.8" fill="none" strokeLinecap="round" />
                              {isFemale ? (
                                <path d="M10 14 Q10 6 20 6 Q30 6 30 14 Q28 10 20 10 Q12 10 10 14" fill={isFemale ? "#3a2a1a" : "#2a1a0a"} />
                              ) : (
                                <path d="M11 15 Q11 7 20 7 Q29 7 29 15 Q28 12 20 12 Q12 12 11 15" fill="#2a1a0a" />
                              )}
                            </svg>
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{voice.name}</p>
                            <p className="text-xs text-muted-foreground">{voice.gender}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-3 w-full"
                    onClick={() => previewVoice(voiceModel)}
                    data-testid="button-preview-voice"
                  >
                    <Play className="w-3 h-3 mr-1" /> Preview Voice
                  </Button>
                </TabsContent>

                <TabsContent value="custom">
                  <div className="space-y-3">
                    <p className="text-xs text-muted-foreground mb-3">
                      Tap the mic to record your voice saying each word.
                      Recording auto-stops after 3 seconds.
                    </p>
                    <RecordButton
                      label="Inhale"
                      audioUrl={inhaleUrl}
                      onRecorded={setInhaleUrl}
                    />
                    <RecordButton
                      label="Exhale"
                      audioUrl={exhaleUrl}
                      onRecorded={setExhaleUrl}
                    />
                    {voiceType === "custom" && (!inhaleUrl || !exhaleUrl) && (
                      <p className="text-xs text-destructive mt-2">
                        Please record both "Inhale" and "Exhale" to continue.
                      </p>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.3, duration: 0.5 }}
        >
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-primary" />
                Number of Sets
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <Slider
                  min={1}
                  max={10}
                  step={1}
                  value={[totalSets]}
                  onValueChange={(v) => setTotalSets(v[0])}
                  data-testid="slider-sets"
                  className="flex-1"
                />
                <span
                  className="text-2xl font-bold text-primary min-w-[2.5rem] text-right tabular-nums"
                  data-testid="text-set-count"
                >
                  {totalSets}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="text-center p-2 rounded-md bg-accent/40">
                  <p className="text-xs text-muted-foreground">Rounds/Set</p>
                  <p className="text-sm font-semibold">3</p>
                </div>
                <div className="text-center p-2 rounded-md bg-accent/40">
                  <p className="text-xs text-muted-foreground">Per Set</p>
                  <p className="text-sm font-semibold">15 min</p>
                </div>
                <div className="text-center p-2 rounded-md bg-accent/40">
                  <p className="text-xs text-muted-foreground">Total</p>
                  <p className="text-sm font-semibold">{totalMinutes} min</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.35, duration: 0.5 }}
        >
          <Card>
            <CardContent className="pt-5 pb-4">
              <p className="text-xs text-muted-foreground mb-3 font-medium uppercase tracking-wide">
                Round Progression
              </p>
              <div className="space-y-2">
                {ROUND_LABELS.map((label, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 text-sm"
                  >
                    <div className="w-6 h-6 rounded-full bg-primary/15 flex items-center justify-center text-xs font-bold text-primary">
                      {i + 1}
                    </div>
                    <span className="flex-1">{label}</span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {GAPS_MS[i] / 1000}s gap
                    </span>
                    {i === 0 && <Gauge className="w-3.5 h-3.5 text-muted-foreground" />}
                    {i === 1 && <Timer className="w-3.5 h-3.5 text-muted-foreground" />}
                    {i === 2 && <Zap className="w-3.5 h-3.5 text-primary" />}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.45, duration: 0.5 }}
        >
          <Button
            size="lg"
            className="w-full text-base py-6"
            onClick={onStart}
            disabled={!canStart}
            data-testid="button-start"
          >
            <Play className="w-5 h-5 mr-2" />
            Begin Session
          </Button>
        </motion.div>
      </div>
    </motion.div>
  );
}

function SessionView({
  state,
  totalSets,
  isPaused,
  onTogglePause,
  onStop,
  onSeek,
}: {
  state: BreathingState;
  totalSets: number;
  isPaused: boolean;
  onTogglePause: () => void;
  onStop: () => void;
  onSeek: (progress: number) => void;
}) {
  return (
    <motion.div
      className="min-h-screen flex flex-col items-center justify-center p-6 relative z-10"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.6 }}
    >
      <div className="flex items-center gap-3 mb-4">
        <Badge variant="secondary" className="tabular-nums">
          Set {state.currentSet} of {totalSets}
        </Badge>
        <Badge variant="secondary" className="tabular-nums">
          Round {state.currentRound} of 3
        </Badge>
      </div>

      <p className="text-xs text-muted-foreground mb-8">
        {ROUND_LABELS[state.currentRound - 1]} &middot;{" "}
        {state.gap / 1000}s between breaths
      </p>

      <div className="relative">
        <BreathingCircle
          phase={isPaused ? "idle" : state.phase}
          duration={state.gap / 1000}
        />

        {isPaused && (
          <motion.div
            className="absolute inset-0 flex items-center justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <p className="text-lg font-semibold text-muted-foreground">
              Paused
            </p>
          </motion.div>
        )}
      </div>

      <motion.div className="mt-10 text-center" layout>
        <AnimatePresence mode="wait">
          <motion.h2
            key={isPaused ? "paused" : state.phase}
            className="text-3xl font-bold uppercase tracking-[0.25em] text-foreground"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6 }}
            data-testid="text-phase"
          >
            {isPaused ? "" : state.phase === "inhale"
              ? (state.currentRound >= 2 ? "In" : "Inhale")
              : (state.currentRound >= 2 ? "Out" : "Exhale")}
          </motion.h2>
        </AnimatePresence>
      </motion.div>

      <div className="mt-8 w-full max-w-xs space-y-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Round: {formatTime(state.roundTimeRemaining)}</span>
          <span>Total: {formatTime(state.totalTimeRemaining)}</span>
        </div>
        <div
          className="relative h-3 w-full cursor-pointer group"
          data-testid="progress-session"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
            onSeek(pct);
          }}
        >
          <div className="absolute top-1/2 -translate-y-1/2 left-0 right-0 h-1.5 rounded-full bg-secondary overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-200 rounded-full"
              style={{ width: `${state.overallProgress}%` }}
            />
          </div>
          <div
            className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-primary opacity-0 group-hover:opacity-100 transition-opacity shadow-md"
            style={{ left: `calc(${state.overallProgress}% - 6px)` }}
          />
        </div>
      </div>

      <div className="mt-8 flex items-center gap-3">
        <Button
          variant="secondary"
          onClick={onTogglePause}
          data-testid="button-pause"
        >
          {isPaused ? (
            <Play className="w-4 h-4 mr-2" />
          ) : (
            <Pause className="w-4 h-4 mr-2" />
          )}
          {isPaused ? "Resume" : "Pause"}
        </Button>
        <Button
          variant="destructive"
          onClick={onStop}
          data-testid="button-stop"
        >
          <Square className="w-4 h-4 mr-2" />
          Stop
        </Button>
      </div>
    </motion.div>
  );
}

function SessionCompleteView({
  totalSets,
  onRestart,
}: {
  totalSets: number;
  onRestart: () => void;
}) {
  const totalMinutes = totalSets * 15;

  return (
    <motion.div
      className="min-h-screen flex flex-col items-center justify-center p-6 relative z-10"
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.6 }}
    >
      <motion.div
        className="w-20 h-20 rounded-full bg-primary/15 flex items-center justify-center mb-6"
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
      >
        <Check className="w-10 h-10 text-primary" />
      </motion.div>

      <motion.h2
        className="text-3xl font-bold mb-2"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.3 }}
        data-testid="text-complete"
      >
        Session Complete
      </motion.h2>

      <motion.p
        className="text-muted-foreground mb-8 text-center max-w-sm"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.4 }}
      >
        Well done. You've completed your breathwork practice.
      </motion.p>

      <motion.div
        className="grid grid-cols-3 gap-4 mb-10 w-full max-w-xs"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.5 }}
      >
        <div className="text-center p-3 rounded-md bg-card border border-border">
          <p className="text-2xl font-bold text-primary">{totalSets}</p>
          <p className="text-xs text-muted-foreground">
            Set{totalSets > 1 ? "s" : ""}
          </p>
        </div>
        <div className="text-center p-3 rounded-md bg-card border border-border">
          <p className="text-2xl font-bold text-primary">{totalSets * 3}</p>
          <p className="text-xs text-muted-foreground">Rounds</p>
        </div>
        <div className="text-center p-3 rounded-md bg-card border border-border">
          <p className="text-2xl font-bold text-primary">{totalMinutes}</p>
          <p className="text-xs text-muted-foreground">Minutes</p>
        </div>
      </motion.div>

      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.6 }}
      >
        <Button size="lg" onClick={onRestart} data-testid="button-restart">
          <RotateCcw className="w-4 h-4 mr-2" />
          Start New Session
        </Button>
      </motion.div>
    </motion.div>
  );
}

export default function Home() {
  const [mode, setMode] = useState<AppMode>("setup");
  const [voiceType, setVoiceType] = useState<VoiceType>("premade");
  const [voiceModel, setVoiceModel] = useState<VoiceModelId>("aura-athena-en");
  const [inhaleUrl, setInhaleUrl] = useState<string | null>(null);
  const [exhaleUrl, setExhaleUrl] = useState<string | null>(null);
  const [totalSets, setTotalSets] = useState(1);
  const [elapsed, setElapsed] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const prevPhaseRef = useRef<string>("");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef(0);
  const pausedElapsedRef = useRef(0);
  const ambientRef = useRef<AmbientSound | null>(null);

  const canStart = voiceType === "premade" || (!!inhaleUrl && !!exhaleUrl);

  const startSession = useCallback(() => {
    if (voiceType === "premade") {
      setActiveVoiceModel(voiceModel);
      warmupTTSCache(voiceModel);
    }
    setMode("session");
    setElapsed(0);
    setIsPaused(false);
    prevPhaseRef.current = "";
    startTimeRef.current = Date.now();
    pausedElapsedRef.current = 0;

    const ambient = new AmbientSound();
    ambient.fadeIn(5);
    ambientRef.current = ambient;
  }, [voiceType, voiceModel]);

  const stopSession = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    speechSynthesis.cancel();
    prevPhaseRef.current = "";
    ambientRef.current?.fadeOut(2);
    ambientRef.current = null;
    setMode("setup");
    setElapsed(0);
  }, []);

  const togglePause = useCallback(() => {
    setIsPaused((prev) => {
      if (prev) {
        startTimeRef.current = Date.now();
        pausedElapsedRef.current = elapsed;
        ambientRef.current?.resume();
        return false;
      }
      speechSynthesis.cancel();
      prevPhaseRef.current = "";
      ambientRef.current?.pause();
      return true;
    });
  }, [elapsed]);

  const seekTo = useCallback((progressPercent: number) => {
    const setDuration = ROUND_DURATION_MS * 3;
    const totalDuration = setDuration * totalSets;
    const newElapsed = Math.max(0, Math.min(totalDuration - 1, (progressPercent / 100) * totalDuration));
    setElapsed(newElapsed);
    pausedElapsedRef.current = newElapsed;
    startTimeRef.current = Date.now();
    prevPhaseRef.current = "";
  }, [totalSets]);

  useEffect(() => {
    if (mode !== "session" || isPaused) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    intervalRef.current = setInterval(() => {
      const now = Date.now();
      const newElapsed =
        pausedElapsedRef.current + (now - startTimeRef.current);
      setElapsed(newElapsed);

      const state = computeState(newElapsed, totalSets);

      if (state.complete) {
        clearInterval(intervalRef.current!);
        intervalRef.current = null;
        ambientRef.current?.fadeOut(5);
        ambientRef.current = null;
        setTimeout(() => setMode("complete"), 500);
        return;
      }

      if (state.phase !== prevPhaseRef.current) {
        prevPhaseRef.current = state.phase;
        if (voiceType === "premade") {
          const useShort = state.currentRound >= 2;
          playPreMadeVoice(
            state.phase === "inhale"
              ? (useShort ? "In" : "Inhale")
              : (useShort ? "Out" : "Exhale")
          );
        } else {
          const url =
            state.phase === "inhale" ? inhaleUrl : exhaleUrl;
          if (url) playCustomVoice(url);
        }
      }
    }, 50);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [mode, isPaused, totalSets, voiceType, inhaleUrl, exhaleUrl]);

  useEffect(() => {
    return () => {
      ambientRef.current?.stop();
    };
  }, []);

  const state =
    mode === "session" ? computeState(elapsed, totalSets) : null;

  return (
    <div className="min-h-screen bg-background relative">
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse at 50% 30%, hsl(175 55% 48% / 0.04), transparent 60%)",
        }}
      />

      <AnimatePresence mode="wait">
        {mode === "setup" && (
          <SetupView
            key="setup"
            voiceType={voiceType}
            setVoiceType={setVoiceType}
            voiceModel={voiceModel}
            setVoiceModel={setVoiceModel}
            inhaleUrl={inhaleUrl}
            exhaleUrl={exhaleUrl}
            setInhaleUrl={setInhaleUrl}
            setExhaleUrl={setExhaleUrl}
            totalSets={totalSets}
            setTotalSets={setTotalSets}
            canStart={canStart}
            onStart={startSession}
          />
        )}

        {mode === "session" && state && !state.complete && (
          <SessionView
            key="session"
            state={state as BreathingState}
            totalSets={totalSets}
            isPaused={isPaused}
            onTogglePause={togglePause}
            onStop={stopSession}
            onSeek={seekTo}
          />
        )}

        {mode === "complete" && (
          <SessionCompleteView
            key="complete"
            totalSets={totalSets}
            onRestart={() => setMode("setup")}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
