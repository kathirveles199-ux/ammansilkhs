import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeIntervals, watchedRangeFromEvent } from './tracking.js';

test('merges overlapping and adjacent watched ranges without double-counting', () => {
  assert.deepEqual(
    mergeIntervals([
      { start_second: 0, end_second: 10 },
      { start_second: 8, end_second: 16 },
      { start_second: 16, end_second: 25 },
      { start_second: 40, end_second: 50 },
    ]),
    [[0, 25], [40, 50]],
  );
});

test('does not count a seek jump as watched playback', () => {
  const result = watchedRangeFromEvent({
    wasPlaying: true, isSeeking: true, eventType: 'heartbeat',
    lastSeenAt: '2026-12-25T10:00:00.000Z', lastPosition: 15, lastRate: 1,
    position: 120, duration: 300, now: new Date('2026-12-25T10:00:10.000Z'),
  });
  assert.equal(result, null);
});

test('counts a plausible continuous playback heartbeat', () => {
  const result = watchedRangeFromEvent({
    wasPlaying: true, isSeeking: false, eventType: 'heartbeat',
    lastSeenAt: '2026-12-25T10:00:00.000Z', lastPosition: 20.2, lastRate: 1,
    position: 30.1, duration: 300, now: new Date('2026-12-25T10:00:10.000Z'),
  });
  assert.deepEqual(result, { start: 20, end: 31 });
});

test('does not count a backwards seek or a stale heartbeat', () => {
  const base = {
    wasPlaying: true, isSeeking: false, eventType: 'heartbeat',
    lastSeenAt: '2026-12-25T10:00:00.000Z', lastPosition: 50, lastRate: 1,
    duration: 300, now: new Date('2026-12-25T10:00:10.000Z'),
  };
  assert.equal(watchedRangeFromEvent({ ...base, position: 12 }), null);
  assert.equal(watchedRangeFromEvent({
    ...base, position: 60, now: new Date('2026-12-25T10:01:00.000Z'),
  }), null);
});
