// Arbiter (Bible Part 6) — runs every recognizer each frame, gathers results,
// and lifts them into GameEvents. Multiple recognizers can fire together (e.g.
// left+right punch); same-named results are merged by max confidence.
import type { GameEvent, Human, Motion, Recognizer } from '../types';

export interface ArbiterConfig {
  minConfidence: number;
}

export class Arbiter {
  private recognizers: Recognizer[] = [];

  constructor(private cfg: ArbiterConfig = { minConfidence: 0.15 }) {}

  add(recognizer: Recognizer): this {
    this.recognizers.push(recognizer);
    return this;
  }

  list(): readonly Recognizer[] {
    return this.recognizers;
  }

  reset(): void {
    for (const r of this.recognizers) r.reset?.();
  }

  step(human: Human, motion: Motion): GameEvent[] {
    const byName = new Map<string, GameEvent>();
    for (const r of this.recognizers) {
      const res = r.recognize(human, motion);
      if (!res || res.confidence < this.cfg.minConfidence) continue;
      const event: GameEvent = {
        type: res.type,
        name: res.name,
        humanId: human.id,
        confidence: res.confidence,
        payload: res.payload ?? {},
        timestamp: human.skeleton.timestamp
      };
      const existing = byName.get(event.name);
      if (!existing || event.confidence > existing.confidence) byName.set(event.name, event);
    }
    return [...byName.values()];
  }
}
