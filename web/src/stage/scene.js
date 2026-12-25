import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createFigure } from './figure.js';
import { actionFor, KITS, lookFor } from './look.js';

// The stage: the batter on strike on the left, the bowler on the right.
//   - They look at the cursor (or the ball, if the cursor hasn't moved for a while).
//   - You can pick them up, carry them and drop them; they hop back to their place.
//   - Every real ball from the match is acted out.
// React only calls setPlayers() and play(); everything else happens in here.

const { clamp, lerp, damp, smoothstep } = THREE.MathUtils;
const RELEASE = 0.42; // seconds into the action when the ball leaves the bowler's hand
const CONTACT = 0.82; // ...and when it reaches the batter
const END = 2;
const IDLE_MS = 5000; // cursor still for this long: watch the ball instead
const GRAVITY = 16;

export function createStage(canvas, { calm = false, onGrab, onCheer } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04).texture;
  scene.environment = environment;
  scene.environmentIntensity = 0.55;
  room.dispose();
  pmrem.dispose();
  addLights(scene);

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.ShadowMaterial({ opacity: 0.32 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const ball = makeBall();
  scene.add(ball);
  const stumps = makeStumps();
  scene.add(stumps.root);

  const actors = {
    batter: newActor('batter', -1),
    bowler: newActor('bowler', 1),
  };
  let action = null; // the ball being acted out: { kind, t, from }
  let view = { halfW: 3, height: 3, lift: 1 }; // lift = how high a player can be carried

  // --- pointer ---
  const pointer = new THREE.Vector2(0, 0.2); // -1..1 across the canvas; can go outside it
  let pointerAt = -Infinity;
  let hovered = null;
  let held = null;
  const ray = new THREE.Raycaster();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const point = new THREE.Vector3();

  function track(e) {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    pointerAt = performance.now();
  }
  function actorUnderPointer() {
    ray.setFromCamera(pointer, camera);
    return Object.values(actors).find((a) => a.figure && ray.intersectObject(a.figure.hit).length > 0) ?? null;
  }
  function pointOnStage() {
    ray.setFromCamera(pointer, camera);
    return ray.ray.intersectPlane(dragPlane, point);
  }
  function jump(actor, speed) { // only from the ground, so jumps never pile up
    if (actor.y === 0 && !actor.hop) actor.vy = speed;
  }
  function setHovered(actor) {
    if (actor && actor !== hovered && !calm) jump(actor, 2.2); // "hello"
    hovered = actor;
    canvas.style.cursor = held ? 'grabbing' : actor ? 'grab' : '';
  }
  function onMove(e) {
    track(e);
    if (!held && e.pointerType !== 'touch') setHovered(e.target === canvas ? actorUnderPointer() : null);
  }
  function onDown(e) {
    track(e);
    const actor = actorUnderPointer();
    if (!actor) return;
    canvas.setPointerCapture(e.pointerId);
    const at = pointOnStage();
    held = actor;
    actor.grab = { x: at.x - actor.x, y: at.y - actor.y };
    actor.hop = null;
    actor.figure.pose('held', 12);
    canvas.dataset.held = 'true'; // CSS brings the players in front of the score
    setHovered(actor);
    onGrab?.();
  }
  function onUp() {
    if (!held) return;
    held.figure.pose('rest');
    held.homeIn = 1.1; // stand there for a moment, then go home
    held = null;
    delete canvas.dataset.held;
    setHovered(null);
  }
  // Clicking the ground instead of a player is a cheer: everyone jumps.
  function onClick(e) {
    track(e);
    if (actorUnderPointer()) return;
    cheer();
    onCheer?.(e.clientX, e.clientY);
  }
  function cheer() {
    if (calm) return;
    for (const a of Object.values(actors)) if (a !== held && a.figure) jump(a, 3);
  }
  // A fan pressed an emoji button: the players feel it too, unless a ball is being played.
  let moodLeft = 0; // seconds
  function react(kind) {
    if (calm || action) return;
    moodLeft = 1.8;
    for (const a of Object.values(actors)) if (a !== held) a.figure?.pose(kind === 'sad' ? 'gutted' : 'celebrate', 9);
    if (kind !== 'sad') cheer();
  }
  function calmDown(dt) {
    if (moodLeft <= 0) return;
    moodLeft -= dt;
    if (moodLeft <= 0) for (const a of Object.values(actors)) if (a !== held) a.figure?.pose('rest');
  }
  // On a phone: dragging a player must not also scroll the page.
  function onTouchStart(e) {
    track(e.touches[0]);
    if (actorUnderPointer()) e.preventDefault();
  }
  window.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('touchstart', onTouchStart, { passive: false });

  // --- size ---
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const wide = w >= 860; // the menu moves to the side at 1100px, which leaves 876px here
    // How many units tall the view is, and how far up the floor sits.
    const height = wide ? 4.5 : 3.5;
    const floorAt = wide ? 0.2 : 0.12; // wide: clear of the strip along the bottom
    const middle = height * (0.5 - floorAt);
    const distance = height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.aspect = w / h;
    camera.position.set(0, middle + 0.9, distance);
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();
    view = { height, halfW: (height * w) / h / 2, lift: height * (1 - floorAt) - 2.55 };
    const home = ((Math.min(w, 1280) * (wide ? 0.34 : 0.25)) / h) * height;
    for (const a of Object.values(actors)) {
      a.home = a.side * home;
      if (!held && !a.hop) a.x = a.home;
    }
    stumps.root.position.x = -home - 0.85;
    render();
  }
  const sizeWatcher = new ResizeObserver(resize);
  sizeWatcher.observe(canvas);

  // --- running: only while the stage is on screen ---
  let frame = 0;
  let last = 0;
  let onScreen = true;
  const screenWatcher = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) run();
  });
  screenWatcher.observe(canvas);
  function run() {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  // Slow device? Draw fewer pixels rather than fewer frames: smooth beats sharp.
  let slow = 0;
  function keepSmooth(ms) {
    slow = clamp(slow + (ms > 21 ? 1 : -1), 0, 45);
    if (slow < 45 || renderer.getPixelRatio() <= 0.75) return;
    slow = 0;
    renderer.setPixelRatio(Math.max(renderer.getPixelRatio() * 0.8, 0.75));
    resize();
  }
  function tick(now) {
    frame = 0;
    keepSmooth(now - last);
    // Small steps that add up to the real time, so a slow device drops frames
    // but the action still takes as long as it should.
    for (let left = Math.min((now - last) / 1000, 0.6); left > 0; left -= 0.05) update(Math.min(left, 0.05));
    last = now;
    render();
    if (onScreen) frame = requestAnimationFrame(tick);
  }
  function render() {
    renderer.render(scene, camera);
  }

  function update(dt) {
    for (const a of Object.values(actors)) if (a.figure) moveActor(a, dt);
    if (action) act(dt);
    else { calmDown(dt); restBall(); }
    ball.rotation.x += dt * 9;
    stumps.update(dt);
    const watching = performance.now() - pointerAt < IDLE_MS;
    for (const a of Object.values(actors)) {
      if (!a.figure) continue;
      aim(a, watching);
      a.figure.perk = damp(a.figure.perk, a === hovered || a === held ? 1 : 0, 12, dt);
      a.figure.update(dt);
    }
  }

  function moveActor(a, dt) {
    const f = a.figure;
    if (a === held) {
      const at = pointOnStage();
      const x = clamp(at.x - a.grab.x, -view.halfW + 0.5, view.halfW - 0.5);
      const y = clamp(at.y - a.grab.y, 0, view.lift);
      const before = a.x;
      a.x = damp(a.x, x, 14, dt);
      a.y = damp(a.y, y, 14, dt);
      a.tilt = damp(a.tilt, clamp(((a.x - before) / dt) * -0.09, -0.7, 0.7), 8, dt); // swings as you move it
      f.kick = damp(f.kick, a.y > 0.05 ? 1 : 0, 8, dt);
      a.vy = 0;
    } else if (a.hop) {
      // Three hops back to its place.
      a.hop.t += dt / 0.9;
      const k = Math.min(a.hop.t, 1);
      a.x = lerp(a.hop.from, a.home, smoothstep(k, 0, 1));
      a.y = Math.abs(Math.sin(k * Math.PI * 3)) * 0.28;
      a.tilt = damp(a.tilt, 0, 10, dt);
      if (k === 1) { a.hop = null; a.y = 0; a.land = 1; }
    } else {
      const falling = a.y > 0 || a.vy > 0;
      if (falling) {
        a.vy -= GRAVITY * dt;
        a.y += a.vy * dt;
        if (a.y <= 0) {
          a.y = 0;
          a.land = clamp(-a.vy / 5, 0, 1.4);
          a.vy = a.vy < -3 ? -a.vy * 0.28 : 0; // a small bounce
        }
      }
      a.tilt = damp(a.tilt, 0, 9, dt);
      f.kick = damp(f.kick, 0, 14, dt);
      if (a.homeIn > 0 && !falling) {
        a.homeIn -= dt;
        if (a.homeIn <= 0) a.hop = { t: 0, from: a.x };
      }
    }
    // Landing presses the figure down, and it springs back.
    a.land = damp(a.land, 0, 9, dt);
    f.squash = 1 - a.land * 0.16 * Math.cos((1 - a.land) * 5) + clamp(a.vy, 0, 4) * 0.012;

    // A change of player is one quick spin, swapped while its back is turned.
    let spin = 0;
    if (a.spin) {
      a.spin.t += dt / 0.55;
      if (a.spin.t >= 0.5 && a.spin.next) {
        dress(a, a.spin.next);
        a.spin.next = null;
      }
      spin = smoothstep(a.spin.t, 0, 1) * Math.PI * 2;
      if (a.spin.t >= 1) { a.spin = null; spin = 0; }
    }
    a.figure.root.position.set(a.x, a.y, 0);
    a.figure.root.rotation.set(0, a.facing + spin, a.tilt);
  }

  function aim(a, watching) {
    const eyes = a.figure.root.position;
    let x = ball.position.x;
    let y = ball.position.y;
    let ahead = 1.6;
    if (watching) {
      x = pointer.x * view.halfW;
      y = view.height * 0.5 * pointer.y + camera.position.y - 0.9;
      ahead = 1.3; // close in front of them, so they turn clearly towards it
    }
    a.figure.look(Math.atan2(x - eyes.x, ahead) - a.facing, Math.atan2(eyes.y + 2.1 - y, ahead + Math.abs(x - eyes.x) * 0.5));
  }

  // --- acting out one ball ---
  function act(dt) {
    const { batter, bowler } = actors;
    const before = action.t;
    action.t += dt;
    const t = action.t;
    const at = (moment) => before < moment && t >= moment;
    const free = (a) => a !== held;
    const kind = action.kind;

    if (free(bowler)) {
      if (before === 0) bowler.figure.pose('bowling', 12);
      bowler.figure.whirl = t < 0.8 ? smoothstep(t, 0, 0.8) * Math.PI * 2 : 0;
      if (at(0.1)) jump(bowler, 2.6);
      if (at(0.62)) bowler.figure.pose('follow', 10);
      if (at(1.15)) bowler.figure.pose(isOut(kind) ? 'celebrate' : 'rest', 9);
      if (isOut(kind) && (at(1.2) || at(1.65))) jump(bowler, 3.6);
    } else bowler.figure.whirl = 0;
    if (free(batter)) {
      if (at(0.3)) batter.figure.pose(kind === 'block' ? 'block' : 'backlift', 11);
      if (at(CONTACT - 0.12) && kind !== 'block' && kind !== 'wide') batter.figure.pose(kind === 'six' || kind === 'caught' ? 'loft' : 'drive', 22);
      if (at(1.3)) batter.figure.pose(isOut(kind) ? 'gutted' : 'rest', 7);
      if (kind === 'six' && at(1.35)) jump(batter, 3);
    }
    if (kind === 'bowled' && at(CONTACT + 0.06)) stumps.smash();

    // The ball itself.
    const contact = { x: batter.x + 0.75, y: batter.y + 0.75, z: 0.45 };
    if (t < RELEASE) {
      bowler.figure.hand.getWorldPosition(ball.position);
      action.from = ball.position.clone();
    } else if (t < CONTACT) {
      const k = (t - RELEASE) / (CONTACT - RELEASE);
      const drop = k < 0.7 ? lerp(action.from.y, 0.09, (k / 0.7) ** 1.4) : lerp(0.09, contact.y, (k - 0.7) / 0.3);
      ball.position.set(lerp(action.from.x, contact.x, k), drop, lerp(action.from.z, contact.z, k));
    } else {
      afterContact(kind, t - CONTACT, contact);
    }
    if (t > END) {
      action = null;
      batter.figure.pose('rest');
      bowler.figure.pose('rest');
      changePlayers();
    }
  }

  function afterContact(kind, s, from) {
    const p = ball.position;
    const bounce = (height, rate) => Math.abs(Math.cos(s * rate)) * height * Math.exp(-s * 2.2) + 0.09;
    switch (kind) {
      case 'six': // up, towards you, and over your head
        p.set(from.x + s * 3.6, from.y + s * 7.2 - s * s * 1.6, from.z + s * 5);
        break;
      case 'four':
        p.set(from.x + s * 7.5, bounce(from.y, 9), from.z + s * 3);
        break;
      case 'caught': { // up in the air, then into the bowler's hands
        const k = Math.min(s / 0.6, 1);
        actors.bowler.figure.hand.getWorldPosition(point);
        p.set(lerp(from.x, point.x, k), lerp(from.y, point.y, k) + Math.sin(k * Math.PI) * 1.1, lerp(from.z, point.z, k));
        break;
      }
      case 'bowled':
        p.set(from.x - s * 4.5, bounce(from.y, 6), 0.1);
        break;
      case 'wide':
        p.set(from.x - s * 6.5, from.y + s * 0.5, from.z + 0.5);
        break;
      case 'run':
        p.set(from.x + s * 2.6, bounce(from.y, 8), from.z + s * 1.6);
        break;
      default: // blocked: drops dead at the batter's feet
        p.set(from.x + 0.45 * (1 - Math.exp(-s * 4)), bounce(from.y, 10), from.z + 0.15);
    }
    ball.visible = Math.abs(p.x) < view.halfW + 1 && p.z < 7;
  }
  const isOut = (kind) => kind === 'bowled' || kind === 'caught';

  function restBall() {
    ball.visible = Boolean(actors.bowler.figure);
    actors.bowler.figure?.hand.getWorldPosition(ball.position);
    ball.position.y += 0.12;
    ball.position.z += 0.06;
  }

  // --- who is playing ---
  let wanted = null;
  function dress(actor, player) {
    if (actor.figure) {
      scene.remove(actor.figure.root);
      actor.figure.dispose();
    }
    actor.player = player;
    actor.figure = createFigure({ look: lookFor(player.name), kit: KITS[player.team], role: actor.role });
    if (actor === held) actor.figure.pose('held');
    scene.add(actor.figure.root);
  }
  function changePlayers() {
    if (!wanted) return;
    for (const role of ['batter', 'bowler']) {
      const actor = actors[role];
      const next = wanted[role];
      if (!actor.figure) {
        dress(actor, next);
        if (!calm) { actor.y = 3.4 + (role === 'bowler' ? 1.2 : 0); actor.vy = 0; } // drop in from above
      } else if (actor.player.name !== next.name) {
        if (calm) dress(actor, next);
        else actor.spin = { t: actor.spin?.t ?? 0, next };
      }
    }
  }

  resize();
  run();

  return {
    // { batter: { name, team }, bowler: { name, team } }
    setPlayers(players) {
      wanted = players;
      if (!action) changePlayers();
    },
    play(liveBall) {
      if (calm || !onScreen || document.hidden || !actors.batter.figure) return;
      if (action) { changePlayers(); stumps.reset(); }
      if (moodLeft > 0) calmDown(moodLeft);
      action = { kind: actionFor(liveBall), t: 0, from: null };
      ball.visible = true;
    },
    react,
    dispose() {
      cancelAnimationFrame(frame);
      frame = -1; // stops run() from starting again
      sizeWatcher.disconnect();
      screenWatcher.disconnect();
      window.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('touchstart', onTouchStart);
      for (const a of Object.values(actors)) a.figure?.dispose();
      environment.dispose();
      renderer.dispose();
    },
  };
}

function newActor(role, side) {
  return {
    role, side, figure: null, player: null,
    facing: side * -0.38, // turned slightly towards each other
    home: side * 2, x: side * 2, y: 0, vy: 0, tilt: 0, land: 0,
    grab: null, homeIn: 0, hop: null, spin: null,
  };
}

function addLights(scene) {
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a7468', 1.1));
  const key = new THREE.DirectionalLight('#fff3df', 2.6); // the floodlight: also makes the shadows
  key.position.set(-1.8, 9, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 6, bottom: -4, near: 1, far: 24 });
  key.shadow.radius = 7;
  key.shadow.normalBias = 0.03;
  scene.add(key);
  // Two lights from behind draw a bright edge around each player.
  for (const x of [-6, 6]) {
    const rim = new THREE.DirectionalLight('#ffffff', 1.9);
    rim.position.set(x, 4, -5);
    scene.add(rim);
  }
}

function makeBall() {
  const g = new THREE.Group();
  const leather = new THREE.MeshPhysicalMaterial({ color: '#b01f2a', roughness: 0.35, clearcoat: 0.6 });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 18), leather);
  sphere.castShadow = true;
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.009, 6, 32), new THREE.MeshStandardMaterial({ color: '#f5e9d8' }));
  g.add(sphere, seam);
  return g;
}

function makeStumps() {
  const root = new THREE.Group();
  root.position.z = -0.25;
  const wood = new THREE.MeshPhysicalMaterial({ color: '#f1d9a8', roughness: 0.45, clearcoat: 0.4 });
  const parts = [];
  for (const [i, x] of [-0.15, 0, 0.15].entries()) {
    const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.95, 6, 12), wood);
    s.position.set(x, 0.5, 0);
    parts.push({ mesh: s, y: 0.5, x, v: [-1.6 - i * 0.7, 2.4 + i * 0.6, 0.6 - i * 0.8], spin: 3 + i * 2 });
  }
  for (const x of [-0.075, 0.075]) {
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.11, 4, 8), wood);
    b.rotation.z = Math.PI / 2;
    b.position.set(x, 1.03, 0);
    parts.push({ mesh: b, y: 1.03, x, tilt: Math.PI / 2, v: [x * 20, 5, 1], spin: 12 });
  }
  for (const p of parts) { p.mesh.castShadow = true; root.add(p.mesh); }
  let t = -1;
  function reset() {
    t = -1;
    for (const p of parts) { p.mesh.position.set(p.x, p.y, 0); p.mesh.rotation.z = p.tilt ?? 0; }
  }
  return {
    root,
    reset,
    smash() { t = 0; },
    update(dt) {
      if (t < 0) return;
      t += dt;
      for (const p of parts) {
        const [vx, vy, vz] = p.v;
        const y = p.y + vy * t - (GRAVITY / 2) * t * t;
        if (y > 0.05) {
          p.mesh.position.set(p.x + vx * t, y, vz * t);
          p.mesh.rotation.z = (p.tilt ?? 0) + p.spin * t * 0.5;
        }
      }
      if (t > 1.7) reset();
    },
  };
}
