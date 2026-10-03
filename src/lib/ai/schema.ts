import { z } from "zod";
import { AIOutputError } from "./errors";

type JsonObject = Record<string, unknown>;

const UNSUPPORTED_KEYWORDS = new Set([
  "$schema",
  "$id",
  "minLength",
  "maxLength",
  "pattern",
  "format",
  "minItems",
  "maxItems",
  "uniqueItems",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "default",
  "examples",
]);

function strictify(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strictify);
  if (!node || typeof node !== "object") return node;
  const out: JsonObject = {};
  for (const [key, value] of Object.entries(node as JsonObject)) {
    if ((key === "properties" || key === "$defs") && value && typeof value === "object") {
      out[key] = Object.fromEntries(Object.entries(value as JsonObject).map(([k, v]) => [k, strictify(v)]));
      continue;
    }
    if (UNSUPPORTED_KEYWORDS.has(key)) continue;
    out[key] = strictify(value);
  }
  if (out.type === "object" && out.properties && typeof out.properties === "object") {
    out.additionalProperties = false;
    out.required = Object.keys(out.properties as JsonObject);
  }
  return out;
}

/**
 * Zod schema to the JSON Schema subset accepted by both Anthropic structured outputs and
 * OpenAI strict mode: every property required, no additional properties, and no length or
 * range keywords (Zod re-checks those after parsing).
 */
export function toProviderJsonSchema(schema: z.ZodType): JsonObject {
  return strictify(z.toJSONSchema(schema, { target: "draft-2020-12", unrepresentable: "any" })) as JsonObject;
}

function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1] : trimmed;
}

export function parseStructuredOutput<T>(text: string, schema: z.ZodType<T>): T {
  let raw: unknown;
  try {
    raw = JSON.parse(stripCodeFence(text));
  } catch {
    throw new AIOutputError("invalid_json", "The model returned output that is not valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
    throw new AIOutputError("schema_mismatch", "The model output did not match the expected structure.", issues);
  }
  return parsed.data;
}
