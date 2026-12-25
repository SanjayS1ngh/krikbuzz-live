import { plural } from './format.js';

// The players' portraits, and facts about them.

// Vite gives every picture a name that changes with its content, so phones can keep it forever.
const PICTURES = import.meta.glob('./players/*.webp', { eager: true, query: '?url', import: 'default' });

// kind: 'face', 'cheer', and for the line-up 'bat' or 'bowl'. See tools/portraits.mjs.
export const picture = (name, kind = 'face') => PICTURES[`./players/${name.toLowerCase().replaceAll(' ', '-')}-${kind}.webp`];

// Facts about this innings, counted from its balls: nothing here is made up.
export function matchFacts(balls, innings, name, role) {
  const mine = balls.filter((b) => b.innings === innings && b[role === 'bat' ? 'batter' : 'bowler'] === name);
  return (role === 'bat' ? battingFacts(mine) : bowlingFacts(mine)).slice(0, 3);
}

function battingFacts(all) {
  const faced = all.filter((b) => b.extraType !== 'wide');
  const runs = faced.reduce((sum, b) => sum + b.runsBat, 0);
  const big = faced.filter((b) => b.runsBat >= 4);
  const off = {};
  for (const b of faced) off[b.bowler] = (off[b.bowler] ?? 0) + b.runsBat;
  const [bowler, most] = Object.entries(off).sort((a, b) => b[1] - a[1])[0] ?? [];
  const facts = [];
  if (faced.length === 0) facts.push('Yet to face a ball.');
  if (runs > 5 && most < runs) facts.push(`Scored ${most} of those ${runs} runs off ${bowler}.`);
  if (big.length > 0) {
    const share = Math.round((big.reduce((sum, b) => sum + b.runsBat, 0) * 100) / runs);
    facts.push(`${big.length} ${big.length === 1 ? 'boundary' : 'boundaries'} made ${share}% of the runs.`);
  }
  if (faced.length > 0) facts.push(`No run off ${faced.filter((b) => b.runsBat === 0).length} of ${plural(faced.length, 'ball')} faced.`);
  return facts;
}

function bowlingFacts(bowled) {
  const out = bowled.filter((b) => b.wicket).map((b) => b.dismissed);
  const hit = bowled.filter((b) => b.runsBat >= 4).length;
  return [
    out.length > 0 ? `Got ${out.join(', ').replace(/, ([^,]*)$/, ' and $1')} out.` : 'No wickets in this innings yet.',
    `${plural(bowled.filter((b) => b.legal && b.runsBat + b.extras === 0).length, 'dot ball')} bowled.`,
    hit > 0 ? `Hit for ${hit} ${hit === 1 ? 'boundary' : 'boundaries'}.` : 'Not hit for a single boundary.',
  ];
}

// Just for fun. The players are fictional, and the app says these are made up.
export const OFF_THE_FIELD = {
  'Arjun Mehta': 'Taps the bat exactly seven times before every ball.',
  'Rohan Kulkarni': 'Has never been seen without the same green cap.',
  'Vikram Shetty': 'Names every bat after a street food.',
  'Kabir Desai': 'Owns more sunglasses than bats.',
  'Ishaan Patil': 'Reads detective novels in the dressing room.',
  'Dev Malhotra': "Won't let anyone else touch the hair bun on match day.",
  'Aakash Rane': "Can recite every team-mate's birthday.",
  'Nikhil Joshi': 'Hums old film songs at the crease.',
  'Pranav Gokhale': 'Drinks three cups of chai before bowling.',
  'Siddharth Naik': "The team's undefeated carrom champion.",
  'Yash Pawar': 'Keeps a lucky coin in the left shoe.',
  'Karthik Raman': 'Always gets on the team bus last.',
  'Surya Iyer': 'Practises yoga during rain breaks.',
  'Pradeep Natarajan': 'Bakes a cake after every win.',
  'Vijay Subramanian': 'Wears sunglasses even at night matches.',
  'Ashwin Rao': 'Does card tricks for the ground staff.',
  'Dinesh Kumar': 'Has a headband for every day of the week.',
  'Bala Murugan': 'Solves crosswords between overs.',
  'Harish Srinivasan': 'Talks to the ball. Sometimes it listens.',
  'Gautham Pillai': 'Once travelled to a match by tractor.',
  'Senthil Raj': 'Practises the victory pose at home.',
  'Murali Venkat': 'Carries filter coffee in the kit bag.',
};
