import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_LOCAL_STATE, LOCAL_PROMPT_KEY, parseLocalState, readLocalState, setLocalQuietMode, writeLocalState } from "../local-state";
import { planTag, regionTag } from "../tags";

describe("internal plan and region tags", () => {
  it("names international tiers, groups other paid access as packages", () => {
    expect(planTag("paid", "intl_pro")).toBe("pro");
    expect(planTag("paid", "intl_student")).toBe("student");
    expect(planTag("paid", null)).toBe("package");
    expect(planTag("free", null)).toBe("free");
  });

  it("keeps known regions and marks the rest unknown", () => {
    expect(regionTag("NG")).toBe("NG");
    expect(regionTag("INTL")).toBe("INTL");
    expect(regionTag(null)).toBe("unknown");
    expect(regionTag("GB")).toBe("unknown");
  });
});

describe("signed-out prompt state", () => {
  it("treats missing or malformed storage as no state", () => {
    expect(parseLocalState(null)).toEqual(EMPTY_LOCAL_STATE);
    expect(parseLocalState("not json")).toEqual(EMPTY_LOCAL_STATE);
    expect(parseLocalState(JSON.stringify({ promptsOff: "yes", dismissals: -2, lastPromptAt: "soon" }))).toEqual(EMPTY_LOCAL_STATE);
  });

  it("keeps only the known fields", () => {
    const parsed = parseLocalState(JSON.stringify({ promptsOff: true, dismissals: 2, lastPromptAt: 1700000000000, email: "a@b.c" }));
    expect(parsed).toEqual({ promptsOff: true, dismissals: 2, lastPromptAt: 1700000000000 });
  });

  describe("in a browser", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };

    afterEach(() => {
      store.clear();
      vi.unstubAllGlobals();
    });

    it("writes nothing until the visitor acts, then remembers Quiet mode", () => {
      vi.stubGlobal("window", { localStorage: storage });
      expect(readLocalState()).toEqual(EMPTY_LOCAL_STATE);
      expect(store.size).toBe(0);
      setLocalQuietMode(true);
      expect(JSON.parse(store.get(LOCAL_PROMPT_KEY)!)).toEqual({ promptsOff: true, dismissals: 0, lastPromptAt: null });
      writeLocalState({ dismissals: 1 });
      expect(readLocalState()).toEqual({ promptsOff: true, dismissals: 1, lastPromptAt: null });
    });

    it("falls back to defaults when storage is blocked", () => {
      vi.stubGlobal("window", {
        localStorage: {
          getItem: () => {
            throw new Error("blocked");
          },
          setItem: () => {
            throw new Error("blocked");
          },
        },
      });
      expect(readLocalState()).toEqual(EMPTY_LOCAL_STATE);
      expect(setLocalQuietMode(true).promptsOff).toBe(true);
    });
  });
});
