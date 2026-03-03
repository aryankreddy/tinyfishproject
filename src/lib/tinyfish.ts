// =============================================================================
// TinyFish Web Agent — API wrapper (server-side only)
// Proxies SSE from TinyFish to the browser via /api/tinyfish route.
// Docs: https://docs.tinyfish.ai/api-reference/automation/run-browser-automation-with-sse-streaming
// =============================================================================

import type { TinyFishEvent } from '@/types';

export const TINYFISH_BASE_URL = 'https://agent.tinyfish.ai/v1/automation/run-sse';

export interface TinyFishRunParams {
  url: string;
  goal: string;
  browser_profile?: 'lite' | 'stealth';
}

/**
 * Calls TinyFish SSE endpoint and returns the raw Response.
 * The caller (API route) is responsible for piping the SSE body to the client.
 *
 * Throws on network errors or non-200 HTTP status.
 */
export async function startTinyFishRun(params: TinyFishRunParams): Promise<Response> {
  const apiKey = process.env['TINYFISH_API_KEY'];
  if (!apiKey) {
    throw new Error('TINYFISH_API_KEY is not set in environment variables');
  }

  const response = await fetch(TINYFISH_BASE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
    },
    body: JSON.stringify({
      url: params.url,
      goal: params.goal,
      browser_profile: params.browser_profile ?? 'lite',
    }),
  });

  if (!response.ok) {
    // Try to extract the TinyFish error structure
    let errorMessage = `TinyFish API returned ${response.status}`;
    try {
      const errBody = await response.json() as { error?: { message?: string; code?: string } };
      if (errBody.error?.message) {
        errorMessage = `TinyFish ${errBody.error.code ?? response.status}: ${errBody.error.message}`;
      }
    } catch {
      // Body wasn't JSON — use status text
      errorMessage = `TinyFish API returned ${response.status} ${response.statusText}`;
    }
    throw new Error(errorMessage);
  }

  return response;
}

/**
 * Parses a single SSE `data:` line into a typed TinyFishEvent.
 * Returns null for lines that aren't parseable (comments, empty, heartbeat-only).
 */
export function parseTinyFishEvent(dataLine: string): TinyFishEvent | null {
  const trimmed = dataLine.trim();
  if (!trimmed || trimmed.startsWith(':')) return null;

  try {
    const parsed = JSON.parse(trimmed) as TinyFishEvent;
    // Validate it has a type field we recognize
    if (parsed && typeof parsed === 'object' && 'type' in parsed) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}
