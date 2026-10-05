import { MATERIALS_COPY } from "@/lib/copy/materials";

/** What blocks the materials page's final buttons (null: the student has given something to write from). */
export function materialsProblem(input: { readyFiles: number; processingFiles: number; description: string }): string | null {
  if (input.readyFiles > 0 || input.description.trim()) return null;
  return input.processingFiles > 0 ? MATERIALS_COPY.stillPreparing : MATERIALS_COPY.needMaterials;
}
