/** ~4 characters per token for English prose; used for chunk sizing and context budgets. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
