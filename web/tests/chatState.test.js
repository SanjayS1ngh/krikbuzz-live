import { describe, expect, it } from 'vitest';
import { addMessages } from '../src/chatState.js';

const msg = (id) => ({ id, text: `m${id}` });
const ids = (list) => list.map((m) => m.id);

describe('addMessages', () => {
  it('shows a message once, however it arrives', () => {
    expect(ids(addMessages([msg(1), msg(2)], [msg(2), msg(3)]))).toEqual([1, 2, 3]);
  });
  it('keeps messages in order when a slower one arrives late', () => {
    expect(ids(addMessages([msg(1), msg(3)], [msg(2)]))).toEqual([1, 2, 3]);
  });
  it('returns the same list when nothing is new, and keeps only the newest 200', () => {
    const list = [msg(1)];
    expect(addMessages(list, [msg(1)])).toBe(list);
    const many = addMessages([], Array.from({ length: 250 }, (_, i) => msg(i + 1)));
    expect(many).toHaveLength(200);
    expect(many[0].id).toBe(51);
  });
});
