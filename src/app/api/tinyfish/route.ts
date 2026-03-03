// =============================================================================
// TinyFish SSE Proxy — pipes TinyFish events to the browser in real time
// Must use Node.js runtime (not edge) for proper stream handling.
// =============================================================================

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextRequest } from 'next/server';
import { startTinyFishRun } from '@/lib/tinyfish';

interface TinyFishRequestBody {
  url: string;
  goal: string;
  browser_profile?: 'lite' | 'stealth';
}

function isValidBody(body: unknown): body is TinyFishRequestBody {
  if (typeof body !== 'object' || body === null) return false;
  const b = body as Record<string, unknown>;
  return typeof b['url'] === 'string' && b['url'].length > 0
    && typeof b['goal'] === 'string' && b['goal'].length > 0;
}

export async function POST(request: NextRequest): Promise<Response> {
  // Parse and validate the request body
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { data: null, error: 'Invalid JSON in request body' },
      { status: 400 }
    );
  }

  if (!isValidBody(body)) {
    return Response.json(
      { data: null, error: 'Request body must include "url" (string) and "goal" (string)' },
      { status: 400 }
    );
  }

  // Call TinyFish — this returns the upstream SSE response
  let upstreamResponse: Response;
  try {
    upstreamResponse = await startTinyFishRun({
      url: body.url,
      goal: body.goal,
      browser_profile: body.browser_profile,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to connect to TinyFish';
    return Response.json(
      { data: null, error: message },
      { status: 502 }
    );
  }

  const upstreamBody = upstreamResponse.body;
  if (!upstreamBody) {
    return Response.json(
      { data: null, error: 'TinyFish returned no response body' },
      { status: 502 }
    );
  }

  // Pipe the upstream SSE stream directly to the client.
  // We use a TransformStream to ensure clean passthrough and handle
  // the case where the client disconnects early.
  const { readable, writable } = new TransformStream();

  // Pipe in background — don't await (the stream is long-lived)
  void upstreamBody.pipeTo(writable).catch(() => {
    // Client disconnected or upstream closed — this is normal for SSE
  });

  return new Response(readable, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no', // Disable nginx buffering if behind a proxy
    },
  });
}
