import type { FighterInput } from './TouchInput';

const HAND_GUARD_MS = 230;
const TRACK_LOSS_MS = 330;
const MAX_GESTURE_GAP_MS = 145;
const PINCH_CLOSE = 0.32;

export type HandPose = 'open' | 'pinch' | 'neutral' | 'other' | 'uncertain';

export interface HandSample {
  pinch: number;
  x: number;
  y: number;
  palm: number;
  // Camera samples always carry pose; raw synthetic input can omit it.
  pose?: HandPose;
}

interface HandFeedback {
  ready(tracked: boolean): void;
  prepare(progress: number): void;
}

interface Position {
  x: number;
  y: number;
  at: number;
}

interface SwipeReturn {
  origin: Position;
  vertical: boolean;
  sign: number;
  stillSince: number;
}

export class HandControls {
  private last: HandSample | null = null;
  private interrupted = false;
  private lastSeen = -Infinity;
  private firstSeen = 0;
  private tracked = false;
  private pinch = 1;
  private x = 0;
  private y = 0;
  private palm = 0;
  private openSeen = false;
  private pinchSince: number | null = null;
  private pinchConfirmed = false;
  private guarding = false;
  private lastSwipe = -Infinity;
  private swipeReturn: SwipeReturn | null = null;
  private positions: Position[] = [];

  constructor(private input: FighterInput, private feedback: HandFeedback) {}

  get pinching(): boolean { return this.pinchSince !== null; }

  discardSwipeHistory(): void {
    this.positions.length = 0;
  }

  update(sample: HandSample | null, now: number): void {
    const gap = now - this.lastSeen;
    if (gap >= TRACK_LOSS_MS) this.reset();
    if (!sample) {
      // Brief occlusion can keep the global tracking session alive, but it cannot
      // complete a pinch or swipe: opening when the hand reappears isn't a jab.
      if (!this.interrupted) {
        this.interrupted = true;
        this.openSeen = false;
        this.positions.length = 0;
        this.swipeReturn = null;
      }
      // An already active guard can bridge a fleeting occlusion; a pending
      // pinch cannot. Never keep the guard across a real tracking gap.
      if (!this.guarding || gap > MAX_GESTURE_GAP_MS) this.clearPinch();
      return;
    }

    const movement = this.last ? Math.hypot(this.last.x - sample.x, this.last.y - sample.y) : 0;
    const jump = this.last && movement > Math.max(0.13, this.palm * 1.55) * Math.max(1, gap / 72);
    if (!this.last || this.interrupted || gap > MAX_GESTURE_GAP_MS || jump) {
      this.firstSeen = now;
      this.pinch = sample.pinch;
      this.x = sample.x;
      this.y = sample.y;
      this.palm = sample.palm;
      this.positions.length = 0;
      this.swipeReturn = null;
      if (!this.guarding || jump || gap > MAX_GESTURE_GAP_MS) {
        this.clearPinch();
        this.openSeen = false;
      }
    }
    this.interrupted = false;
    this.last = sample;
    this.lastSeen = now;
    const dt = Math.min(gap, 90);
    this.pinch += (sample.pinch - this.pinch) * (1 - Math.exp(-dt / 20));
    this.x += (sample.x - this.x) * (1 - Math.exp(-dt / 26));
    this.y += (sample.y - this.y) * (1 - Math.exp(-dt / 26));
    this.palm += (sample.palm - this.palm) * (1 - Math.exp(-dt / 95));

    if (!this.tracked) {
      if (now - this.firstSeen < 85 || this.pinch < 0.40) return;
      this.tracked = true;
      this.feedback.ready(true);
    }

    if (sample.pose === 'uncertain' || sample.pose === 'other') {
      this.openSeen = false;
      this.positions.length = 0;
      this.swipeReturn = null;
      this.clearPinch();
      return;
    }
    if (this.pinchSince !== null || (sample.pinch < PINCH_CLOSE && this.openSeen
      && (sample.pose === undefined || sample.pose === 'pinch'))) {
      this.processPinch(sample.pinch, now);
      return;
    }
    const open = sample.pose === undefined || sample.pose === 'open';
    if (open && sample.pinch >= 0.41) this.openSeen = true;
    if (open && this.pinch > 0.36) this.processSwipe(now, movement, dt);
    else this.positions.length = 0;
  }

  reset(): void {
    this.clearPinch();
    if (this.tracked) this.feedback.ready(false);
    this.tracked = false;
    this.openSeen = false;
    this.lastSeen = -Infinity;
    this.last = null;
    this.interrupted = false;
    this.swipeReturn = null;
    this.positions.length = 0;
  }

  private processPinch(raw: number, now: number): void {
    this.positions.length = 0;
    if (raw >= 0.53 || (raw >= 0.41 && this.pinch >= 0.40)) {
      const punch = this.pinchConfirmed && !this.guarding;
      this.clearPinch();
      this.openSeen = true;
      if (punch) this.input.punch();
      return;
    }

    if (this.pinchSince === null) this.pinchSince = now;
    const held = now - this.pinchSince;
    if (raw < 0.35 && held >= 17) this.pinchConfirmed = true;
    if (!this.pinchConfirmed) return;

    this.feedback.prepare(Math.min(1, Math.max(0.16, held / HAND_GUARD_MS)));
    if (!this.guarding && held >= HAND_GUARD_MS) {
      this.guarding = true;
      this.input.guard(true, now);
    }
  }

  private processSwipe(now: number, movement: number, dt: number): void {
    if (this.swipeReturn) {
      const swipe = this.swipeReturn;
      const offset = swipe.vertical ? this.y - swipe.origin.y : this.x - swipe.origin.x;
      const settledNearStart = offset * swipe.sign <= Math.max(0.023, this.palm * 0.28);
      if (movement > Math.max(0.004, this.palm * 0.065) * Math.max(1, dt / 36)) swipe.stillSince = now;
      if (!settledNearStart && now - swipe.stillSince < 640) return;
      this.swipeReturn = null;
      this.positions.length = 0;
    }

    this.positions.push({ x: this.x, y: this.y, at: now });
    while (this.positions.length && now - this.positions[0].at > 185) this.positions.shift();
    if (now - this.lastSwipe < 460) return;

    for (const origin of this.positions) {
      const duration = now - origin.at;
      if (duration < 52) break;
      const dx = this.x - origin.x;
      const dy = this.y - origin.y;
      const horizontal = Math.abs(dx) >= Math.abs(dy) * 1.42;
      const vertical = Math.abs(dy) >= Math.abs(dx) * 1.42;
      if (!horizontal && !vertical) continue;
      const delta = vertical ? dy : dx;
      const distance = Math.abs(delta);
      if (distance < Math.max(vertical ? 0.043 : 0.034, this.palm * (vertical ? 0.74 : 0.58))
        || distance / duration < Math.max(0.00036, this.palm / 220)) continue;
      if (vertical) this.input.punch(delta < 0 ? 'uppercut' : 'belly');
      else this.input.dodge(delta < 0 ? 'left' : 'right', now);
      this.lastSwipe = now;
      this.swipeReturn = { origin, vertical, sign: Math.sign(delta), stillSince: now };
      this.positions.length = 0;
      return;
    }
  }

  private clearPinch(): void {
    if (this.guarding) this.input.guard(false);
    if (this.pinchConfirmed) this.feedback.prepare(0);
    this.pinchSince = null;
    this.pinchConfirmed = false;
    this.guarding = false;
  }
}
