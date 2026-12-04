// ─────────────────────────────────────────────────────────────────────────────
// Combat System — damage rules, NPC attack AI, dodge/block windows, combo/crit
// ─────────────────────────────────────────────────────────────────────────────

import type { GameEvent } from '../../core/types';
import { hitZone, LAUNCH_SECONDS, type HitZone } from './attackMoves';
import { ROUND_DIALOGUES, pick } from './dialogue';

export type CombatCallback = {
  onPlayerDamage: (dmg: number, isCrit: boolean, text: string) => void;
  onNpcDamage: (dmg: number, isCrit: boolean, text: string, counter: boolean, zone: HitZone) => void;
  onPlayerDodge: (text: string) => void;
  onPlayerBlock: (text: string) => void;
  onNpcTelegraph: (text: string, duration: number) => void;
  onNpcStrike: () => void;
  onNpcInterrupted: () => void;
  onNpcAttackLand: (dmg: number, text: string) => void;
  onNpcMiss: (text: string) => void;
  onPlayerParry?: () => void;
  onCombo: (count: number) => void;
  onKO: (who: 'player' | 'npc') => void;
  onDialogue: (text: string) => void;
};

export interface RoundConfig {
  round: number;               // 0-indexed
  npcMaxHp: number;
  playerMaxHp: number;
  npcAttackInterval: number;   // ms between NPC attacks
  npcBlockChance: number;      // 0..1 chance NPC blocks
}

const ROUND_CONFIGS: RoundConfig[] = [
  { round: 0, npcMaxHp: 100, playerMaxHp: 120, npcAttackInterval: 3000, npcBlockChance: 0.1 },
  { round: 1, npcMaxHp: 130, playerMaxHp: 110, npcAttackInterval: 2400, npcBlockChance: 0.2 },
  { round: 2, npcMaxHp: 180, playerMaxHp: 100, npcAttackInterval: 2000, npcBlockChance: 0.3 }
];

const ATTACK_PATTERNS = [
  [{ text: '肥宅重拳 · 向右闪或格挡', duration: 1100, direction: 'right', recovery: 1250, damage: 12 },
   { text: '另一只手！· 向左闪或格挡', duration: 950, direction: 'left', recovery: 1100, damage: 12 }],
  [{ text: '珍珠快拳 · 向左闪或格挡', duration: 730, direction: 'left', recovery: 900, damage: 14 },
   { text: '续杯！· 向右闪或格挡', duration: 640, direction: 'right', recovery: 800, damage: 13 },
   { text: '摇杯重击 · 向左闪或格挡', duration: 960, direction: 'left', recovery: 1050, damage: 19 }],
  [{ text: '未来重拳 · 向右闪或格挡', duration: 1050, direction: 'right', recovery: 950, damage: 23 },
   { text: '加速追击 · 向左闪或格挡', duration: 590, direction: 'left', recovery: 760, damage: 19 },
   { text: '终极一拳 · 向右闪或格挡', duration: 890, direction: 'right', recovery: 860, damage: 25 }]
] as const;

// Damage table by attack name
const DAMAGE_TABLE: Record<string, number> = {
  punch_left: 8, punch_right: 8,
  body_left: 11, body_right: 11,
  clap_left: 19, clap_right: 19, spread_left: 22, spread_right: 22, circle_left: 18, circle_right: 18,
  hook_left: 14, hook_right: 14,
  uppercut_left: 16, uppercut_right: 16,
  slash_left: 18, slash_right: 18,
  kick_left: 12, kick_right: 12,
  stab: 15
};

export class Combat {
  private cfg!: RoundConfig;
  private cb: CombatCallback;
  private round = 0;

  playerHp = 100;
  playerMaxHp = 100;
  npcHp = 100;
  npcMaxHp = 100;

  private combo = 0;
  private comboTimer = 0;

  private now = 0;
  private npcAttackTimer = 0;
  private npcTelegraphing = false;
  private npcTelegraphStart = 0;
  private dodges: { at: number; direction: unknown }[] = [];
  private guards: { from: number; to: number; canParry: boolean }[] = [];
  private patternIndex = 0;
  private attack: (typeof ATTACK_PATTERNS)[number][number] = ATTACK_PATTERNS[0][0];
  private playerGuard = false;
  private counterStart = -Infinity;
  private counterDuration = 0;
  private counterJab: { name: string; until: number } | null = null;
  private active = false;

  constructor(cb: CombatCallback) {
    this.cb = cb;
  }

  startRound(round: number, now = performance.now()): void {
    this.round = round;
    this.cfg = ROUND_CONFIGS[Math.min(round, ROUND_CONFIGS.length - 1)];
    this.playerHp = this.cfg.playerMaxHp;
    this.playerMaxHp = this.cfg.playerMaxHp;
    this.npcHp = this.cfg.npcMaxHp;
    this.npcMaxHp = this.cfg.npcMaxHp;
    this.combo = 0;
    this.now = now;
    this.npcAttackTimer = this.now + 2000; // grace period at start
    this.npcTelegraphing = false;
    this.dodges = [];
    this.guards = this.playerGuard ? [{ from: now, to: Infinity, canParry: false }] : [];
    this.patternIndex = 0;
    this.counterStart = -Infinity;
    this.counterDuration = 0;
    this.counterJab = null;
    this.active = true;
  }

  stop(): void {
    this.active = false;
  }

  /** Call every frame with current time (ms). Drives the NPC attack rhythm and
   *  is the single source of truth for Combat's clock (`this.now`). */
  update(now: number): void {
    this.now = now;
    if (!this.active) return;
    this.guards = this.guards.filter((guard) => guard.to >= now - 1500);

    // Combo decay
    if (this.combo > 0 && now - this.comboTimer > 2000) {
      this.combo = 0;
      this.cb.onCombo(0);
    }

    // NPC attack cycle
    if (!this.npcTelegraphing && now >= this.npcAttackTimer) {
      this.startNpcTelegraph(now);
    }

    const contact = this.npcTelegraphStart + this.attack.duration;
    if (this.npcTelegraphing && now >= contact) {
      this.resolveNpcAttack(contact, now);
    }

    // NPC low-hp taunt
    if (this.npcHp > 0 && this.npcHp < this.npcMaxHp * 0.3 && Math.random() < 0.002) {
      const d = ROUND_DIALOGUES[this.round];
      if (d) this.cb.onDialogue(pick(d.npcLowHp));
    }
  }

  /** Player lands an attack (from GIE event). */
  onPlayerAttack(event: GameEvent): void {
    if (!this.active || this.npcHp <= 0) return;

    const baseDmg = DAMAGE_TABLE[event.name] ?? 10;
    const zone = hitZone(event.name);
    const opensCounter = this.counterRemaining() > 0;
    const followUp = this.counterJab?.name === event.name && this.now <= this.counterJab.until;
    const counter = opensCounter || followUp;
    this.counterJab = null;
    if (opensCounter) {
      this.counterDuration = 0;
      const opposite = event.name === 'punch_left' ? 'punch_right' : event.name === 'punch_right' ? 'punch_left' : null;
      if (opposite) this.counterJab = { name: opposite, until: this.now + 680 };
    }

    // NPC might block
    if (!counter && Math.random() < this.cfg.npcBlockChance) {
      this.cb.onNpcDamage(0, false, '挡住了！', false, zone);
      return;
    }

    // Combo (changed threshold: 3 hits to show "🔥 N COMBO!")
    this.combo++;
    this.comboTimer = this.now;
    const comboMultiplier = 1 + Math.min(this.combo - 1, 8) * 0.12;

    // Crit chance (slightly higher)
    const isCrit = Math.random() < 0.18 + this.combo * 0.025;
    const critMultiplier = isCrit ? 2.0 : 1;

    const dmg = Math.round(baseDmg * comboMultiplier * critMultiplier * event.confidence * (counter ? 1.5 : 1));
    this.npcHp = Math.max(0, this.npcHp - dmg);
    if (zone === 'chin' && dmg > 0) this.interruptForLaunch();

    const d = ROUND_DIALOGUES[this.round];
    const text = counter ? '漂亮的反击！' : isCrit ? pick(d.criticals) : pick(d.playerHit);
    this.cb.onNpcDamage(dmg, isCrit, text, counter, zone);
    this.cb.onCombo(this.combo);

    if (this.npcHp <= 0) {
      this.active = false;
      this.cb.onKO('npc');
    }
  }

  /** Player performs a dodge (from GIE event). Counts if it lands during a telegraph. */
  onPlayerDodge(event: GameEvent, at = this.now): void {
    if (!this.active) return;
    this.dodges = this.dodges.filter((dodge) => dodge.at >= at - 1500);
    this.dodges.push({ at, direction: event.payload.direction });
    if (this.npcTelegraphing) {
      const d = ROUND_DIALOGUES[this.round];
      this.cb.onPlayerDodge(pick(d.playerDodge));
    }
  }

  /** Player performs a block (from GIE event). */
  onPlayerBlock(_event: GameEvent, at = this.now): void {
    if (!this.active) return;
    if (!this.playerGuard) this.guards.push({ from: at, to: at + 300, canParry: false });
  }

  setPlayerGuard(active: boolean, at = this.now): void {
    if (active === this.playerGuard) return;
    this.playerGuard = active;
    this.guards = this.guards.filter((guard) => guard.to >= at - 1500);
    if (active) this.guards.push({ from: at, to: Infinity, canParry: true });
    else {
      const last = this.guards[this.guards.length - 1];
      if (last?.to === Infinity) last.to = at;
    }
  }

  private interruptForLaunch(): void {
    this.npcAttackTimer = Math.max(this.npcAttackTimer, this.now + LAUNCH_SECONDS * 1000 + 350);
    if (!this.npcTelegraphing) return;
    this.npcTelegraphing = false;
    this.cb.onNpcInterrupted();
  }

  private startNpcTelegraph(now: number): void {
    this.npcTelegraphing = true;
    this.npcTelegraphStart = now;
    const pattern = ATTACK_PATTERNS[this.round];
    this.attack = pattern[this.patternIndex++ % pattern.length];
    this.cb.onNpcTelegraph(this.attack.text, this.attack.duration);
  }

  private resolveNpcAttack(contact: number, now: number): void {
    this.npcTelegraphing = false;
    this.cb.onNpcStrike();
    this.npcAttackTimer = now + this.cfg.npcAttackInterval * (0.8 + Math.random() * 0.4);
    const d = ROUND_DIALOGUES[this.round];
    const dodgedInWindow = this.dodges.some(({ at, direction }) => at <= contact && contact - at <= 350
      && (direction === this.attack.direction || direction === 'down'));
    const guardsAtContact = this.guards.filter(({ from, to }) => from <= contact && contact < to);

    if (dodgedInWindow) {
      this.counterStart = now;
      this.counterDuration = this.attack.recovery;
      this.cb.onNpcMiss('MISS!');
      return;
    }

    if (guardsAtContact.length) {
      if (guardsAtContact.some(({ from, canParry }) => canParry && contact - from <= 115)) {
        this.counterStart = now;
        this.counterDuration = this.attack.recovery + 300;
        this.cb.onPlayerParry?.();
        return;
      }
      const reduced = Math.round(this.attack.damage * 0.3);
      this.playerHp = Math.max(0, this.playerHp - reduced);
      this.cb.onPlayerBlock(pick(d.playerBlock));
      this.cb.onPlayerDamage(reduced, false, '');
      this.counterStart = now;
      this.counterDuration = Math.round(this.attack.recovery * 0.78);
      this.combo = 0;
      this.cb.onCombo(0);
    } else {
      // Full hit
      const dmg = this.attack.damage + Math.round(Math.random() * 6);
      this.playerHp = Math.max(0, this.playerHp - dmg);
      this.cb.onNpcAttackLand(dmg, pick(d.npcHit));
      this.combo = 0;
      this.cb.onCombo(0);
    }

    if (this.playerHp <= 0) {
      this.active = false;
      this.cb.onKO('player');
    }
  }

  getRoundConfig(): RoundConfig { return this.cfg; }
  warningRemaining(): number {
    return this.npcTelegraphing ? Math.max(0, 1 - (this.now - this.npcTelegraphStart) / this.attack.duration) : 0;
  }
  dodgeWindowOpen(): boolean {
    return this.npcTelegraphing && this.npcTelegraphStart + this.attack.duration - this.now <= 350;
  }
  dodgeDirection(): 'left' | 'right' | undefined {
    return this.dodgeWindowOpen() ? this.attack.direction : undefined;
  }
  counterRemaining(): number {
    return this.counterDuration > 0 ? Math.max(0, 1 - (this.now - this.counterStart) / this.counterDuration) : 0;
  }
  isActive(): boolean { return this.active; }
}
