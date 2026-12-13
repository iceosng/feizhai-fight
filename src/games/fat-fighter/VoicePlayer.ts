import { VOICE_CLIPS } from './VoiceCatalog';

const SETTING = 'fat-fighter.voice.v1';
const gap = 110;
type Clip = readonly [string, number];

/** Plays bundled dialogue. One speaking turn at a time, and a single queue for a victory exchange. */
export class VoicePlayer {
  private context?: AudioContext;
  private generation = 0;
  private speaking = false;
  private sources: AudioBufferSourceNode[] = [];
  private cache = new Map<string, Promise<AudioBuffer>>();
  private enabled = true;

  constructor(private button: HTMLButtonElement, private root: HTMLElement) {
    try { this.enabled = localStorage.getItem(SETTING) !== 'off'; } catch { /* private mode */ }
    this.updateButton();
    button.addEventListener('click', () => {
      this.enabled = !this.enabled;
      if (this.enabled) this.unlock();
      else this.stop();
      try { localStorage.setItem(SETTING, this.enabled ? 'on' : 'off'); } catch { /* private mode */ }
      this.updateButton();
      button.blur();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop(); });
    window.addEventListener('pagehide', () => this.stop());
  }

  get busy(): boolean { return this.speaking; }

  unlock(): void {
    if (!this.enabled) return;
    try {
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended') void this.context.resume().catch(() => undefined);
    } catch { /* No Web Audio: subtitles still work. */ }
  }

  stop(): void {
    this.generation++;
    this.speaking = false;
    for (const source of this.sources) {
      source.onended = null;
      try { source.stop(); } catch { /* already finished */ }
      source.disconnect();
    }
    this.sources = [];
    delete this.root.dataset.voiceClip;
  }

  warm(lines: readonly string[]): void {
    if (!this.enabled || !this.context) return;
    for (const line of lines) {
      const clip = VOICE_CLIPS[line];
      if (clip) void this.buffer(this.context, clip[0]).catch(() => undefined);
    }
  }

  say(lines: readonly string[], interrupt = false): number {
    const context = this.context;
    if (!this.enabled || !context || (!interrupt && this.speaking) || document.hidden) return 0;
    const clips = lines.map((line) => VOICE_CLIPS[line]).filter((clip): clip is Clip => !!clip);
    if (clips.length === 0) return 0;
    this.stop();
    const generation = this.generation;
    this.speaking = true;
    void Promise.all(clips.map(([name]) => this.buffer(context, name).catch(() => null)))
      .then((buffers) => {
        if (generation !== this.generation) return;
        if (context.state !== 'running') { this.stop(); return; }
        let startAt = context.currentTime + 0.025;
        const sources = buffers.flatMap((buffer) => {
          if (!buffer) return [];
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.connect(context.destination);
          source.start(startAt);
          startAt += buffer.duration + gap / 1000;
          return [source];
        });
        this.sources = sources;
        if (sources.length === 0) { this.stop(); return; }
        this.root.dataset.voiceClip = clips.map(([filename]) => filename).join(',');
        sources[sources.length - 1].onended = () => {
          if (generation === this.generation) this.stop();
        };
      }).catch(() => { if (generation === this.generation) this.stop(); });
    return clips.reduce((total, [, length]) => total + length, gap * Math.max(0, clips.length - 1));
  }

  private buffer(context: AudioContext, file: string): Promise<AudioBuffer> {
    const cached = this.cache.get(file);
    if (cached) return cached;
    const pending = fetch(`${import.meta.env.BASE_URL}voices/${file}`).then((response) => {
      if (!response.ok) throw new Error('Missing voice clip');
      return response.arrayBuffer();
    }).then((data) => context.decodeAudioData(data)).catch((error: unknown) => {
      this.cache.delete(file);
      throw error;
    });
    this.cache.set(file, pending);
    if (this.cache.size > 30) this.cache.delete(this.cache.keys().next().value!);
    return pending;
  }

  private updateButton(): void {
    this.button.setAttribute('aria-pressed', String(this.enabled));
    this.button.textContent = this.enabled ? '配音：开' : '配音：关';
  }
}
