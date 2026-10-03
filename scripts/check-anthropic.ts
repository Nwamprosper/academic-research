/**
 * Checks the Anthropic key and the configured Claude model ids without printing any secret: whether a
 * key is present, the model ids the key can use, whether the configured Opus / Sonnet ids are among
 * them, and one minimal Sonnet call (20 output tokens).
 *   npx tsx --conditions=react-server scripts/check-anthropic.ts
 */
import "dotenv/config";
import Anthropic from "@anthropic-ai/sdk";
import { DEFAULT_MODELS, MODEL_ENV, type ModelTier } from "@/lib/ai/models";

const MODEL_ID = /^claude-[a-z0-9.-]+$/i;

/** Configured id for a tier. An override that is not a plausible model id is never printed. */
function configured(tier: ModelTier): { id: string; note: string | null } {
  const raw = process.env[MODEL_ENV[tier]]?.trim();
  if (!raw) return { id: DEFAULT_MODELS[tier], note: null };
  if (MODEL_ID.test(raw)) return { id: raw, note: `from ${MODEL_ENV[tier]}` };
  const looksLikeKey = raw.startsWith("sk-");
  return {
    id: DEFAULT_MODELS[tier],
    note: `${MODEL_ENV[tier]} is set but is not a model id${looksLikeKey ? " (it looks like an API key: clear it)" : ""}; checking the default instead`,
  };
}

function describeError(error: unknown): string {
  if (error instanceof Anthropic.APIError) return `${error.constructor.name} (status ${error.status ?? "unknown"})`;
  return error instanceof Error ? error.name : "UnknownError";
}

async function main() {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  console.info(`ANTHROPIC_API_KEY present: ${Boolean(key)}`);
  if (!key) {
    console.info("No key set: nothing else to check.");
    return;
  }
  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 60_000 });

  const ids: string[] = [];
  try {
    for await (const model of client.models.list({ limit: 100 })) ids.push(model.id);
  } catch (error) {
    console.info(`Models API failed: ${describeError(error)}`);
    process.exitCode = 1;
    return;
  }
  console.info(`Model ids available (${ids.length}, newest first):`);
  for (const id of ids) console.info(`  ${id}`);

  const chosen: Partial<Record<"opus" | "sonnet", string>> = {};
  for (const tier of ["opus", "sonnet"] as const) {
    const { id, note } = configured(tier);
    const found = ids.includes(id);
    console.info(`Configured ${tier}: ${id}${note ? ` [${note}]` : ""} -> in list: ${found}`);
    const newest = ids.find((m) => m.toLowerCase().includes(tier));
    if (!found) console.info(`  Newest ${tier} in list: ${newest ?? "none"}`);
    chosen[tier] = found ? id : newest;
  }

  const sonnet = chosen.sonnet;
  if (!sonnet) {
    console.info("Test call skipped: no Sonnet model available.");
    process.exitCode = 1;
    return;
  }
  try {
    const message = await client.messages.create({
      model: sonnet,
      max_tokens: 20,
      messages: [{ role: "user", content: "Reply with the word ready." }],
    });
    const text = message.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    console.info(`Test call: success (model ${message.model}, reply ${JSON.stringify(text.slice(0, 40))})`);
  } catch (error) {
    console.info(`Test call: failure (model ${sonnet}, ${describeError(error)})`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`check-anthropic failed: ${describeError(error)}`);
  process.exit(1);
});
