import { Combat, type CombatCallback } from '../src/games/fat-fighter/Combat';
import { CAMPAIGN, readProgress, stampStage, checkInStatus, checkInTotal } from '../src/games/fat-fighter/Campaign';
import { BOSS_CONCESSION, STAGE_TALK, StageTalk, type TalkEvent } from '../src/games/fat-fighter/StageTalk';
import { heroAppearance, growthLevel } from '../src/games/fat-fighter/HeroGrowth';
import type { GameEvent } from '../src/core/types';
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
const event = (name: string, direction?: string): GameEvent => ({
  type: direction ? 'gesture' : 'attack', name, humanId: 'test', confidence: 1, timestamp: 0, payload: { direction }
});
function run(id: string) {
  const index = CAMPAIGN.findIndex((s) => s.id === id);
  const stage = CAMPAIGN[index];
  const warnings: string[] = [], feedback: string[] = [];
  const cb: CombatCallback = {
    onNpcTelegraph: (t) => warnings.push(t), onNpcDamage: (_d, _c, t) => feedback.push(t),
    onNpcMiss() {}, onPlayerDamage() {}, onPlayerDodge() {}, onPlayerBlock() {}, onNpcStrike() {},
    onNpcInterrupted() {}, onNpcAttackLand() {}, onCombo() {}, onKO() {}, onDialogue() {}
  };
  const combat = new Combat(cb);
  combat.startRound(index, 0, stage);
  return { combat, stage, index, warnings, feedback,
    hit: (at: number, name = 'punch_left') => combat.onPlayerAttack(event(name), at),
    first: (guard = false) => {
      if (guard) combat.setPlayerGuard(true, 1940);
      combat.update(2000);
      combat.update(2000 + stage.beats[0].duration);
      if (guard) combat.setPlayerGuard(false);
    }
  };
}
const restore = Math.random;
Math.random = () => 0.9;
try {
  check(CAMPAIGN.length === 21 && new Set(CAMPAIGN.map((s) => s.id)).size === 21, '21 unique stages');
  check(Object.keys(STAGE_TALK).length === CAMPAIGN.length, 'all 21 stages have lines');
  const events: TalkEvent[] = ['intro','windup','punished','hurt','win','lose','retry'];
  for (const {id} of CAMPAIGN) {
    const key = id as keyof typeof STAGE_TALK;
    const stageTalk = new StageTalk();
    stageTalk.start(id);
    check(BOSS_CONCESSION[key].length > 5, 'boss concession: ' + id);
    for (const cue of events) {
      const pool: readonly string[] = STAGE_TALK[key][cue];
      check(pool.length >= 2 && new Set(pool).size === pool.length, 'unique variants: ' + id + ' ' + cue);
      const cycle = Array.from({length: pool.length}, () => stageTalk.next(cue));
      check(new Set(cycle).size === pool.length, 'no repeats within cycle: ' + id + ' ' + cue);
    }
    stageTalk.start(id);
    check(stageTalk.next('lose') !== STAGE_TALK[key].lose[0], 'retry changes loss line: ' + id);
    check(stageTalk.next('retry') !== STAGE_TALK[key].intro[0], 'retry line differs from intro: ' + id);
  }
  let previous = heroAppearance(0, 'original');
  const startOutfit = previous.outfit.top;
  for (let level = 1; level <= 21; level++) {
    const next = heroAppearance(level, 'original');
    check(next.silhouette < previous.silhouette && next.depth < previous.depth && next.posture > previous.posture
      && next.face < previous.face, `level ${level} evolves posture and silhouette`);
    check(next.phase === level && next.name !== previous.name, `distinct growth milestone ${level}`);
    for (const shift of [0,8,16]) {
      check(Math.abs(((next.outfit.top >> shift) & 255) - ((startOutfit >> shift) & 255)) <= 16,
        `reference hoodie retains palette at step ${level}`);
    }
    previous = next;
  }
  // Growth is continuous silhouette/posture; the reference costume no longer changes color each day.
  check(growthLevel({next:20, cleared:false, look:'original'}) === 20 &&
    growthLevel({next:20, cleared:true, look:'bright'}) === 21, 'roof win grants final growth');
  check(heroAppearance(8, 'bright').outfit.top === heroAppearance(8, 'original').outfit.top,
    'ending clothes not used early');
  check(heroAppearance(21, 'bright').outfit.top !== heroAppearance(21, 'cool').outfit.top,
    'ending clothes differ');
  check(CAMPAIGN[20].id === 'future', 'roof finale');
  check(readProgress('{bad').next === 0 && readProgress('null').next === 0 && readProgress('{"next":13}').next === 0, 'invalid save safe');
  check(readProgress('{"next":3,"look":"cool"}').look === 'original', 'outfit locked until clear');
  check(readProgress('{"version":2,"next":20,"cleared":true,"look":"bright"}').look === 'bright', 'unlocked outfit persists');

  let checkIn = readProgress(null);
  check(checkInStatus(checkIn, 0) === 'ready' && checkInStatus(checkIn, 1) === 'locked', 'fresh account opens day one only');
  check(stampStage(checkIn, 20) === checkIn, 'cannot jump to last day');
  for(let i=0;i<CAMPAIGN.length;i++){
    check(checkInStatus(checkIn, i) === 'ready', 'ordered next day');
    const before = checkIn;
    checkIn = stampStage(checkIn, i);
    check(checkIn !== before && checkInStatus(checkIn, i) === 'stamped' && checkInTotal(checkIn) === i+1, 'stamp once on win');
    check(stampStage(checkIn, i) === checkIn, 'replay never duplicates stamps');
  }
  check(checkIn.cleared && checkInTotal(checkIn) === 21, 'day 21 stamps separately from unlock');
  check(checkInStatus(checkIn, Infinity) === 'locked' && checkInStatus(checkIn, -1) === 'locked', 'invalid levels never open');

  const legacy = readProgress('{"next":12,"cleared":true,"look":"bright"}');
  check(legacy.next === 12 && !legacy.cleared && legacy.look === 'bright' && legacy.carry, 'previous rooftop win migrates to day 13 and keeps outfit');
  check(readProgress('{"next":6,"look":"original"}').next === 6, 'previous unfinished chapter is unchanged');
  check(readProgress('{"version":2,"next":21}').next === 0, 'out of range v2 save');
  check(readProgress('{"version":2,"next":15,"look":"cool","carry":true}').look === 'cool', 'carried outfit persists');

  const battery = run('battery'); battery.hit(600); const afterHit = battery.combat.npcHp;
  battery.combat.update(4300); check(battery.combat.npcHp === afterHit,'battery waits four seconds');
  battery.combat.update(4630); check(battery.combat.npcHp > afterHit,'battery recharges after inactivity');
  const stamps = run('stamps'); stamps.hit(400); const one = stamps.combat.npcHp;
  stamps.hit(900,'body_left');
  check(one - stamps.combat.npcHp >= 16,'stamps grant extra damage on move change');
  const vending = run('vending'); vending.hit(400); vending.hit(750,'punch_right');
  check(vending.combat.npcHp === vending.stage.hp - 8,'vending blocks the same category');
  vending.hit(1300,'body_left'); check(vending.combat.npcHp < vending.stage.hp - 8,'vending accepts light to heavy');
  const bowling = run('bowling'); bowling.hit(600);
  check(bowling.combat.npcHp === bowling.stage.hp,'first bowling hit clears bumper');
  bowling.hit(1100); const gapHp = bowling.combat.npcHp;
  bowling.first(); bowling.hit(3100);
  check(bowling.combat.npcHp === gapHp,'bowling bumper returns after body hit');
  const manual = run('manual'); manual.hit(680); manual.first(true); manual.hit(3000);
  check(manual.combat.npcHp === manual.stage.hp,'manual needs two defenses');
  manual.combat.setPlayerGuard(true,4000);manual.combat.update(4700);manual.combat.update(5560);manual.hit(5600);
  check(manual.combat.npcHp < manual.stage.hp,'two successful defenses open manual');
  const compare = run('compare');
  for(let i=0;i<5;i++) compare.hit(200+i*310,'body_left');
  compare.combat.update(1840);
  check(compare.warnings[0]?.startsWith('连播') && compare.combat.playerHp ===120,'half-health starts real rapid sequence');
  const elevator = run('elevator'); elevator.hit(500); elevator.hit(1000);
  check(elevator.combat.npcHp === elevator.stage.hp,'elevator two lights first');
  elevator.hit(1550); check(elevator.combat.npcHp < elevator.stage.hp,'elevator vulnerable after two');
  const eraser = run('eraser'); eraser.first(true); eraser.hit(2930);
  check(eraser.stage.hp - eraser.combat.npcHp === 16,'successful guard powers next hit');

  const delivery = run('delivery'); delivery.first(true); delivery.hit(3120);
  check(delivery.combat.npcHp < delivery.stage.hp && delivery.combat.playerHp > 100, 'opening guard and counter');
  const heal = run('duvet'); heal.hit(620); const hurtHp = heal.combat.npcHp; heal.first();
  check(heal.combat.npcHp > hurtHp, 'duvet heals on hit');
  const clock = run('tomorrow'); clock.hit(1650);
  check(clock.combat.npcHp === clock.stage.hp, 'clock shuts shield');
  clock.first(true); clock.hit(3040);
  check(clock.combat.npcHp < clock.stage.hp, 'counter opens clock shield');
  for (const id of ['scroll', 'boba']) {
    const f = run(id); f.first();
    check(f.combat.playerHp === 120 && !f.combat.dodgeWindowOpen(), 'fake does not land');
    const secondStart = 2200 + f.stage.beats[0].duration;
    f.combat.update(secondStart); f.combat.update(secondStart + f.stage.beats[1].duration);
    check(f.combat.playerHp < 120, 'real beat lands');
  }
  const judge = run('judge'); judge.hit(400, 'uppercut_left');
  check(judge.combat.npcHp === judge.stage.hp, 'judge rejects heavy');
  judge.hit(800); judge.hit(1300, 'uppercut_left');
  check(judge.combat.npcHp < judge.stage.hp - 8, 'jab opens judge');
  const decoy = run('decoy'); decoy.combat.update(2000); decoy.hit(2120);
  check(decoy.combat.npcHp === decoy.stage.hp, 'decoy protects during warning');
  decoy.combat.update(2900); decoy.hit(2930);
  check(decoy.combat.npcHp < decoy.stage.hp, 'decoy disappears after attack');
  const patience = run('face'); patience.hit(500);
  check(patience.combat.npcHp === patience.stage.hp, 'patience charges first');
  patience.first(true); patience.hit(2900);
  check(patience.combat.npcHp < patience.stage.hp, 'patience rewards counter');
  const echo = run('echo');
  for (let i = 1; i <= 3; i++) echo.hit(i * 400, 'body_left');
  check(echo.combat.npcHp <= echo.stage.hp / 2 || echo.combat.npcHp - 5 <= echo.stage.hp / 2, 'echo near half health');
  if (echo.combat.npcHp > echo.stage.hp / 2) echo.hit(1400, 'body_left');
  echo.combat.update(1710);
  check(echo.warnings[0]?.includes('第二重'), 'echo triggers second beat at half health');
  const trap = run('sunk'); trap.hit(300); trap.hit(600); const before = trap.combat.npcHp; trap.hit(900);
  check(trap.combat.npcHp === before && trap.combat.playerHp < 120, 'third chain hit trapped');
  trap.hit(2000); check(trap.combat.npcHp < before, 'can recover from trap');
  const post = run('post'); post.hit(500);
  check(post.combat.npcHp === post.stage.hp, 'post shield initially locked');
  post.first(true); post.hit(3000);
  check(post.combat.npcHp < post.stage.hp, 'guard opens post shield');
  const quit = run('quit'); quit.first(); quit.combat.update(4600);
  check(quit.warnings[1]?.startsWith('重放'), 'repeat last missed beat');
  quit.combat.startRound(quit.index, 0, quit.stage); quit.combat.update(2000);
  check(quit.warnings[2]?.startsWith('重放'), 'retry remembers last missed beat');
  const mirror = run('future'); mirror.hit(400); const once = mirror.combat.npcHp; mirror.hit(900, 'punch_right');
  check(mirror.combat.npcHp === once, 'mirror recognizes the same family');
  mirror.hit(1400, 'body_right'); check(mirror.combat.npcHp < once, 'change family to beat mirror');
} finally { Math.random = restore; }
console.log('Campaign: 21 stages, every rule, retry memory and save data verified.');
