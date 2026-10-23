import "server-only";
import { AIOutputError, toProviderError, type AIProvider } from "./errors";
import { resolveRoute, supportsEffort, supportsTemperature } from "./models";
import { anthropicAdapter } from "./providers/anthropic";
import { openaiAdapter } from "./providers/openai";
import { parseStructuredOutput, toProviderJsonSchema } from "./schema";
import type {
  GenerateInput,
  GenerateResult,
  GenerationStream,
  ProviderAdapter,
  ProviderFinal,
  ProviderRequest,
} from "./types";

export type GenerateOptions = {
  /** Test seam: replace the network-backed adapters. */
  adapters?: Partial<Record<AIProvider, ProviderAdapter>>;
};

const DEFAULT_ADAPTERS: Record<AIProvider, ProviderAdapter> = {
  anthropic: anthropicAdapter,
  openai: openaiAdapter,
};

export function buildProviderRequest(input: GenerateInput<unknown>): { provider: AIProvider; request: ProviderRequest } {
  const route = resolveRoute(input.task);
  const maxTokens = Math.max(1, Math.min(input.maxTokens ?? route.maxTokens, route.maxTokens * 2));
  const effort = route.effort && supportsEffort(route.provider, route.model) ? route.effort : undefined;

  return {
    provider: route.provider,
    request: {
      model: route.model,
      system: input.system,
      ...(input.systemData ? { systemData: input.systemData } : {}),
      context: input.context,
      messages: input.messages,
      ...(input.images?.length ? { images: input.images } : {}),
      maxTokens,
      temperature: supportsTemperature(route.provider, route.model) ? route.temperature : undefined,
      effort,
      jsonSchema: input.schema
        ? {
            name: input.schema.name,
            description: input.schema.description,
            schema: toProviderJsonSchema(input.schema.schema),
          }
        : undefined,
      signal: input.signal,
    },
  };
}

function finish<T>(
  input: GenerateInput<T>,
  provider: AIProvider,
  final: ProviderFinal,
  startedAt: number,
): GenerateResult<T> {
  if (final.refused) throw new AIOutputError("refused", "The model declined to answer this request.");
  if (final.truncated && input.schema) {
    throw new AIOutputError("truncated", "The structured output was cut off at the token limit.");
  }
  if (!final.text.trim()) throw new AIOutputError("empty", "The model returned an empty response.");

  return {
    task: input.task,
    provider,
    model: final.model,
    text: final.text,
    data: input.schema && input.parseOutput !== false ? parseStructuredOutput(final.text, input.schema.schema) : undefined,
    usage: final.usage,
    stopReason: final.stopReason,
    truncated: final.truncated || final.stopReason === "max_tokens",
    latencyMs: Date.now() - startedAt,
  };
}

function logOutcome(fields: Record<string, unknown>, failed: boolean) {
  const line = JSON.stringify({ event: "ai.generate", ...fields });
  if (failed) console.warn(line);
  else console.info(line);
}

function run<T>(input: GenerateInput<T>, options: GenerateOptions): GenerationStream<T> {
  const queue: string[] = [];
  let done = false;
  let failure: unknown;
  let wake: (() => void) | null = null;
  const signal = () => {
    const w = wake;
    wake = null;
    w?.();
  };

  const startedAt = Date.now();
  let provider: AIProvider = "anthropic";
  let model = "";

  const result = (async (): Promise<GenerateResult<T>> => {
    try {
      const built = buildProviderRequest(input as GenerateInput<unknown>);
      provider = built.provider;
      model = built.request.model;
      const adapter = options.adapters?.[provider] ?? DEFAULT_ADAPTERS[provider];

      let final: ProviderFinal | undefined;
      for await (const event of adapter.stream(built.request)) {
        if (event.type === "delta") {
          queue.push(event.text);
          signal();
        } else {
          final = event.final;
        }
      }
      if (!final) throw new AIOutputError("empty", "The provider stream ended without a final message.");

      const outcome = finish(input, provider, final, startedAt);
      logOutcome(
        {
          task: input.task,
          provider,
          model: outcome.model,
          latencyMs: outcome.latencyMs,
          usage: outcome.usage,
          stopReason: outcome.stopReason,
        },
        false,
      );
      return outcome;
    } catch (error) {
      const wrapped = toProviderError(provider, error);
      failure = wrapped;
      logOutcome(
        {
          task: input.task,
          provider,
          model,
          latencyMs: Date.now() - startedAt,
          error: wrapped.code,
          status: "status" in wrapped ? wrapped.status : undefined,
        },
        true,
      );
      throw wrapped;
    } finally {
      done = true;
      signal();
    }
  })();
  result.catch(() => {});

  async function* iterate(): AsyncGenerator<string> {
    while (true) {
      if (queue.length) {
        yield queue.shift()!;
        continue;
      }
      if (done) {
        if (failure) throw failure;
        return;
      }
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
  }

  return {
    result,
    [Symbol.asyncIterator]: iterate,
    toReadableStream() {
      const encoder = new TextEncoder();
      const iterator = iterate();
      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            const { value, done: finished } = await iterator.next();
            if (finished) controller.close();
            else controller.enqueue(encoder.encode(value));
          } catch (error) {
            controller.error(error);
          }
        },
        async cancel() {
          await iterator.return(undefined);
        },
      });
    },
  };
}

/**
 * One entry point for every text/structured generation. The task picks the provider, model,
 * token cap and sampling settings (see `models.ts`); callers never pass a model id.
 *
 * - `stream: true` returns an async iterable of text deltas plus a `result` promise.
 * - Otherwise resolves to the final result. With `schema`, `data` is validated by Zod.
 */
export function generate<T = unknown>(
  input: GenerateInput<T> & { stream: true },
  options?: GenerateOptions,
): GenerationStream<T>;
export function generate<T = unknown>(
  input: GenerateInput<T> & { stream?: false },
  options?: GenerateOptions,
): Promise<GenerateResult<T>>;
export function generate<T = unknown>(
  input: GenerateInput<T> & { stream?: boolean },
  options: GenerateOptions = {},
): GenerationStream<T> | Promise<GenerateResult<T>> {
  const stream = run(input, options);
  return input.stream ? stream : stream.result;
}
