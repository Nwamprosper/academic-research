/** When the inline "Optional instructions" area closes. Its contents are kept; only the area is hidden. */

export function closesOnKey(open: boolean, key: string): boolean {
  return open && key === "Escape";
}

/**
 * A pointer press closes the inline area on wide screens when it lands outside the area and its toggle,
 * and outside any dialog (upgrade screen, add-materials dialog), which renders in a portal.
 * On narrow screens the area is a bottom sheet with its own overlay.
 */
export function closesOnPointer(state: { open: boolean; wide: boolean; insidePanel: boolean; insideToggle: boolean; insideDialog: boolean }): boolean {
  return state.open && state.wide && !state.insidePanel && !state.insideToggle && !state.insideDialog;
}
