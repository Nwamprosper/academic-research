import type { ReasonCode, WalletSummary } from "./types";

/** The plan or coins do not allow the request; `message` is safe to show. */
export class GateError extends Error {
  constructor(
    readonly reason: ReasonCode,
    message: string,
    readonly wallet: WalletSummary | null = null,
  ) {
    super(message);
  }
}
