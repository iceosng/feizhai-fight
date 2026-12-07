import assert from 'node:assert/strict';
import { BodyRecognition } from '../src/games/fat-fighter/BodyRecognition';
import { DualHandControls } from '../src/games/fat-fighter/DualHandControls';
import { sampleHand } from '../src/games/fat-fighter/HandLandmarks';
import type { PoseSample } from '../src/core/runtime/HumanRuntime';
import { JOINT_NAMES, type JointName, type Vec3 } from '../src/core/types';

const v = (x: number, y: number, z = 0): Vec3 => ({ x, y, z });
const neutral: Partial<Record<JointName, Vec3>> = {
  nose: v(0.53, 0.14),
  left_shoulder: v(0.42, 0.30), right_shoulder: v(0.58, 0.30),
  left_elbow: v(0.40, 0.40), right_elbow: v(0.60, 0.40),
  left_wrist: v(0.44, 0.40), right_wrist: v(0.56, 0.40),
  left_hip: v(0.45, 0.55), right_hip: v(0.55, 0.55),
  left_knee: v(0.45, 0.72), right_knee: v(0.55, 0.72),
  left_ankle: v(0.45, 0.90), right_ankle: v(0.55, 0.90),
  left_heel: v(.45,.92), right_heel: v(.55,.92), left_foot: v(.45,.93), right_foot: v(.55,.93)
};

function bodyReplay(step = 33) {
  const detector = new BodyRecognition();
  let at = 500, frame = 0;
  function feed(patch: Partial<Record<JointName, Vec3>> = {}, missing: JointName[] = [], delay = step) {
    at += delay;
    const joints = Object.fromEntries(JOINT_NAMES.map(name => [name, {
      raw: patch[name] ?? neutral[name] ?? v(0.5, 0.5),
      confidence: missing.includes(name) ? 0.11 : 0.95
    }])) as PoseSample['joints'];
    return detector.update({ source: 'test', timestamp: at, frame: frame++, joints }, at);
  }
  for (let i = 0; i < 12; i++) assert.deepEqual(feed().events, []);
  return { feed, lose: (delay: number) => detector.update(null, at += delay) };
}
const guardPose = { left_wrist: v(0.46, 0.19), right_wrist: v(0.54, 0.19) };
for (const frameMs of [16, 33, 66]) {
  const { feed, lose } = bodyReplay(frameMs);
  const outputs = [];
  for (let elapsed = 0; elapsed < 600; elapsed += frameMs) outputs.push(feed(guardPose));
  assert(outputs.some(output => output.guard), `should confirm guard at ${frameMs}ms camera cadence`);
  assert(!outputs.some(output => output.events.some(event => event.type === 'attack')), 'lifting both hands to guard should not uppercut');
  assert.equal(feed(guardPose, ['left_wrist']).guard, false, 'lost wrist must release guard');
  assert.equal(lose(365).ready, false, 'long loss must pause combat');
  assert.equal(feed().ready, false, 'first reacquired sample must not resume/punch');
  for (let i = 0; i < 8; i++) assert.deepEqual(feed().events, []);
}
{
  const { feed } = bodyReplay();
  const outputs = [feed({ right_wrist: v(0.59, 0.32, -0.3) }), feed({ right_wrist: v(0.62, 0.32, -0.55) })];
  assert.deepEqual(outputs.flatMap(out => out.events.filter(e => e.type === 'attack').map(e => e.name)), ['punch_right']);
}
{
  const { feed } = bodyReplay();
  const output = [feed({ right_wrist: v(0.56, 0.26) }), feed({ right_wrist: v(0.56, 0.12) }), feed({ right_wrist: v(0.56, 0.055) })];
  assert.deepEqual(output.flatMap(out => out.events.filter(e => e.type === 'attack').map(e => e.name)), ['uppercut_right']);
}
{
  const { feed } = bodyReplay();
  const output = feed({ nose: v(0.46, 0.14) });
  assert.equal(output.events.find(event => event.name === 'dodge')?.payload.direction, 'right', 'preview mirrors observed lateral movement');
}
{
  const { feed } = bodyReplay();
  for (let i = 0; i < 3; i++) feed({ right_wrist: v(0.72, 0.06, -0.44), nose: v(0.73, 0.14) }, ['right_wrist', 'nose']);
  for (let i = 0; i < 6; i++) assert.deepEqual(feed().events, [], 'reacquired wrist cannot grant a phantom attack');
}
{
  const actions: string[] = [];
  const d = new DualHandControls({
    punch: (move, side) => actions.push(`${move ?? 'jab'}:${side}`),
    dodge: (dir) => actions.push(dir),
    guard: (held) => actions.push(held ? 'guard' : 'release')
  }, () => {}, () => {});
  let at = 500;
  const hand = (pinch: number, x = 0.7, y = 0.45) => ({ pinch, x, y, palm: 0.090 });
  const update = (right?: ReturnType<typeof hand>, left?: ReturnType<typeof hand>) => d.update({ right, left }, at += 33);
  for (let i = 0; i < 5; i++) update(hand(0.8));
  update(hand(0.10)); update(hand(0.10)); update(); update(hand(0.8));
  assert.deepEqual(actions, [], 'reopening after a missing frame cannot fire a stale jab');
  update(hand(0.10)); update(hand(0.10)); update(hand(0.8));
  assert.deepEqual(actions, ['jab:right']);
  for (let i = 0; i < 5; i++) update(hand(0.8), hand(0.8, 0.3));
  for (let i = 0; i < 10; i++) update(hand(0.10), hand(0.10, 0.3));
  update(undefined, hand(0.10, 0.3));
  assert.equal(actions.at(-1), 'guard', 'one lost frame should not drop an active guard');
  for (let i = 0; i < 5; i++) update(undefined, hand(0.10, 0.3));
  update(hand(0.10), hand(0.8, 0.3)); update(hand(0.8), hand(0.8, 0.3));
  assert.deepEqual(actions, ['jab:right', 'guard', 'release'], 'lost side releases a chord, not a punch');
  for (let i = 0; i < 5; i++) update(hand(0.8));
  for (let i = 1; i <= 4; i++) update(hand(0.8, 0.7, 0.45 - 0.03 * i));
  assert.equal(actions.at(-1), 'uppercut:right');
}
assert.equal(sampleHand([], undefined, 0.75), null, 'truncated hand-landmark packets are ignored');
console.log('Recognition replay: jab, uppercut, guard, mirrored dodge and camera reacquisition passed.');

const bodyResults: string[] = [];
for (const side of ['left', 'right'] as const) {
  const isLeft = side === 'left';
  const { feed } = bodyReplay();
  const shift = isLeft ? 1 : -1;
  const x = isLeft ? .44 : .56;
  const events = [1, 2, 3].flatMap(i => feed({
    [side + '_wrist']: v(x + i * .050 * shift, .37)
  }).events).filter(event => event.type === 'attack');
  assert.deepEqual(events.map(event => event.name), ['hook_' + side], 'a clean lateral swing is a single hook');
  bodyResults.push(events[0].name);
}
for (const [round, step] of Array.from({length: 10}, (_, i) => [i, [16, 24, 33, 48, 66][i % 5]])) {
  for (const side of ['left', 'right'] as const) {
    const { feed } = bodyReplay(step);
    const x = side === 'left' ? .45 : .55;
    const offset = round % 2 ? .01 : 0;
    const prime = {
      [side + '_knee']: v(x, .625 + offset, -.035),
      [side + '_ankle']: v(x, .780 + offset, -.015),
      [side + '_heel']: v(x, .80 + offset, -.016),
      [side + '_foot']: v(x, .81 + offset, -.026)
    };
    const kick = {
      ...prime,
      [side + '_ankle']: v(x, .756 + offset, -.16),
      [side + '_heel']: v(x, .76 + offset, -.163),
      [side + '_foot']: v(x, .79 + offset, -.176)
    };
    const repeat = (count: number, patch: typeof prime = {}, missing: JointName[] = []) =>
      Array.from({length:count}, () => feed(patch, missing)).flatMap(out => out.events.map(event => event.name));
    assert.deepEqual(repeat(8), []); // Stable feet.
    assert.deepEqual([...repeat(2, prime), ...repeat(26, kick)], ['kick_' + side], 'one extended kick, even when held');
    assert.deepEqual(repeat(28), [], 'retracting does not attack');
    assert.deepEqual(repeat(28, prime), ['knee_' + side], 'a held unextended knee is its own attack');
    assert.deepEqual(repeat(24, kick, [`${side}_heel`, `${side}_foot`]), [], 'cropped shoe cannot fire');
    assert.deepEqual(repeat(12, kick), [], 'recovering the camera with a raised foot does not rearm');
    repeat(24);
    // Opposite foot moving: no planted-foot attack. Also no depth-only attack.
    const other = side === 'left' ? 'right' : 'left';
    const fail = {...kick, [other + '_ankle']: v(1 - x, .78)};
    assert(!repeat(15, fail).some(e => /^(kick|knee)_/.test(e)));
    repeat(24);
    assert(!repeat(15, {[side + '_ankle']: v(x, .90, -.18)}).some(e => /^(kick|knee)_/.test(e)));
  }
}
bodyResults.push('kick_left', 'kick_right', 'knee_left', 'knee_right');
{
  const moveBody = (offset: number, noseExtra = 0) => Object.fromEntries(
    Object.entries(neutral).map(([key, point]) => [key, v(point.x, point.y + offset + (key === 'nose' ? noseExtra : 0), point.z)])
  ) as Partial<Record<JointName, Vec3>>;
  const jump = bodyReplay();
  const jumpEvents = [1, 2, 3].flatMap(i => jump.feed(moveBody(-i * .026)).events);
  assert.deepEqual(jumpEvents.filter(event => event.type === 'jump').map(event => event.name), ['jump']);
  bodyResults.push('jump');

  const duck = bodyReplay();
  const duckEvents = [1, 2, 3].flatMap(i => duck.feed(moveBody(i * .024, i * .028)).events);
  assert.deepEqual(duckEvents.filter(event => event.name === 'dodge').map(event => event.payload.direction), ['down']);
  bodyResults.push('duck');
}
console.log('BODY_REPLAY:', bodyResults.join(', '));
{
  const { feed } = bodyReplay();
  const events = [1, 2, 3].flatMap(i => feed({
    left_wrist: v(.45, .39, -.15 * i), right_wrist: v(.55, .39, -.15 * i)
  }).events).filter(event => event.type === 'attack');
  assert.deepEqual(events.map(event => event.name), ['stab'], 'a two-hand forward push cannot also send one jab per hand');
}

{
  const { feed } = bodyReplay();
  const away = { left_eye: v(.47, .13, .12), right_eye: v(.49, .13, .10), nose: v(.48, .15, .16) };
  for (let i = 0; i < 15; i++) {
    const result = feed({ ...away, right_wrist: v(.56, .40, -.09 * i) });
    assert.equal(result.visible, false, 'rear view does not feed action baselines');
    assert.deepEqual(result.events, []);
    if (i > 10) assert.equal(result.ready, false, 'sustained rear view pauses play');
  }
  const front = { left_eye: v(.55, .13, -.03), right_eye: v(.50, .13, -.03), nose: v(.53, .15, -.065) };
  assert.equal(feed(front).ready, false);
  for (let i = 0; i < 8; i++) assert.deepEqual(feed(front).events, [], 'turning toward camera must not punch');
  assert.equal(feed(front).ready, true);
  const jab = [feed({ ...front, right_wrist: v(.59, .32, -.3) }), feed({ ...front, right_wrist: v(.62, .32, -.55) })];
  assert.ok(jab.some(frame => frame.events.some(e => e.name === 'punch_right')), 'normal attack works after facing the camera');
}
