import { describe, expect, it } from "vitest";
import { LEGAL_DRAFTS } from "../drafts";
import { acceptanceState, legalAnchor, type ActiveDoc } from "../acceptance";

const terms1: ActiveDoc = { id: "t1", type: "terms", version: "1.0", material: true };
const privacy1: ActiveDoc = { id: "p1", type: "privacy", version: "1.0", material: true };

describe("acceptance", () => {
  it("asks a new account to accept both documents", () => {
    const state = acceptanceState([terms1, privacy1], []);
    expect(state.pending.map((d) => d.id)).toEqual(["t1", "p1"]);
    expect(state.reaccept).toBe(false);
  });

  it("lets an account that accepted the active versions through", () => {
    const records = [
      { documentId: "t1", documentType: "terms" },
      { documentId: "p1", documentType: "privacy" },
    ];
    expect(acceptanceState([terms1, privacy1], records).pending).toEqual([]);
  });

  it("asks again after a material new version, and says it was updated", () => {
    const terms2 = { id: "t2", type: "terms", version: "2.0", material: true };
    const state = acceptanceState([terms2, privacy1], [
      { documentId: "t1", documentType: "terms" },
      { documentId: "p1", documentType: "privacy" },
    ]);
    expect(state.pending.map((d) => d.id)).toEqual(["t2"]);
    expect(state.reaccept).toBe(true);
  });

  it("does not ask again for a minor version", () => {
    const terms11 = { id: "t11", type: "terms", version: "1.1", material: false };
    expect(acceptanceState([terms11], [{ documentId: "t1", documentType: "terms" }]).pending).toEqual([]);
    expect(acceptanceState([terms11], []).pending.map((d) => d.id)).toEqual(["t11"]);
  });
});

describe("legal anchors", () => {
  it("gives the acceptable-use section the anchor the integrity reminder links to", () => {
    expect(legalAnchor("3. Acceptable use and academic integrity")).toBe("acceptable-use");
    expect(LEGAL_DRAFTS.terms.body).toMatch(/^## 3\. Acceptable use/m);
  });
});
