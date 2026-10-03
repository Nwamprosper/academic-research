import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { AIConfigError } from "../errors";
import { API_KEY_ENV } from "../models";
import type { ProviderAdapter, ProviderEvent, ProviderRequest } from "../types";

type StreamParams = Parameters<Anthropic["messages"]["stream"]>[0];
type MessageParam = StreamParams["messages"][number];
type TextBlock = { type: "text"; text: string; cache_control?: { type: "ephemeral" } };

let cached: { key: string; client: Anthropic } | null = null;

function getClient(): Anthropic {
  const key = process.env[API_KEY_ENV.anthropic]?.trim();
  if (!key) throw new AIConfigError(API_KEY_ENV.anthropic);
  if (cached?.key !== key) {
    cached = { key, client: new Anthropic({ apiKey: key, maxRetries: 3, timeout: 10 * 60 * 1000 }) };
  }
  return cached.client;
}

/**
 * System prompt and source context each get a cache breakpoint, so repeated calls over the
 * same picks (summaries of several formats, follow-up Q&A, edits) reuse the cached prefix.
 * Blocks below the model's minimum cacheable length are simply not cached.
 */
export function buildAnthropicParams(request: ProviderRequest): StreamParams {
  const system: TextBlock[] = [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }];

  const rest = [...request.messages];
  const messages: MessageParam[] = [];
  if (request.context) {
    const content: TextBlock[] = [{ type: "text", text: request.context, cache_control: { type: "ephemeral" } }];
    if (rest[0]?.role === "user") content.push({ type: "text", text: rest.shift()!.content });
    messages.push({ role: "user", content });
  }
  for (const message of rest) messages.push({ role: message.role, content: message.content });

  const outputConfig: NonNullable<StreamParams["output_config"]> = {};
  if (request.effort) outputConfig.effort = request.effort;
  if (request.jsonSchema) outputConfig.format = { type: "json_schema", schema: request.jsonSchema.schema };

  return {
    model: request.model,
    max_tokens: request.maxTokens,
    system,
    messages,
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
    ...(Object.keys(outputConfig).length ? { output_config: outputConfig } : {}),
  };
}

export const anthropicAdapter: ProviderAdapter = {
  provider: "anthropic",
  async *stream(request: ProviderRequest): AsyncIterable<ProviderEvent> {
    const client = getClient();
    const stream = client.messages.stream(buildAnthropicParams(request), { signal: request.signal });

    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        yield { type: "delta", text: event.delta.text };
      }
    }

    const message = await stream.finalMessage();
    const text = message.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("");
    yield {
      type: "final",
      final: {
        text,
        model: message.model,
        usage: {
          inputTokens: message.usage.input_tokens ?? 0,
          outputTokens: message.usage.output_tokens ?? 0,
          cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
        },
        stopReason: message.stop_reason ?? null,
        truncated: message.stop_reason === "max_tokens",
        refused: message.stop_reason === "refusal",
      },
    };
  },
};
