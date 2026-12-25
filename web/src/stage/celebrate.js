// Celebrations over the live page, drawn on one see-through canvas:
//   paper      a four: strips of paper in the batting team's colours
//   fireworks  a six: rockets from behind the stands, and paper too
//   tears      a wicket: sad faces float up while the ground goes dark
// and cheer(): a handful of paper wherever a fan clicks.
//
// Nothing runs between celebrations, so it costs a phone nothing then.

const PARTY = ['#f4a132', '#ffffff', '#1fa08f', '#e2477d', '#ffd76a'];
const TEAM = { MUM: ['#f4a132', '#ffc56e', '#1fa08f', '#ffffff'], CHE: ['#f6ead6', '#e2477d', '#a32a58', '#ffffff'] };
const SAD = ['😢', '😭', '💔', '😞'];
const MAX = 420; // pieces in the air at once
const DELAY = 0.75; // seconds until the ball has been hit on the pitch

const any = (list) => list[Math.floor(Math.random() * list.length)];
const between = (a, b) => a + Math.random() * (b - a);

export function createCelebration(canvas) {
  const g = canvas.getContext('2d');
  let pieces = [];
  let later = []; // { at, run }: things that start in a moment
  let time = 0;
  let last = 0;
  let frame = 0;
  let gloom = 0; // seconds of darkness left
  let w = 0;
  let h = 0;

  function fit() {
    const scale = Math.min(devicePixelRatio, 1.5); // sharp enough for paper, lighter than full resolution
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    g.setTransform(scale, 0, 0, scale, 0, 0);
  }

  function add(piece) {
    if (pieces.length < MAX) pieces.push({ age: 0, ...piece });
  }

  function paper(x, y, vx, vy, colors) {
    add({
      type: 'paper', x, y, vx, vy, color: any(colors), life: between(2.6, 4.2),
      size: between(7, 13), long: between(1.3, 2.6), turn: between(0, 6), spin: between(-5, 5), sway: between(0, 6),
    });
  }

  // From both sides, like paper cannons.
  function cannons(colors, count) {
    for (let i = 0; i < count; i++) {
      const left = i % 2 === 0;
      paper(left ? -10 : w + 10, h * between(0.45, 0.7), (left ? 1 : -1) * between(0.15, 0.75) * w, -between(0.5, 1.15) * h, colors);
    }
  }

  function rocket(x, top) {
    const rise = 0.55;
    add({ type: 'rocket', x, y: h * 0.55, vx: 0, vy: (top - h * 0.55) / rise, life: rise, color: '#fff1c9' });
    later.push({
      at: time + rise,
      run() {
        const color = any(PARTY);
        const speed = Math.min(w, h) * 0.42;
        for (let i = 0; i < 46; i++) {
          const angle = (i / 46) * Math.PI * 2;
          const fast = speed * between(0.55, 1);
          add({ type: 'spark', x, y: top, vx: Math.cos(angle) * fast, vy: Math.sin(angle) * fast, life: between(0.9, 1.5), color: i % 5 ? color : '#ffffff' });
        }
      },
    });
  }

  function start() {
    if (canvas.clientWidth === 0 || document.hidden) return false; // another page is open
    if (!frame) {
      fit();
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
    return true;
  }

  function tick(now) {
    frame = 0;
    const dt = Math.min((now - last) / 1000, 0.25); // a slow phone draws fewer frames, but stays in step with the match
    last = now;
    time += dt;
    for (const l of later.filter((x) => x.at <= time)) l.run();
    later = later.filter((x) => x.at > time);
    g.clearRect(0, 0, w, h);
    if (gloom > 0) {
      gloom -= dt;
      g.fillStyle = `rgb(3 12 24 / ${Math.min(gloom, 2.4 - gloom, 0.6) * 0.75})`;
      if (gloom > 0) g.fillRect(0, 0, w, h);
    }
    for (const p of pieces) draw(p, dt);
    g.globalAlpha = 1;
    pieces = pieces.filter((p) => p.age < p.life && p.y < h + 40);
    if (pieces.length > 0 || later.length > 0 || gloom > 0) frame = requestAnimationFrame(tick);
    else g.clearRect(0, 0, w, h);
  }

  function draw(p, dt) {
    p.age += dt;
    const left = Math.max(1 - p.age / p.life, 0);
    if (p.type === 'paper') { // thrown fast, then drifts down
      p.vx *= 1 - 2.2 * dt;
      p.vy += (h * 0.22 - p.vy) * 2.4 * dt;
    } else if (p.type === 'spark') {
      p.vx *= 1 - 1.9 * dt;
      p.vy = p.vy * (1 - 1.9 * dt) + 130 * dt;
    }
    p.x += (p.vx + (p.type === 'paper' || p.type === 'face' ? Math.sin(p.age * 3 + p.sway) * 38 : 0)) * dt;
    p.y += p.vy * dt;
    g.globalAlpha = Math.min(left * 3, 1);

    if (p.type === 'paper') {
      p.turn += p.spin * dt;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.turn);
      g.scale(1, Math.cos(p.age * 7 + p.sway)); // tumbles, so it shows its edge
      g.fillStyle = p.color;
      g.fillRect(-p.size / 2, (-p.size * p.long) / 2, p.size, p.size * p.long);
      g.restore();
    } else if (p.type === 'face') {
      g.font = `${p.size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      g.textAlign = 'center';
      g.fillText(p.face, p.x, p.y);
    } else { // a rocket or a spark: a short glowing line
      const tail = p.type === 'rocket' ? 0.06 : 0.07; // seconds of its path to show
      g.strokeStyle = p.color;
      g.lineWidth = p.type === 'rocket' ? 4 : 3;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * tail, p.y - p.vy * tail);
      g.stroke();
    }
  }

  const SHOWS = {
    FOUR: (team) => cannons(TEAM[team], 110),
    SIX: (team) => {
      cannons(TEAM[team], 90);
      const spots = [[0.12, 0.2], [0.88, 0.16], [0.24, 0.1], [0.77, 0.27], [0.5, 0.08]];
      spots.forEach(([x, y], i) => later.push({ at: time + i * 0.28, run: () => rocket(w * x, h * y) }));
    },
    OUT: () => {
      pieces = []; // no party left over from the last ball
      gloom = 2.4;
      for (let i = 0; i < 16; i++) {
        later.push({
          at: time + i * 0.07,
          run: () => add({ type: 'face', face: any(SAD), x: w * between(0.04, 0.96), y: h + 20, vx: 0, vy: -h * between(0.3, 0.5), life: between(2, 2.8), size: between(34, 62), sway: between(0, 6) }),
        });
      }
    },
  };

  return {
    // what: 'FOUR', 'SIX' or 'OUT' (see shoutFor in look.js)
    play(what, team) {
      if (start()) later.push({ at: time + DELAY, run: () => SHOWS[what](team) });
    },
    // A fan's own handful of paper. Without a place, from the middle of the ground.
    cheer(clientX, clientY) {
      if (!start()) return;
      const box = canvas.getBoundingClientRect();
      const x = clientX === undefined ? w / 2 : clientX - box.left;
      const y = clientY === undefined ? h * 0.7 : clientY - box.top;
      for (let i = 0; i < 34; i++) paper(x, y, between(-0.42, 0.42) * Math.min(w, 700), -between(0.25, 0.95) * Math.min(h, 640), PARTY);
    },
    dispose() {
      cancelAnimationFrame(frame);
      pieces = [];
      later = [];
    },
  };
}
