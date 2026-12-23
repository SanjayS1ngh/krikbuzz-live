// The prediction game's rules, as pure functions. The web app uses this same
// file, so the screen and the server always agree about which over is open.

export const BUCKETS = ['0-5', '6-10', '11+']; // in order: neighbours sit next to each other

export function bucketFor(runs) {
  if (runs <= 5) return '0-5';
  return runs <= 10 ? '6-10' : '11+';
}

// 10 for the right bucket, 3 for the one next to it, otherwise 0.
export function pointsFor(bucket, runs) {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketFor(runs)));
  return [10, 3, 0][distance];
}

// The one over fans can predict: the next one to start. It locks by itself,
// because as soon as its first ball is bowled, the "next" over is another one.
// ball = the latest ball ({ innings, over, inningsComplete }) or null.
export function nextOver(ball, oversPerInnings) {
  if (!ball) return { innings: 1, over: 1 };
  if (ball.inningsComplete || ball.over >= oversPerInnings) return { innings: ball.innings + 1, over: 1 };
  return { innings: ball.innings, over: ball.over + 1 };
}
