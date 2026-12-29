// ─────────────────────────────────────────────────────────────────────────────
// Combat System — damage rules, NPC attack AI, dodge/block windows, combo/crit
// ─────────────────────────────────────────────────────────────────────────────

import { emptyHabits, loadHabits, saveHabits, planHabits, updateHabits, moveLabel, type HabitProfile, type AdaptivePlan } from './AdaptiveBoss';
import type { GameEvent } from '../../core/types';
import { hitZone, LAUNCH_SECONDS, type HitZone } from './attackMoves';
import { ROUND_DIALOGUES, pick } from './dialogue';
import type { Stage, Beat } from './Campaign';
import { canEvade, signatureBeat, signatureFor, type SkillAttack, type SignatureCast } from './Signatures';

/** Read-only combat status for the opponent health HUD. */
export interface OpponentCue {
  title: string;
  detail: string;
  tone: 'neutral' | 'shield' | 'open' | 'heal';
  remaining?: number;
}

const CLOCK_OPENING_MS = 1450;
const DEFENSE_HISTORY_MS = 1500;

export interface HealthChange {
  side: 'player' | 'npc';
  before: number;
  after: number;
  max: number;
  delta: number;
  reason: string;
}
export type CombatCallback = {
  onHealthChange?: (change: HealthChange) => void;
  onPlayerDamage: (dmg: number, isCrit: boolean, text: string) => void;
  onNpcDamage: (dmg: number, isCrit: boolean, text: string, counter: boolean, zone: HitZone, bonus?: string) => void;
  onPlayerDodge: (text: string) => void;
  onPlayerBlock: (text: string) => void;
  onNpcTelegraph: (text: string, duration: number, cast?: SignatureCast) => void;
  onNpcStrike: (cast?: SignatureCast) => void;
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
  knee_left: 14, knee_right: 14,
  stab: 15
};

export function moveBaseDamage(name: string, body: boolean): number {
  return body && (name === 'kick_left' || name === 'kick_right') ? 16 : DAMAGE_TABLE[name] ?? 0;
}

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
  private roundStartedAt = 0;
  private npcAttackTimer = 0;
  private npcTelegraphing = false;
  private npcTelegraphStart = 0;
  private dodges: { at: number; direction: unknown }[] = [];
  private guards: { from: number; to: number; canParry: boolean }[] = [];
  private patternIndex = 0;
  private regularResolved = 0;
  private nextSignatureAt = 0;
  private signaturePhase = 0;
  private casts = 0;
  private attack: SkillAttack = ATTACK_PATTERNS[0][0];
  private playerGuard = false;
  private lastGuardChangeAt = -Infinity;
  private counterStart = -Infinity;
  private counterDuration = 0;
  private counterJab: { name: string; until: number } | null = null;
  private active = false;
  private bodyMode = false;
  private adaptiveEnabled = false;
  private habitProfile: HabitProfile = emptyHabits();
  private adaptivePlan: AdaptivePlan = { retryAssist: 0 };
  private adaptiveAttacks: string[] = [];
  private adaptiveDodges: string[] = [];
  private adaptiveGuard?: string;
  private adaptiveRegular = 0;
  enableAdaptivePlay(): void { this.adaptiveEnabled = true; }
  getAdaptiveSummary(): string {
    const p = this.adaptivePlan;
    if (p.retryAssist) return '练习辅助 · 预警时间稍延长';
    const hints = [];
    if (p.guardMove && this.canAdaptiveGuard()) hints.push('对手已留意你的' + moveLabel(p.guardMove));
    if (p.preferredDodge) hints.push('注意换方向闪避');
    return hints.join(' · ');
  }
  private canAdaptiveGuard(): boolean {
    return this.stage?.rule === 'classic' || this.stage?.rule === 'heal' || this.stage?.rule === 'mirror';
  }
  private finishAdaptive(won: boolean): void {
    if (!this.adaptiveEnabled || !this.stage) return;
    this.habitProfile = updateHabits(this.habitProfile,this.adaptiveAttacks,this.adaptiveDodges,this.stage.id,won);
    saveHabits(this.habitProfile);
  }


  setBodyMode(active: boolean): void { this.bodyMode = active; }
  private stage?: Stage;
  private gateOpen = false;
  private echoUsed = false;
  private lastMove = '';
  private nextChargeAt = Infinity;
  private defended = 0;
  private warmHits = 0;
  private streakMark = false;
  private rapidLeft = 0;
  private lastMissed?: Beat;
  private repeatMissed = false;
  private get dialogue() { return ROUND_DIALOGUES[this.stage?.body ?? this.round] ?? ROUND_DIALOGUES[2]; }

  private changeHealth(side: HealthChange['side'], delta: number, reason: string): number {
    const before = side === 'player' ? this.playerHp : this.npcHp;
    const max = side === 'player' ? this.playerMaxHp : this.npcMaxHp;
    const after = Math.min(max, Math.max(0, before + delta));
    if (side === 'player') this.playerHp = after;
    else this.npcHp = after;
    if (after !== before) this.cb.onHealthChange?.({ side, before, after, max, delta: after - before, reason });
    return Math.abs(after - before);
  }

  constructor(cb: CombatCallback) {
    this.cb = cb;
  }

  startRound(round: number, now = performance.now(), stage?: Stage): void {
    if (stage?.id !== this.stage?.id) this.lastMissed = undefined;
    this.stage = stage;
    this.round = round;
    this.adaptiveAttacks = [];
    this.adaptiveDodges = [];
    this.adaptiveGuard = undefined;
    this.adaptiveRegular = 0;
    this.habitProfile = this.adaptiveEnabled && stage ? loadHabits() : emptyHabits();
    this.adaptivePlan = this.adaptiveEnabled && stage ? planHabits(this.habitProfile, stage.id) : { retryAssist: 0 };
    this.cfg = stage ? { round, npcMaxHp: stage.hp, playerMaxHp: 120,
      npcAttackInterval: stage.interval, npcBlockChance: 0 } : ROUND_CONFIGS[Math.min(round, ROUND_CONFIGS.length - 1)];
    this.gateOpen = false;
    this.echoUsed = false;
    this.lastMove = '';
    this.nextChargeAt = now + 4000;
    this.defended = this.warmHits = this.rapidLeft = 0;
    this.streakMark = false;
    this.repeatMissed = !!this.lastMissed && stage?.rule === 'rematch';
    this.playerHp = this.cfg.playerMaxHp;
    this.playerMaxHp = this.cfg.playerMaxHp;
    this.npcHp = this.cfg.npcMaxHp;
    this.npcMaxHp = this.cfg.npcMaxHp;
    this.combo = 0;
    this.now = this.roundStartedAt = now;
    this.npcAttackTimer = this.now + 2000; // grace period at start
    this.npcTelegraphing = false;
    this.dodges = [];
    this.guards = this.playerGuard ? [{ from: now, to: Infinity, canParry: false }] : [];
    this.lastGuardChangeAt = now;
    this.patternIndex = this.regularResolved = this.signaturePhase = this.casts = 0;
    this.nextSignatureAt = now + 5200;
    this.counterStart = -Infinity;
    this.counterDuration = 0;
    this.counterJab = null;
    this.active = true;
  }

  stop(): void {
    this.active = false;
  }

  /** Call every frame with current time (ms). Drives the NPC attack rhythm and
   *  uses the shared fight clock (`this.now`). */
  update(now: number): void {
    this.now = now;
    if (!this.active) return;
    this.guards = this.guards.filter((guard) => guard.to >= this.defenseHistoryCutoff(now));
    this.dodges = this.dodges.filter((dodge) => dodge.at >= this.defenseHistoryCutoff(now));

    // Combo decay
    if (this.combo > 0 && now - this.comboTimer > 2000) {
      this.combo = 0;
      this.cb.onCombo(0);
    }

    if (this.stage?.rule === 'rally' && this.npcHp < this.npcMaxHp && now >= this.nextChargeAt) {
      const healed = this.changeHealth('npc', 6, '插电回血');
      this.nextChargeAt = now + 1700;
      this.cb.onDialogue(`省电插线 · 回血 +${healed}`);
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
      const d = this.dialogue;
      if (!this.stage) this.cb.onDialogue(pick(d.npcLowHp));
    }
  }

  /** Player lands an attack (from GIE event). */
  onPlayerAttack(event: GameEvent, contactAt = this.now): void {
    if (!this.active || this.npcHp <= 0) return;
    // A move earns its counter bonus at physical contact, not the previous frame or recognition time.
    this.now = Math.max(this.now, contactAt);

    const body = this.bodyMode || event.payload.input === 'body';
    const baseDmg = moveBaseDamage(event.name, body);
    if (!baseDmg) return;
    if (this.adaptiveEnabled) {
      this.adaptiveAttacks.push(event.name);
      if (this.adaptiveAttacks.length > 64) this.adaptiveAttacks.shift();
    }
    // Refresh combo state at the impact clock, including when a slow frame spans expiry.
    if (body && this.combo && this.now - this.comboTimer > 2000) {
      this.combo = 0;
      this.cb.onCombo(0);
    }
    const zone = hitZone(event.name);
    const opensCounter = this.counterRemaining() > 0;
    const followUp = this.followUpMove() === event.name;
    const counter = opensCounter || followUp;
    const rule = this.stage?.rule;
    const family = event.name.replace(/_(left|right)$/, '');
    let denied = '';
    const classOf = (move: string) => move === 'punch' ? 'light' : 'heavy';
    if (rule === 'change' && this.lastMove && classOf(family) === classOf(this.lastMove)) {
      denied = family === 'punch' ? '同款售罄 · 换重招' : '又按重招 · 换普通直拳';
    }
    if (rule === 'spare' && !this.gateOpen) {
      this.gateOpen = true;
      denied = '第一球打掉挡板 · 追击！';
    }
    if (rule === 'manual' && this.defended < 2) denied = `先防住再打 · ${this.defended}/2`;
    if (rule === 'warmup' && this.warmHits < 2) {
      this.warmHits++;
      denied = `楼层灯 ${this.warmHits}/2 · 继续打！`;
    }
    if (rule === 'clock' && this.now - this.roundStartedAt > CLOCK_OPENING_MS && !counter) {
      const next = this.followUpMove();
      denied = next ? `追击要换手 · 用${this.jabLabel(next)}` : '护盾重启 · 先防再打';
    }
    if (rule === 'jab' && !this.gateOpen && family !== 'punch') denied = '满分牌还在 · 用普通直拳';
    if (rule === 'decoy' && this.npcTelegraphing && (!this.attack.cast || this.attack.fake)) denied = '这是纸人 · 等对手出手';
    if (rule === 'patience' && !counter) denied = '门神在等你抢攻 · 先防住';
    if (rule === 'guard' && !this.gateOpen) denied = '用格挡接住一次包裹';
    if (rule === 'mirror' && family === this.lastMove && !counter) denied = '镜像看穿了 · 换招或反击';
    if (rule === 'trap' && this.combo >= 2 && this.now - this.comboTimer <= 900) {
      const penalty = this.changeHealth('player', -Math.min(9, this.playerHp - 1), '连打触发陷阱');
      if (penalty) this.cb.onPlayerDamage(penalty, false, '陷阱');
      this.combo = 0;
      this.cb.onCombo(0);
      denied = '加码陷阱 · 两拳后停一拍';
    }
    if (denied) {
      this.cb.onNpcDamage(0, false, denied, false, zone);
      return;
    }
    if (!counter && this.npcTelegraphing && this.adaptiveGuard === event.name) {
      this.cb.onNpcDamage(0,false,'预警防守 · 换招或等反击',false,zone);
      return;
    }
    if (rule === 'jab') this.gateOpen = true;
    const stamped = rule === 'stamps' && this.combo > 0 && this.now - this.comboTimer <= 2000
      && this.lastMove && this.lastMove !== family;
    const charged = rule === 'streak' && this.streakMark;
    this.streakMark = false;
    this.lastMove = family;
    this.nextChargeAt = this.now + 4000;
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
    const isCrit = !body && Math.random() < 0.18 + this.combo * 0.025;
    const critMultiplier = isCrit ? 2.0 : 1;

    const bonus = [counter ? '反击' : '', stamped ? '换招加伤' : charged ? '印记加伤' : '', isCrit ? '暴击' : '']
      .filter(Boolean).join('＋');
    const potential = Math.round(baseDmg * (body ? 1 : comboMultiplier) * critMultiplier * (counter ? 1.5 : 1) * (stamped || charged ? 1.35 : 1));
    const dmg = this.changeHealth('npc', -potential, bonus || '命中');
    if (zone === 'chin' && dmg > 0) this.interruptForLaunch();
    if (rule === 'echo' && !this.echoUsed && this.npcHp > 0 && this.npcHp <= this.npcMaxHp / 2) {
      this.echoUsed = true;
      this.counterDuration = 0;
      this.counterJab = null;
      this.npcAttackTimer = this.now + 260;
      if (this.npcTelegraphing && !this.attack.cast) {
        this.npcTelegraphing = false;
        this.cb.onNpcInterrupted();
      }
      this.patternIndex = 1;
    }

    if (rule === 'showoff' && !this.echoUsed && this.npcHp > 0 && this.npcHp <= this.npcMaxHp / 2) {
      this.echoUsed = true;
      this.rapidLeft = 3;
      this.npcAttackTimer = Math.min(this.npcAttackTimer, this.now + 360);
      this.cb.onDialogue('高光连播 · 小心连续追击！');
    }
    const d = this.dialogue;
    const text = counter ? '漂亮的反击！' : isCrit ? pick(d.criticals) : pick(d.playerHit);
    this.cb.onNpcDamage(dmg, isCrit, text, counter, zone, bonus);
    this.cb.onCombo(this.combo);
    if (stamped || charged) this.cb.onDialogue(stamped ? '换招盖章 · 加伤！' : '继续印记 · 加伤！');

    if (this.npcHp <= 0) {
      this.active = false;
      this.finishAdaptive(true);
      this.cb.onKO('npc');
    }
  }

  /** Keep history through the exact pending impact. Pruning against frame arrival
   * alone would erase a valid defense when a late update crosses its contact. */
  private defenseHistoryCutoff(referenceAt: number): number {
    const earliest = this.npcTelegraphing
      ? Math.min(referenceAt, this.npcTelegraphStart + this.attack.duration)
      : referenceAt;
    return earliest - DEFENSE_HISTORY_MS;
  }

  /** Player performs a dodge (from GIE event). Counts if it lands during a telegraph. */
  onPlayerDodge(event: GameEvent, at = this.now): void {
    if (!this.active || !Number.isFinite(at) || at < this.roundStartedAt) return;
    this.dodges = this.dodges.filter((dodge) => dodge.at >= this.defenseHistoryCutoff(at));
    this.dodges.push({ at, direction: event.payload.direction });
    if (this.npcTelegraphing) {
      const d = this.dialogue;
      this.cb.onPlayerDodge(pick(d.playerDodge));
    }
  }

  /** Player performs a block (from GIE event). */
  onPlayerBlock(_event: GameEvent, at = this.now): void {
    if (!this.active || !Number.isFinite(at) || at < this.roundStartedAt) return;
    if (!this.playerGuard) {
      this.guards = this.guards.filter((guard) => guard.to >= this.defenseHistoryCutoff(at));
      this.guards.push({ from: at, to: at + 300, canParry: false });
    }
  }

  setPlayerGuard(active: boolean, at = this.now): void {
    if (active === this.playerGuard || !Number.isFinite(at)) return;
    // Held transitions are delivered in order. If timestamp estimates jitter
    // backwards, never backdate the release before its own activation (or a
    // new press before the preceding release).
    at = Math.max(at, this.lastGuardChangeAt, this.active ? this.roundStartedAt : -Infinity);
    this.lastGuardChangeAt = at;
    this.playerGuard = active;
    this.guards = this.guards.filter((guard) => guard.to >= this.defenseHistoryCutoff(at));
    if (active) this.guards.push({ from: at, to: Infinity, canParry: true });
    else {
      const last = this.guards[this.guards.length - 1];
      if (last?.to === Infinity) last.to = at;
    }
  }

  /** Drop queued input state when tracking is lost or the input device changes. */
  clearDefenseInput(): void {
    this.dodges = [];
    this.guards = [];
    this.playerGuard = false;
    this.lastGuardChangeAt = this.now;
  }

  private interruptForLaunch(): void {
    this.npcAttackTimer = Math.max(this.npcAttackTimer, this.now + LAUNCH_SECONDS * 1000 + 350);
    if (!this.npcTelegraphing || this.attack.cast) return;
    this.npcTelegraphing = false;
    this.cb.onNpcInterrupted();
  }

  private startNpcTelegraph(now: number): void {
    this.npcTelegraphing = true;
    this.npcTelegraphStart = now;
    this.adaptiveGuard = undefined;
    const skill = signatureFor(this.stage?.id);
    const scripted = this.repeatMissed || this.rapidLeft > 0 || (this.stage?.rule === 'echo' && this.echoUsed && this.patternIndex === 1);
    if (skill && (this.signaturePhase > 0 || (!scripted && this.regularResolved >= 1 && now >= this.nextSignatureAt))) {
      if (!this.signaturePhase) this.casts++;
      const reverse = this.casts % 2 === 0 && ['dispense','reverse','reflect','beam'].includes(skill.pattern);
      this.attack = signatureBeat(skill, this.signaturePhase, reverse);
      this.signaturePhase = this.attack.cast!.final ? 0 : this.signaturePhase + 1;
      if (!this.signaturePhase) this.nextSignatureAt = now + 7200;
    } else {
      const pattern = this.stage?.beats ?? ATTACK_PATTERNS[Math.min(this.round, 2)];
      const next = pattern[this.patternIndex++ % pattern.length];
      this.attack = this.repeatMissed && this.lastMissed
        ? { ...this.lastMissed, text: '重放 · ' + this.lastMissed.text } : next;
      if (!scripted && !this.attack.fake && this.stage && this.adaptiveEnabled && this.adaptiveRegular++ % 3 === 2) {
        const preference = this.adaptivePlan.preferredDodge;
        const alternative = preference && this.stage.beats.find(b => !b.fake && b.direction !== preference);
        if (alternative && this.attack.direction === preference) {
          // Change direction without increasing the original hit or shortening its warning.
          this.attack = { ...alternative, damage: Math.min(this.attack.damage, alternative.damage),
            duration: Math.max(this.attack.duration, alternative.duration), text: '换向试探 · ' + alternative.text };
        }
        if (this.canAdaptiveGuard() && this.adaptivePlan.guardMove) {
          this.adaptiveGuard = this.adaptivePlan.guardMove;
          this.attack = { ...this.attack, text: '防' + moveLabel(this.adaptiveGuard) + '，换招或先防 · ' + this.attack.text };
        }
      }
      this.repeatMissed = false;
      if (this.rapidLeft > 0) {
        this.rapidLeft--;
        this.attack = { ...this.attack, text: '连播 · ' + this.attack.text, duration: Math.max(610, this.attack.duration - 210) };
      }
    }
    if (this.adaptivePlan.retryAssist && !this.attack.cast && !this.attack.fake) {
      this.attack = { ...this.attack, duration: this.attack.duration + this.adaptivePlan.retryAssist * 120 };
    }
    const guardGate = this.stage?.rule === 'guard' && !this.gateOpen && !this.attack.fake && this.attack.cast?.phase.defense !== 'side';
    const text = guardGate
      ? `${this.attack.text.slice(0, this.attack.text.lastIndexOf(' · '))} · 格挡接包裹才能破盾`
      : this.attack.text;
    this.cb.onNpcTelegraph(text, this.attack.duration, this.attack.cast);
  }

  private resolveNpcAttack(contact: number, now: number): void {
    this.npcTelegraphing = false;
    const cast = this.attack.cast;
    if (this.attack.fake) {
      this.npcAttackTimer = now + (cast ? 350 : 180);
      this.cb.onNpcInterrupted();
      return;
    }
    if (!cast) this.regularResolved++;
    this.cb.onNpcStrike(cast);
    this.npcAttackTimer = now + this.cfg.npcAttackInterval * (0.8 + Math.random() * 0.4);
    if (this.rapidLeft > 0) this.npcAttackTimer = now + 420;
    if (cast && !cast.final) this.npcAttackTimer = now + 440;
    if (cast?.final) this.npcAttackTimer = Math.max(this.npcAttackTimer, now + 1550);
    const d = this.dialogue;
    const successfulDodge = this.dodges.find(({ at, direction }) => at <= contact && contact - at <= 350
      && canEvade(this.attack, direction));
    const dodgedInWindow = !!successfulDodge;
    if (this.adaptiveEnabled && successfulDodge && (successfulDodge.direction === 'left' || successfulDodge.direction === 'right')) {
      this.adaptiveDodges.push(successfulDodge.direction);
      if (this.adaptiveDodges.length > 64) this.adaptiveDodges.shift();
    }
    const guardsAtContact = cast?.phase.defense === 'side' ? [] : this.guards.filter(({ from, to }) => from <= contact && contact < to);

    if (dodgedInWindow || guardsAtContact.length) {
      if (this.stage?.rule === 'manual' && this.defended < 2) {
        this.defended++;
        this.cb.onDialogue(this.defended === 2 ? '两次防守完成 · 可以开打！' : '记一笔防守 · 1/2');
      }
      if (this.stage?.rule === 'streak') {
        this.streakMark = true;
        this.cb.onDialogue('留下印记 · 下一击加伤');
      }
    }
    if (cast) this.counterJab = null;
    if (dodgedInWindow) {
      this.counterStart = now;
      this.counterDuration = this.attack.recovery;
      this.cb.onNpcMiss('MISS!');
      if (this.stage?.rule === 'guard' && !this.gateOpen) this.cb.onDialogue('闪开了，但盾还在 · 下一次用格挡');
      return;
    }

    if (guardsAtContact.length) {
      if (this.stage?.rule === 'guard' && !this.gateOpen) {
        this.gateOpen = true;
        this.cb.onDialogue('接住了 · 护盾解除');
      }
      if (guardsAtContact.some(({ from, canParry }) => canParry && contact - from <= 115)) {
        this.counterStart = now;
        this.counterDuration = this.attack.recovery ? this.attack.recovery + 300 : 0;
        this.cb.onPlayerParry?.();
        return;
      }
      const reduced = this.changeHealth('player', -Math.round(this.attack.damage * (cast?.skill.chip ?? .3)), '格挡减伤');
      this.cb.onPlayerBlock(pick(d.playerBlock));
      this.cb.onPlayerDamage(reduced, false, '格挡');
      this.counterStart = now;
      this.counterDuration = Math.round(this.attack.recovery * 0.78);
      this.combo = 0;
      this.cb.onCombo(0);
    } else {
      if (this.stage?.rule === 'heal') {
        const healed = this.changeHealth('npc', 12, '打中你回血');
        if (healed) this.cb.onDialogue(`被窝领主回血 +${healed}`);
      }
      if (this.stage?.rule === 'rematch' && !cast) {
        this.lastMissed = this.attack;
        this.repeatMissed = !this.attack.text.startsWith('重放 · ');
        this.lastMissed = { ...this.lastMissed, text: this.lastMissed.text.replace(/^重放 · /, '') };
      }
      if (this.stage?.rule === 'spare') this.gateOpen = false;
      // Full hit
      // Getting hit ends an earlier opening; an old counter must not leak through this hit.
      this.counterDuration = 0;
      this.counterJab = null;
      const dmg = this.changeHealth('player', -(this.attack.damage + (this.bodyMode || cast ? 0 : Math.round(Math.random() * 6))), cast?.skill.name ?? '被对手命中');
      this.cb.onNpcAttackLand(dmg, pick(d.npcHit));
      this.combo = 0;
      this.cb.onCombo(0);
    }

    if (this.playerHp <= 0) {
      this.active = false;
      this.finishAdaptive(false);
      this.cb.onKO('player');
    }
  }

  getRoundConfig(): RoundConfig { return this.cfg; }
  warningRemaining(): number {
    return this.npcTelegraphing ? Math.max(0, 1 - (this.now - this.npcTelegraphStart) / this.attack.duration) : 0;
  }
  /** Coaching follows the actionable phase, without changing defense windows. */
  telegraphCoaching(): string {
    if (!this.npcTelegraphing || !this.stage) return '';
    const { id } = this.stage;
    if (id !== 'delivery' && id !== 'duvet' && id !== 'tomorrow' && id !== 'post') return '';
    if (this.attack.fake) return '先别闪，等真的攻击';
    const defense = this.attack.cast?.phase.defense;
    if (defense === 'hold' || (id === 'post' && !this.gateOpen)) return '现在按住格挡，接住这一击';
    const direction = this.attack.direction === 'left' ? '左' : '右';
    if (this.dodgeWindowOpen()) return `现在向${direction}闪`;
    if (defense === 'side') return '等提示变亮再闪，这招不能格挡';
    return '格挡可以先按住；闪避等提示变亮';
  }

  dodgeWindowOpen(): boolean {
    return this.npcTelegraphing && !this.attack.fake && this.npcTelegraphStart + this.attack.duration - this.now <= 350;
  }
  dodgeDirection(): 'left' | 'right' | undefined {
    return this.dodgeWindowOpen() && this.attack.cast?.phase.defense !== 'hold' ? this.attack.direction : undefined;
  }
  private followUpMove(): string | undefined {
    return this.counterJab && this.now <= this.counterJab.until ? this.counterJab.name : undefined;
  }

  private jabLabel(name: string): string { return name === 'punch_left' ? '左直拳' : '右直拳'; }

  opponentCue(): OpponentCue | undefined {
    if (!this.active || !this.stage) return undefined;
    const { id, rule } = this.stage;
    const counter = this.counterRemaining();
    if (rule === 'clock') {
      const elapsed = this.now - this.roundStartedAt;
      if (elapsed <= CLOCK_OPENING_MS) return {
        tone: 'open', title: '开局可打', detail: '趁护盾启动前出拳', remaining: 1 - elapsed / CLOCK_OPENING_MS
      };
      if (counter > 0) return {
        tone: 'open', title: '护盾暂开', detail: '现在反击，时间到会关盾', remaining: counter
      };
      if (this.counterJab && this.followUpMove()) return {
        tone: 'open', title: '换手追击', detail: `只接受${this.jabLabel(this.counterJab.name)}`,
        remaining: (this.counterJab.until - this.now) / 680
      };
      return { tone: 'shield', title: '护盾挡伤害', detail: '先格挡或闪开，再反击' };
    }
    if (rule === 'guard') return this.gateOpen
      ? { tone: 'open', title: '已破盾', detail: '本回合可以直接打' }
      : { tone: 'shield', title: '护盾挡伤害', detail: '格挡接住一次包裹；闪避不破盾' };
    if (rule === 'heal') return {
      tone: 'heal', title: '被他打中会回血', detail: '格挡或闪开，别让他回满'
    };
    if (id === 'delivery') return counter > 0
      ? { tone: 'open', title: '对手露出破绽', detail: '现在出拳，反击伤害更高', remaining: counter }
      : { tone: 'neutral', title: '可直接出拳', detail: '看见预警先防，再趁机反击' };
    return undefined;
  }

  counterRemaining(): number {
    return this.counterDuration > 0 ? Math.max(0, 1 - (this.now - this.counterStart) / this.counterDuration) : 0;
  }
  isActive(): boolean { return this.active; }
}
