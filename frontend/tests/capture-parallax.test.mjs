import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Euler } from 'three';
import { PanoramaSweep } from '../../shared/panoramaSweep.ts';

const rad = Math.PI / 180;
const ROOM_MIN = [-2.4, -1.45, -3], ROOM_MAX = [2.4, 1.25, 3];

// Gives walls continuous detail so only the floor and ceiling are weakly textured.
function wallDetail(x, y, z) {
  return 38 * Math.sin(11 * x + 8 * y - 9 * z) + 28 * Math.cos(20 * y + 13 * z) + 20 * Math.sin(35 * x - 22 * z);
}

// Traces one ray from the lens to a plain ceiling, a tiled floor or a detailed wall.
function roomRay(origin, dir) {
  let distance = Infinity, axis = -1;
  for (const k of [0, 1, 2]) {
    const bound = dir[k] > 0 ? ROOM_MAX[k] : ROOM_MIN[k];
    const t = dir[k] ? (bound - origin[k]) / dir[k] : Infinity;
    if (t < distance) { distance = t; axis = k; }
  }
  const [x, y, z] = origin.map((v, i) => v + distance * dir[i]);
  if (axis === 1 && dir[1] > 0) return 210;
  if (axis === 1) {
    const tx = (x + 4) / .55, tz = (z + 4) / .55;
    return Math.min(tx % 1, tz % 1) < .055 ? 75 : 128 + 10 * ((Math.floor(tx) + Math.floor(tz)) % 2);
  }
  return Math.max(10, Math.min(245, 150 + wallDetail(.8 * x, .8 * y, .8 * z)));
}

// Exposes a portrait camera held at arm's length, so the lens circles the body axis while turning.
function handHeldExposure(yaw, pitch, arm, fov = 40, width = 96, height = 170) {
  const data = new Uint8ClampedArray(width * height * 4);
  const focal = width / (2 * Math.tan(fov * rad / 2));
  const sy = Math.sin(yaw * rad), cy = Math.cos(yaw * rad), sp = Math.sin(pitch * rad), cp = Math.cos(pitch * rad);
  const origin = [arm * sy, 0, -arm * cy];
  for (let i = 0; i < width * height; i++) {
    const u = (i % width + .5 - width / 2) / focal, v = (height / 2 - Math.floor(i / width) - .5) / focal;
    const scale = 1 / Math.hypot(u, v, 1), t = v * sp - cp;
    const level = roomRay(origin, [(cy * u - sy * t) * scale, (cp * v + sp) * scale, (sy * u + cy * t) * scale]);
    data.set([level, level, level, 255], i * 4);
  }
  const q = new Quaternion().setFromEuler(new Euler(pitch * rad, -yaw * rad, 0, 'YXZ'));
  return { pixels: { width, height, data }, pose: [q.w, q.x, q.y, q.z] };
}

test('every band closes when the lens orbits the body over a weakly textured floor', () => {
  const sweep = new PanoramaSweep(360);
  for (let band = 0; !sweep.done && band < 5; band++) {
    for (let turn = 0; turn <= 372 && !sweep.ready; turn += 1.5) {
      const yaw = 350 + 17 * band + turn;
      const frame = handHeldExposure(yaw, sweep.pitch + 1.1 * Math.sin(2 * turn * rad), .35);
      if (sweep.wants(frame.pose)) sweep.add(frame);
    }
    assert.ok(sweep.ready, 'Band ' + (band + 1) + ' stalled at ' + Math.round(sweep.progress * 360) + ' degrees');
    sweep.finish();
  }
  assert.ok(sweep.done);
});
