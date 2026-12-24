// The answer when a fan is over a rate limit.
export function tooFast(res, retryAfterMs, what) {
  const retryAfter = Math.ceil(retryAfterMs / 1000);
  res.set('Retry-After', String(retryAfter));
  res.status(429).json({
    error: `You're sending ${what} too fast. Try again in ${retryAfter} s`, code: 'rate-limited', retryAfter,
  });
}
