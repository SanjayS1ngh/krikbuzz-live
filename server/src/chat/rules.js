// The quick checks every chat message goes through before the AI sees it.
// Pure functions: no database, no network.

export const MAX_LENGTH = 280;

// Tidies a message: one line, no control or text-direction characters (they can
// make a message look like something else). Joiners stay: emoji and Hindi need them.
export function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFC')
    .replace(/[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim();
}

export const lengthOf = (text) => [...text].length; // an emoji counts as one, not two

// "me" and "top" are also words ("Great ball.Me and dad"), so those need a / after them.
const LINK = /https?:|www\.|\b[a-z0-9-]+\.(?:(?:com|net|org|io|xyz|shop|club|ru|ly|gg)\b|(?:me|top)\/)/i;
const PHONE = /(?<!\d)(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)/;

// Only words with no innocent meaning in a cricket chat. The AI judges the rest.
const ABUSE = new RegExp(
  `(?<![a-z])(?:${[
    '(?:mother)?f[u*]c?k(?:s|ed|er|ers|ing|in)?', 'sh[i*]t(?:s|ty)?', 'b[i*]tch(?:es)?', 'ass?holes?', 'c[u*]nts?',
    'n[i*]gg(?:er|a)s?', 'fagg?(?:ot)?s?',
    'mada?rch[o*]d', 'b(?:eh|h?e)nch[o*]d', 'ch[u*]t[iy]+a', 'gaa?ndu', 'bh?[o*]sdi?ke?',
  ].join('|')})(?![a-z])`,
);
const SWAPS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', $: 's', '@': 'a', '!': 'i' };

// Returns why a message is refused, or null if the rules have nothing against it.
export function breaksRules(text) {
  if (LINK.test(text)) return 'link';
  if (PHONE.test(text)) return 'personal-info';
  const plain = text.toLowerCase().replace(/[\u200C\u200D]/g, '');
  const swapped = plain.replace(/!+(?![a-z0-9])/g, '').replace(/[01345$@!]/g, (c) => SWAPS[c]); // "sh1t" -> "shit"
  return ABUSE.test(plain) || ABUSE.test(swapped) ? 'abuse' : null;
}
