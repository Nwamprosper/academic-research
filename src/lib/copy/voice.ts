export const VOICE_COPY = {
  start: "Start voice input",
  stop: "Stop voice input",
  listening: "Listening…",
  accept: "Keep the dictated text",
  discard: "Discard the dictated text and restore the previous text",
  acceptShort: "Keep",
  discardShort: "Discard",
  reviewHint: "Review or edit the dictated text, then submit when ready.",
  unsupported: "Voice input is not available in this browser. Please try Chrome, Edge or Safari.",
  errors: {
    denied: "Microphone access was declined. Please allow it in your browser settings to use voice input.",
    noSpeech: "No speech was detected. Please try again.",
    network: "Voice input could not reach the speech service. Please check your connection and try again.",
    noMicrophone: "No microphone was found. Please connect one and try again.",
    language: "Voice input does not support this browser language.",
    generic: "Voice input stopped unexpectedly. Please try again.",
  },
};

export type VoiceErrorKey = keyof typeof VOICE_COPY.errors;
