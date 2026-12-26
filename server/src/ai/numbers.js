// Our guard against invented statistics: every number the AI writes must be one we gave it.

const DEVANAGARI = /[\u0966-\u096F]/g; // Hindi digits

const numbersIn = (value) => (typeof value === 'string' ? value : JSON.stringify(value, null, 1)) // one per line, so [10,12] isn't read as 1012
  .replace(DEVANAGARI, (d) => String(d.charCodeAt(0) - 0x966))
  .replace(/(\d),(?=\d{2,3}\b)/g, '$1') // 1,000 -> 1000
  .match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];

// The numbers in `text` that are not anywhere in `facts`.
export function inventedNumbers(text, facts) {
  const known = new Set(numbersIn(facts));
  return numbersIn(text).filter((n) => !known.has(n));
}
