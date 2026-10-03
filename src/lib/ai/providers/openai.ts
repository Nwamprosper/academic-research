import "server-only";
import OpenAI from "openai";
import { AIConfigError, AIProviderError } from "../errors";
import { API_KEY_ENV } from "../models";
import type { ProviderAdapter, ProviderEvent, ProviderRequest, TokenUsage } from "../types";

type CreateParams = OpenAI.Responses.ResponseCreateParamsStreaming;

let cached: { key: string; client: OpenAI } | null = null;

export function getOpenAIClient(): OpenAI {
  const key = process.env[API_KEY_ENV.openai]?.trim();
  if (!key) throw new AIConfigError(API_KEY_ENV.openai);
  if (cached?.key !== key) {
    cached = { key, client: new OpenAI({ apiKey: key, maxRetries: 3, timeout: 120 * 1000 }) };
  }
  return cached.client;
}

/** OpenAI caches stable prompt prefixes automatically, so the source context goes first. */
export function buildOpenAIParams(request: ProviderRequest): CreateParams {
  if (request.images?.length) throw new AIProviderError("openai", "image input is not routed to openai");
  const rest = [...request.messages];
  const input: { role: "user" | "assistant"; content: string }[] = [];
  if (request.context) {
    const first = rest[0]?.role === "user" ? rest.shift()!.content : "";
    input.push({ role: "user", content: first ? `${request.context}\n\n${first}` : request.context });
  }
  for (const message of rest) input.push({ role: message.role, content: message.content });

  return {
    model: request.model,
    instructions: request.systemData ? `${request.system}\n\n${request.systemData}` : request.system,
    input,
    max_output_tokens: request.maxTokens,
    store: false,
    stream: true,
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
    ...(request.effort ? { reasoning: { effort: request.effort } } : {}),
    ...(request.jsonSchema
      ? {
          text: {
            format: {
              type: "json_schema" as const,
              name: request.jsonSchema.name,
              description: request.jsonSchema.description,
              schema: request.jsonSchema.schema,
              strict: true,
            },
          },
        }
      : {}),
  };
}

function usageOf(response: OpenAI.Responses.Response | undefined): TokenUsage {
  const usage = response?.usage;
  return {
    inputTokens: usage?.input_tokens ?? 0,
    outputTokens: usage?.output_tokens ?? 0,
    cacheReadTokens: usage?.input_tokens_details?.cached_tokens ?? 0,
    cacheWriteTokens: 0,
  };
}

export const openaiAdapter: ProviderAdapter = {
  provider: "openai",
  async *stream(request: ProviderRequest): AsyncIterable<ProviderEvent> {
    const client = getOpenAIClient();
    const events = await client.responses.create(buildOpenAIParams(request), { signal: request.signal });

    let text = "";
    let refused = false;
    let response: OpenAI.Responses.Response | undefined;

    for await (const event of events) {
      switch (event.type) {
        case "response.output_text.delta":
          text += event.delta;
          yield { type: "delta", text: event.delta };
          break;
        case "response.refusal.delta":
          refused = true;
          break;
        case "response.completed":
        case "response.incomplete":
          response = event.response;
          break;
        case "response.failed":
          throw new AIProviderError("openai", "openai response failed", {
            retryable: true,
            cause: event.response.error?.code,
          });
        case "error":
          throw new AIProviderError("openai", "openai stream error", { cause: event.code });
      }
    }

    const truncated = response?.status === "incomplete" && response.incomplete_details?.reason === "max_output_tokens";
    yield {
      type: "final",
      final: {
        text,
        model: response?.model ?? request.model,
        usage: usageOf(response),
        stopReason: truncated ? "max_tokens" : (response?.status ?? null),
        truncated,
        refused,
      },
    };
  },
};
