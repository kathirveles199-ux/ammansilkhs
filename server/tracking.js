export function mergeIntervals(intervals) {
  const sorted = intervals.map((item) => [Number(item.start_second), Number(item.end_second)])
    .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && end > start)
    .sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}

export function watchedRangeFromEvent({
  wasPlaying, isSeeking, eventType, lastSeenAt, lastPosition, lastRate,
  position, duration, now,
}) {
  if (!wasPlaying || isSeeking || !['heartbeat', 'pause', 'ended', 'visibility_hidden'].includes(eventType)) return null;
  const wallGap = Math.max(0, (now.getTime() - new Date(lastSeenAt).getTime()) / 1000);
  const mediaGap = Number(position) - Number(lastPosition);
  const rate = Number(lastRate) || 1;
  const plausible = wallGap >= 1 && wallGap <= 22 && mediaGap > 0.25 && mediaGap <= wallGap * rate + 4;
  if (!plausible) return null;
  const start = Math.max(0, Math.floor(Number(lastPosition)));
  const end = Math.min(Math.ceil(Number(position)), Number(duration) || Math.ceil(Number(position)));
  return end > start ? { start, end } : null;
}
