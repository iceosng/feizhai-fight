// ─────────────────────────────────────────────────────────────────────────────
// HUD — all the DOM overlay updates: HP bars, combo, floating text, dialogue,
// banners, telegraph warning, screen shake.
// ─────────────────────────────────────────────────────────────────────────────

export class HUD {
  private $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

  private gameEl = this.$('game');
  private playerHp = this.$('player-hp');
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

  setNames(player: string, npc: string): void {
    this.playerName.textContent = player;
    this.npcName.textContent = npc;
  }

  setRound(label: string): void {
    this.roundBadge.textContent = label;
  }

  setPlayerHp(ratio: number): void {
    this.playerHp.style.width = `${Math.max(0, ratio) * 100}%`;
  }

  setNpcHp(ratio: number): void {
    this.npcHp.style.width = `${Math.max(0, ratio) * 100}%`;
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
    this.floatsEl.appendChild(el);
    window.setTimeout(() => el.remove(), 1200);
  }

  dialogue(text: string, duration = 2500): void {
    this.dialogueEl.textContent = text;
    this.dialogueEl.classList.add('show');
    window.clearTimeout(this.dialogueTimer);
    this.dialogueTimer = window.setTimeout(() => this.dialogueEl.classList.remove('show'), duration);
  }

  banner(text: string, duration = 1400): Promise<void> {
    this.bannerText.textContent = text;
    this.bannerOverlay.classList.add('show');
    window.clearTimeout(this.bannerTimer);
    return new Promise((resolve) => {
      this.bannerTimer = window.setTimeout(() => {
        this.bannerOverlay.classList.remove('show');
        resolve();
      }, duration);
    });
  }

  showTelegraph(text: string): void {
    this.telegraphText.textContent = text;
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

  shake(): void {
    this.gameEl.classList.remove('shake');
    // Force reflow so the animation restarts
    void this.gameEl.offsetWidth;
    this.gameEl.classList.add('shake');
  }
}
