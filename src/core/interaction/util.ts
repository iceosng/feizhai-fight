// Shared helper for rule recognizers: an edge trigger with cooldown + re-arm.
// Prevents a single gesture from firing every frame.
export class Trigger {
  private lastFire = -Infinity;
  private armed = true;

  constructor(private cooldownMs: number) {}

  /** Fire once when `active` rises, respecting cooldown. Re-arms when `rearm` holds. */
  update(now: number, active: boolean, rearm: boolean): boolean {
    if (rearm) this.armed = true;
    if (active && this.armed && now - this.lastFire >= this.cooldownMs) {
      this.lastFire = now;
      this.armed = false;
      return true;
    }
    return false;
  }

  reset(): void {
    this.lastFire = -Infinity;
    this.armed = true;
  }
}
