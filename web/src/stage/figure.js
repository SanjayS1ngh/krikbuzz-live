import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// One cricketer, built entirely from simple shapes (no downloaded models).
// Joints are groups placed where a real joint is, so turning a group moves
// everything attached to it: shoulder -> elbow -> hand -> bat.
//
// The figure faces +z (towards you), stands on y = 0 and is about 2.7 tall.

const { damp, clamp } = THREE.MathUtils;

// Joint angles in radians. sh = shoulder and bat = [forward/back, sideways], el = elbow.
const POSES = {
  batReady: { shR: [-0.7, -0.45], elR: -1.75, shL: [-0.3, 0.4], elL: -1.1, bat: [-0.5, -0.45], lean: 0, twist: 0, nod: 0 },
  backlift: { shR: [-1.9, -0.75], elR: -1.1, shL: [-1.5, -0.35], elL: -0.9, bat: [-0.9, 0], lean: 0.05, twist: -0.6, nod: 0 },
  loft: { shR: [-2.5, 0.75], elR: -0.25, shL: [-2.3, 0.25], elL: -0.7, bat: [-0.3, 0], lean: -0.22, twist: 0.85, nod: -0.25 },
  drive: { shR: [-1.45, 0.75], elR: -0.2, shL: [-1.2, 0.1], elL: -0.6, bat: [-0.1, 0], lean: 0.12, twist: 0.6, nod: 0 },
  block: { shR: [-0.95, 0.35], elR: -0.35, shL: [-0.9, -0.4], elL: -0.6, bat: [1.15, 0], lean: 0.16, twist: 0.1, nod: 0.15 },
  gutted: { shR: [0.05, -0.15], elR: -0.15, shL: [0.05, 0.15], elL: -0.15, bat: [0.35, 0], lean: 0.22, twist: 0, nod: 0.5 },
  bowlReady: { shR: [-0.55, -0.3], elR: -1.5, shL: [-0.1, 0.28], elL: -0.35, bat: [0, 0], lean: 0, twist: 0, nod: 0 },
  bowling: { shR: [0, -0.12], elR: 0, shL: [-1.6, 0.2], elL: -0.3, bat: [0, 0], lean: 0.12, twist: 0.15, nod: 0 },
  follow: { shR: [-0.5, 0.3], elR: -0.3, shL: [0.6, 0.3], elL: -0.5, bat: [0, 0], lean: 0.35, twist: 0.35, nod: -0.2 },
  celebrate: { shR: [-2.75, -0.45], elR: -0.25, shL: [-2.75, 0.45], elL: -0.25, bat: [0, 0], lean: -0.1, twist: 0, nod: -0.2 },
  held: { shR: [-2.3, -0.75], elR: -0.5, shL: [-2.3, 0.75], elL: -0.5, bat: [-0.3, 0], lean: 0, twist: 0, nod: -0.1 },
};

export function createFigure({ look, kit, role }) {
  const batter = role === 'batter';
  const mat = materials(look, kit);
  const root = new THREE.Group(); // where the player is
  const body = group(root); // squash, lean and twist
  const legs = [-1, 1].map((side) => makeLeg(body, side, mat, batter));
  const upper = group(body, 0, 0.78, 0);
  makeTorso(upper, mat, look, kit);
  const armR = makeArm(upper, -1, mat, batter);
  const armL = makeArm(upper, 1, mat, batter);
  const bat = group(armR.hand);
  if (batter) makeBat(bat, mat);
  const head = group(upper, 0, 0.92, 0);
  const face = makeHead(head, mat, look, batter);

  // A simple invisible shape to point at: easier to grab than thin arms.
  const hit = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 1.5, 4, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 1.37;
  root.add(hit);

  root.traverse((o) => {
    if (o.isMesh && o !== hit) o.castShadow = o.receiveShadow = true;
  });

  const rest = batter ? 'batReady' : 'bowlReady';
  let pose = structuredClone(POSES[rest]);
  let target = POSES[rest];
  let speed = 8;
  let gaze = { yaw: 0, pitch: 0 };
  let blinkAt = 1 + Math.random() * 3;
  let time = Math.random() * 10;

  return {
    root,
    hit,
    hand: armR.hand,
    whirl: 0, // extra turn of the bowling arm
    squash: 1, // below 1 = pressed down, above 1 = stretched
    kick: 0, // legs swinging in the air
    perk: 0, // 1 while the cursor is on the player
    pose(name, howFast = 8) {
      target = POSES[name === 'rest' ? rest : name];
      speed = howFast;
    },
    // Where to look, relative to the way the figure stands.
    look(yaw, pitch) {
      gaze = { yaw: clamp(yaw, -1.5, 1.5), pitch: clamp(pitch, -0.8, 0.8) };
    },
    update(dt) {
      time += dt;
      for (const key of ['elR', 'elL', 'lean', 'twist', 'nod']) pose[key] = damp(pose[key], target[key], speed, dt);
      for (const key of ['shR', 'shL', 'bat']) pose[key] = pose[key].map((v, i) => damp(v, target[key][i], speed, dt));

      const breath = Math.sin(time * 2.1);
      armR.shoulder.rotation.set(pose.shR[0] + this.whirl + breath * 0.025, 0, pose.shR[1]);
      armL.shoulder.rotation.set(pose.shL[0] - breath * 0.025, 0, pose.shL[1]);
      armR.elbow.rotation.x = pose.elR;
      armL.elbow.rotation.x = pose.elL;
      bat.rotation.set(pose.bat[0], 0, pose.bat[1]);

      // Eyes move first, then the head, then the chest: that is what makes it feel alive.
      const e = face.eyes;
      e.yaw = damp(e.yaw, gaze.yaw, 22, dt);
      e.pitch = damp(e.pitch, gaze.pitch, 22, dt);
      head.rotation.y = damp(head.rotation.y, clamp(gaze.yaw * 0.8, -1.05, 1.05) - pose.twist * 0.6, 9, dt);
      head.rotation.x = damp(head.rotation.x, clamp(gaze.pitch * 0.75, -0.55, 0.55) + pose.nod, 9, dt);
      upper.rotation.y = damp(upper.rotation.y, gaze.yaw * 0.24 + pose.twist, 7, dt);
      upper.rotation.x = pose.lean;
      upper.position.y = 0.78 + breath * 0.008;

      const dx = clamp(e.yaw - head.rotation.y, -0.6, 0.6) * 0.07;
      const dy = -clamp(e.pitch - head.rotation.x, -0.5, 0.5) * 0.07;
      for (const p of face.pupils) p.position.set(p.userData.x + dx, dy, p.userData.z);

      blinkAt -= dt;
      const lid = blinkAt < 0.12 ? Math.max(0.08, Math.abs(blinkAt - 0.06) / 0.06) : 1;
      if (blinkAt < 0) blinkAt = 2 + Math.random() * 3.5;
      for (const eye of face.whites) eye.scale.y = damp(eye.scale.y, lid * (1 + this.perk * 0.14), 40, dt);
      for (const brow of face.brows) brow.position.y = damp(brow.position.y, brow.userData.y + this.perk * 0.055, 14, dt);

      legs.forEach((leg, i) => { leg.rotation.x = Math.sin(time * 11 + i * Math.PI) * 0.55 * this.kick; });
      const wide = 1 / Math.sqrt(this.squash);
      body.scale.set(wide, this.squash, wide);
    },
    dispose() {
      root.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
      });
    },
  };
}

function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

const mix = (a, b, amount) => new THREE.Color(a).lerp(new THREE.Color(b), amount);

// Smooth painted-vinyl finish, like a collectible toy.
function materials(look, kit) {
  // The glossy coat costs the graphics chip extra, so only the shiniest parts get it.
  const vinyl = (color, roughness = 0.42, clearcoat = 0) => (clearcoat
    ? new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat, clearcoatRoughness: 0.25 })
    : new THREE.MeshStandardMaterial({ color, roughness }));
  return {
    skin: vinyl(look.skin, 0.48),
    hair: vinyl(look.hair, 0.7, 0),
    shirt: vinyl(kit.shirt, 0.5),
    trim: vinyl(kit.trim, 0.45, 0.5),
    shoe: vinyl(kit.shoe, 0.4),
    pad: vinyl('#fbfaf5', 0.45),
    eye: vinyl('#ffffff', 0.15, 1),
    pupil: vinyl('#120c0a', 0.1, 1),
    glint: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    stubble: vinyl(mix(look.skin, look.hair, 0.42), 0.8, 0),
    lip: vinyl(mix(look.skin, '#3a1512', 0.72), 0.7, 0),
    wood: vinyl('#e2bd84', 0.45),
    grip: vinyl('#b4232c', 0.8, 0),
    metal: new THREE.MeshStandardMaterial({ color: '#dfe5e6', roughness: 0.25, metalness: 0.9 }),
  };
}

function makeLeg(parent, side, mat, batter) {
  const leg = group(parent, side * 0.2, 0.8, 0);
  add(leg, new THREE.CapsuleGeometry(0.165, 0.42, 8, 20), mat.shirt, 0, -0.34, 0);
  const shoe = add(leg, new THREE.SphereGeometry(0.19, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat.shoe, 0, -0.8, 0.07);
  shoe.scale.set(0.9, 0.85, 1.4);
  const sole = add(leg, new THREE.CylinderGeometry(0.19, 0.19, 0.05, 24), mat.trim, 0, -0.775, 0.07);
  sole.scale.set(0.93, 1, 1.43);
  if (batter) {
    add(leg, new RoundedBoxGeometry(0.33, 0.6, 0.16, 4, 0.07), mat.pad, 0, -0.38, 0.14);
    add(leg, new RoundedBoxGeometry(0.36, 0.17, 0.2, 4, 0.08), mat.pad, 0, -0.14, 0.15);
    for (const x of [-0.08, 0, 0.08]) add(leg, new THREE.CapsuleGeometry(0.03, 0.36, 4, 8), mat.pad, x, -0.42, 0.21);
  }
  return leg;
}

function makeTorso(parent, mat, look, kit) {
  const t = group(parent, 0, 0.4, 0);
  t.scale.z = 0.82;
  add(t, new THREE.CapsuleGeometry(0.38, 0.32, 12, 32), mat.shirt);
  const hem = add(t, new THREE.TorusGeometry(0.335, 0.04, 10, 40), mat.trim, 0, -0.33, 0);
  hem.rotation.x = Math.PI / 2;
  const collar = add(t, new THREE.TorusGeometry(0.2, 0.045, 10, 32), mat.trim, 0, 0.47, 0);
  collar.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) {
    const stripe = add(t, new THREE.CapsuleGeometry(0.035, 0.4, 4, 10), mat.trim, s * 0.365, -0.02, 0);
    stripe.scale.z = 1.6;
  }
  // The number, printed on a curved label that hugs the chest and the back.
  for (const turn of [0, Math.PI]) {
    const label = add(t, new THREE.CylinderGeometry(0.386, 0.386, 0.34, 24, 1, true, -0.55, 1.1),
      new THREE.MeshStandardMaterial({ map: numberTexture(look.number, kit.trim), transparent: true, roughness: 0.6 }), 0, 0.03, 0);
    label.rotation.y = turn;
  }
}

function numberTexture(number, color) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 200;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.font = "700 190px 'Barlow Condensed', sans-serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(number), 128, 108);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeArm(parent, side, mat, batter) {
  const shoulder = group(parent, side * 0.4, 0.66, 0);
  add(shoulder, new THREE.CapsuleGeometry(0.135, 0.2, 8, 20), mat.shirt, 0, -0.12, 0);
  const cuff = add(shoulder, new THREE.TorusGeometry(0.118, 0.032, 8, 24), mat.trim, 0, -0.27, 0);
  cuff.rotation.x = Math.PI / 2;
  const elbow = group(shoulder, 0, -0.36, 0);
  add(elbow, new THREE.CapsuleGeometry(0.093, 0.24, 8, 16), mat.skin, 0, -0.12, 0);
  const hand = group(elbow, 0, -0.35, 0);
  if (batter) {
    add(hand, new RoundedBoxGeometry(0.25, 0.25, 0.23, 4, 0.09), mat.pad);
    const wrist = add(hand, new THREE.TorusGeometry(0.1, 0.035, 8, 20), mat.trim, 0, 0.13, 0);
    wrist.rotation.x = Math.PI / 2;
  } else {
    add(hand, new THREE.SphereGeometry(0.128, 20, 16), mat.skin);
  }
  return { shoulder, elbow, hand };
}

function makeBat(parent, mat) {
  add(parent, new THREE.CylinderGeometry(0.042, 0.042, 0.42, 12), mat.grip, 0, -0.12, 0);
  add(parent, new RoundedBoxGeometry(0.25, 0.86, 0.09, 4, 0.04), mat.wood, 0, -0.74, 0);
  add(parent, new THREE.CapsuleGeometry(0.05, 0.6, 4, 10), mat.wood, 0, -0.76, -0.03); // the spine
  add(parent, new RoundedBoxGeometry(0.255, 0.2, 0.095, 4, 0.04), mat.trim, 0, -0.6, 0); // sticker
}

function makeHead(parent, mat, look, batter) {
  const h = group(parent, 0, 0.42, 0);
  const R = 0.48;
  add(h, new THREE.SphereGeometry(R, 48, 36), mat.skin).scale.set(1, 1.02, 0.96);
  for (const s of [-1, 1]) add(h, new THREE.SphereGeometry(0.1, 16, 12), mat.skin, s * 0.47, -0.02, 0).scale.set(0.6, 1, 0.8);
  add(h, new THREE.SphereGeometry(0.058, 20, 16), mat.skin, 0, -0.055, 0.468).scale.set(1, 1.05, 0.85);

  // In a sphere, "theta" runs from the top (0) to the bottom (PI): slices make hair and beards.
  const slice = (r, from, to, material, front) =>
    add(h, new THREE.SphereGeometry(r, 40, 20, front ? 0.12 : 0, front ? Math.PI - 0.24 : Math.PI * 2, from * Math.PI, (to - from) * Math.PI), material);
  const back = slice(R + 0.016, 0, 0.47, mat.hair); // hair: tipped back, so it frames the face
  back.rotation.x = -1.02;
  const beard = look.beard === 'full' ? slice(R + 0.018, 0.59, 0.98, mat.hair, true)
    : look.beard === 'stubble' ? slice(R + 0.006, 0.55, 0.97, mat.stubble, true) : null;
  if (beard) beard.rotation.x = 0.36; // high at the ears, low at the chin
  if (look.beard === 'full' || look.beard === 'moustache') {
    for (const s of [-1, 1]) {
      const m = add(h, new THREE.CapsuleGeometry(0.02, 0.085, 6, 10), mat.hair, s * 0.052, -0.128, 0.461);
      m.rotation.set(0, s * 0.12, s * 1.3);
    }
  }
  const mouth = add(h, new THREE.TorusGeometry(0.085, 0.011, 8, 24, Math.PI * 0.6), mat.lip, 0, -0.15, 0.447);
  mouth.rotation.set(0.32, 0, Math.PI * 1.2);

  const whites = [];
  const pupils = [];
  const brows = [];
  for (const s of [-1, 1]) {
    const eye = group(h, s * 0.155, 0.06, 0.41);
    add(eye, new THREE.SphereGeometry(0.094, 28, 20), mat.eye).scale.set(0.95, 1.1, 0.55);
    const pupil = group(eye);
    pupil.userData = { x: 0, z: 0.036 };
    add(pupil, new THREE.SphereGeometry(0.056, 24, 18), mat.pupil).scale.set(1, 1.1, 0.42);
    add(pupil, new THREE.SphereGeometry(0.016, 10, 8), mat.glint, 0.02, 0.026, 0.021);
    whites.push(eye);
    pupils.push(pupil);
    const brow = add(h, new THREE.CapsuleGeometry(0.026 * look.brow, 0.13, 6, 10), mat.hair, s * 0.165, 0.195, 0.44);
    brow.rotation.set(0, s * 0.3, Math.PI / 2 - s * 0.14);
    brow.userData.y = 0.195;
    brows.push(brow);
  }

  const wears = batter ? 'helmet' : look.gear;
  if (wears === 'helmet') makeHelmet(h, mat, R);
  else if (wears === 'cap') makeCap(h, mat, R);
  else makeHair(h, mat, R, wears);
  if (look.glasses && !batter) makeGlasses(h, look.glasses === 'sun');
  return { whites, pupils, brows, eyes: { yaw: 0, pitch: 0 } };
}

function makeHelmet(h, mat, R) {
  const shell = add(h, new THREE.SphereGeometry(R + 0.07, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.47), mat.trim, 0, 0.09, -0.02);
  shell.rotation.x = -0.2;
  shell.material.side = THREE.DoubleSide;
  brim(h, mat.trim, 0.235, 0.36);
  for (const s of [-1, 1]) add(h, new RoundedBoxGeometry(0.09, 0.3, 0.26, 4, 0.04), mat.trim, s * 0.51, 0, -0.03);
  // The face guard: two thin bars across the chin, so the face stays visible.
  for (const [y, r] of [[-0.23, 0.57], [-0.34, 0.55]]) {
    const bar = add(h, new THREE.TorusGeometry(r, 0.015, 8, 40, Math.PI), mat.metal, 0, y, 0.02);
    bar.rotation.x = Math.PI / 2;
  }
}

// No cap: 'quiff', 'curly', 'bun', or short hair with a 'band'.
function makeHair(h, mat, R, style) {
  const top = add(h, new THREE.SphereGeometry(R + 0.03, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.42), mat.hair, 0, 0.05, -0.03);
  top.rotation.x = -0.42;
  if (style === 'curly') {
    for (let i = 0; i < 46; i++) { // curls spiral down from the crown
      const turn = i * 2.4;
      const y = 1 - (i / 46) * 0.92;
      const out = Math.sqrt(1 - y * y);
      const z = Math.sin(turn) * out;
      if (z > 0.62 && y < 0.62) continue; // keep the face clear
      add(h, new THREE.SphereGeometry(0.115, 14, 10), mat.hair, Math.cos(turn) * out * 0.5, 0.1 + y * 0.47, z * 0.46 - 0.05);
    }
  } else if (style === 'quiff') {
    for (const [x, y, z, r] of [[-0.2, 0.45, 0.27, 0.13], [-0.06, 0.51, 0.31, 0.16], [0.1, 0.52, 0.29, 0.16], [0.24, 0.45, 0.23, 0.12], [0, 0.5, 0.12, 0.2]]) {
      add(h, new THREE.SphereGeometry(r, 20, 14), mat.hair, x, y, z).scale.set(1.1, 0.85, 1.2);
    }
  } else if (style === 'bun') {
    add(h, new THREE.SphereGeometry(0.17, 24, 16), mat.hair, 0, 0.6, -0.18);
  } else if (style === 'band') {
    const band = add(h, new THREE.TorusGeometry(R + 0.012, 0.045, 10, 48), mat.trim, 0, 0.245, 0);
    band.rotation.x = Math.PI / 2 - 0.12;
    band.scale.set(0.9, 0.88, 1.5);
  }
}

function makeGlasses(h, dark) {
  const lens = new THREE.MeshPhysicalMaterial({
    color: dark ? '#1a1f2b' : '#ffffff', roughness: 0.08, clearcoat: 1, transparent: !dark, opacity: dark ? 1 : 0.12,
  });
  const frame = new THREE.MeshStandardMaterial({ color: dark ? '#101216' : '#2a2320', roughness: 0.35 });
  for (const s of [-1, 1]) {
    const glass = add(h, new THREE.SphereGeometry(0.125, 24, 16), lens, s * 0.158, 0.05, 0.45);
    glass.scale.set(1.08, 0.92, 0.3);
    const ring = add(h, new THREE.TorusGeometry(0.128, 0.016, 10, 36), frame, s * 0.158, 0.05, 0.475);
    ring.scale.set(1.08, 0.92, 1);
    glass.rotation.y = ring.rotation.y = s * 0.25;
  }
  add(h, new THREE.CapsuleGeometry(0.014, 0.05, 4, 8), frame, 0, 0.07, 0.5).rotation.z = Math.PI / 2;
}

function makeCap(h, mat, R) {
  const crown = add(h, new THREE.SphereGeometry(R + 0.045, 48, 20, 0, Math.PI * 2, 0, Math.PI * 0.44), mat.trim, 0, 0.09, -0.02);
  crown.rotation.x = -0.16;
  crown.material.side = THREE.DoubleSide;
  add(h, new THREE.SphereGeometry(0.035, 12, 10), mat.shirt, 0, 0.61, -0.09);
  brim(h, mat.trim, 0.225, 0.4);
}

function brim(h, material, y, z) {
  const b = add(h, new THREE.CylinderGeometry(0.36, 0.36, 0.04, 40, 1, false, -Math.PI / 2, Math.PI), material, 0, y, z);
  b.scale.set(1.05, 1, 0.8);
  b.rotation.x = 0.14;
}
