// Headless test for the Fat Otaku Fighter combat logic — no DOM, no camera, no Three.
// Feeds synthetic GameEvents into Combat and asserts damage / KO / round flow.
import { Combat } from '../src/games/fat-fighter/Combat';
import { HandControls, type HandSample } from '../src/games/fat-fighter/HandControls';
import { DualHandControls } from '../src/games/fat-fighter/DualHandControls';
import { sampleHand } from '../src/games/fat-fighter/HandLandmarks';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import { gestureDemo } from '../src/games/fat-fighter/practiceHands';
import type { GameEvent } from '../src/core/types';
import assert from 'node:assert/strict';

Math.random = () => 0.5;

function ev(type: GameEvent['type'], name: string, payload: Record<string, unknown> = {}): GameEvent {
  return { type, name, humanId: 'p', confidence: 1, payload, timestamp: 0 };
}

let npcKO = 0;
let playerKO = 0;
let npcDamageTotal = 0;
let playerHurtTotal = 0;
let hitCounter = false;
let hitRegion = '';
let interruptions = 0;
let parries = 0;

const combat = new Combat({
  onNpcDamage: (dmg, _isCrit, _text, counter, zone) => { npcDamageTotal += dmg; hitCounter = counter; hitRegion = zone; },
  onPlayerDamage: () => {},
  onNpcAttackLand: (dmg) => { playerHurtTotal += dmg; },
  onPlayerDodge: () => {},
  onPlayerBlock: () => {},
  onPlayerParry: () => { parries++; },
  onNpcTelegraph: () => {},
  onNpcStrike: () => {},
  onNpcInterrupted: () => { interruptions++; },
  onNpcMiss: () => {},
  onCombo: () => {},
  onKO: (who) => { if (who === 'npc') npcKO++; else playerKO++; },
  onDialogue: () => {}
});

// ── Test 1: player punches → NPC loses HP ────────────────────────────────────
combat.startRound(0);
const startNpcHp = combat.npcHp;
combat.onPlayerAttack(ev('attack', 'hook_right', { side: 'right' }));
const afterHp = combat.npcHp;
console.log(`[1] NPC HP ${startNpcHp} → ${afterHp} (dealt ${startNpcHp - afterHp})`);
assert(afterHp < startNpcHp, 'player attack should damage NPC');

// ── Test 2: spam attacks → NPC KO ────────────────────────────────────────────
let guard = 0;
while (combat.npcHp > 0 && guard++ < 200) {
  combat.onPlayerAttack(ev('attack', 'uppercut_right', { side: 'right' }));
}
console.log(`[2] NPC KO fired: ${npcKO} (after ${guard} hits), NPC HP=${combat.npcHp}`);
assert.equal(npcKO, 1, 'NPC should be KO exactly once');

// ── Test 3: NPC attack unanswered → player loses HP ──────────────────────────
combat.startRound(0);
const startPlayerHp = combat.playerHp;
// Simulate time: force a telegraph then resolve without dodge/block.
let now = performance.now() + 3000;
combat.update(now);                 // start grace over → telegraph
now += 1200;
combat.update(now);                 // telegraph resolves → hit lands
console.log(`[3] Player HP ${startPlayerHp} → ${combat.playerHp} (took ${startPlayerHp - combat.playerHp}), total hurt=${playerHurtTotal}`);
assert(combat.playerHp < startPlayerHp, 'unanswered NPC attack should hurt player');

// ── Test 4: dodging during telegraph avoids damage ───────────────────────────
combat.startRound(1);
const hpBeforeDodge = combat.playerHp;
now = performance.now() + 5000;
combat.update(now);                 // telegraph starts
combat.onPlayerDodge(ev('gesture', 'dodge', { direction: 'left' }), now + 600);
now += 1000;
combat.update(now);                 // resolves — should MISS
console.log(`[4] Player HP after dodging: ${hpBeforeDodge} → ${combat.playerHp} (should be unchanged)`);
assert.equal(combat.playerHp, hpBeforeDodge, 'dodge should avoid all damage');
assert.equal(combat.counterRemaining(), 1, 'dodge opens a counter window');
const npcHpBeforeCounter = combat.npcHp;
combat.onPlayerAttack(ev('attack', 'punch_left'));
assert.equal(npcHpBeforeCounter - combat.npcHp, 12);
assert.equal(hitCounter, true);
assert.equal(combat.counterRemaining(), 0, 'a counter can only be spent once');
combat.onPlayerAttack(ev('attack', 'punch_right'));
assert.equal(hitCounter, true, 'the opposite hand can follow up a counter jab');
combat.onPlayerAttack(ev('attack', 'punch_left'));
assert.equal(hitCounter, false, 'only one follow-up is awarded');

// A long press that begins before the warning still blocks a strike on contact.
combat.startRound(0);
const hpBeforeGuard = combat.playerHp;
combat.setPlayerGuard(true);
now = performance.now() + 3000;
combat.update(now);
combat.update(now + 1200);
assert.equal(hpBeforeGuard - combat.playerHp, 4, 'held guard should reduce damage');
assert.equal(combat.counterRemaining(), 1, 'a timed guard also opens a counter window');
combat.setPlayerGuard(false);

for (const [offset, direction] of [[1, 'right'], [1000, 'left'], [1120, 'right']] as const) {
  combat.startRound(0, 0);
  combat.update(2000);
  combat.onPlayerDodge(ev('gesture', 'dodge', { direction }), 2000 + offset);
  combat.update(3150);
  assert(combat.playerHp < combat.playerMaxHp, 'early, late and wrong-direction dodge should fail');
}
combat.startRound(0, 0);
combat.update(2000);
combat.setPlayerGuard(true, 2850);
combat.setPlayerGuard(false, 3130);
combat.update(3150);
assert.equal(combat.playerMaxHp - combat.playerHp, 4, 'guard at contact counts even if released before render');
combat.startRound(0, 0);
combat.update(2000);
combat.setPlayerGuard(true, 3030);
combat.setPlayerGuard(false, 3130);
combat.update(3150);
assert.equal(parries, 1, 'a guard started just before the strike parries even if released before render');
assert.equal(combat.playerHp, combat.playerMaxHp);
assert.equal(combat.counterRemaining(), 1);

combat.startRound(0, 0);
combat.update(2000);
assert(combat.warningRemaining() > 0);
combat.onPlayerAttack(ev('attack', 'uppercut_right'));
assert.equal(hitRegion, 'chin');
assert.equal(interruptions, 1);
assert.equal(combat.warningRemaining(), 0);
combat.update(2900);
assert.equal(combat.playerHp, combat.playerMaxHp, 'a launched boss cannot finish its interrupted attack');
assert.equal(combat.warningRemaining(), 0, 'the boss must wait to land before starting another attack');
combat.startRound(0, 0);
combat.onPlayerAttack(ev('attack', 'body_left'));
assert.equal(hitRegion, 'belly');
assert.equal(combat.npcMaxHp - combat.npcHp, 11);
combat.onPlayerAttack(ev('attack', 'kick_left'));
assert.equal(hitRegion, 'feet');
for (const [move, zone, damage] of [['hook', 'face', 14], ['clap', 'belly', 19], ['spread', 'chin', 22], ['circle', 'face', 18]] as const) {
  combat.startRound(0, 0);
  combat.onPlayerAttack(ev('attack', move + '_left'));
  assert.equal(hitRegion, zone);
  assert.equal(combat.npcMaxHp - combat.npcHp, damage);
}

// The combat clock is tied to glove contact, even when a frame crosses the counter deadline.
for (const [delay, expected] of [[1249, true], [1250, false], [1260, false]] as const) {
  combat.startRound(0, 0);
  combat.update(2000);
  combat.onPlayerDodge(ev('gesture', 'dodge', { direction: 'right' }), 3000);
  combat.update(3100);
  assert(combat.counterRemaining() > 0);
  combat.onPlayerAttack(ev('attack', 'punch_left'), 3100 + delay);
  assert.equal(hitCounter, expected, 'counter must use the actual contact frame clock');
}
combat.startRound(0, 0);
combat.update(2000);
combat.onPlayerDodge(ev('gesture', 'dodge', { direction: 'right' }), 3000);
combat.clearDefenseInput();
combat.update(3100);
assert(combat.playerHp < combat.playerMaxHp, 'tracking reset must not replay stale dodges');
combat.startRound(0, 0);
combat.update(2000);
combat.setPlayerGuard(true, 3000);
combat.clearDefenseInput();
combat.update(3100);
assert.equal(combat.counterRemaining(), 0, 'tracking reset must not leave a held guard');
for (const direction of ['up', 'down']) {
  combat.startRound(0, 0);
  combat.update(2000);
  combat.onPlayerDodge(ev('gesture', 'dodge', { direction }), 3000);
  combat.update(3100);
  assert.equal(combat.playerHp, combat.playerMaxHp, 'vertical dodge counts in either direction');
}
for (const confidence of [0.51, 0.84, 1]) {
  combat.startRound(0, 0);
  combat.onPlayerAttack({ ...ev('attack', 'punch_left'), confidence });
  assert.equal(combat.npcMaxHp - combat.npcHp, 8, 'accepted input has consistent damage across input methods');
}

// Drive the same hand input used by the camera with deterministic samples.
const gestures: string[] = [];
const controls = new HandControls({
  punch: (move) => gestures.push(move ?? 'punch'),
  dodge: (direction) => gestures.push(direction),
  guard: (held) => gestures.push(held ? 'guard' : 'release')
}, {
  ready: (tracked) => gestures.push(tracked ? 'ready' : 'lost'),
  prepare: () => {}
});
let sampleAt = 0;
const rest: HandSample = { x: 0.45, y: 0.5, pinch: 0.8, palm: 0.13 };
const sample = (patch: Partial<HandSample> = {}) => controls.update({ ...rest, ...patch }, sampleAt += 33);
const frames = (count: number, patch: Partial<HandSample> = {}) => {
  for (let frame = 0; frame < count; frame++) sample(patch);
};
frames(4);
sample({ pinch: 0.08 });
sample();
assert.deepEqual(gestures, ['ready'], 'a single noisy frame cannot punch');
frames(3, { pinch: 0.08 });
frames(2);
assert.deepEqual(gestures, ['ready', 'punch']);
frames(9, { pinch: 0.08 });
controls.update(null, sampleAt += 90);
assert.equal(gestures.at(-1), 'guard', 'a brief missing frame does not drop guard');
sample({ pinch: 0.08 });
controls.update(null, sampleAt += 360);
assert.deepEqual(gestures.slice(-3), ['guard', 'release', 'lost']);
frames(5, { pinch: 0.08 });
assert.equal(gestures.at(-1), 'lost', 'reacquisition must begin from an open hand');
frames(4);
assert.equal(gestures.at(-1), 'ready');
frames(6);
for (let step = 1; step <= 4; step++) sample({ x: rest.x + 0.042 * step });
assert.equal(gestures.at(-1), 'right', 'a horizontal palm-length swipe dodges');
assert.equal(gestures.filter((gesture) => gesture === 'punch').length, 1);
frames(18);
for (let step = 1; step <= 5; step++) sample({ y: rest.y - 0.042 * step });
assert.equal(gestures.at(-1), 'uppercut', 'an upward swipe triggers an uppercut');
frames(18);
for (let step = 1; step <= 5; step++) sample({ y: rest.y + 0.042 * step });
assert.equal(gestures.at(-1), 'belly', 'a downward swipe targets the belly');

function replayHand(build: (feed: (patch?: Partial<HandSample>, elapsed?: number) => void) => void): string[] {
  const actions: string[] = [];
  const hand = new HandControls({
    punch: (move) => actions.push(move ?? 'punch'),
    dodge: (direction) => actions.push(direction),
    guard: (held) => actions.push(held ? 'guard' : 'release')
  }, { ready: () => {}, prepare: () => {} });
  let at = 0;
  const feed = (patch: Partial<HandSample> = {}, elapsed = 33) => hand.update({ ...rest, ...patch }, at += elapsed);
  for (let frame = 0; frame < 7; frame++) feed();
  build(feed);
  return actions;
}

const gentlePinch = replayHand((feed) => {
  feed({ pinch: 0.29 });
  feed({ pinch: 0.28 });
  feed();
  feed();
});
const slowCameraGuard = replayHand((feed) => {
  for (let frame = 0; frame < 5; frame++) feed({ pinch: 0.08 }, 66);
});
const swipeAndReturn = replayHand((feed) => {
  for (let step = 1; step <= 4; step++) feed({ x: rest.x + 0.043 * step });
  for (let frame = 0; frame < 13; frame++) feed({ x: rest.x + 0.172 });
  for (let step = 3; step >= 0; step--) feed({ x: rest.x + 0.043 * step });
  for (let frame = 0; frame < 5; frame++) feed();
});
const landmarkJump = replayHand((feed) => {
  for (let frame = 0; frame < 5; frame++) feed({ x: rest.x + 0.39 });
});
console.log('[hand replay]', { gentlePinch, slowCameraGuard, swipeAndReturn, landmarkJump });
assert.deepEqual(gentlePinch, ['punch'], 'two consistent frames of a gentle pinch should count');
assert.deepEqual(slowCameraGuard, ['guard'], 'guard should depend on clock time at 15 FPS');
assert.deepEqual(swipeAndReturn, ['right'], 'returning the hand should not issue another dodge');
assert.deepEqual(landmarkJump, [], 'a discontinuous landmark jump is not a swipe');
const camera = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
camera[0].y = 0.66;
camera[9].y = 0.43;
camera[5].x = 0.44;
camera[17].x = 0.58;
camera[8].x = 0.506;
const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
world[0].y = 0.08;
world[5].x = -0.035;
world[17].x = 0.035;
world[8].z = 0.048;
assert(sampleHand(camera, undefined, 0.75)!.pinch < 0.15, '2D-only fallback remains available');
assert(sampleHand(camera, world, 0.75)!.pinch > 0.44, 'overlapping fingertips at different depths stay open');
world[8].z = 0.004;
assert(sampleHand(camera, world, 0.75)!.pinch < 0.15, 'a real 3D pinch stays closed');

console.log('\n✅ Combat smoke test complete.');
const dualActions: string[] = [];
const dual = new DualHandControls({
  punch: (_move, side) => dualActions.push(side ?? ''),
  dodge: () => {},
  guard: (held) => dualActions.push(held ? 'guard' : 'release')
}, () => {}, () => {});
let dualTime = 0;
const dualFrames = (count: number, left = 0.8, right = 0.8) => {
  for (let i = 0; i < count; i++) dual.update({
    left: { ...rest, pinch: left }, right: { ...rest, pinch: right }
  }, dualTime += 33);
};
dualFrames(5);
dualFrames(3, 0.1);
dualFrames(2);
dualFrames(3, 0.8, 0.1);
dualFrames(2);
dualFrames(10, 0.1, 0.1);
dualFrames(2, 0.8, 0.1);
dualFrames(2);
dualFrames(3, 0.1, 0.1);
dualFrames(2);
assert.deepEqual(dualActions, ['left', 'right', 'guard', 'release'], 'both hands release without phantom punches');

type Pair = { left?: Partial<HandSample> | null; right?: Partial<HandSample> | null };
function replayDual(run: (frame: (patch?: Pair, interval?: number) => void) => void): string[] {
  const actions: string[] = [];
  const hand = new DualHandControls({
    punch: (move, side) => actions.push(side ? `${move ?? 'jab'}-${side}` : move!),
    dodge: (direction) => actions.push(`dodge-${direction}`),
    guard: (held) => actions.push(held ? 'guard' : 'release'),
    walk: (direction) => actions.push(direction < 0 ? 'walk-left' : direction > 0 ? 'walk-right' : 'walk-stop')
  }, () => {}, () => {});
  let at = 0;
  const feed = ({ left, right }: Pair = {}, interval = 33) => hand.update({
    left: left === null ? undefined : { ...rest, x: 0.30, ...left },
    right: right === null ? undefined : { ...rest, x: 0.70, ...right }
  }, at += interval);
  for (let frame = 0; frame < 6; frame++) feed();
  run(feed);
  return actions;
}

for (const side of ['left', 'right'] as const) {
  const actions = replayDual((feed) => {
    const start = side === 'left' ? 0.30 : 0.70;
    feed({ [side]: { pinch: 0.1 } });
    for (let step = 1; step <= 4; step++) feed({ [side]: { pinch: 0.1, x: start + 0.033 * step } });
    feed({ [side]: { x: start + 0.132 } });
  });
  assert.deepEqual(actions, [`hook-${side}`], 'a hook should consume its pinch release');
}
for (const move of ['clap', 'spread'] as const) {
  const actions = replayDual((feed) => {
    const step = (offset: number) => feed({ left: { x: 0.30 + offset }, right: { x: 0.70 - offset } });
    if (move === 'spread') {
      for (let i = 1; i <= 16; i++) step(0.008 * i);
      for (let i = 0; i < 8; i++) step(0.13);
      for (let i = 4; i >= 0; i--) step(0.026 * i);
    } else {
      for (let i = 1; i <= 5; i++) step(0.026 * i);
      for (let i = 4; i >= 0; i--) step(0.026 * i);
    }
  });
  assert.deepEqual(actions, [move], 'one two-hand attack, with no phantom dodge or attack on return');
}
for (const direction of [-1, 1]) {
  const actions = replayDual((feed) => {
    for (let frame = 0; frame <= 21; frame++) {
      const angle = direction * frame * Math.PI / 10;
      feed({ left: { pinch: 0.1 }, right: { x: 0.70 + 0.067 * Math.cos(angle), y: 0.5 + 0.067 * Math.sin(angle) } });
    }
    feed();
  });
  assert.deepEqual(actions, ['circle-right'], 'one full circle should work in either direction and suppress swipes');
}
assert.deepEqual(replayDual((feed) => {
  for (let i = 1; i <= 5; i++) feed({ left: { x: 0.30 + i * 0.033 }, right: { x: 0.70 + i * 0.033 } });
}), ['dodge-right'], 'moving hands together to one side is a dodge');
assert.deepEqual(replayDual((feed) => {
  for (let i = 1; i <= 5; i++) feed({ left: { pinch: 0.1 }, right: { x: 0.70 - i * 0.034 } });
  for (let i = 0; i < 9; i++) feed({ left: { pinch: 0.1 }, right: { x: 0.53 } });
  feed();
}), ['walk-left', 'walk-stop'], 'holding a straight offset walks and never becomes a circle');
assert.deepEqual(replayDual((feed) => {
  for (let i = 1; i <= 4; i++) feed({ left: { pinch: 0.1 }, right: { x: 0.70 - i * 0.034 } });
  for (let i = 3; i >= 0; i--) feed({ left: { pinch: 0.1 }, right: { x: 0.70 - i * 0.034 } });
  for (let i = 0; i < 5; i++) feed({ left: { pinch: 0.1 } });
  feed();
}), [], 'a quick offset and return is neither walk nor circle');
for (const direction of [-1, 1]) {
  const move = direction < 0 ? 'walk-left' : 'walk-right';
  const actions = replayDual((feed) => {
    const pinch = { pinch: 0.1 };
    for (let i = 0; i < 4; i++) feed({ left: pinch });
    for (let i = 1; i <= 4; i++) feed({ left: pinch, right: { x: 0.70 + direction * i * 0.031 } });
    for (let i = 0; i < 13; i++) feed({ left: pinch, right: { x: 0.70 + direction * 0.124 } });
    if (direction < 0) feed({ left: pinch, right: { x: 0.70 } });
    else feed({ left: pinch, right: null });
    feed();
  });
  assert.deepEqual(actions, [move, 'walk-stop'], 'steady offset walks, re-centering or a missing hand stops');
}
const walkingFighter = new PlayerFighter();
for (const axis of [-1, 1] as const) {
  walkingFighter.reset();
  walkingFighter.setWalk(axis);
  for (let frame = 0; frame < 40; frame++) walkingFighter.update(1 / 60);
  assert(walkingFighter.footworkOffset * axis > 0.35, 'walk changes the fighter’s world position');
  walkingFighter.setWalk(0);
  const stoppedAt = walkingFighter.footworkOffset;
  for (let frame = 0; frame < 20; frame++) walkingFighter.update(1 / 60);
  assert.equal(walkingFighter.footworkOffset, stoppedAt, 'walking stops without snapping back');
}
for (const name of ['jab-left', 'jab-right', 'guard', 'left', 'right', 'uppercut', 'belly', 'hook-left', 'hook-right',
  'clap', 'spread', 'circle', 'walk-left', 'walk-right'] as const) {
  const { frames, trigger, release } = gestureDemo(name);
  assert.equal(frames[0][0], 0);
  assert(frames.some(([t]) => Math.abs(t - trigger) < 1e-4), name + ' should sync with an illustrated pose');
  assert(frames.every(([t], i) => i === 0 || t > frames[i - 1][0]), name + ' has ordered frames');
  if (release !== undefined) assert(release > trigger);
}
console.log(`   npcDamageTotal=${npcDamageTotal}, playerHurtTotal=${playerHurtTotal}, npcKO=${npcKO}, playerKO=${playerKO}`);
