import { chapterScore, type FighterAudio } from './FighterAudio';
import { BattleJournal, installBattleJournal, type JournalKind } from './BattleJournal';
import './battle-journal.css';
import { activeCampaignKey } from './PlayerStorage';
import { strikeTrail } from './FightEffects';
import { claimDailyStamp, currentMilestone, downloadHabitCard, finishDailyRound, HABIT_GOAL, HABIT_MILESTONES, habitStatus, localDay } from './DailyHabit';
// ─────────────────────────────────────────────────────────────────────────────
// Game — the state machine tying Arena + Combat + HUD + fighters together.
// Flow: chapter introduction → fight → checkpoint or retry → rooftop portrait
// ─────────────────────────────────────────────────────────────────────────────

import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { GameEvent } from '../../core/types';
import { Vector3 } from 'three';
import { Arena } from './Arena';
import { HUD } from './HUD';
import { seatedFootworkTarget } from './SeatedFootwork';
import { Combat, moveBaseDamage, type OpponentCue } from './Combat';
import { PlayerFighter } from './fighters/PlayerFighter';
import type { NpcFighter } from './fighters/NpcFighter';
import { campaignOpponent } from './characters/Obstacle';
import type { BoxerAvatar } from './characters/BoxerModel';
import { XIAOMAN_INTRO, XIAOMAN_RETRY, XIAOMAN_VICTORY } from './XiaomanTalk';
import { StageTalk, STAGE_TALK } from './StageTalk';
import { VoicePlayer } from './VoicePlayer';
import { GROWTH_NAMES, growthLevel } from './HeroGrowth';
import { CAMPAIGN, SAVE_VERSION, STAGE_LOCATIONS, checkInTotal, checkInStatus, stampStage, LOOKS, readProgress, type Look, type Progress } from './Campaign';
import { SignatureEffects } from './SignatureEffects';
import { signatureFor, type SignatureCast } from './Signatures';
import { hitZone, PUNCH_MOVES, specialMove, type HitZone, type PunchMove } from './attackMoves';

type State = 'idle' | 'roundIntro' | 'fighting' | 'roundEnd' | 'reflection' | 'victory' | 'defeat';
export type PracticeMove = 'guard' | 'left' | 'right' | 'up' | 'down' | `${'jab' | 'hook' | 'walk' | 'kick' | 'knee'}-${'left' | 'right'}`
  | Exclude<PunchMove, 'jab' | 'hook'> | 'push' | `${'uppercut'|'slash'}-${'left'|'right'}`;

interface Demonstration {
  move: PracticeMove;
  elapsed: number;
  trigger: number;
  duration: number;
  release?: number;
  frame: (seconds: number) => void;
  done: () => void;
}

const INPUT_LABELS: Record<string, string> = {
  punch_left: '左直拳', punch_right: '右直拳',
  uppercut_left: '上勾拳', uppercut_right: '上勾拳',
  hook_left: '摆拳', hook_right: '摆拳',
  kick_left: '左前踢', kick_right: '右前踢',
  knee_left: '左抬膝', knee_right: '右抬膝',
  slash_left: '左手斜挥', slash_right: '右手斜挥', stab: '向前推击'
};
type ActionCue = 'punch' | 'heavy' | 'dodge';
const HIT_EFFECT = { face: 'face', belly: 'belly', chin: 'launch', feet: 'lowhit' } as const;

export class Game {
  private state: State = 'idle';
  private journal = new BattleJournal();
  private log(kind: JournalKind, text: string, action?: string, delta?: number, at = this.fightClock): void {
    this.journal.add(at,kind,text,this.combat.playerHp,this.combat.npcHp,action,delta);
  }
  private round = 0;
  private dailyActionUsed = false;
  private habitToastTimer = 0;
  private fromWorld = false;
  onWorldWin?: (stage: number, firstWin: boolean) => void;
  get campaignProgress(): Progress { return { ...this.progress }; }
  get heroArt(): string { return this.player.model.userData.blenderAvatar ?? 'procedural'; }
  get activeWorldStage(): number | undefined { return this.fromWorld ? this.round : undefined; }

  async startWorldStage(index: number): Promise<void> {
    if (this.state !== 'idle' || checkInStatus(this.progress,index) === 'locked') return;
    this.stopDemonstration();
    this.fromWorld = true;
    await this.startRound(index);
  }
  private avatar: BoxerAvatar = 'original';
  private player = new PlayerFighter();

  setAvatar(avatar: BoxerAvatar): boolean {
    if (this.state !== 'idle' || this.demonstration) return false;
    this.avatar = avatar;
    this.player.setAvatar(avatar);
    this.applyGrowth(true);
    return true;
  }
  private npc: NpcFighter | null = null;
  private combat: Combat;
  private signatureFx?: SignatureEffects;
  private activeNpcHit?:SignatureCast;
  private progress: Progress = readProgress(null);
  private reflectionTime = 0;
  private lastActionAt = -Infinity;
  private talk = new StageTalk();
  private nextBarkAt = 0;
  private warningCount = 0;
  private lastContact = new Vector3();
  private fightClock = 0;
  private opponentFeedback?: OpponentCue & { until: number };
  private bodyCameraOn = false;
  private autoFootwork=false;
  private manualFootworkHeld=false;
  private manualFootworkUntil=-Infinity;
  setAutoFootwork(enabled:boolean):void{
    this.autoFootwork=enabled;
    this.manualFootworkHeld=false;
    this.manualFootworkUntil=-Infinity;
    this.player.setAutoFootworkTarget(null);
  }
  setBodyMode(active: boolean): void { this.combat.setBodyMode(active); }
  observeBody(sample: PoseSample | null, aspect?: number, legs?: boolean): void {
    this.bodyCameraOn = true;
    this.player.observeBody(sample, aspect, legs);
  }
  clearBodyCamera(): void {
    this.bodyCameraOn = false;
    this.player.setBodyWalk(0);
    this.player.clearBody();
  }
  private clockFrameAt = performance.now();
  private inputReady = true;
  private audioPaused = false;
  private guardHeld = false;
  private demonstration: Demonstration | null = null;
  private trainingImpact?: (damage: number) => void;

  practiceStrike(event: GameEvent, onHit: (damage: number) => void): boolean {
    if (this.state !== 'idle' || this.demonstration || this.trainingImpact || !this.inputReady
      || !moveBaseDamage(event.name,true)) return false;
    if (!this.player.onAttack({ ...event, payload: { ...event.payload, input: 'body' } })) return false;
    this.trainingImpact = onHit;
    return true;
  }

  clearTrainingStrike(): void {
    this.trainingImpact = undefined;
    this.player.cancelInputActions();
  }

  practiceDefense(direction: string): void {
    if (this.state !== 'idle' || this.demonstration) return;
    if (direction === 'guard') {
      this.player.onBlock();
      this.npc?.setStrikeTargetDepth(this.player.model.position.z);
      this.npc?.onAttack();
      this.arena.effects.spawn('block', this.playerContactPoint(1.55,0.43));
    } else this.player.onDodge(direction);
  }


  constructor(private arena: Arena, private hud: HUD,
    private onAction?: (label: string, cue: ActionCue) => void, private voice?: VoicePlayer, private audio?: FighterAudio) {
    this.combat = new Combat({
      onNpcDamage: (dmg, isCrit, text, counter, zone, bonus) => this.handleNpcDamage(dmg, isCrit, text, counter, zone, bonus),
      onHealthChange: ({side, after, max, delta, reason}) => {
        this.log('health', (side === 'player' ? '你' : '对手') + ' ' + (delta>0?'+':'') + delta + ' · ' + reason, undefined, delta);
        if (side === 'player') this.hud.setPlayerHp(after, max);
        else this.hud.setNpcHp(after, max);
        if (delta > 0 && side === 'npc') {
          this.hud.float(`${reason} +${delta}`, 'heal', .68, .52);
          if (CAMPAIGN[this.round].rule === 'heal') this.opponentFeedback = {
            tone:'heal', title: `刚回复 ${delta} 点`, detail: '他打中了你；格挡或闪开可阻止回血',
            until: this.fightClock + 1550
          };
        }
      },
      onPlayerDamage: (dmg, _crit, reason) => this.hud.float(dmg ? `${reason} -${dmg}` : '格挡 · 无伤', dmg ? 'damage' : 'miss', 0.28, 0.48),
      onNpcAttackLand: (dmg) => this.handlePlayerHurt(dmg),
      onPlayerDodge: () => {},
      onPlayerBlock: () => {
        this.log('result','格挡成功');
        this.audio?.play('guard', .92, -.34);
        this.signatureFx?.resolve('guard');
        this.player.onBlock();
        this.hud.hideTelegraph();
        this.arena.effects.spawn('block', this.playerContactPoint(1.55, 0.43));
      },
      onNpcTelegraph: (text, duration, cast) => {
        this.log('warning',text);
        this.hud.showTelegraph(text, !!cast);
        if (cast && this.npc) {
          this.signatureFx ??= new SignatureEffects(this.arena.scene,()=>this.arena.effects.reducedMotion.matches);
          this.signatureFx.show(cast, this.npc.model.position, this.player.model.position);
          document.getElementById('game')!.dataset.signature = cast.skill.pattern;
        } else delete document.getElementById('game')!.dataset.signature;
        this.cueNpcStrike(duration,cast);
        if (!cast?.phase.fake && !text.includes('假动作')) {
          const threat = cast?.phase.defense === 'side';
          this.audio?.play(threat ? 'unblockable' : 'windup', threat ? .94 : .64, .25, cast ? .92 : 1.08);
          if (this.warningCount++ % 2 === 0) this.bark('windup');
        }
      },
      onNpcStrike: cast => {
        this.activeNpcHit=cast;
        this.npc?.onAttack();
        if (cast) {
          this.signatureFx?.strike();
          this.arena.shake(cast.final ? .24 : .10);
        }
        if (this.npc) {
          const tint=cast?.skill.color??CAMPAIGN[this.round].color;
          this.arena.effects.spawn(this.npc.trail,this.npc.strikePoint(),-1,tint);
          if(cast?.phase.defense==='low')this.arena.effects.spawn('dust',this.npc.model.position.clone().setY(.045),-1,tint);
        }
      },
      onNpcInterrupted: () => {
        this.clearSignature();
        this.npc?.cancelAttack();
        this.hud.hideTelegraph();
      },
      onNpcMiss: () => {
        this.log('result','闪避成功');
        this.audio?.play('evade', .9, -.22);
        this.signatureFx?.resolve('evade');
        this.hud.hideTelegraph();
        this.hud.float('闪避', 'miss', 0.28, 0.44);
      },
      onPlayerParry: () => {
        this.log('result','精准招架');
        this.audio?.play('parry', .95, -.3);
        this.signatureFx?.resolve('guard');
        this.player.onBlock();
        this.hud.hideTelegraph();
        this.hud.float('精准招架', 'crit', 0.28, 0.44);
        this.arena.effects.spawn('parry', this.playerContactPoint(1.55, 0.43));
      },
      onCombo: (count) => this.hud.setCombo(count),
      onKO: (who) => this.onKO(who),
      onDialogue: (text) => this.tip(text)
    });
    this.combat.enableAdaptivePlay();
  }

  private cueNpcStrike(duration: number, cast?: SignatureCast): void {
    // Match the telegraph's existing target snapshot. The attack must not
    // move laterally with the hero after the hero dodges the warning.
    this.npc?.setStrikeTargetDepth(this.player.model.position.z);
    this.npc?.onTelegraph(duration, cast);
  }

  private clearSignature(): void {
    this.signatureFx?.clear();
    this.activeNpcHit=undefined;
    delete document.getElementById('game')!.dataset.signature;
  }

  init(): void {
    installBattleJournal(this.journal);
    try { this.progress = readProgress(localStorage.getItem(activeCampaignKey())); } catch { /* Private browser mode. */ }
    this.player.init(this.arena.scene);
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-habit-claim]')) {
      button.addEventListener('click', () => this.claimHabit());
    }
    document.getElementById('habit-card')?.addEventListener('click', () => downloadHabitCard(this.progress.habit?.days.length ?? 0));
    window.addEventListener('focus', () => this.showHabit());
    this.applyGrowth(true);
    this.updateMenu();
    this.npc = campaignOpponent(CAMPAIGN[0], 0);
    this.npc.init(this.arena.scene);
    this.arena.setChapter(CAMPAIGN[this.progress.next].color, this.progress.cleared, false, CAMPAIGN[this.progress.next].id);
  }

  refreshProfile(): void {
    if (this.state !== 'idle') return;
    document.getElementById('habit-feedback')!.hidden = true;
    document.getElementById('habit-toast')!.hidden = true;
    try { this.progress = readProgress(localStorage.getItem(activeCampaignKey())); }
    catch { this.progress = readProgress(null); }
    clearTimeout(this.habitToastTimer);
    for (const id of ['habit-feedback', 'habit-toast']) {
      const e = document.getElementById(id);
      if (e) { e.hidden = true; e.textContent = ''; }
    }
    delete document.getElementById('game')!.dataset.habit;
    this.applyGrowth(true);
    this.updateMenu();
    this.arena.setChapter(CAMPAIGN[this.progress.next].color, this.progress.cleared, false, CAMPAIGN[this.progress.next].id);
  }

  private applyGrowth(immediate = false): void {
    const level = growthLevel(this.progress);
    this.player.setGrowth(level, this.progress.look, immediate);
    document.getElementById('game')!.dataset.growth = String(level);
    document.getElementById('hero-growth')!.textContent = `造型 ${level}/${CAMPAIGN.length} · ${GROWTH_NAMES[level]}`;
  }

  private updateMenu(): void {
    const select = document.querySelector<HTMLSelectElement>('#chapter-select')!;
    const grid = document.querySelector('#check-in-grid')!;
    const calendar = document.querySelector<HTMLDialogElement>('#check-in-map')!;
    select.replaceChildren();
    grid.replaceChildren();
    for (const [i, stage] of CAMPAIGN.entries()) {
      const status = checkInStatus(this.progress, i);
      const name = `第 ${i + 1} 关 · ${stage.name}`;
      const option = new Option(name, String(i));
      option.disabled = status === 'locked';
      select.add(option);

      const tile = document.createElement('button');
      tile.type = 'button';
      tile.dataset.day = String(i + 1);
      tile.dataset.status = status;
      tile.disabled = status === 'locked';
      const caption = status === 'stamped' ? '已通关' : status === 'ready' ? '待挑战' : '未解锁';
      tile.title = `${name} · ${caption}`;
      tile.setAttribute('aria-label', tile.title);
      if (status === 'ready') tile.setAttribute('aria-current', 'step');
      if (status !== 'locked') tile.addEventListener('click', () => {
        if (checkInStatus(this.progress, i) === 'locked') return;
        select.value = String(i);
        calendar.close();
        select.focus();
      });
      const day = document.createElement('strong');
      day.textContent = String(i + 1).padStart(2, '0');
      const hint = document.createElement('span');
      hint.textContent = caption;
      tile.append(day, hint);
      grid.append(tile);
    }
    select.value = String(this.progress.next);
    const count = checkInTotal(this.progress);
    const progress = `已通关 ${count} / ${CAMPAIGN.length}`;
    document.querySelector('#check-in-count')!.textContent = progress;
    document.querySelector('#check-in-map-count')!.textContent = progress;
    document.querySelector<HTMLButtonElement>('#view-look')!.hidden = !this.progress.cleared;
    this.showHabit();
  }

  private showHabit(): void {
    const count = this.progress.habit?.days.length ?? 0;
    const state = habitStatus(this.progress.habit, localDay());
    const headline = document.getElementById('habit-tally')!;
    headline.textContent = `日常打卡 ${count} / ${HABIT_GOAL} 天`;
    const countLabel = document.getElementById('habit-entry-count');
    if (countLabel) countLabel.textContent = state === 'ready' ? '今日任务完成 · 可打卡' : headline.textContent;
    const detail = document.getElementById('habit-daily-task')!;
    detail.textContent = ({
      idle: '今日任务：出过招并打完任意一局，胜负都算。已通关的关卡也可以重打。',
      ready: '今日任务完成。点「盖今日章」领 1 枚习惯印章。',
      done: '今日已经盖章。还可以继续练习和打关卡，不重复计日。',
      complete: '21 枚习惯印章已集齐，休息之后也能继续练习。',
      clock: '设备日期早于最近一笔记录，暂不能盖章，原有进度保留。',
    })[state];
    const next = document.getElementById('habit-next-stop')!;
    next.textContent = this.progress.cleared
      ? '战役已通关 · 随时重玩已解锁关卡'
      : `下一站：第 ${this.progress.next + 1} 关 · ${STAGE_LOCATIONS[this.progress.next]}`;
    const milestone = currentMilestone(count);
    const award = document.getElementById('habit-last-reward')!;
    award.textContent = milestone ? `已获称号「${milestone.title}」` : '每日首次打卡得 1 枚习惯印章。';
    for (const badge of document.querySelectorAll<HTMLElement>('[data-habit-milestone]')) {
      const reward = HABIT_MILESTONES.find(item => item.day === Number(badge.dataset.habitMilestone));
      if (reward) {
        const unlocked = count >= reward.day;
        badge.dataset.unlocked = String(unlocked);
        badge.textContent = `${reward.day} 天 · ${reward.title} · ${unlocked ? '已解锁' : reward.reward}`;
      }
    }
    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-habit-claim]')) {
      btn.disabled = state !== 'ready';
      if (btn.id !== 'habit-claim') btn.hidden = state !== 'ready';
    }
    (document.getElementById('habit-card') as HTMLButtonElement).disabled = count === 0;
  }

  private claimHabit(): void {
    const habit = claimDailyStamp(this.progress.habit, localDay());
    if (!habit || habit === this.progress.habit) { this.showHabit(); return; }
    this.progress = { ...this.progress, habit };
    this.audio?.play('stamp');
    this.save();
    const milestone = currentMilestone(habit.days.length);
    const newReward = milestone?.day === habit.days.length ? ` 解锁「${milestone.title}」。` : '';
    document.getElementById('habit-feedback')!.textContent = `盖章成功，累计 ${habit.days.length} 天。${newReward}`;
    document.getElementById('habit-feedback')!.hidden = false;
    document.getElementById('game')!.dataset.habit = String(habit.days.length);
    if (!(document.getElementById('check-in-map') as HTMLDialogElement).open) {
      const toast = document.getElementById('habit-toast')!;
      toast.textContent = `盖章成功 · ${habit.days.length} / ${HABIT_GOAL} 天。${newReward}`;
      toast.hidden = false;
      clearTimeout(this.habitToastTimer);
      this.habitToastTimer = window.setTimeout(() => { toast.hidden = true; }, 3600);
    }
  }

  private save(): void {
    try { localStorage.setItem(activeCampaignKey(), JSON.stringify({ ...this.progress, version: SAVE_VERSION })); } catch { /* Session progress still works. */ }
    this.updateMenu();
  }

  async startGame(): Promise<void> {
    if (this.state !== 'idle') return;
    this.fromWorld = false;
    this.stopDemonstration();
    const selected = Number(document.querySelector<HTMLSelectElement>('#chapter-select')!.value);
    await this.startRound(checkInStatus(this.progress, selected) !== 'locked' ? selected : this.progress.next);
  }

  showSavedLook(): void {
    if (this.state !== 'idle' || !this.progress.cleared) return;
    document.getElementById('intro-screen')!.hidden = true;
    this.beginReflection();
    this.revealLooks();
  }

  setAudioPause(open: boolean): void {
    if(this.audioPaused===open)return;
    this.audioPaused = open;
    if (open && this.state === 'fighting') {
      this.setPlayerWalk(0);
      this.setCameraWalk(0);
      this.setPlayerGuard(false);
      this.clearTrainingStrike(); // no animation contact may be consumed during pause
      this.combat.clearDefenseInput();
    }
  }

  /** Advance one frame. */
  update(dt: number): void {
    this.clockFrameAt = performance.now();
    const follow = this.bodyCameraOn && !this.demonstration && (this.state === 'idle' || this.state === 'fighting');
    if (this.state === 'fighting' && (!this.inputReady || this.audioPaused)) {
      this.player.setAutoFootworkTarget(null);
      if (follow) this.player.update(dt, true, true, this.clockFrameAt);
      return;
    }
    if (this.state === 'reflection') {
      const calm = this.inputReady && !this.guardHeld && this.clockFrameAt - this.lastActionAt > 420;
      this.reflectionTime = calm ? this.reflectionTime + dt : 0;
      if (this.reflectionTime >= 1.15) this.revealLooks();
    }
    this.signatureFx?.update(dt);
    const motionDt = this.demonstration ? dt * 0.72 : dt;
    this.player.setAutoFootworkTarget(this.state==='fighting'&&this.autoFootwork
      ?seatedFootworkTarget(this.fightClock,this.manualFootworkUntil,this.manualFootworkHeld):null);
    this.player.setStrikeTargetDepth(this.npc?.model.position.z ?? 0);
    const contact = this.player.update(motionDt, follow, true, this.clockFrameAt);
    if (this.npc?.update(motionDt)) {
      const floor = this.npc.model.position.clone().setY(0.05);
      this.arena.effects.spawn('dust', floor);
      this.arena.shake(0.18);
    }

    if (this.demonstration) {
      if (contact) {
        const zone = hitZone(contact.event.name);
        this.arena.effects.spawn(specialMove(contact.event.name) ?? strikeTrail(contact.event.name), contact.point);
        if (this.npc) this.arena.effects.spawn(HIT_EFFECT[zone], this.npc.hitPoint(zone));
        this.npc?.onHurt(zone);
      }
      this.updateDemonstration(this.demonstration, dt);
    } else if (contact && this.state === 'idle' && this.trainingImpact) {
      const onHit = this.trainingImpact;
      this.trainingImpact = undefined;
      const zone = hitZone(contact.event.name);
      this.npc?.onHurt(zone);
      this.audio?.play(zone === 'chin' ? 'heavy' : 'hit', .68, .16);
      this.arena.effects.spawn(specialMove(contact.event.name) ?? strikeTrail(contact.event.name), contact.point);
      this.arena.effects.spawn(HIT_EFFECT[zone], this.npc?.hitPoint(zone) ?? contact.point);
      onHit(moveBaseDamage(contact.event.name,true));
    } else if (this.state === 'fighting') {
      this.fightClock += dt * 1000;
      if (contact) {
        this.lastContact.copy(contact.point);
        const hitAt = this.fightClock - contact.beforeFrameEnd * 1000;
        // Contact is resolved on the shared clock, including keyboard attacks
        // on a slow frame. Never emit an impact after the opponent already KOs us.
        this.combat.update(hitAt);
        if (this.state === 'fighting') {
          const special = specialMove(contact.event.name);
          const trail = strikeTrail(contact.event.name);
          this.arena.effects.spawn(special ?? trail, contact.point);
        }
        const limit = contact.event.name.startsWith('kick_') ? -.65 : -.48;
        if (this.state === 'fighting' && this.player.footworkOffset < limit && !specialMove(contact.event.name)) {
          this.log('result','挥空 · 距离太远',contact.event.name,0,hitAt);
          this.audio?.play('whiff', .86, -.2);
          this.hud.float('挥空 · 距离太远', 'miss', 0.48, 0.44);
          this.hud.showAttackResult('missed', '挥空 · 没打到', this.fightClock + 1150);
          this.opponentFeedback = {
            title: '距离太远', detail: '向对手靠近一点再打', tone: 'neutral', until: this.fightClock + 1250
          };
        } else if (this.state === 'fighting') this.combat.onPlayerAttack(contact.event, hitAt);
      }
      if (this.state === 'fighting') this.combat.update(this.fightClock);
      this.hud.setPlayerHp(this.combat.playerHp, this.combat.playerMaxHp);
      this.hud.setNpcHp(this.combat.npcHp, this.combat.npcMaxHp);
      if (this.state === 'fighting') {
        this.hud.setFightCues(this.combat.warningRemaining(), this.combat.counterRemaining(), this.combat.dodgeWindowOpen(), this.combat.telegraphCoaching());
        this.updateOpponentCue();
        this.arena.signalDodge(this.combat.dodgeDirection());
      }
    }
    this.arena.positionShadows(this.player.model.position, this.npc?.model.position);
  }

  demonstrate(move: PracticeMove, timing: { trigger: number; duration: number; release?: number },
    frame: (seconds: number) => void, done: () => void): void {
    this.stopDemonstration();
    this.clearTrainingStrike();
    this.player.reset();
    this.demonstration = { move, elapsed: 0, ...timing, frame, done };
    frame(0);
  }

  stopDemonstration(): void {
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
        this.cueNpcStrike(420);
        this.player.setGuard(true);
      } else if (move === 'walk-left' || move === 'walk-right') {
        this.player.setWalk(move === 'walk-left' ? -1 : 1);
      } else if (move === 'left' || move === 'right' || move === 'up' || move === 'down') {
        this.player.onDodge(move);
        if (move === 'left' || move === 'right') this.arena.effects.spawn('dash', this.playerPoint(0.95), move === 'right' ? 1 : -1);
      } else {
        const [punch, side = 'left'] = move.split('-');
        this.player.onAttack({
          type: 'attack', name: punch === 'push' ? 'stab' : `${['kick','knee','slash'].includes(punch) ? punch : PUNCH_MOVES[punch as PunchMove].prefix}_${side}`,
          payload: { side }, humanId: 'player', confidence: 1, timestamp: this.clockFrameAt
        });
      }
    }
    if (move === 'guard' && demo.release !== undefined) {
      if (before < trigger + 0.59 && elapsed >= trigger + 0.59) {
        this.npc?.onAttack();
        this.player.onBlock();
        this.arena.effects.spawn('block', this.playerContactPoint(1.55, 0.43));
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
  onPlayerAttack(event: GameEvent): boolean {
    this.lastActionAt = performance.now();
    if (this.state !== 'fighting' || !this.inputReady || this.audioPaused) return false;
    if (!this.player.onAttack(event)) return false;
    this.dailyActionUsed = true;
    const label = INPUT_LABELS[event.name];
    this.log('action',label ?? event.name,event.name,undefined,this.inputTime(event.timestamp));
    if (label) this.onAction?.(label, event.name.startsWith('punch_') ? 'punch' : 'heavy');
    return true;
  }

  onPlayerDodge(event: GameEvent): void {
    this.lastActionAt = performance.now();
    if (this.state !== 'fighting' || !this.inputReady || this.audioPaused) return;
    this.dailyActionUsed = true;
    this.player.onDodge(event.payload.direction);
    this.combat.onPlayerDodge(event, this.inputTime(event.timestamp));
    const direction = event.payload.direction;
    this.log('action',direction=== 'right'?'向右闪避':direction==='left'?'向左闪避':direction==='up'?'跳跃闪避':'压低闪避','dodge_'+String(direction),undefined,this.inputTime(event.timestamp));
    if (direction === 'left' || direction === 'right') {
      this.arena.effects.spawn('dash', this.playerPoint(0.95), direction === 'right' ? 1 : -1);
    } else {
      this.arena.effects.spawn('dust', this.playerPoint(0.10));
    }
    this.onAction?.(direction === 'right' ? '向右闪避' : direction === 'left' ? '向左闪避'
      : direction === 'up' ? '跳跃闪避' : '压低闪避', 'dodge');
  }

  setPlayerGuard(active: boolean, at = performance.now()): void {
    if (active && this.audioPaused) return;
    if (active && this.state === 'fighting' && this.inputReady) this.dailyActionUsed = true;
    if (this.state === 'fighting' && this.guardHeld !== active) this.log('action',active?'开始格挡':'结束格挡',active?'guard_start':'guard_end',undefined,this.inputTime(at));
    this.guardHeld = active;
    this.player.setGuard(active);
    this.combat.setPlayerGuard(active, this.inputTime(at));
  }

  setInputReady(ready: boolean): void {
    if (this.state === 'fighting' && ready !== this.inputReady) this.log('tracking',this.bodyCameraOn ? (ready?'追踪恢复':'追踪暂停（不计战斗时间）') : (ready?'输入恢复':'输入暂停（不计战斗时间）'));
    this.inputReady = ready;
    if (!ready && !this.demonstration) {
      this.setPlayerGuard(false);
      this.setPlayerPreparation(0);
      this.player.setWalk(0);
      this.player.setAutoFootworkTarget(null);
      this.manualFootworkHeld=false;
      this.setCameraWalk(0);
      this.clearTrainingStrike();
      this.combat.clearDefenseInput();
    }
  }

  setPlayerPreparation(progress: number): void {
    this.player.setPreparation(progress);
  }

  setCameraWalk(direction: -1 | 0 | 1): void {
    this.player.setBodyWalk(this.state === 'fighting' && this.inputReady && !this.audioPaused ? direction : 0);
    const root=document.getElementById('game')!;
    const hint=this.state==='fighting'&&this.inputReady&&!this.audioPaused?String(direction):'0';
    if(root.dataset.bodyWalk!==hint)root.dataset.bodyWalk=hint;
  }

  setPlayerWalk(direction: -1 | 0 | 1): void {
    if(this.autoFootwork&&this.state==='fighting'){
      if(direction||this.manualFootworkHeld)this.manualFootworkUntil=this.fightClock+1200;
      this.manualFootworkHeld=!!direction;
      if(direction)this.player.setAutoFootworkTarget(null);
    }
    if (!direction || this.state === 'idle' || this.state === 'fighting') this.player.setWalk(direction);
  }

  onPlayerBlock(event: GameEvent): void {
    if (this.state !== 'fighting' || !this.inputReady || this.audioPaused) return;
    this.dailyActionUsed = true;
    this.player.onBlock();
    this.log('action','格挡','block',undefined,this.inputTime(event.timestamp));
    this.combat.onPlayerBlock(event, this.inputTime(event.timestamp));
  }

  onPlayerJump(at = performance.now()): void {
    // Jump shares the vertical dodge rule but uses its own pose.
    this.onPlayerDodge({ type: 'gesture', name: 'dodge', humanId: '', confidence: 1, payload: { direction: 'up' }, timestamp: at });
  }

  private inputTime(timestamp: number): number {
    const offset = Math.max(-120, Math.min(50, timestamp - this.clockFrameAt));
    return Math.max(0, this.fightClock + (this.inputReady ? offset : 0));
  }

  // ── Round flow ────────────────────────────────────────────────────────────
  private bark(event: 'windup' | 'punished' | 'hurt'): void {
    if (this.state !== 'fighting' || this.fightClock < this.nextBarkAt || this.voice?.busy) return;
    this.nextBarkAt = this.fightClock + 4300;
    const text = this.talk.next(event);
    const ms = this.voice?.say([text]) ?? 0;
    this.hud.dialogue(`「${text}」`, Math.max(1900, ms + 180), event);
  }

  private tip(text: string): void {
    this.nextBarkAt = this.fightClock + 2150;
    this.hud.dialogue(text, 1800, 'tip');
  }

  private updateOpponentCue(): void {
    if (this.opponentFeedback && this.fightClock >= this.opponentFeedback.until) this.opponentFeedback = undefined;
    this.hud.setOpponentCue(this.opponentFeedback ?? this.combat.opponentCue(), this.fightClock);
  }

  private clearOpponentCue(): void {
    this.hud.clearAttackResult();
    this.opponentFeedback = undefined;
    this.hud.setOpponentCue();
  }

  private async startRound(i: number, retry = false): Promise<void> {
    if (checkInStatus(this.progress, i) === 'locked') return;
    const preview = this.state === 'idle' && i === 0 ? this.npc : null;
    this.clearOpponentCue();
    this.clearSignature();
    this.hud.clearFloats();
    this.round = i;
    this.state = 'roundIntro';
    for (const id of ['back-chapters', 'defeat-menu', 'fight-back']) {
      document.getElementById(id)!.textContent = this.fromWorld ? '返回战役地图' : '返回选关';
    }
    const stage = CAMPAIGN[i];
    this.talk.start(stage.id);
    this.warningCount = 0;
    this.nextBarkAt = 0;
    this.arena.setChapter(stage.color, stage.id === 'future', false, stage.id);
    this.player.setPortrait(false);
    document.getElementById('mirror-screen')!.hidden = true;
    document.getElementById('chapter-guide')!.hidden = false;
    document.getElementById('chapter-guide')!.textContent = `${STAGE_LOCATIONS[i]} · 招牌技：${signatureFor(stage.id)?.name ?? '无'}｜${stage.hint}`;
    document.getElementById('game')!.dataset.phase = 'intro';
    this.audio?.setTheme(chapterScore(i), .72);
    this.player.setGuard(this.guardHeld);
    this.hud.setFightCues(0, 0);
    if (!preview) {
      this.npc?.dispose(this.arena.scene);
      this.npc = campaignOpponent(stage, i, this.avatar);
      this.npc.init(this.arena.scene);
    }

    this.hud.setNames(this.avatar === 'xiaoman' ? '小满' : '你', stage.name);
    this.hud.setRound(`${i + 1} / ${CAMPAIGN.length}`);
    this.hud.setPlayerHp(120, 120);
    this.hud.setNpcHp(stage.hp, stage.hp);

    const cue = retry ? 'retry' : 'intro';
    const text = this.talk.next(cue);
    const ms = this.voice?.say([text], true) ?? 0;
    const reply = this.avatar === 'xiaoman' ? (retry ? XIAOMAN_RETRY : XIAOMAN_INTRO[i]) : '';
    this.hud.dialogue(`「${text}」${reply ? '\n小满：' + reply : ''}`, Math.max(2100, ms + 180), cue);
    const variants = STAGE_TALK[stage.id as keyof typeof STAGE_TALK];
    this.voice?.warm([this.talk.concession(), ...variants.win, ...variants.lose]);
    await this.hud.banner(`第 ${i + 1} 关 · ${stage.name}`, 1510);
    await this.hud.banner('FIGHT!', 520);

    this.fightClock = 0;
    this.manualFootworkHeld=false;this.manualFootworkUntil=-Infinity;
    this.dailyActionUsed = false;
    this.combat.startRound(i, this.fightClock, stage);
    this.journal.begin(i,stage.name,this.avatar,document.getElementById('game')?.dataset.mode ?? 'touch',this.combat.playerMaxHp,this.combat.npcMaxHp);
    if(this.combat.getAdaptiveSummary())this.log('result',this.combat.getAdaptiveSummary());
    this.combat.setPlayerGuard(this.guardHeld);
    this.state = 'fighting';
    document.getElementById('game')!.dataset.phase = 'fight';
    this.audio?.setTheme(chapterScore(i), 1);
    this.updateOpponentCue();
  }

  private handleNpcDamage(dmg: number, isCrit: boolean, text: string, counter: boolean, zone: HitZone, bonus?: string): void {
    this.log('result',dmg>0 ? (counter?'反击命中':'命中') + ' · '+dmg+'伤害' : '被挡 · '+text,undefined,dmg);
    const point = this.npc?.hitPoint(zone) ?? this.lastContact.clone();
    if (dmg > 0) {
      this.opponentFeedback = undefined;
      this.hud.showAttackResult('landed', `${counter ? '反击命中' : '命中'} · -${dmg} 生命`, this.fightClock + 880);
      this.npc?.onHurt(zone);
      this.arena.effects.spawn(HIT_EFFECT[zone], point);
      if ((isCrit || counter) && zone === 'face') this.arena.effects.spawn('crit', point);
      if (CAMPAIGN[this.round].id === 'boba' && (zone === 'belly' || zone === 'chin')) this.arena.effects.spawn('boba', point);
      const big = isCrit || counter || zone === 'chin';
      this.audio?.play(big ? 'heavy' : 'hit', big ? .91 : .85, .24, zone === 'belly' ? .90 : zone === 'feet' ? .96 : 1.04);
      if (counter) this.audio?.play('parry', .62, .22, 1.16, .057);
      const [x,y] = this.arena.hudPoint(point, 1);
      this.hud.float(`${bonus ? bonus + ' ' : ''}-${dmg}`, big ? 'crit' : 'damage', x,y);
      this.arena.shake(big ? (this.bodyCameraOn ? .15 : .24) : .08);
      if (counter || isCrit || zone === 'chin') this.bark('punished');
    } else {
      const cue = this.combat.opponentCue();
      const stage = CAMPAIGN[this.round];
      const shield = (stage.rule === 'clock' || stage.rule === 'guard') &&
        (cue?.tone === 'shield' || text.startsWith('追击要换手') || text.startsWith('护盾重启'));
      const blockedAt = this.npc?.hitPoint(zone) ?? this.lastContact;
      this.arena.effects.spawn(shield ? 'shield' : 'block', blockedAt, -1);
      this.audio?.play('shield', shield ? 1 : .75, .3, shield ? 1 : .84);
      if(shield)this.npc?.onShield();
      const [x,y] = this.arena.hudPoint(blockedAt, 1);
      this.hud.float(shield ? '被挡 · 未扣血' : '未扣血', 'miss', x,y);
      this.hud.showAttackResult('blocked', '被挡 · 0 伤害', this.fightClock + 1150);
      this.opponentFeedback = shield ? undefined : {
        title: '这一下未扣血', detail: text, tone: 'neutral', until: this.fightClock + 1500
      };
      this.tip(text);
    }
    this.hud.setNpcHp(this.combat.npcHp, this.combat.npcMaxHp);
  }

  private handlePlayerHurt(dmg: number): void {
    this.player.onHurt();
    this.hud.hideTelegraph();
    const cast=this.activeNpcHit;
    const defense=cast?.phase.defense;
    this.audio?.play(cast ? 'heavy' : 'hit', .79, -.36, defense === 'low' ? .79 : .91);
    const height=defense==='low'?.43:defense==='high'?1.81:cast?1.13:1.47;
    const point = this.playerContactPoint(height,0.29);
    this.arena.effects.spawn(defense==='low'?'lowhit':defense==='high'?'face':cast?'belly':'hit',point,-1,cast?.skill.color);
    const [x,y] = this.arena.hudPoint(point, -1);
    this.hud.float(`-${dmg}`, 'damage', x,y);
    if (CAMPAIGN[this.round].rule !== 'heal') this.bark('hurt');
    this.arena.shake(this.bodyCameraOn ? .14 : .24);
    this.hud.setPlayerHp(this.combat.playerHp, this.combat.playerMaxHp);
  }

  private async onKO(who: 'player' | 'npc'): Promise<void> {
    this.journal.finish(this.fightClock,who === 'npc'?'win':'loss',this.combat.playerHp,this.combat.npcHp);
    this.state = 'roundEnd';
    this.clearOpponentCue();
    this.arena.signalDodge();
    document.getElementById('game')!.dataset.phase = 'end';
    this.player.setGuard(false);
    this.player.setWalk(0);
    this.combat.setPlayerGuard(false);
    this.hud.setFightCues(0, 0);
    this.hud.hideTelegraph();
    this.hud.setCombo(0);
    const stage = CAMPAIGN[this.round];
    this.audio?.setTheme(chapterScore(this.round), .43);
    this.audio?.play(who === 'npc' ? 'success' : 'defeat', .9);
    if (this.dailyActionUsed) {
      const habit = finishDailyRound(this.progress.habit, localDay());
      if (habit && habit !== this.progress.habit) {
        this.progress = { ...this.progress, habit };
        this.save();
      }
    }
    if(who==='npc')this.clearSignature();
    this.arena.effects.spawn('ko', who === 'npc' && this.npc
      ? this.npc.model.position.clone().add(new Vector3(0, 1.75, 0.45))
      : this.playerPoint(1.75), who === 'npc' ? 1 : -1);

    if (who === 'npc') {
      const last = this.round === CAMPAIGN.length - 1;
      const stamped = stampStage(this.progress, this.round);
      const advanced = stamped !== this.progress;
      if (advanced) {
        this.progress = stamped;
        this.save();
        this.applyGrowth();
        this.arena.effects.spawn('crit', this.playerPoint(1.45));
      }
      this.npc?.onKO();
      if (!last) this.player.onVictory();
      const boss = this.talk.concession();
      const xiaoman = this.avatar === 'xiaoman';
      const hero = xiaoman ? XIAOMAN_VICTORY[this.round] : this.talk.next('win');
      const ms = this.voice?.say(xiaoman ? [boss] : [boss, hero], true) ?? 0;
      const linger = Math.max(2750, ms + 320);
      this.hud.dialogue(`${stage.name}：${boss}\n${xiaoman ? '小满' : '你'}：${hero}`, linger + 80, 'win');
      const result = !advanced ? '重打成功 · 首通记录保留'
        : last ? '战役通关 · 去镜前看看'
        : this.round === 0 ? '首通 · 下一站：家里卧室'
        : `第 ${this.round + 1} 关 · 首通`;
      await this.hud.banner(result, linger, ms > 2750 ? () => this.voice?.stop() : undefined);
      if (last) this.beginReflection();
      else if (this.fromWorld && this.onWorldWin) {
        const played = this.round;
        this.resetMenu();
        this.onWorldWin(played, advanced);
      } else await this.startRound(this.round + 1);
    } else {
      this.player.onKO();
      this.npc?.onVictory();
      const text = this.talk.next('lose');
      this.voice?.say([text], true);
      const line = `「${text}」`;
      this.hud.dialogue(line, 2100, 'lose');
      await this.hud.banner('这次先歇一下', 1250);
      this.showDefeat(line);
    }
  }

  continueFromMirror(): void {
    if (this.state === 'reflection') this.revealLooks();
  }

  chooseLook(look: Look): void {
    if (this.state !== 'victory' || !this.progress.cleared) return;
    this.progress.look = look;
    this.player.setLook(look);
    for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-look]')) {
      button.setAttribute('aria-pressed', String(button.dataset.look === look));
    }
    document.getElementById('outfit-status')!.textContent = `已选：${LOOKS[look].label}`;
    this.save();
  }

  returnToMenu(): void {
    if (this.state !== 'victory' && this.state !== 'defeat' && this.state !== 'fighting') return;
    this.resetMenu();
  }

  private resetMenu(): void {
    this.journal.finish(this.fightClock,'exit',this.combat.playerHp,this.combat.npcHp);
    this.clearSignature();
    this.hud.clearFloats();
    this.clearOpponentCue();
    this.combat.stop();
    this.combat.clearDefenseInput();
    this.hud.hideTelegraph();
    this.hud.setFightCues(0,0);
    this.fromWorld = false;
    this.state = 'idle';
    this.voice?.stop();
    this.player.setPortrait(false);
    this.player.setLook(this.progress.look);
    this.npc?.dispose(this.arena.scene);
    this.npc = campaignOpponent(CAMPAIGN[0], 0);
    this.npc.init(this.arena.scene);
    const next = CAMPAIGN[this.progress.next];
    this.arena.setChapter(next.color, next.id === 'future', false, next.id);
    document.getElementById('game')!.dataset.phase = 'menu';
    this.audio?.setTheme('menu');
    document.getElementById('mirror-screen')!.hidden = true;
    document.getElementById('chapter-guide')!.hidden = true;
    document.getElementById('victory-screen')!.classList.add('hidden');
    document.getElementById('action-panel')!.hidden = true;
    document.getElementById('intro-screen')!.hidden = false;
    document.getElementById('chapter-select')!.focus();
  }

  private beginReflection(): void {
    this.clearSignature();
    this.state = 'reflection';
    this.reflectionTime = 0;
    this.npc?.dispose(this.arena.scene);
    this.npc = null;
    this.player.setPortrait(true);
    this.arena.setChapter(CAMPAIGN[CAMPAIGN.length - 1].color, true, true, 'future');
    document.getElementById('game')!.dataset.phase = 'mirror';
    this.audio?.setTheme('roof', .61);
    document.getElementById('chapter-guide')!.hidden = true;
    document.getElementById('action-panel')!.hidden = true;
    document.getElementById('mirror-screen')!.hidden = false;
    document.getElementById('mirror-ready')!.hidden = false;
    document.getElementById('outfit-options')!.hidden = true;
    document.getElementById('mirror-continue')!.focus({ preventScroll: true });
  }

  private revealLooks(): void {
    this.state = 'victory';
    document.getElementById('mirror-ready')!.hidden = true;
    document.getElementById('outfit-options')!.hidden = false;
    this.chooseLook(this.progress.look);
  }

  private showDefeat(line: string): void {
    this.state = 'defeat';
    const screen = document.getElementById('victory-screen')!;
    screen.querySelector('h1')!.textContent = '再试一次';
    const next = this.round === CAMPAIGN.length - 1 ? ' 通关后就能去镜前看看。' : ' 通关后解锁下一关。';
    document.getElementById('victory-stats')!.textContent = `第 ${this.round + 1} 关 · ${CAMPAIGN[this.round].name}。` +
      (checkInStatus(this.progress, this.round) === 'ready' ? next : ' 已通关的进度不受影响。');
    document.getElementById('defeat-quote')!.textContent = line;
    screen.classList.remove('hidden');
    document.getElementById('restart-btn')!.focus();
  }

  async restart(): Promise<void> {
    if (this.state !== 'defeat') return;
    document.getElementById('victory-screen')!.classList.add('hidden');
    await this.startRound(this.round, true);
  }

  private playerContactPoint(y: number, forward: number): Vector3 {
    // The punch comes from the opposing X-lane, not the viewing camera.
    return this.player.model.position.clone().add(new Vector3(forward, y, .09));
  }

  private playerPoint(y: number, x = 0): Vector3 {
    return this.player.model.position.clone().add(new Vector3(x, y, 0.42));
  }
}
