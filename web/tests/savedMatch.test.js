import { describe, expect, it } from 'vitest';
import { readMatch, saveMatch } from '../src/savedMatch.js';

const memory = (value = null) => ({ value, getItem() { return this.value; }, setItem(_, v) { this.value = v; } });

describe('The saved match', () => {
  it('comes back as it was saved, with its time', () => {
    const storage = memory();
    const state = { lastSeq: 2, balls: [{ seq: 1 }, { seq: 2 }], innings: {} };
    saveMatch(state, storage);
    expect(readMatch(storage)).toEqual({ at: expect.any(Number), state });
  });
  it('ignores nothing, rubbish, an empty match and blocked storage', () => {
    expect(readMatch(memory())).toBeNull();
    expect(readMatch(memory('{oops'))).toBeNull();
    const storage = memory();
    saveMatch({ balls: [] }, storage);
    expect(storage.value).toBeNull();
    const blocked = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
    expect(readMatch(blocked)).toBeNull();
    expect(() => saveMatch({ balls: [{}] }, blocked)).not.toThrow();
  });
});
