"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { VOICE_COPY, type VoiceErrorKey } from "@/lib/copy/voice";

/** Minimal Web Speech API types; the DOM library does not ship the (prefixed) constructor. */
type RecognitionAlternative = { transcript: string };
type RecognitionResult = { isFinal: boolean; length: number; [index: number]: RecognitionAlternative };
type RecognitionEvent = { resultIndex: number; results: { length: number; [index: number]: RecognitionResult } };
type RecognitionErrorEvent = { error: string };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noopSubscribe = () => () => {};

const ERROR_KEYS: Record<string, VoiceErrorKey> = {
  "not-allowed": "denied",
  "service-not-allowed": "denied",
  "no-speech": "noSpeech",
  network: "network",
  "audio-capture": "noMicrophone",
  "language-not-supported": "language",
};

export type DictationStatus = "idle" | "listening" | "review";

/** Appends dictated words to the text that was in the field before recording. */
export function joinDictation(base: string, spoken: string) {
  const words = spoken.replace(/\s+/g, " ").trim();
  if (!words) return base;
  if (!base.trim()) return words;
  return /\s$/.test(base) ? base + words : `${base} ${words}`;
}

/**
 * The finished and in-progress text of one recognition session. Some browsers (Chrome on Android) repeat
 * the whole phrase so far in every final result; a result that extends the text already heard replaces it.
 */
export function sessionTranscript(results: ArrayLike<{ isFinal: boolean; transcript: string }>): { final: string; interim: string } {
  let final = "";
  let interim = "";
  for (let i = 0; i < results.length; i++) {
    const text = results[i].transcript.replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (!results[i].isFinal) {
      interim = joinDictation(interim, text);
      continue;
    }
    const lower = text.toLowerCase();
    const heard = final.toLowerCase();
    if (heard && lower.startsWith(heard)) final = text;
    else if (!heard.endsWith(lower)) final = joinDictation(final, text);
  }
  return { final, interim };
}

/** A session that ends sooner than this after starting counts towards the restart limit. */
const QUICK_END_MS = 1_000;
const MAX_QUICK_RESTARTS = 4;

export type Dictation = ReturnType<typeof useDictation>;

/**
 * Live dictation into a controlled text field with the Web Speech API.
 * Interim results are written into the field as the user speaks; nothing is ever submitted.
 * After recording the caller shows Keep / Discard; Discard restores the text from before recording.
 */
export function useDictation({
  value,
  onChange,
  maxLength,
  inputRef,
}: {
  value: string;
  onChange: (next: string) => void;
  maxLength?: number;
  inputRef?: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
}) {
  /** null until hydrated, then whether the browser offers speech recognition. */
  const supported = useSyncExternalStore(noopSubscribe, () => recognitionConstructor() !== null, () => null);
  const [status, setStatus] = useState<DictationStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
  });

  const recognitionRef = useRef<Recognition | null>(null);
  const baseRef = useRef("");
  /** Words finished in earlier sessions of this recording (the browser ends sessions on its own). */
  const committedRef = useRef("");
  const sessionRef = useRef({ final: "", interim: "" });
  const wantRef = useRef(false);
  const heardRef = useRef(false);
  const keepRef = useRef(false);
  const quickEndsRef = useRef(0);

  useEffect(
    () => () => {
      wantRef.current = false;
      recognitionRef.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 6_000);
    return () => clearTimeout(timer);
  }, [error]);

  const focusInput = useCallback(() => {
    const input = inputRef?.current;
    if (!input) return;
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [inputRef]);

  /** Writes base + finished words + the phrase in progress into the field, keeping its end in view. */
  const render = useCallback(() => {
    const { final, interim } = sessionRef.current;
    let next = joinDictation(joinDictation(joinDictation(baseRef.current, committedRef.current), final), interim);
    if (maxLength) next = next.slice(0, maxLength);
    onChangeRef.current(next);
    const input = inputRef?.current;
    if (input && "scrollHeight" in input) requestAnimationFrame(() => (input.scrollTop = input.scrollHeight));
  }, [maxLength, inputRef]);

  /** Moves the finished (and any unfinished) words of the ended session into the committed text. */
  const commitSession = useCallback(() => {
    const { final, interim } = sessionRef.current;
    committedRef.current = joinDictation(joinDictation(committedRef.current, final), interim);
    sessionRef.current = { final: "", interim: "" };
  }, []);

  const finish = useCallback(() => {
    recognitionRef.current = null;
    wantRef.current = false;
    setStatus(heardRef.current && !keepRef.current ? "review" : "idle");
  }, []);

  const start = useCallback(() => {
    const Ctor = recognitionConstructor();
    if (!Ctor) {
      setError(VOICE_COPY.unsupported);
      return;
    }
    if (recognitionRef.current) return;

    /** One recognition session; the browser ends sessions on pauses, so a new one starts while recording. */
    function listen(Recogniser: RecognitionConstructor) {
      const recognition = new Recogniser();
      recognition.lang = navigator.language || "en-GB";
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      const startedAt = Date.now();

      recognition.onresult = (event) => {
        const results = Array.from({ length: event.results.length }, (_, i) => ({
          isFinal: event.results[i].isFinal,
          transcript: event.results[i][0]?.transcript ?? "",
        }));
        sessionRef.current = sessionTranscript(results);
        if (sessionRef.current.final || sessionRef.current.interim) heardRef.current = true;
        render();
      };
      recognition.onerror = (event) => {
        // Silence and aborts end the session quietly; it restarts while the user is still recording.
        if (event.error === "aborted" || event.error === "no-speech") return;
        wantRef.current = false;
        setError(VOICE_COPY.errors[ERROR_KEYS[event.error] ?? "generic"]);
      };
      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return;
        commitSession();
        render();
        quickEndsRef.current = Date.now() - startedAt < QUICK_END_MS ? quickEndsRef.current + 1 : 0;
        if (wantRef.current && quickEndsRef.current <= MAX_QUICK_RESTARTS) {
          try {
            listen(Recogniser);
            return;
          } catch {
            setError(VOICE_COPY.errors.generic);
          }
        }
        finish();
      };

      recognitionRef.current = recognition;
      recognition.start();
    }

    baseRef.current = valueRef.current;
    committedRef.current = "";
    sessionRef.current = { final: "", interim: "" };
    heardRef.current = false;
    keepRef.current = false;
    quickEndsRef.current = 0;
    wantRef.current = true;
    setError(null);
    setStatus("listening");
    try {
      listen(Ctor);
    } catch {
      recognitionRef.current = null;
      wantRef.current = false;
      setStatus("idle");
      setError(VOICE_COPY.errors.generic);
    }
  }, [commitSession, finish, render]);

  const stop = useCallback(() => {
    wantRef.current = false;
    recognitionRef.current?.stop();
  }, []);

  /** Keeps the current text (also used when the form is submitted mid-review). */
  const accept = useCallback(() => {
    keepRef.current = true;
    wantRef.current = false;
    recognitionRef.current?.stop();
    setStatus("idle");
  }, []);

  const discard = useCallback(() => {
    keepRef.current = true;
    wantRef.current = false;
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    recognition?.abort();
    onChangeRef.current(baseRef.current);
    setStatus("idle");
    requestAnimationFrame(focusInput);
  }, [focusInput]);

  const acceptAndFocus = useCallback(() => {
    accept();
    requestAnimationFrame(focusInput);
  }, [accept, focusInput]);

  return {
    supported,
    status,
    listening: status === "listening",
    error,
    start,
    stop,
    toggle: status === "listening" ? stop : start,
    accept,
    acceptAndFocus,
    discard,
    clearError: () => setError(null),
  };
}
