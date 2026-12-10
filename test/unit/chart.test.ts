import { describe, expect, it } from 'vitest';
import { hourStep, layout, position, windowRange } from '../../src/client/chart/layout';
import type { Attempt, Message } from '../../src/client/lib/model';

const MIN = 60_000;
const range = { start: 0, end: 360 * MIN, length: 1200 };
const tries = (list: [number, number][]): Attempt[] => list.map(([min, code]) => ({ at: min * MIN, code, ms: 100 }));

function message(id: string, attempts: [number, number][], nextAt: number | null = null): Message {
  const first = attempts[0]?.[0] ?? 0;
  return {
    id,
    destinationId: 'd',
    type: 'order.created',
    status: nextAt ? 'retrying' : 'delivered',
    createdAt: first * MIN,
    nextAt: nextAt === null ? null : nextAt * MIN,
    attempts: tries(attempts),
  };
}

const lane = (messages: Message[], options = {}) => layout(['d'], messages, range, options)[0];

describe('timetable layout', () => {
  it('gives messages that wait at the same time their own sub-track', () => {
    const found = lane([
      message(
        'a',
        [
          [60, 502],
          [61, 502],
        ],
        300,
      ),
      message(
        'b',
        [
          [120, 502],
          [121, 502],
        ],
        330,
      ),
    ]);
    expect(found?.tracks).toBe(2);
    expect(found?.trips.map((t) => t.track)).toEqual([0, 1]);
  });

  it('reuses a track once the previous wait is over', () => {
    const found = lane([
      message('a', [
        [10, 500],
        [60, 200],
      ]),
      message('b', [
        [200, 500],
        [260, 200],
      ]),
    ]);
    expect(found?.tracks).toBe(1);
  });

  it('groups close attempts and keeps count of the failed ones', () => {
    const found = lane([
      message('a', [
        [60, 429],
        [60.5, 429],
        [65.5, 200],
      ]),
    ]);
    expect(found?.trips[0]?.marks).toEqual([{ u: 200, indexes: [0, 1, 2], ok: true, failures: 2 }]);
  });

  it('opens the group of the selected message so each attempt has a mark', () => {
    const found = lane(
      [
        message('a', [
          [60, 429],
          [60.5, 429],
          [65.5, 200],
        ]),
      ],
      { selected: 'a' },
    );
    const marks = found?.trips[0]?.marks ?? [];
    expect(marks.map((m) => m.indexes)).toEqual([[0], [1], [2]]);
    expect((marks[1]?.u ?? 0) - (marks[0]?.u ?? 0)).toBeGreaterThan(20);
  });

  it('anchors departures to their timestamps in a proof, even when selected', () => {
    const found = lane(
      [
        message('a', [
          [60, 429],
          [66, 200],
        ]),
      ],
      { selected: 'a', anchored: true },
    );
    expect(found?.trips[0]?.marks.map((m) => m.u)).toEqual([position(range, 60 * MIN), position(range, 66 * MIN)]);
  });

  it('leaves out what is outside the window and cancelled messages', () => {
    const cancelled: Message = { ...message('c', [[100, 200]]), status: 'cancelled' };
    expect(lane([message('late', [[400, 200]]), cancelled])?.trips).toEqual([]);
  });

  it('starts the window on an hour line and spaces lines by its length', () => {
    const { start, end } = windowRange(14.5 * 60 * MIN, 360 * MIN);
    expect([start / (60 * MIN), end / (60 * MIN)]).toEqual([10, 16]);
    expect([hourStep(15 * MIN, false), hourStep(60 * MIN, false), hourStep(1440 * MIN, false)]).toEqual([
      3 * MIN,
      10 * MIN,
      240 * MIN,
    ]);
  });
});
