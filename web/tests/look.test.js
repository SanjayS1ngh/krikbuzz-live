import { expect, it } from 'vitest';
import { actionFor, lookFor, shoutFor } from '../src/stage/look.js';

const ball = (over) => ({ runsBat: 0, extras: 0, extraType: null, wicket: null, ...over });

it('gives a player the same face every time', () => {
  expect(lookFor('Arjun Mehta')).toEqual(lookFor('Arjun Mehta'));
  expect(lookFor('Arjun Mehta')).not.toEqual(lookFor('Surya Iyer'));
});

it('picks what the players act out', () => {
  expect(actionFor(ball({ runsBat: 6 }))).toBe('six');
  expect(actionFor(ball({ runsBat: 4 }))).toBe('four');
  expect(actionFor(ball({ runsBat: 1 }))).toBe('run');
  expect(actionFor(ball())).toBe('block');
  expect(actionFor(ball({ extraType: 'wide', extras: 1 }))).toBe('wide');
  expect(actionFor(ball({ wicket: 'caught' }))).toBe('caught');
  expect(actionFor(ball({ wicket: 'lbw' }))).toBe('bowled');
});

it('shouts only for big moments', () => {
  expect(shoutFor(ball({ wicket: 'bowled' }))).toBe('OUT');
  expect(shoutFor(ball({ runsBat: 6 }))).toBe('SIX');
  expect(shoutFor(ball({ runsBat: 1 }))).toBeNull();
});
