/**
 * Signed-out fallback for the prompt state, kept in this browser's local storage. Nothing is written until
 * the visitor acts (turns prompts off or taps "Not now"), and it holds no identifier, only these fields.
 */
export const LOCAL_PROMPT_KEY = "libresci-prompts";

export type LocalPromptState = { promptsOff: boolean; dismissals: number; lastPromptAt: number | null };

export const EMPTY_LOCAL_STATE: LocalPromptState = { promptsOff: false, dismissals: 0, lastPromptAt: null };

/** Reads a stored value defensively: anything malformed counts as no state. */
export function parseLocalState(raw: string | null): LocalPromptState {
  if (!raw) return { ...EMPTY_LOCAL_STATE };
  try {
    const v = JSON.parse(raw) as Partial<LocalPromptState>;
    return {
      promptsOff: v.promptsOff === true,
      dismissals: Number.isInteger(v.dismissals) && (v.dismissals as number) >= 0 ? Math.min(v.dismissals as number, 99) : 0,
      lastPromptAt: typeof v.lastPromptAt === "number" && Number.isFinite(v.lastPromptAt) ? v.lastPromptAt : null,
    };
  } catch {
    return { ...EMPTY_LOCAL_STATE };
  }
}

export function readLocalState(): LocalPromptState {
  try {
    return parseLocalState(window.localStorage.getItem(LOCAL_PROMPT_KEY));
  } catch {
    return { ...EMPTY_LOCAL_STATE };
  }
}

export function writeLocalState(patch: Partial<LocalPromptState>): LocalPromptState {
  const next = { ...readLocalState(), ...patch };
  try {
    window.localStorage.setItem(LOCAL_PROMPT_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked (private mode or full): the prompt simply follows the defaults.
  }
  return next;
}

/** Quiet mode for a signed-out visitor. */
export function setLocalQuietMode(on: boolean): LocalPromptState {
  return writeLocalState({ promptsOff: on });
}
