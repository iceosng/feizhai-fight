// ─────────────────────────────────────────────────────────────────────────────
// GIE SDK (Bible Part 9)
//
// The chainable developer entry point that assembles the whole pipeline:
//
//   const gie = GIE.create()
//     .usePose(new MediaPipePoseAdapter())
//     .withRecognizer(new JumpRecognizer())
//     .to(threeAdapter)
//     .build();
//   gie.on('jump', () => …);
//   gie.start(video);
//
// The SDK owns the real-time loop: detect → Human → Motion → Recognizers →
// GameEvent → EventBus + Engine. It stays agnostic: it only knows the core
// contracts plus the two thin adapter interfaces below.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameEvent, GameEventHandler, Human, Motion, Recognizer } from '../core/types';
import { HumanRuntime } from '../core/runtime/HumanRuntime';
import type { PoseSample, RuntimeConfig } from '../core/runtime/HumanRuntime';
import { MotionAnalyzer } from '../core/motion/MotionAnalyzer';
import { Arbiter } from '../core/interaction/Arbiter';
import { EventBus } from '../core/event/EventBus';

/** A capture source: turns a video frame into a PoseSample of canonical joints. */
export interface PoseAdapter {
  source: string;
  init(): Promise<void>;
  detect(video: HTMLVideoElement, timestampMs: number): PoseSample | null;
  dispose?(): void;
}

/** A game engine sink: consumes GameEvents. */
export interface EngineAdapter {
  name: string;
  handle(event: GameEvent): void;
}

export interface FrameInfo {
  human: Human;
  motion: Motion;
  events: GameEvent[];
}

export interface GIEOptions {
  runtime?: Partial<RuntimeConfig>;
  minConfidence?: number;
}

export class GIEBuilder {
  private pose?: PoseAdapter;
  private engine?: EngineAdapter;
  private recognizers: Recognizer[] = [];
  private options: GIEOptions = {};

  usePose(adapter: PoseAdapter): this {
    this.pose = adapter;
    return this;
  }

  withRecognizer(...recognizers: Recognizer[]): this {
    this.recognizers.push(...recognizers);
    return this;
  }

  to(engine: EngineAdapter): this {
    this.engine = engine;
    return this;
  }

  configure(options: GIEOptions): this {
    this.options = { ...this.options, ...options };
    return this;
  }

  build(): GIE {
    if (!this.pose) throw new Error('GIE: a pose adapter is required — call .usePose(...)');
    return new GIE(this.pose, this.recognizers, this.options, this.engine);
  }
}

export class GIE {
  private runtime: HumanRuntime;
  private motion = new MotionAnalyzer();
  private arbiter: Arbiter;
  private bus = new EventBus();

  private running = false;
  private lastVideoTime = -1;
  private frameCb: ((info: FrameInfo) => void) | null = null;

  constructor(
    private pose: PoseAdapter,
    recognizers: Recognizer[],
    options: GIEOptions,
    private engine?: EngineAdapter
  ) {
    this.runtime = new HumanRuntime('human-0', options.runtime ?? {});
    this.arbiter = new Arbiter({ minConfidence: options.minConfidence ?? 0.15 });
    for (const r of recognizers) this.arbiter.add(r);
  }

  static create(): GIEBuilder {
    return new GIEBuilder();
  }

  /** Subscribe to GameEvents by name ('jump','punch_left',…), type ('attack'), or '*'. */
  on(key: string, handler: GameEventHandler): () => void {
    return this.bus.on(key, handler);
  }

  /** Per-frame hook for UIs (skeleton overlay, signal meters, HUD). */
  onFrame(cb: (info: FrameInfo) => void): void {
    this.frameCb = cb;
  }

  async start(video: HTMLVideoElement): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.runtime.reset();
    this.motion.reset();
    this.arbiter.reset();

    const step = () => {
      if (!this.running) return;
      if (video.readyState >= 2 && video.currentTime !== this.lastVideoTime) {
        this.lastVideoTime = video.currentTime;
        this.tick(video, performance.now());
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  stop(): void {
    this.running = false;
  }

  dispose(): void {
    this.stop();
    this.pose.dispose?.();
  }

  private tick(video: HTMLVideoElement, timestampMs: number): void {
    const sample = this.pose.detect(video, timestampMs);
    if (!sample) return;

    const human = this.runtime.update(sample);
    const motion = this.motion.analyze(human);
    this.runtime.classifyState(human, motion);

    const events = this.arbiter.step(human, motion);
    for (const e of events) {
      this.bus.emit(e);
      this.engine?.handle(e);
    }

    this.frameCb?.({ human, motion, events });
  }
}
