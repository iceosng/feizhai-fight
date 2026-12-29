// EventBus (Bible Part 7) — decouples recognition from response.
// Game code does `bus.on('jump', …)` and never learns whether Rule or AI fired it.
import type { EventType, GameEvent, GameEventHandler } from '../types';

type Key = EventType | string; // subscribe by event.type, by event.name, or '*'

export class EventBus {
  private handlers = new Map<Key, Set<GameEventHandler>>();

  on(key: Key, handler: GameEventHandler): () => void {
    let set = this.handlers.get(key);
    if (!set) {
      set = new Set();
      this.handlers.set(key, set);
    }
    set.add(handler);
    return () => this.off(key, handler);
  }

  once(key: Key, handler: GameEventHandler): () => void {
    const off = this.on(key, (e) => {
      off();
      handler(e);
    });
    return off;
  }

  off(key: Key, handler: GameEventHandler): void {
    this.handlers.get(key)?.delete(handler);
  }

  emit(event: GameEvent): void {
    this.dispatch(event.name, event);
    if (event.type !== event.name) this.dispatch(event.type, event);
    this.dispatch('*', event);
  }

  private dispatch(key: Key, event: GameEvent): void {
    const set = this.handlers.get(key);
    if (!set) return;
    for (const h of set) h(event);
  }
}
