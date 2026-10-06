import { COIN_USD, MODEL_PRICES_USD_PER_MTOK } from "./defaults";

export type PricedTier = keyof typeof MODEL_PRICES_USD_PER_MTOK;

export type TokenCounts = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
};

/** Anthropic reports cached tokens separately from `input_tokens`; OpenAI includes them in it. */
const INPUT_INCLUDES_CACHE: Record<PricedTier, boolean> = {
  opus: false,
  sonnet: false,
  haiku: false,
  "openai-embedding": true,
};

/** Estimated API cost in USD (6 decimal places) from the planning price table. */
export function estimateCostUsd(tier: PricedTier, tokens: TokenCounts): number {
  const price = MODEL_PRICES_USD_PER_MTOK[tier];
  if (!price) return 0;
  const cacheRead = Math.max(0, tokens.cacheReadTokens ?? 0);
  const cacheWrite = Math.max(0, tokens.cacheWriteTokens ?? 0);
  const rawInput = Math.max(0, tokens.inputTokens);
  const input = INPUT_INCLUDES_CACHE[tier] ? Math.max(0, rawInput - cacheRead) : rawInput;
  const perToken = (perMTok: number) => perMTok / 1_000_000;
  const usd =
    input * perToken(price.inputPerMTok) +
    cacheRead * perToken(price.inputPerMTok * price.cacheReadFactor) +
    cacheWrite * perToken(price.inputPerMTok * price.cacheWriteFactor) +
    Math.max(0, tokens.outputTokens) * perToken(price.outputPerMTok);
  return roundUsd(usd);
}

export function roundUsd(usd: number): number {
  return Math.round(usd * 1_000_000) / 1_000_000;
}

/** Coins that an API cost corresponds to (for re-measuring action costs). */
export function usdToCoins(usd: number): number {
  return usd / COIN_USD;
}
