import './audio.css';

export type Theme = 'menu' | 'home' | 'market' | 'tower' | 'roof';
export type Effect = 'whiff' | 'hit' | 'heavy' | 'shield' | 'guard' | 'parry' | 'evade' | 'windup' |
  'unblockable' | 'success' | 'defeat' | 'stamp' | 'click' | 'step' | 'xiaoman-select';
type Channel = 'music' | 'effects' | 'voice';
type Track = { source: AudioBufferSourceNode; fade: GainNode; name: Theme };
const storeKey = 'fat-fighter.mix.v1';
const defaults: Record<Channel, number> = { music: .58, effects: .78, voice: .93 };
const gains: Record<Channel, number> = { music: .54, effects: .71, voice: .95 };
const maxEffectVoices = 12;
const reservedWarningVoices = 2;
const effects: Effect[] = ['whiff','hit','heavy','shield','guard','parry','evade','windup',
  'unblockable','success','defeat','stamp','click','step','xiaoman-select'];

export function chapterScore(chapter: number): Theme {
  return chapter >= 20 ? 'roof' : chapter >= 10 ? 'tower' : chapter >= 5 ? 'market' : 'home';
}

function readSettings(): Record<Channel, number> {
  const result = { ...defaults };
  try {
    const data = JSON.parse(localStorage.getItem(storeKey) ?? '{}');
    for (const key of Object.keys(defaults) as Channel[]) {
      if (typeof data[key] === 'number' && Number.isFinite(data[key])) result[key] = Math.max(0, Math.min(1, data[key]));
    }
  } catch { /* Keep audible defaults if storage is blocked. */ }
  return result;
}

/** One browser clock and three independently controlled buses. The game does not depend on audio. */
export class FighterAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private channels?: Record<Channel, GainNode>;
  private busDuck?: GainNode;
  private settings = readSettings();
  private track?: Track;
  private theme: Theme = 'menu';
  private intensity = .84;
  private request = 0;
  private ducking = false;
  private cache = new Map<string, Promise<AudioBuffer>>();
  private ready = new Map<string, AudioBuffer>();
  private active = new Set<AudioBufferSourceNode>();
  private lastAt = new Map<Effect, number>();
  private warmRequested = false;

  constructor(private host: HTMLElement) {
    const unlock = (event: Event) => {
      if (!event.isTrusted || (event instanceof KeyboardEvent && (event.repeat || event.altKey || event.metaKey || event.ctrlKey))) return;
      this.unlock();
    };
    // Use both pointer-up and click for browsers that require a release activation on touch.
    document.addEventListener('pointerup', unlock, true);
    document.addEventListener('keydown', unlock, true);
    document.addEventListener('click', unlock, true);
    document.addEventListener('visibilitychange', () => this.visibility(!document.hidden));
    window.addEventListener('pagehide', () => this.visibility(false));
    window.addEventListener('pageshow', () => { if (!document.hidden) this.visibility(true); });
    this.bindSettings();
  }

  context(): AudioContext | undefined { return this.ctx; }
  dialogueOutput(): AudioNode | undefined { return this.channels?.voice; }

  unlock(): void {
    if (document.hidden) return;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        const ctx = this.ctx;
        this.master = ctx.createGain();
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -7;
        limiter.knee.value = 8;
        limiter.ratio.value = 5;
        limiter.attack.value = .007;
        limiter.release.value = .16;
        this.master.connect(limiter).connect(ctx.destination);
        this.channels = { music: ctx.createGain(), effects: ctx.createGain(), voice: ctx.createGain() };
        this.busDuck = ctx.createGain();
        this.channels.music.connect(this.busDuck).connect(this.master);
        this.channels.effects.connect(this.master);
        this.channels.voice.connect(this.master);
        this.busDuck.gain.value = this.intensity;
        for (const key of Object.keys(this.channels) as Channel[]) this.channels[key].gain.value = this.level(key);
      }
      if (this.ctx.state !== 'running') {
        void this.ctx.resume().then(() => this.activate()).catch(() => undefined);
      } else this.activate();
    } catch { /* Unsupported or interrupted audio never blocks play. */ }
  }

  private activate(): void {
    if (this.ctx?.state !== 'running' || document.hidden) return;
    if (this.master) this.master.gain.setTargetAtTime(1, this.ctx.currentTime, .035);
    if (!this.warmRequested && this.settings.effects > 0) {
      this.warmRequested = true;
      for (const name of effects) void this.load('fx',name).catch(() => undefined);
    }
    this.refreshMusic();
  }

  setTheme(theme: Theme, intensity = .84): void {
    const changed = theme !== this.theme;
    this.theme = theme;
    this.intensity = intensity;
    this.setDuck(this.ducking);
    if (changed) this.refreshMusic();
  }

  setDuck(active: boolean): void {
    this.ducking = active;
    const ctx = this.ctx;
    if (ctx && this.busDuck) this.busDuck.gain.setTargetAtTime(this.intensity * (active ? .31 : 1),
      ctx.currentTime, active ? .045 : .24);
    if (ctx && this.channels) this.channels.effects.gain.setTargetAtTime(this.level('effects'), ctx.currentTime, active ? .04 : .15);
  }

  play(name: Effect, volume = 1, pan = 0, rate = 1, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.settings.effects || document.hidden) return;
    const now = ctx.currentTime;
    const cooldown = name === 'step' ? .19 : name === 'click' ? .07 : .045;
    // Keep ordinary effects from exhausting both warning voices during a burst.
    const voiceLimit = name === 'windup' || name === 'unblockable'
      ? maxEffectVoices : maxEffectVoices - reservedWarningVoices;
    if (this.active.size >= voiceLimit || now - (this.lastAt.get(name) ?? -Infinity) < cooldown) return;
    this.lastAt.set(name, now);
    const play = (buffer: AudioBuffer) => {
      if (this.ctx !== ctx || ctx.state !== 'running' || document.hidden || !this.settings.effects ||
        ctx.currentTime - now > .22 || this.active.size >= voiceLimit) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = Math.max(.65, Math.min(1.35, rate));
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(volume, 1));
      source.connect(gain);
      let stereo: StereoPannerNode | undefined;
      if (pan && typeof ctx.createStereoPanner === 'function') {
        stereo = ctx.createStereoPanner();
        stereo.pan.value = Math.max(-.65, Math.min(.65, pan));
        gain.connect(stereo).connect(this.channels!.effects);
      } else gain.connect(this.channels!.effects);
      this.active.add(source);
      source.onended = () => {
        this.active.delete(source);
        source.disconnect(); gain.disconnect(); stereo?.disconnect();
      };
      source.start(Math.max(ctx.currentTime, now + delay));
    };
    const buffer = this.ready.get('fx/' + name);
    if (buffer) play(buffer);
    else void this.load('fx', name).then(play).catch(() => undefined);
  }

  private visibility(visible: boolean): void {
    if (!this.ctx || !this.master) return;
    if (visible) { this.unlock(); return; }
    this.request++;
    const ctx = this.ctx;
    this.master.gain.setTargetAtTime(0, ctx.currentTime, .018);
    for (const source of this.active) { try { source.stop(); } catch { /* Already ended. */ } }
    // Suspending the clock preserves the current bar. Only one-shot sounds are discarded.
    void ctx.suspend().catch(() => undefined);
  }

  private refreshMusic(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || document.hidden) return;
    if (!this.settings.music) {
      this.request++;
      if (this.track) this.fadeOut(this.track, .32);
      this.track = undefined;
      delete this.host.dataset.music;
      return;
    }
    if (this.track?.name === this.theme) {
      this.request++;
      this.track.fade.gain.setTargetAtTime(1, ctx.currentTime, .15);
      return;
    }
    const token = ++this.request, theme = this.theme;
    if (this.track && !this.ready.has('score/' + theme)) {
      this.track.fade.gain.setTargetAtTime(.55, ctx.currentTime, .16);
    }
    void this.load('score', theme).then(buffer => {
      if (token !== this.request || !this.channels || document.hidden || ctx.state !== 'running' || !this.settings.music) return;
      const prev = this.track;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const fade = ctx.createGain();
      source.connect(fade).connect(this.channels.music);
      const start = ctx.currentTime + .015;
      fade.gain.setValueAtTime(0,start);
      fade.gain.linearRampToValueAtTime(1,start + (prev ? 1.05 : .55));
      source.start(start);
      this.track = { source, fade, name: theme };
      this.host.dataset.music = theme;
      if (prev) this.fadeOut(prev,1.05);
    }).catch(() => {
      if (token === this.request) this.track?.fade.gain.setTargetAtTime(1, ctx.currentTime, .15);
    });
  }

  private fadeOut(track: Track, duration: number): void {
    const now = this.ctx!.currentTime;
    const value = track.fade.gain.value;
    track.fade.gain.cancelScheduledValues(now);
    track.fade.gain.setValueAtTime(value,now);
    track.fade.gain.linearRampToValueAtTime(0,now+duration+.005);
    track.source.onended = () => { track.source.disconnect(); track.fade.disconnect(); };
    try { track.source.stop(now+duration+.02); } catch { /* Already finished. */ }
  }

  private level(channel: Channel): number {
    return this.settings[channel] * gains[channel] * (channel === 'effects' && this.ducking ? .74 : 1);
  }

  private load(dir: 'fx' | 'score', name: string): Promise<AudioBuffer> {
    const key = dir + '/' + name;
    const existing = this.cache.get(key);
    if (existing) return existing;
    const pending = fetch(`${import.meta.env.BASE_URL}${key}.mp3`).then(response => {
      if (!response.ok) throw new Error('Audio asset unavailable');
      return response.arrayBuffer();
    }).then(bytes => this.ctx!.decodeAudioData(bytes)).then(buffer => {
      this.ready.set(key,buffer);
      return buffer;
    }).catch((error:unknown) => { this.cache.delete(key); throw error; });
    this.cache.set(key,pending);
    return pending;
  }

  private bindSettings(): void {
    const button = this.host.querySelector<HTMLButtonElement>('[data-audio-open]');
    const dialog = this.host.querySelector<HTMLDialogElement>('[data-audio-settings]');
    if (!button || !dialog) return;
    button.addEventListener('click', () => { this.unlock(); dialog.showModal(); });
    for (const input of dialog.querySelectorAll<HTMLInputElement>('input[data-mix]')) {
      const channel = input.dataset.mix as Channel;
      const write = () => {
        input.value = String(Math.round(this.settings[channel]*100));
        const value = dialog.querySelector<HTMLOutputElement>(`output[data-mix-value="${channel}"]`);
        if (value) value.value = input.value + '%';
        button.dataset.muted = String((['music','effects','voice'] as Channel[]).every(c=>!this.settings[c]));
      };
      write();
      input.addEventListener('input', () => {
        this.settings[channel] = input.valueAsNumber/100;
        if (this.ctx && this.channels) this.channels[channel].gain.setTargetAtTime(this.level(channel),this.ctx.currentTime,.04);
        if (channel === 'music') this.refreshMusic();
        else if (channel === 'effects' && this.settings.effects) this.activate();
        try { localStorage.setItem(storeKey,JSON.stringify(this.settings)); } catch { /* local setting still applies */ }
        write();
      });
    }
    dialog.querySelector<HTMLButtonElement>('[data-audio-test]')?.addEventListener('click', () => {
      this.unlock();
      this.play('hit',.88,-.2);
      this.play('shield',.85,.2,1,.21);
      this.play('parry',.8,0,1,.43);
    });
  }
}
