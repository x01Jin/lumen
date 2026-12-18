import type { ProxyResponse, VerifySourceResult } from '../platform/types';
import { isConfirmedChallengeResponse } from './source-response';

export const CHALLENGE_RETRY_COOLDOWN_MS = 5 * 60 * 1000;

function originOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? parsed.origin
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Remember origins where verification did not help. This prevents a source
 * that still challenges its HTTP requests from reopening a window on every
 * retry or background request.
 */
export class OriginVerificationCooldown {
  private readonly blockedUntil = new Map<string, number>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly cooldownMs = CHALLENGE_RETRY_COOLDOWN_MS
  ) {}

  canAttempt(url: string | undefined): boolean {
    const origin = originOf(url);
    if (!origin) return false;
    const until = this.blockedUntil.get(origin);
    if (until === undefined) return true;
    if (this.now() >= until) {
      this.blockedUntil.delete(origin);
      return true;
    }
    return false;
  }

  noteNotHelped(url: string | undefined): void {
    const origin = originOf(url);
    if (origin) this.blockedUntil.set(origin, this.now() + this.cooldownMs);
  }

  reset(): void {
    this.blockedUntil.clear();
  }
}

export interface ChallengeRecoveryOptions {
  request: () => Promise<ProxyResponse>;
  verify: (url: string) => Promise<VerifySourceResult>;
  cooldown: OriginVerificationCooldown;
  canAutoVerify: boolean;
  onVerificationError?: (error: unknown) => void;
}

/**
 * Retry a confirmed challenge once after in-app verification.
 *
 * Ordinary HTTP responses, including Cloudflare origin errors such as 522,
 * pass straight through. A verification that is declined, fails, or does not
 * make the retried request succeed never starts a loop.
 */
export async function fetchWithChallengeRecovery(
  options: ChallengeRecoveryOptions
): Promise<ProxyResponse> {
  const first = await options.request();
  if (
    !options.canAutoVerify ||
    !isConfirmedChallengeResponse(first) ||
    !options.cooldown.canAttempt(first.url)
  ) {
    return first;
  }

  let verification: VerifySourceResult;
  try {
    verification = await options.verify(first.url);
  } catch (error) {
    options.cooldown.noteNotHelped(first.url);
    options.onVerificationError?.(error);
    return first;
  }

  if (!verification.cleared) {
    options.cooldown.noteNotHelped(first.url);
    return first;
  }

  const retried = await options.request();
  if (isConfirmedChallengeResponse(retried)) {
    options.cooldown.noteNotHelped(first.url);
  }
  return retried;
}
