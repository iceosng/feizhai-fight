// ─────────────────────────────────────────────────────────────────────────────
// Game — the state machine tying Arena + Combat + HUD + fighters together.
// Flow: intro → round1(胖子) → round2(奶茶) → round3(胖版自己) → victory / defeat
// ─────────────────────────────────────────────────────────────────────────────

import type { GameEvent } from '../../core/types';
import { Vector3 } from 'three';
import { Arena } from './Arena';
import { HUD } from './HUD';
import { Combat } from './Combat';
import { PlayerFighter } from './fighters/PlayerFighter';
import type { NpcFighter } from './fighters/NpcFighter';
import { FatGuy } from './characters/FatGuy';
import { MilkTea } from './characters/MilkTea';
import { FatSelf } from './characters/FatSelf';
import { HIT_REACTIONS, ROUND_DIALOGUES, pick } from './dialogue';
import { hitZone, PUNCH_MOVES, specialMove, type HitZone, type PunchMove } from './attackMoves';

type State = 'idle' | 'roundIntro' | 'fighting' | 'roundEnd' | 'victory' | 'defeat';
export type PracticeMove = 'guard' | 'left' | 'right' | `${'jab' | 'hook' | 'walk'}-${'left' | 'right'}`
  | Exclude<PunchMove, 'jab' | 'hook'>;

interface Demonstration {
  move: PracticeMove;
  elapsed: number;
  trigger: number;
  duration: number;
  release?: number;
  frame: (seconds: number) => void;
  done: () => void;
}

const NPC_FACTORIES: (() => NpcFighter)[] = [
  () => new FatGuy(),
  () => new MilkTea(),
  () => new FatSelf()
];
const HIT_EFFECT = { face: 'face', belly: 'belly', chin: 'launch', feet: 'dust' } as const;

export class Game {
  private state: State = 'idle';
  private round = 0;
  private player = new PlayerFighter();
  private npc: NpcFighter | null = null;
  private combat: Combat;
  private totalCalories = 0;
  private lastContact = new Vector3();
  private fightClock = 0;
  private clockFrameAt = performance.now();
  private inputReady = true;
  private guardHeld = false;
  private lastReaction = '';
  private demonstration: Demonstration | null = null;

  constructor(private arena: Arena, private hud: HUD) {
    this.combat = new Combat({
      onNpcDamage: (dmg, isCrit, text, counter, zone) => this.handleNpcDamage(dmg, isCrit, text, counter, zone),
      onPlayerDamage: (dmg) => this.hud.float(`-${dmg}`, 'miss', 0.28, 0.48),
      onNpcAttackLand: (dmg, text) => this.handlePlayerHurt(dmg, text),
      onPlayerDodge: () => {},
      onPlayerBlock: () => {
        this.player.onBlock();
        this.hud.hideTelegraph();
        this.hud.float('格挡', 'miss', 0.28, 0.44);
        this.arena.effects.spawn('block', this.playerPoint(1.55, 0.43));
      },
      onNpcTelegraph: (text, duration) => {
        this.hud.showTelegraph(text);
        this.npc?.onTelegraph(duration);
      },
      onNpcStrike: () => {
        this.npc?.onAttack();
        if (this.npc) this.arena.effects.spawn('swing', this.npc.model.position.clone().add(new Vector3(-0.65, 1.56, 0.32)), -1);
      },
      onNpcInterrupted: () => {
        this.npc?.cancelAttack();
        this.hud.hideTelegraph();
      },
      onNpcMiss: () => { this.hud.hideTelegraph(); this.hud.float('闪避', 'miss', 0.28, 0.44); },
      onPlayerParry: () => {
        this.player.onBlock();
        this.hud.hideTelegraph();
        this.hud.float('精准招架', 'crit', 0.28, 0.44);
        this.arena.effects.spawn('block', this.playerPoint(1.55, 0.43));
      },
      onCombo: (count) => this.hud.setCombo(count),
      onKO: (who) => this.onKO(who),
      onDialogue: (text) => this.hud.dialogue(text)
    });
  }

  init(): void {
    this.player.init(this.arena.scene);
    this.npc = NPC_FACTORIES[0]();
    this.npc.init(this.arena.scene);
  }

  /** Kick off the whole 3-round gauntlet. */
  async startGame(): Promise<void> {
    this.stopDemonstration();
    this.totalCalories = 0;
    await this.startRound(0);
  }

  /** Advance one frame. */
  update(dt: number): void {
    this.clockFrameAt = performance.now();
    if (this.state === 'fighting' && !this.inputReady) return;
    const motionDt = this.demonstration ? dt * 0.72 : dt;
    const contact = this.player.update(motionDt);
    if (this.npc?.update(motionDt)) {
      const floor = this.npc.model.position.clone().setY(0.05);
      this.arena.effects.spawn('dust', floor);
      this.arena.shake(0.18);
    }

    if (this.demonstration) {
      if (contact) {
        const zone = hitZone(contact.event.name);
        this.arena.effects.spawn(specialMove(contact.event.name) ?? 'swing', contact.point);
        if (this.npc) this.arena.effects.spawn(HIT_EFFECT[zone], this.npc.hitPoint(zone));
        this.npc?.onHurt(zone);
      }
      this.updateDemonstration(this.demonstration, dt);
    } else if (this.state === 'fighting') {
      this.fightClock += dt * 1000;
      if (contact) {
        this.lastContact.copy(contact.point);
        this.arena.effects.spawn(specialMove(contact.event.name) ?? 'swing', contact.point);
        if (this.player.footworkOffset < -0.48 && !specialMove(contact.event.name)) {
          this.hud.float('距离太远', 'miss', 0.48, 0.44);
        } else this.combat.onPlayerAttack(contact.event);
      }
      if (this.state === 'fighting') this.combat.update(this.fightClock);
      this.hud.setPlayerHp(this.combat.playerHp / this.combat.playerMaxHp);
      this.hud.setNpcHp(this.combat.npcHp / this.combat.npcMaxHp);
      if (this.state === 'fighting') {
        this.hud.setFightCues(this.combat.warningRemaining(), this.combat.counterRemaining(), this.combat.dodgeWindowOpen());
        this.arena.signalDodge(this.combat.dodgeDirection());
      }
    }
    this.arena.positionShadows(this.player.model.position, this.npc?.model.position);
  }

  demonstrate(move: PracticeMove, timing: { trigger: number; duration: number; release?: number },
    frame: (seconds: number) => void, done: () => void): void {
    this.stopDemonstration();
    this.player.reset();
    this.demonstration = { move, elapsed: 0, ...timing, frame, done };
    frame(0);
  }

  private stopDemonstration(): void {
    if (!this.demonstration) return;
    this.demonstration = null;
    this.player.reset();
    this.npc?.cancelAttack();
  }

  private updateDemonstration(demo: Demonstration, dt: number): void {
    const before = demo.elapsed;
    demo.elapsed += dt;
    const { move, elapsed, trigger } = demo;
    demo.frame(elapsed);
    if (before < trigger && elapsed >= trigger) {
      if (move === 'guard') {
        this.npc?.onTelegraph(420);
        this.player.setGuard(true);
      } else if (move === 'walk-left' || move === 'walk-right') {
        this.player.setWalk(move === 'walk-left' ? -1 : 1);
      } else if (move === 'left' || move === 'right') {
        this.player.onDodge(move);
        this.arena.effects.spawn('dash', this.playerPoint(0.95), move === 'right' ? 1 : -1);
      } else {
        const [punch, side = 'left'] = move.split('-');
        this.player.onAttack({
          type: 'attack', name: `${PUNCH_MOVES[punch as PunchMove].prefix}_${side}`,
          payload: { side }, humanId: 'player', confidence: 1, timestamp: this.clockFrameAt
        });
      }
    }
    if (move === 'guard' && demo.release !== undefined) {
      if (before < trigger + 0.59 && elapsed >= trigger + 0.59) {
        this.npc?.onAttack();
        this.player.onBlock();
        this.arena.effects.spawn('block', this.playerPoint(1.55, 0.43));
      }
      if (elapsed >= demo.release) this.player.setGuard(false);
    }
    const walk = move === 'walk-left' || move === 'walk-right';
    if (walk && demo.release !== undefined && elapsed >= demo.release) this.player.setWalk(0);
    if (elapsed >= demo.duration) {
      this.demonstration = null;
      if (walk) this.player.reset();
      demo.done();
    }
  }

  // ── GIE event entry points (called from main.ts) ──────────────────────────
  onPlayerAttack(event: GameEvent): void {
    if (this.state !== 'fighting' || !this.inputReady) return;
    this.player.onAttack(event);
  }

  onPlayerDodge(event: GameEvent): void {
    if (this.state !== 'fighting' || !this.inputReady) return;
    this.player.onDodge(event.payload.direction);
    this.combat.onPlayerDodge(event, this.inputTime(event.timestamp));
    this.arena.effects.spawn('dash', this.playerPoint(0.95), event.payload.direction === 'right' ? 1 : -1);
  }

  setPlayerGuard(active: boolean, at = performance.now()): void {
    this.guardHeld = active;
    this.player.setGuard(active);
    this.combat.setPlayerGuard(active, this.inputTime(at));
  }

  setInputReady(ready: boolean): void {
    this.inputReady = ready;
    if (!ready && !this.demonstration) {
      this.setPlayerGuard(false);
      this.setPlayerPreparation(0);
      this.player.setWalk(0);
    }
  }

  setPlayerPreparation(progress: number): void {
    this.player.setPreparation(progress);
  }

  setPlayerWalk(direction: -1 | 0 | 1): void {
    if (!direction || this.state === 'idle' || this.state === 'fighting') this.player.setWalk(direction);
  }

  onPlayerBlock(event: GameEvent): void {
    if (this.state !== 'fighting' || !this.inputReady) return;
    this.player.onBlock();
    this.combat.onPlayerBlock(event, this.inputTime(event.timestamp));
  }

  onPlayerJump(): void {
    // Jump doubles as a vertical dodge.
    if (this.state !== 'fighting') return;
    this.onPlayerDodge({ type: 'gesture', name: 'dodge', humanId: '', confidence: 1, payload: { direction: 'down' }, timestamp: performance.now() });
  }

  private inputTime(timestamp: number): number {
    const offset = Math.max(-120, Math.min(50, timestamp - this.clockFrameAt));
    return Math.max(0, this.fightClock + (this.inputReady ? offset : 0));
  }

  // ── Round flow ────────────────────────────────────────────────────────────
  private async startRound(i: number): Promise<void> {
    const preview = this.state === 'idle' && i === 0 ? this.npc : null;
    this.round = i;
    this.lastReaction = '';
    this.state = 'roundIntro';
    document.getElementById('game')!.dataset.phase = 'intro';
    this.player.reset();
    this.player.setGuard(this.guardHeld);
    this.hud.setFightCues(0, 0);
    if (!preview) {
      this.npc?.dispose(this.arena.scene);
      this.npc = NPC_FACTORIES[i]();
      this.npc.init(this.arena.scene);
    }

    const d = ROUND_DIALOGUES[i];
    this.hud.setNames('你', d.npcName);
    this.hud.setRound(`${i + 1} / ${NPC_FACTORIES.length}`);
    this.hud.setPlayerHp(1);
    this.hud.setNpcHp(1);

    this.hud.dialogue(d.intro[0], 1100);
    await this.hud.banner(`ROUND 0${i + 1}`, 850);
    await this.hud.banner('FIGHT!', 520);

    this.fightClock = 0;
    this.combat.startRound(i, this.fightClock);
    this.combat.setPlayerGuard(this.guardHeld);
    this.state = 'fighting';
    document.getElementById('game')!.dataset.phase = 'fight';
  }

  private handleNpcDamage(dmg: number, isCrit: boolean, text: string, counter: boolean, zone: HitZone): void {
    const point = this.npc?.hitPoint(zone) ?? this.lastContact.clone();
    if (dmg > 0) {
      this.npc?.onHurt(zone);
      this.arena.effects.spawn(HIT_EFFECT[zone], point);
      if ((isCrit || counter) && zone === 'face') this.arena.effects.spawn('crit', point);
      if (this.round === 1 && (zone === 'belly' || zone === 'chin')) this.arena.effects.spawn('boba', point);
      const big = isCrit || counter || zone === 'chin';
      this.hud.float(`${counter ? '反击 ' : ''}-${dmg}`, big ? 'crit' : 'damage', 0.68 + Math.random() * 0.08, zone === 'belly' ? 0.48 : 0.32);
      this.arena.shake(big ? 0.45 : 0.11);
      if (isCrit) this.hud.shake();
      const lines = HIT_REACTIONS[this.round][zone];
      this.lastReaction = pick(lines.filter((line) => line !== this.lastReaction));
      this.hud.dialogue(this.lastReaction, 1500);
    } else {
      this.arena.effects.spawn('block', this.lastContact, -1);
      this.hud.dialogue(text, 1000);
    }
    this.hud.setNpcHp(this.combat.npcHp / this.combat.npcMaxHp);
  }

  private handlePlayerHurt(dmg: number, text: string): void {
    this.player.onHurt();
    this.hud.hideTelegraph();
    this.arena.effects.spawn('hit', this.playerPoint(1.47, 0.29), -1);
    this.hud.float(`-${dmg}`, 'damage', 0.24 + Math.random() * 0.06, 0.4);
    this.hud.dialogue(text, 1400);
    this.arena.shake(0.4);
    this.hud.shake();
    this.hud.setPlayerHp(this.combat.playerHp / this.combat.playerMaxHp);
  }

  private async onKO(who: 'player' | 'npc'): Promise<void> {
    this.state = 'roundEnd';
    this.arena.signalDodge();
    document.getElementById('game')!.dataset.phase = 'end';
    this.player.setGuard(false);
    this.player.setWalk(0);
    this.combat.setPlayerGuard(false);
    this.hud.setFightCues(0, 0);
    this.hud.hideTelegraph();
    this.hud.setCombo(0);
    const d = ROUND_DIALOGUES[this.round];
    this.arena.effects.spawn('ko', who === 'npc' && this.npc
      ? this.npc.model.position.clone().add(new Vector3(0, 1.75, 0.45))
      : this.playerPoint(1.75), who === 'npc' ? 1 : -1);

    if (who === 'npc') {
      this.totalCalories += [287, 512, 1024][this.round] ?? 300;
      if (this.round === NPC_FACTORIES.length - 1 && this.npc) {
        await this.playSeatFinish(this.npc);
        return;
      }
      this.npc?.onKO();
      this.player.onVictory();
      await this.hud.banner('K.O.! 🥊', 1400);
      for (const line of d.playerWin) {
        this.hud.dialogue(line, 1500);
        await wait(1400);
      }

      if (this.round + 1 < NPC_FACTORIES.length) {
        await this.startRound(this.round + 1);
      } else {
        this.showVictory();
      }
    } else {
      this.player.onKO();
      await this.hud.banner('DEFEAT... 💀', 1600);
      for (const line of d.playerLose) {
        this.hud.dialogue(line, 1500);
        await wait(1400);
      }
      this.showDefeat();
    }
  }

  private async playSeatFinish(defeated: NpcFighter): Promise<void> {
    defeated.onKO(true);
    await this.hud.banner('K.O.! 🥊', 760);
    const played = await this.player.sitOnDefeated(() => defeated.seatPoint(), (point) => {
      defeated.onHurt('belly');
      this.arena.effects.spawn('dust', point.clone().setY(0.05));
      this.arena.effects.spawn('ko', point.clone().add(new Vector3(-0.20, 0.58, 0.34)));
      this.arena.shake(0.56);
      this.hud.shake();
      this.hud.dialogue('「我投降！你能先起来吗？」', 1500);
    });
    if (played) this.showVictory();
  }

  private showVictory(): void {
    this.state = 'victory';
    const screen = document.getElementById('victory-screen')!;
    const stats = document.getElementById('victory-stats')!;
    document.getElementById('victory-screen')!.querySelector('h1')!.textContent = '🏆 全部通关！';
    stats.innerHTML = `
      <div>🔥 总消耗卡路里：<b>${this.totalCalories}</b> 大卡（概不负责）</div>
      <div>🥊 击败对手：胖子 · 奶茶 · 胖版自己</div>
      <div>💪 肥宅值：<b>归零！</b></div>
      <div style="margin-top:12px;color:#8a7aaa;font-size:15px;">…明天还来吗？</div>
    `;
    screen.classList.remove('hidden');
  }

  private showDefeat(): void {
    this.state = 'defeat';
    const screen = document.getElementById('victory-screen')!;
    const stats = document.getElementById('victory-stats')!;
    screen.querySelector('h1')!.textContent = '💀 你被打败了';
    stats.innerHTML = `
      <div>倒在了第 <b>${this.round + 1}</b> 关</div>
      <div style="margin-top:8px;">败给了：<b>${this.npc?.displayName ?? '???'}</b></div>
      <div style="margin-top:12px;color:#8a7aaa;font-size:15px;">明天…明天一定运动…</div>
    `;
    screen.classList.remove('hidden');
  }

  /** Restart from round 1. */
  async restart(): Promise<void> {
    document.getElementById('victory-screen')!.classList.add('hidden');
    await this.startGame();
  }

  private playerPoint(y: number, x = 0): Vector3 {
    return this.player.model.position.clone().add(new Vector3(x, y, 0.42));
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
