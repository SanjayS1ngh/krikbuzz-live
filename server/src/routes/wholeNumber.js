const LARGEST = 2_147_483_647; // the biggest number a Postgres INTEGER can hold

// Reads a whole number from the address, e.g. ?since=12. Not given -> fallback.
// Anything else (abc, -1, 1.5, too big) -> null, and the route answers 400.
export function wholeNumber(value, { min, fallback }) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= LARGEST ? n : null;
}
