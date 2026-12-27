import { describe, expect, it } from 'vitest';
import { breaksRules, cleanText, lengthOf } from '../src/chat/rules.js';

describe('Chat rules', () => {
  it.each([
    'What a shot!', 'He absolutely killed it', 'Dhoni class assassin 🔥', 'Scunthorpe bass player', 'kya shot tha yaar',
    'क्या शानदार छक्का', 'Need 45 off 24.Come on Mumbai', 'Score 13/1 in 2.1 overs', 'cocktail party in the stands', 'What a hit!', 'SIX!!!', 'Great ball.Me and dad loved it', 'He is over the.top today',
  ])('allows "%s"', (text) => expect(breaksRules(text)).toBeNull());

  it.each([
    ['you are shit', 'abuse'], ['SH1T bowling', 'abuse'], ['f*ck off', 'abuse'], ['Madarchod', 'abuse'], ['chutiya umpire', 'abuse'], ['sh1t!', 'abuse'], ['what a sh1t!!! over', 'abuse'], ['sh!t', 'abuse'],
    ['join https://bet.example', 'link'], ['go to cheapbets.com now', 'link'], ['t.me/freebets', 'link'], ['wa.me/9198', 'link'], ['see bets.top/win', 'link'],
    ['call me 98765 43210', 'personal-info'], ['+919876543210', 'personal-info'],
  ])('refuses "%s" as %s', (text, reason) => expect(breaksRules(text)).toBe(reason));

  it('cleans text without breaking emoji', () => {
    expect(cleanText('  hello\n\n  world\u202E ')).toBe('hello world');
    expect(cleanText('👨‍👩‍👧')).toBe('👨‍👩‍👧');
    expect(cleanText('\u200B \n')).toBe('');
    expect(cleanText({ a: 1 })).toBe('');
    expect(lengthOf('🔥🔥')).toBe(2);
  });
});
