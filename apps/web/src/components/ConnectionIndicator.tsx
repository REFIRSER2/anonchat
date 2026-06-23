import { useEffect } from 'react';
import { useChatStore } from '@anon-chat/shared';
import type { ChatState } from '@anon-chat/shared';

/**
 * Connection quality indicator component.
 * Displays a colored dot and latency value in milliseconds.
 *
 * - Green dot: Good connection (<100ms)
 * - Yellow dot: Medium latency (100-300ms)
 * - Red dot: Poor/high latency (>300ms)
 * - Gray dot: Disconnected
 *
 * Latency is measured every 30 seconds via Socket.IO ping-pong.
 */
export default function ConnectionIndicator() {
  const connectionQuality = useChatStore((s: ChatState) => s.connectionQuality);
  const connectionLatency = useChatStore((s: ChatState) => s.connectionLatency);
  const startLatencyMonitor = useChatStore((s: ChatState) => s.startLatencyMonitor);

  useEffect(() => {
    const cleanup = startLatencyMonitor();
    return cleanup;
  }, [startLatencyMonitor]);

  const colorClass =
    connectionQuality === 'good'
      ? 'bg-green-400'
      : connectionQuality === 'medium'
        ? 'bg-yellow-400'
        : connectionQuality === 'poor'
          ? 'bg-red-400'
          : 'bg-gray-500';

  const label =
    connectionQuality === 'good'
      ? 'Good'
      : connectionQuality === 'medium'
        ? 'Medium'
        : connectionQuality === 'poor'
          ? 'Poor'
          : 'Disconnected';

  const latencyText = connectionLatency >= 0 ? `${connectionLatency}ms` : '--';

  return (
    <div
      className="flex items-center gap-1 cursor-default"
      title={`Connection: ${label} (${latencyText})`}
    >
      <span className={`inline-block w-2 h-2 rounded-full ${colorClass}`} />
      <span className="text-[10px] text-dark-text-tertiary font-medium">
        {latencyText}
      </span>
    </div>
  );
}
