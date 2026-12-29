import assert from 'node:assert/strict';
import { HAND_BONES, sampleHand, type HandPoint } from '../src/games/fat-fighter/HandLandmarks';
import { HandIdentity } from '../src/games/fat-fighter/HandIdentity';
import { DualHandControls } from '../src/games/fat-fighter/DualHandControls';

const open = [
  [0, 0], [-.022, -.023], [-.040, -.043], [-.060, -.055], [-.083, -.063],
  [-.036, -.073], [-.047, -.105], [-.050, -.127], [-.053, -.145],
  [-.009, -.081], [-.013, -.117], [-.014, -.143], [-.015, -.168],
  [.018, -.079], [.021, -.116], [.024, -.139], [.027, -.154],
  [.037, -.070], [.044, -.094], [.048, -.113], [.052, -.129]
];
const pinched = open.map(p => [...p]);
pinched[3] = [-.064, -.069]; pinched[4] = [-.063, -.093];
pinched[6] = [-.046, -.102]; pinched[7] = [-.057, -.112]; pinched[8] = [-.060, -.095];
const fist = pinched.map(p => [...p]);
for (const base of [9, 13, 17]) {
  const [x, y] = fist[base];
  fist[base + 1] = [x, y - .025]; fist[base + 2] = [x, y - .013]; fist[base + 3] = [x, y + .01];
}
const aspect = .75;
function packet(points: number[][], shift = 0, scale = 1, angle = 0, depth = 0) {
  const world = points.map(([x, y], i) => ({x: x * Math.cos(angle) - y * Math.sin(angle),
    y: x * Math.sin(angle) + y * Math.cos(angle), z: i === 8 ? depth : 0}));
  const image = world.map(p => ({x: .50 - shift + p.x * scale, y: .60 + p.y * scale / aspect}));
  return {image, world};
}
function read(points: number[][], shift = 0, scale = 1, angle = 0, depth = 0) {
  const {image, world} = packet(points, shift, scale, angle, depth);
  const hand = sampleHand(image, world, aspect);
  assert(hand);
  return hand;
}
assert.equal(new Set(HAND_BONES.flat()).size, 21);
for (const scale of [.68, 1, 1.5]) for (const angle of [-.53, 0, .71]) {
  assert.equal(read(open, 0, scale, angle).pose, 'open');
  assert.equal(read(pinched, 0, scale, angle).pose, 'pinch');
  assert.equal(read(fist, 0, scale, angle).pose, 'other');
}
assert.notEqual(read(pinched, 0, 1, 0, .065).pose, 'pinch', '2D overlap is not contact');
const {image} = packet(open);
assert.equal(sampleHand(image, undefined, aspect)?.pose, 'open');
const malformed: HandPoint[] = [...image];
malformed[15] = {x: NaN, y: 0};
assert.equal(sampleHand(malformed, undefined, aspect), null);
assert.equal(sampleHand(image.slice(0, 20), undefined, aspect), null);

const actions: string[] = [];
const controls = new DualHandControls({
  punch: (move = 'jab', side) => actions.push(move + ':' + side),
  dodge: direction => actions.push('dodge:' + direction),
  guard: active => actions.push(active ? 'block' : 'release')
}, () => {}, () => {});
let now = 0;
const hold = (pose: number[][], frames: number, other?: number[][], step = 0) => {
  for (let i = 0; i < frames; i++) {
    controls.update({left: read(pose, -.24 + i * step), right: other && read(other, .24)}, now);
    now += 33;
  }
};
hold(open, 5); hold(fist, 5); hold(open, 5); hold(fist, 6, undefined, .020); hold(open, 6);
assert.deepEqual(actions, [], 'closing a fist and moving it must not attack or dodge');
hold(pinched, 4); hold(fist, 4); hold(open, 5);
assert.deepEqual(actions, [], 'changing a pinch to a fist must not emit a jab on reopening');
hold(pinched, 3); hold(open, 5);
assert.deepEqual(actions.splice(0), ['jab:left']);
hold(open, 4, open); hold(pinched, 10, pinched); hold(open, 4, open);
assert.deepEqual(actions.splice(0), ['block', 'release']);
hold(open, 5, open); hold(fist, 10, fist); hold(open, 4, open);
assert.deepEqual(actions, [], 'two fists do not guard');

const stable = new HandIdentity();
const a = {sample: read(open, -.24), label:'left' as const};
const b = {sample: read(open, .24), label:'right' as const};
assert.equal(stable.assign([b, a], 0).left, a);
const mislabeledA = {...a, label:'right' as const};
assert.equal(stable.assign([b, mislabeledA], 33).left, mislabeledA);
assert.equal(stable.assign([mislabeledA], 66).left, mislabeledA);
assert.deepEqual(stable.assign([{...a,sample:read(open,0)}, {...b,sample:read(open,.005),label:'left'}], 99), {});
const reacquired = stable.assign([a, b], 132);
assert.equal(reacquired.right, b);
console.log('21-point replay: open/pinch/fist at 3 scales × 3 angles, depth overlap, missing points, jab/guard gating, side continuity and overlap passed.');

// A hard capture interruption must cancel a half-finished pinch or guard,
// including a switch away from the page shorter than ordinary tracking grace.
for(let i=0;i<100;i++){
  controls.reset();actions.length=0;
  hold(open,5);hold(pinched,3);
  controls.reset();
  hold(open,5);
  assert.deepEqual(actions,[],'release after discontinuity must not punch');
  hold(pinched,3);hold(open,5);
  assert.deepEqual(actions.splice(0),['jab:left'],'fresh pinch still recognizes');
  hold(open,5,open);hold(pinched,10,pinched);
  controls.reset();
  assert.deepEqual(actions.splice(0),['block','release'],'hard interruption releases guard once');
  hold(open,5,open);
  assert.deepEqual(actions,[],'no guard or attack carried across interruption');
}
console.log('HAND INTERRUPT: 100 pinch/guard reset cycles, no phantom attack, validated next gesture.');
