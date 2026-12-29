'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import type { TinyFishEvent } from '@/types';

// --- Types for internal state ---

interface StepEntry {
  id: number;
  purpose: string;
  timestamp: string;
}

type DemoStatus = 'idle' | 'connecting' | 'running' | 'completed' | 'failed';

// --- Default demo target ---

const DEFAULT_URL = 'https://business.optum.com/en/pharmacy-benefit-management.html';
const DEFAULT_GOAL =
  'Navigate the OptumRx pharmacy benefit management portal. Find any sections related to ' +
  'MAC appeals, pharmacy claim disputes, or reimbursement appeals. Return all visible navigation paths, ' +
  'form fields, submission methods, contact information, and any requirements or instructions listed. ' +
  'Do not log in or submit any data. Return results as structured JSON.';

// --- Component ---

export default function PortalDemo({ hasKey }: { hasKey: boolean }) {
  const [status, setStatus] = useState<DemoStatus>('idle');
  const [steps, setSteps] = useState<StepEntry[]>([]);
  const [result, setResult] = useState<unknown>(null);
  const [completionStatus, setCompletionStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [streamingUrl, setStreamingUrl] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [showResult, setShowResult] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const stepLogRef = useRef<HTMLDivElement>(null);

  // Auto-scroll step log
  useEffect(() => {
    if (stepLogRef.current) {
      stepLogRef.current.scrollTop = stepLogRef.current.scrollHeight;
    }
  }, [steps]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const startTimer = useCallback(() => {
    setElapsed(0);
    const start = Date.now();
    timerRef.current = setInterval(() => {
      setElapsed(Math.floor((Date.now() - start) / 1000));
    }, 1000);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    setStatus('idle');
    setSteps([]);
    setResult(null);
    setCompletionStatus(null);
    setError(null);
    setStreamingUrl(null);
    setElapsed(0);
    setShowResult(false);
    stopTimer();
  }, [stopTimer]);

  const launchDemo = useCallback(async () => {
    reset();
    setStatus('connecting');

    const controller = new AbortController();
    abortRef.current = controller;

    let response: Response;
    try {
      response = await fetch('/api/tinyfish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: DEFAULT_URL, goal: DEFAULT_GOAL }),
        signal: controller.signal,
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Failed to connect');
      setStatus('failed');
      return;
    }

    if (!response.ok) {
      try {
        const errBody = await response.json() as { error?: string };
        setError(errBody.error ?? `HTTP ${response.status}`);
      } catch {
        setError(`HTTP ${response.status} ${response.statusText}`);
      }
      setStatus('failed');
      return;
    }

    // Start reading the SSE stream
    setStatus('running');
    startTimer();

    const reader = response.body?.getReader();
    if (!reader) {
      setError('No response stream available');
      setStatus('failed');
      stopTimer();
      return;
    }

    const decoder = new TextDecoder();
    let buffer = '';
    let stepCounter = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // SSE events are delimited by double newlines
        const parts = buffer.split('\n\n');
        // Keep the last part as it may be incomplete
        buffer = parts.pop() ?? '';

        for (const part of parts) {
          // Extract the data: line(s) from the SSE event
          const dataLines = part
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());

          for (const dataStr of dataLines) {
            if (!dataStr) continue;

            let event: TinyFishEvent;
            try {
              event = JSON.parse(dataStr) as TinyFishEvent;
            } catch {
              continue; // Skip unparseable lines
            }

            switch (event.type) {
              case 'STARTED':
                // Run has been accepted
                break;

              case 'STREAMING_URL':
                setStreamingUrl(event.streamingUrl);
                break;

              case 'PROGRESS':
                stepCounter++;
                setSteps((prev) => [
                  ...prev,
                  {
                    id: stepCounter,
                    purpose: event.purpose,
                    timestamp: event.timestamp,
                  },
                ]);
                break;

              case 'COMPLETE':
                stopTimer();
                if (event.status === 'COMPLETED') {
                  setResult(event.resultJson);
                  setCompletionStatus('COMPLETED');
                  setStatus('completed');
                } else {
                  // FAILED or CANCELLED
                  setError(event.error ?? `Run ${event.status.toLowerCase()}`);
                  if (event.help_message) {
                    setError((prev) => `${prev ?? ''}: ${event.help_message}`);
                  }
                  setCompletionStatus(event.status);
                  setStatus('failed');
                }
                break;

              case 'HEARTBEAT':
                // Keep-alive — no UI action needed
                break;
            }
          }
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        stopTimer();
        setError(err instanceof Error ? err.message : 'Stream read error');
        setStatus('failed');
      }
    }
  }, [reset, startTimer, stopTimer]);

  const cancelRun = useCallback(() => {
    abortRef.current?.abort();
    stopTimer();
    setStatus('idle');
  }, [stopTimer]);

  // --- Render Helpers ---

  const formatElapsed = (s: number) => {
    const min = Math.floor(s / 60);
    const sec = s % 60;
    return min > 0 ? `${min}m ${sec}s` : `${sec}s`;
  };

  const statusColor: Record<DemoStatus, string> = {
    idle: 'text-gray-500',
    connecting: 'text-blue-600',
    running: 'text-blue-600',
    completed: 'text-green-600',
    failed: 'text-red-600',
  };

  const statusLabel: Record<DemoStatus, string> = {
    idle: hasKey ? 'Ready' : 'Off',
    connecting: 'Connecting to TinyFish...',
    running: 'Agent navigating portal...',
    completed: 'Complete',
    failed: 'Failed',
  };

  return (
    <div className="max-w-3xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-gray-900">Portal experiment</h2>
        <p className="text-sm text-gray-500 mt-1">
          Sends a TinyFish web agent to read the public OptumRx pages about price appeals. It does not sign in or file anything.
        </p>
      </div>

      <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        {hasKey
          ? 'This starts a live run and uses TinyFish credits. It was last tested in March 2026.'
          : 'Off: this needs a TinyFish API key, and none is set. No recording of an earlier run was kept, so there is nothing to replay.'}
      </p>

      {/* Status Bar */}
      <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-white p-4 mb-4">
        <div className="flex items-center gap-3">
          {(status === 'connecting' || status === 'running') && (
            <div className="h-4 w-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
          )}
          {status === 'completed' && (
            <div className="h-4 w-4 rounded-full bg-green-500" />
          )}
          {status === 'failed' && (
            <div className="h-4 w-4 rounded-full bg-red-500" />
          )}
          {status === 'idle' && (
            <div className="h-4 w-4 rounded-full bg-gray-300" />
          )}
          <span className={`text-sm font-medium ${statusColor[status]}`}>
            {statusLabel[status]}
          </span>
        </div>

        <div className="flex items-center gap-4">
          {elapsed > 0 && (
            <span className="text-xs text-gray-500 font-mono">
              {formatElapsed(elapsed)}
            </span>
          )}
          {steps.length > 0 && (
            <span className="text-xs text-gray-400">
              {steps.length} step{steps.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex gap-3 mb-4">
        {status === 'idle' || status === 'completed' || status === 'failed' ? (
          <button
            onClick={launchDemo}
            disabled={!hasKey}
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300 transition-colors"
          >
            {status === 'idle' ? 'Start live run' : 'Run Again'}
          </button>
        ) : (
          <button
            onClick={cancelRun}
            className="rounded-lg bg-gray-200 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-300 transition-colors"
          >
            Cancel
          </button>
        )}

        {status !== 'idle' && status !== 'connecting' && (
          <button
            onClick={reset}
            className="rounded-lg border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
          >
            Reset
          </button>
        )}
      </div>

      {/* Streaming URL (live browser view link) */}
      {streamingUrl && (
        <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 mb-4">
          <p className="text-xs text-blue-700 font-medium mb-1">Live Browser View</p>
          <a
            href={streamingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-blue-600 hover:underline break-all"
          >
            {streamingUrl}
          </a>
        </div>
      )}

      {/* Step Log */}
      {steps.length > 0 && (
        <div className="rounded-lg border border-gray-200 bg-gray-50 mb-4">
          <div className="px-4 py-2 border-b border-gray-200">
            <h3 className="text-sm font-medium text-gray-700">Agent Steps</h3>
          </div>
          <div
            ref={stepLogRef}
            className="max-h-72 overflow-y-auto p-3 space-y-1.5"
          >
            {steps.map((step) => (
              <div key={step.id} className="flex gap-3 text-sm">
                <span className="text-gray-400 font-mono text-xs w-6 flex-shrink-0 pt-0.5 text-right">
                  {step.id}
                </span>
                <span className="text-gray-700">{step.purpose}</span>
              </div>
            ))}
            {status === 'running' && (
              <div className="flex gap-3 text-sm">
                <span className="text-gray-400 font-mono text-xs w-6 flex-shrink-0 pt-0.5 text-right">
                  {steps.length + 1}
                </span>
                <span className="text-gray-400 animate-pulse">Thinking...</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Error Display */}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 mb-4">
          <p className="text-sm font-medium text-red-800">
            {completionStatus === 'CANCELLED' ? 'Run Cancelled' : 'Error'}
          </p>
          <p className="text-sm text-red-600 mt-1">{error}</p>
        </div>
      )}

      {/* Result Panel */}
      {result !== null && status === 'completed' && (
        <div className="rounded-lg border border-green-200 bg-green-50">
          <button
            onClick={() => setShowResult(!showResult)}
            className="w-full flex items-center justify-between px-4 py-3 text-left"
          >
            <div>
              <p className="text-sm font-medium text-green-800">
                Extraction Complete
              </p>
              <p className="text-xs text-green-600 mt-0.5">
                {steps.length} steps in {formatElapsed(elapsed)}
              </p>
            </div>
            <span className="text-green-600 text-sm">
              {showResult ? 'Hide' : 'Show'} Data
            </span>
          </button>
          {showResult && (
            <div className="border-t border-green-200 p-4">
              <pre className="text-xs text-gray-800 bg-white rounded-lg p-3 overflow-x-auto max-h-96 overflow-y-auto border border-gray-100">
                {JSON.stringify(result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Target Info (shown when idle) */}
      {status === 'idle' && (
        <div className="rounded-lg border border-gray-100 bg-gray-50 p-4 mt-4">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Demo Target</p>
          <p className="text-sm text-gray-700 font-medium">OptumRx public pharmacy pages</p>
          <p className="text-xs text-gray-500 mt-1 break-all">{DEFAULT_URL}</p>
          <p className="text-xs text-gray-400 mt-2 leading-relaxed">{DEFAULT_GOAL}</p>
        </div>
      )}
    </div>
  );
}
