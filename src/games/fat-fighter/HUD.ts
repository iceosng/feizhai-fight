// ─────────────────────────────────────────────────────────────────────────────
// HUD — all the DOM overlay updates: HP bars, combo, floating text, dialogue,
// banners, telegraph warning, screen shake.
// ─────────────────────────────────────────────────────────────────────────────

import type { OpponentCue } from './Combat';
import './fight-readability.css';

export class HUD {
  private $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

  private gameEl = this.$('game');
  private playerHp = this.$('player-hp');
  private playerHpValue = this.$('player-hp-value');
  private npcHpValue = this.$('npc-hp-value');
  private npcHp = this.$('npc-hp');
  private playerName = this.$('player-name');
  private npcName = this.$('npc-name');
  private roundBadge = this.$('round-badge');
  private comboEl = this.$('combo');
  private floatsEl = this.$('floats');
  private dialogueEl = this.$('dialogue');
  private bannerOverlay = this.$('banner-overlay');
  private bannerText = this.$('banner-text');
  private telegraphEl = this.$('telegraph');
  private telegraphText = this.telegraphEl.querySelector('.telegraph-text') as HTMLElement;
  private counterPrompt = this.$('counter-prompt');

  private dialogueTimer = 0;
  private bannerTimer = 0;
  private bannerDone?: () => void;
  private skip = this.$<HTMLButtonElement>('skip-dialogue');

  private readonly opponentCue = document.createElement('div');
  private readonly opponentCueTitle = document.createElement('strong');
  private readonly opponentCueDetail = document.createElement('span');
  private readonly blockedHit = document.createElement('small');
  private blockedUntil = 0;
  private readonly opponentCueMeter = document.createElement('i');

  constructor() {
    this.opponentCue.id = 'opponent-cue';
    this.opponentCue.hidden = true;
    this.opponentCue.setAttribute('role', 'status');
    this.opponentCue.setAttribute('aria-atomic', 'true');
    this.opponentCueTitle.id = 'opponent-cue-title';
    this.opponentCueDetail.id = 'opponent-cue-detail';
    this.opponentCueMeter.setAttribute('aria-hidden', 'true');
    this.blockedHit.id = 'opponent-blocked-hit';
    this.blockedHit.textContent = '刚才挡住了 · 0 伤害';
    this.blockedHit.hidden = true;
    this.opponentCue.append(this.opponentCueTitle, this.opponentCueDetail, this.blockedHit, this.opponentCueMeter);
    this.npcHp.closest('.hp-group')?.append(this.opponentCue);
    const panel = this.$('action-panel');
    const updateClearance = () => {
      const inset = Number.parseFloat(getComputedStyle(panel).bottom) || 0;
      this.gameEl.style.setProperty('--fight-controls-clearance', `${panel.offsetHeight + inset + 8}px`);
    };
    new ResizeObserver(updateClearance).observe(panel);
    window.addEventListener('resize', updateClearance);
  }

  showBlockedHit(until: number): void { this.blockedUntil = until; }
  clearBlockedHit(): void { this.blockedUntil = 0; this.blockedHit.hidden = true; }

  setOpponentCue(cue?: OpponentCue, at = 0): void {
    const el = this.opponentCue;
    if (!cue) {
      if (!el.hidden) {
        el.hidden = true;
        delete this.gameEl.dataset.opponentCue;
      }
      return;
    }
    if (this.opponentCueTitle.textContent !== cue.title) this.opponentCueTitle.textContent = cue.title;
    if (this.opponentCueDetail.textContent !== cue.detail) this.opponentCueDetail.textContent = cue.detail;
    if (el.dataset.tone !== cue.tone) el.dataset.tone = cue.tone;
    const recentBlock = at < this.blockedUntil;
    if (this.blockedHit.hidden === recentBlock) this.blockedHit.hidden = !recentBlock;
    this.opponentCueMeter.hidden = cue.remaining === undefined;
    if (cue.remaining !== undefined) {
      this.opponentCueMeter.style.setProperty('--cue-remaining', Math.min(1, Math.max(0,cue.remaining)).toFixed(3));
    }
    if (el.hidden) {
      el.hidden = false;
      this.gameEl.dataset.opponentCue = 'true';
    }
  }

  setNames(player: string, npc: string): void {
    this.playerName.textContent = player;
    this.npcName.textContent = npc;
  }

  setRound(label: string): void {
    this.roundBadge.textContent = label;
  }

  setPlayerHp(current: number, max: number): void {
    this.setHp(this.playerHp, this.playerHpValue, current, max);
  }

  setNpcHp(current: number, max: number): void {
    this.setHp(this.npcHp, this.npcHpValue, current, max);
  }

  private setHp(bar: HTMLElement, number: HTMLElement, current: number, max: number): void {
    bar.style.width = `${Math.max(0, current / max) * 100}%`;
    const value = `${current} / ${max}`;
    if (number.textContent !== value) number.textContent = value;
  }

  setCombo(count: number): void {
    if (count >= 3) {
      this.comboEl.textContent = `🔥 ${count} COMBO!!`;
      this.comboEl.classList.add('show');
    } else if (count === 2) {
      this.comboEl.textContent = `${count} COMBO!`;
      this.comboEl.classList.add('show');
    } else {
      this.comboEl.classList.remove('show');
    }
  }

  /** Floating text at screen position (0..1 x, 0..1 y). */
  float(text: string, kind: 'damage' | 'crit' | 'miss' | 'heal' = 'damage', xRatio = 0.7, yRatio = 0.4): void {
    const el = document.createElement('div');
    el.className = `float-text float-${kind}`;
    el.textContent = text;
    el.style.left = `${xRatio * 100}%`;
    el.style.top = `${yRatio * 100}%`;
    if (this.floatsEl.childElementCount >= 8) this.floatsEl.firstElementChild?.remove();
    this.floatsEl.appendChild(el);
    window.setTimeout(() => el.remove(), 1200);
  }

  clearFloats(): void { this.floatsEl.replaceChildren(); }

  dialogue(text: string, duration = 2500, cue = 'generic'): void {
    this.dialogueEl.textContent = text;
    this.dialogueEl.dataset.cue = cue;
    this.dialogueEl.classList.add('show');
    window.clearTimeout(this.dialogueTimer);
    this.dialogueTimer = window.setTimeout(() => this.dialogueEl.classList.remove('show'), duration);
  }

  banner(text: string, duration = 1400, skipVoice?: () => void): Promise<void> {
    this.dismissBanner();
    this.bannerText.textContent = text;
    this.bannerOverlay.classList.add('show');
    this.skip.hidden = !skipVoice;
    this.skip.onclick = skipVoice ? () => {
      skipVoice();
      this.skip.blur();
      this.dismissBanner();
    } : null;
    return new Promise((resolve) => {
      this.bannerDone = resolve;
      this.bannerTimer = window.setTimeout(() => this.dismissBanner(), duration);
    });
  }

  private dismissBanner(): void {
    window.clearTimeout(this.bannerTimer);
    this.bannerOverlay.classList.remove('show');
    this.skip.hidden = true;
    this.skip.onclick = null;
    this.bannerDone?.();
    this.bannerDone = undefined;
  }

  showTelegraph(text: string, signature = false): void {
    this.telegraphText.textContent = text;
    this.telegraphEl.classList.toggle('signature', signature);
    this.telegraphEl.classList.add('show');
  }

  setFightCues(warning: number, counter: number, dodgeNow = false): void {
    if (warning > 0) this.telegraphEl.style.setProperty('--remaining', warning.toFixed(3));
    this.telegraphEl.classList.toggle('dodge-now', dodgeNow);
    this.counterPrompt.hidden = counter <= 0;
    if (counter > 0) this.counterPrompt.style.setProperty('--remaining', counter.toFixed(3));
  }

  hideTelegraph(): void {
    this.telegraphEl.classList.remove('show');
  }

}
