import test from 'node:test';
import assert from 'node:assert/strict';
import { HandTracker, solveTranslation, expandJoints, BONES, JOINT_COUNT } from '../js/hands.js';
import { ZoneEngine, layoutZones } from '../js/zones.js';
import { Motion, ViewGuess } from '../js/motion.js';

const view = { width: 1280, height: 720, focal: 1150 };
const shape = Array.from({ length: 21 }, (_, i) =>
  [Math.sin(i) * 0.05, -0.08 + (i % 5) * 0.035, Math.cos(i * 2) * 0.02]);

// Bilinen konumdaki eli kameraya izdüşürür; MediaPipe çıktısını taklit eder.
function detection(entries) {
  return {
    worldLandmarks: entries.map(() => shape.map(([x, y, z]) => ({ x, y, z }))),
    landmarks: entries.map(({ t }) => shape.map(([x, y, z]) => ({
      x: 0.5 + (view.focal * (x + t[0]) / (z + t[2])) / view.width,
      y: 0.5 + (view.focal * (y + t[1]) / (z + t[2])) / view.height, z: 0 }))),
    handedness: entries.map(({ label }) => [{ categoryName: label, score: 0.95 }]),
  };
}

test('elin kameraya göre konumu geri bulunur', () => {
  const t = [0.12, -0.05, 0.55];
  const rays = shape.map(([x, y, z]) => [(x + t[0]) / (z + t[2]), (y + t[1]) / (z + t[2])]);
  solveTranslation(shape, rays).forEach((v, i) => assert.ok(Math.abs(v - t[i]) < 1e-6));
});

test('21 nokta 25 ekleme genişler ve bütün kemikler geçerlidir', () => {
  assert.equal(expandJoints(shape).length, JOINT_COUNT);
  assert.ok(BONES.flat().every((i) => i >= 0 && i < JOINT_COUNT));
});

test('sol ve sağ, görüntü aynalı olsa da olmasa da doğru elde kalır', () => {
  const two = detection([{ t: [-0.12, 0, 0.5], label: 'Left' }, { t: [0.12, 0, 0.5], label: 'Right' }]);
  const raw = new HandTracker().update(two, view, false, 0);
  assert.ok(raw.left.positions[0][0] < raw.right.positions[0][0]);
  const m = new HandTracker().update(two, view, true, 0);
  assert.ok(m.right.positions[0][0] < m.left.positions[0][0]);
});

test('etiket tek karede şaşarsa el taraf değiştirmez, kalıcıysa düzelir', () => {
  const tr = new HandTracker();
  const at = (label) => detection([{ t: [-0.12, 0, 0.5], label }]);
  for (let i = 0; i < 5; i++) tr.update(at('Left'), view, false, i * 33);
  assert.ok(tr.update(at('Right'), view, false, 5 * 33).left.fresh);
  let out;
  for (let i = 6; i < 30; i++) out = tr.update(at('Right'), view, false, i * 33);
  assert.ok(out.right?.fresh);
  assert.equal(out.left, null);
});

test('el kaybolunca poz kısa süre solar, sonra silinir', () => {
  const tr = new HandTracker(), none = detection([]);
  tr.update(detection([{ t: [0, 0, 0.5], label: 'Left' }]), view, false, 0);
  const held = tr.update(none, view, false, 60).left;
  assert.ok(held.alpha < 1 && held.alpha > 0);
  assert.equal(tr.update(none, view, false, 200).left, null);
});

test('küreye giriş bir kez tetiklenir, kopmada sahte çıkış olmaz', () => {
  const zones = layoutZones(view, 0.5), e = new ZoneEngine(), c = zones[0].center;
  const log = [];
  for (let t = 0; t <= 300; t += 33) log.push(...e.update('left', c, zones, t));
  assert.deepEqual(log, [{ type: 'enter', zone: 'A', side: 'left' }]);
  assert.ok(e.isActive('A'));
  assert.deepEqual(e.update('left', null, zones, 333), []);
  assert.ok(!e.isActive('A'));
});

test('küreler iki biçimde de görüntünün içinde kalır', () => {
  for (const v of [view, { width: 1080, height: 1080, focal: 1700 }]) {
    for (const z of layoutZones(v, 0.5)) {
      const px = Math.abs(z.center[0] / z.center[2]) * v.focal, r = (z.radius / z.center[2]) * v.focal;
      assert.ok(px + r * 0.9 < v.width / 2, `${z.id} taşıyor`);
    }
  }
});

test('derinlik tahmini kaysa da ekranda kürenin içindeki parmak sayılır', () => {
  const zones = layoutZones(view, 0.8), e = new ZoneEngine(), near = zones[0].center.map((v) => v * 0.45);
  e.update('left', near, zones, 0);
  assert.equal(e.update('left', near, zones, 50)[0].zone, 'A');
});

test('hareket enerjisi elle yükselir, el durunca bir saniyede söner', () => {
  const m = new Motion();
  let t = 0, e;
  for (let i = 0; i < 10; i++) e = m.update({ left: null, right: [i * 0.05, 0] }, (t += 33));
  assert.ok(e > 0.6, `${e}`);
  for (let i = 0; i < 45; i++) e = m.update({ left: null, right: [0.45, 0] }, (t += 33));
  assert.ok(e < 0.06, `${e}`);
});

test('ters kamera açısı yalnız ısrarlı görülünce bildirilir', () => {
  const g = new ViewGuess(5), h = (x) => ({ fresh: true, positions: [[x, 0, 1]] });
  for (let i = 0; i < 4; i++) assert.ok(!g.isWrong({ left: h(0.2), right: h(-0.2) }));
  assert.ok(!g.isWrong({ left: h(-0.2), right: h(0.2) }));
  for (let i = 0; i < 4; i++) g.isWrong({ left: h(0.2), right: h(-0.2) });
  assert.ok(g.isWrong({ left: h(0.2), right: h(-0.2) }));
});

test('monitörde görünen uzak ve minik el sayılmaz', () => {
  const seen = (z) => new HandTracker().update(detection([{ t: [0, 0, z], label: 'Left' }]), view, false, 0).left;
  assert.ok(seen(0.6));
  assert.equal(seen(3), null);
});
