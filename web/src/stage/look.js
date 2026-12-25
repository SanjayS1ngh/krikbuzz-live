// Decides how each player looks and what each ball should look like on stage.
// Plain data, no 3D here, so it is easy to test.

import { TEAMS } from '../../../server/src/cricket/teams.js';

// The figures are original characters, not real cricketers.
const SKIN = ['#a8704a', '#b77e57', '#c48c64', '#d09b74'];
const HAIR = ['#17110f', '#221712', '#2e2019'];
const BEARDS = ['full', 'full', 'stubble', 'moustache', 'none'];

// What each player wears, so all 22 can be told apart. [headwear, glasses]
const STYLES = [
  ['quiff'], ['cap'], ['curly'], ['band', 'sun'], ['cap', 'clear'], ['bun'],
  ['curly', 'clear'], ['quiff', 'sun'], ['cap', 'sun'], ['band'], ['bun', 'clear'],
];
const styleOf = (name, h) => {
  const mum = TEAMS.MUM.players.indexOf(name);
  const che = TEAMS.CHE.players.indexOf(name);
  return STYLES[(mum >= 0 ? mum : che >= 0 ? che + 4 : h >>> 20) % STYLES.length];
};

export const KITS = {
  MUM: { shirt: '#f4a132', trim: '#0b3f3b', shoe: '#ffffff' },
  CHE: { shirt: '#f6ead6', trim: '#a32a58', shoe: '#ffffff' },
};

function hash(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// Same name -> same face, every time and on every phone.
export function lookFor(name) {
  const h = hash(name);
  const [gear, glasses = null] = styleOf(name, h);
  return {
    gear,
    glasses,
    skin: SKIN[h % SKIN.length],
    hair: HAIR[(h >>> 4) % HAIR.length],
    beard: BEARDS[(h >>> 8) % BEARDS.length],
    brow: 0.8 + ((h >>> 12) % 5) * 0.12, // eyebrow thickness
    number: 1 + ((h >>> 16) % 99),
  };
}

// What the figures act out for a ball.
export function actionFor(ball) {
  if (ball.wicket === 'caught') return 'caught';
  if (ball.wicket) return 'bowled';
  if (ball.extraType === 'wide') return 'wide';
  if (ball.runsBat === 6) return 'six';
  if (ball.runsBat === 4) return 'four';
  if (ball.runsBat > 0) return 'run';
  return 'block';
}

// The giant word behind the players, for big moments only.
export function shoutFor(ball) {
  if (ball.wicket) return 'OUT';
  return { 4: 'FOUR', 6: 'SIX' }[ball.runsBat] ?? null;
}
