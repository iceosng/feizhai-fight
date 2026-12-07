// Replay synthetic hand observations through recognition -> avatar contact -> combat.
import assert from 'node:assert/strict';
import { Combat, type CombatCallback } from '../src/games/fat-fighter/Combat';
import { DualHandControls } from '../src/games/fat-fighter/DualHandControls';
import { PUNCH_MOVES } from '../src/games/fat-fighter/attackMoves';
import { PlayerFighter } from '../src/games/fat-fighter/fighters/PlayerFighter';
import type { HandSample } from '../src/games/fat-fighter/HandControls';
import type { GameEvent } from '../src/core/types';

const fixedRandom = Math.random;
Math.random = () => 0.5;
const ev = (type: GameEvent['type'], name: string, timestamp: number, payload: Record<string, unknown> = {}): GameEvent =>
  ({ type, name, timestamp, payload, humanId: 'test', confidence: 1 });

function makeRig() {
  const player = new PlayerFighter();
  const hitZones: string[] = [], damages: number[] = [], contacts: string[] = [];
  const noop = () => {};
  const callbacks: CombatCallback = {
    onPlayerDamage: noop, onNpcDamage: (damage, _crit, _text, _counter, zone) => { damages.push(damage); hitZones.push(zone); },
    onPlayerDodge: noop, onPlayerBlock: noop, onNpcTelegraph: noop, onNpcStrike: noop, onNpcInterrupted: noop,
    onNpcAttackLand: noop, onNpcMiss: noop, onCombo: noop, onKO: noop, onDialogue: noop
  };
  const combat = new Combat(callbacks);
  combat.startRound(0, 0);
  let gameMs = 0;
  return { player, combat, contacts, hitZones, damages, step: (dt: number) => {
    gameMs += dt * 1000;
    const hit = player.update(dt);
    if (hit) {
      assert.ok(hit.point.toArray().every(Number.isFinite), 'avatar contact must be a finite 3D point');
      contacts.push(hit.event.name);
      combat.onPlayerAttack(hit.event, gameMs);
    }
    combat.update(gameMs);
  }};
}

type Patch = { left?: Partial<HandSample> | null; right?: Partial<HandSample> | null };
type Feed = (patch?: Patch, ms?: number) => void;
type InputCase = {
  label: string; setup: (feed: Feed) => void;
  gesture: string; attack?: string; zone?: string; damage?: number;
};

const left = { x: 0.30, y: 0.50, pinch: 0.8, palm: 0.13 };
const right = { ...left, x: 0.70 };

const cases: InputCase[] = [];
for (const side of ['left', 'right'] as const) {
  const center = side === 'left' ? 0.30 : 0.70;
  cases.push({
    label: 'jab ' + side,
    setup: feed => { for (let i = 0; i < 3; i++) feed({ [side]: { pinch: 0.10 } }); feed(); feed(); },
    gesture: 'jab:' + side, attack: 'punch_' + side, zone: 'face', damage: 8
  }, {
    label: 'hook ' + side,
    setup: feed => {
      feed({ [side]: { pinch: 0.1 } });
      for (let i = 1; i <= 4; i++) feed({ [side]: { pinch: 0.1, x: center + .033 * i } });
      feed({ [side]: { x: center + .132 } });
    },
    gesture: 'hook:' + side, attack: 'hook_' + side, zone: 'face', damage: 14
  });
}
for (const [move, direction, zone, damage] of [['uppercut', -1, 'chin', 16], ['belly', 1, 'belly', 11]] as const) {
  cases.push({
    label: move, setup: feed => {
      for (let i = 1; i <= 5; i++) feed({ right: { y: 0.50 + .042 * i * direction } });
    },
    gesture: move + ':right', attack: PUNCH_MOVES[move].prefix + '_right', zone, damage
  });
}
for (const [move, attack, zone, damage] of [
  ['clap', 'clap_left', 'belly', 19], ['spread', 'spread_left', 'chin', 22], ['circle', 'circle_right', 'face', 18]
] as const) {
  cases.push({
    label: move, gesture: move === 'circle' ? 'circle:right' : move, attack, zone, damage,
    setup: feed => {
      if (move === 'circle') {
        for (let i = 0; i <= 21; i++) {
          const angle = i * Math.PI / 10;
          feed({ left: { pinch: .10 }, right: { x: .70 + .067 * Math.cos(angle), y: .50 + .067 * Math.sin(angle) } });
        }
        feed();
        return;
      }
      const moveBoth = (d: number) => feed({ left: { x: .30 + d }, right: { x: .70 - d } });
      if (move === 'spread') {
        for (let i = 1; i <= 16; i++) moveBoth(.008 * i);
        for (let i = 0; i < 8; i++) moveBoth(.13);
      } else for (let i = 1; i <= 5; i++) moveBoth(.026 * i);
      for (let i = 4; i >= 0; i--) moveBoth(.026 * i);
    }
  });
}
function replay(spec: InputCase, renderStep: number): void {
  const rig = makeRig();
  let inputAt = 0, carry = 0;
  const gestures: string[] = [];
  const controls = new DualHandControls({
    punch: (move = 'jab', side) => {
      gestures.push(side ? move + ':' + side : move);
      const name = PUNCH_MOVES[move].prefix + '_' + (side ?? 'left');
      // Deliberately use the actual game's event names, not fixture.expected names.
      rig.player.onAttack(ev('attack', name, inputAt));
    },
    dodge: dir => { gestures.push('dodge:' + dir); rig.player.onDodge(dir); },
    guard: held => { gestures.push(held ? 'guard' : 'release'); rig.player.setGuard(held); },
    walk: direction => { if (direction) gestures.push('walk:' + direction); rig.player.setWalk(direction); }
  }, () => {}, () => {});
  const feed: Feed = ({ left: lp, right: rp } = {}, ms = 33) => {
    inputAt += ms;
    carry += ms / 1000;
    while (carry >= renderStep) { rig.step(renderStep); carry -= renderStep; }
    controls.update({
      left: lp === null ? undefined : { ...left, ...lp },
      right: rp === null ? undefined : { ...right, ...rp }
    }, inputAt);
  };
  for (let i = 0; i < 6; i++) feed();
  spec.setup(feed);
  for (let i = 0; i < 11; i++) feed();
  for (let t = 0; t < .8; t += renderStep) rig.step(renderStep);
  assert.deepEqual(gestures, [spec.gesture], spec.label + ': no unintended or duplicate gesture');
  assert.deepEqual(rig.contacts, spec.attack ? [spec.attack] : [], spec.label + ': one avatar contact');
  assert.deepEqual(rig.hitZones, spec.zone ? [spec.zone] : [], spec.label + ': correct hit zone');
  assert.deepEqual(rig.damages, spec.damage ? [spec.damage] : [], spec.label + ': correct damage');
}
let matrix = 0;
for (const renderStep of [1/60, 1/30, 1/15, .32]) {
  for (const spec of cases) { replay(spec, renderStep); matrix++; }
}
for (const side of ['left', 'right'] as const) {
  const rig = makeRig();
  rig.player.onAttack(ev('attack', 'kick_' + side, 0));
  for (let i = 0; i < 24; i++) rig.step(1 / 30);
  assert.deepEqual(rig.contacts, ['kick_' + side]);
  assert.deepEqual(rig.hitZones, ['feet']);
  assert.deepEqual(rig.damages, [12]);
}
for (const defense of ['guard', 'right dodge'] as const) {
  const rig = makeRig();
  let time = 0;
  const actions: string[] = [];
  const controls = new DualHandControls({
    punch: () => assert.fail('defense cannot emit a punch'),
    dodge: dir => {
      actions.push(dir);
      rig.player.onDodge(dir);
      rig.combat.onPlayerDodge(ev('gesture', 'dodge', time, { direction: dir }), time);
    },
    guard: held => {
      if (held) actions.push('guard');
      rig.player.setGuard(held);
      rig.combat.setPlayerGuard(held, time);
    }
  }, () => {}, () => {});
  const sample = (frame: number) => {
    time += 33;
    let delta = 0;
    let pinch = .8;
    if (defense === 'guard' && time >= 2320) pinch = .1;
    if (defense === 'right dodge') delta = Math.max(0, Math.min(5, frame - 85)) * .033;
    controls.update({left: { ...left, x: left.x + delta, pinch }, right: { ...right, x: right.x + delta, pinch }}, time);
    rig.step(.033);
  };
  for (let frame = 1; frame <= 97; frame++) sample(frame);
  assert.deepEqual(actions, [defense === 'guard' ? 'guard' : 'right']);
  assert.equal(rig.combat.playerMaxHp - rig.combat.playerHp, defense === 'guard' ? 4 : 0);
  assert.ok(rig.combat.counterRemaining() > 0, 'a valid defense opens the next counter');
}
Math.random = fixedRandom;
console.log('EXTENDED_REPLAY:', matrix, 'hand-gesture-to-contact cases;', 2, 'kick-to-contact cases;', 2, 'hand-defense-to-counter cases');
console.log('Actions verified:', cases.map(spec => spec.label).join(', ') + ', left/right kick (animation and hit logic)');
