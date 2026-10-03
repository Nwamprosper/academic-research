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
  const heardRef = useRef(false);
  const keepRef = useRef(false);

  useEffect(() => () => recognitionRef.current?.abort(), []);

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

  const start = useCallback(() => {
    const Ctor = recognitionConstructor();
    if (!Ctor) {
      setError(VOICE_COPY.unsupported);
      return;
    }
    if (recognitionRef.current) return;

    const recognition = new Ctor();
    recognition.lang = navigator.language || "en-GB";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    baseRef.current = valueRef.current;
    heardRef.current = false;
    keepRef.current = false;

    recognition.onresult = (event) => {
      let spoken = "";
      for (let i = 0; i < event.results.length; i++) spoken += ` ${event.results[i][0]?.transcript ?? ""}`;
      let next = joinDictation(baseRef.current, spoken);
      if (maxLength) next = next.slice(0, maxLength);
      heardRef.current = true;
      onChangeRef.current(next);
    };
    recognition.onerror = (event) => {
      if (event.error === "aborted") return;
      setError(VOICE_COPY.errors[ERROR_KEYS[event.error] ?? "generic"]);
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setStatus(heardRef.current && !keepRef.current ? "review" : "idle");
    };

    recognitionRef.current = recognition;
    setError(null);
    setStatus("listening");
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setStatus("idle");
      setError(VOICE_COPY.errors.generic);
    }
  }, [maxLength]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  /** Keeps the current text (also used when the form is submitted mid-review). */
  const accept = useCallback(() => {
    keepRef.current = true;
    recognitionRef.current?.stop();
    setStatus("idle");
  }, []);

  const discard = useCallback(() => {
    keepRef.current = true;
    recognitionRef.current?.abort();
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
