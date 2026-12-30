import { expect, it } from 'vitest';
import { PLAY } from '../src/config';
import { countdownKey } from '../src/game/countdown';

it('displays 3, 2, 1 and Go before completing', () => {
  const step = PLAY.countdownStepMs;
  expect([0, step - 1, step, step * 2, step * 3, step * 4 - 1, step * 4].map(countdownKey)).toEqual([
    'countdown.three', 'countdown.three', 'countdown.two', 'countdown.one',
    'countdown.go', 'countdown.go', undefined,
  ]);
});
