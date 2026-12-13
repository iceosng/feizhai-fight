import type { PunchMove } from './attackMoves';

export const GUARD_HOLD_MS = 275;
const SWIPE_DISTANCE = 30;

export interface FighterInput {
  punch(move?: PunchMove, side?: 'left' | 'right'): void;
  dodge(direction: 'left' | 'right', at?: number): void;
  guard(held: boolean, at?: number): void;
  walk?(direction: -1 | 0 | 1): void;
}

export function bindTouchInput(pad: HTMLElement, input: FighterInput, isActive: () => boolean): void {
  let touch: { id: number; x: number; y: number; swiped: boolean; guarding: boolean } | null = null;
  let holdTimer = 0;
  const shiftKeys = new Set<string>();
  let guardSent = false;

  function syncGuard(): void {
    const active = !!touch?.guarding || shiftKeys.size > 0;
    if (active === guardSent) return;
    guardSent = active;
    input.guard(active);
  }

  function release(): void {
    window.clearTimeout(holdTimer);
    touch = null;
    syncGuard();
  }

  function trySwipe(event: PointerEvent): void {
    if (!touch || touch.swiped) return;
    const dx = event.clientX - touch.x;
    const dy = event.clientY - touch.y;
    const horizontal = Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dx) >= Math.abs(dy) * 1.25;
    const vertical = Math.abs(dy) >= SWIPE_DISTANCE && Math.abs(dy) >= Math.abs(dx) * 1.25;
    if (!horizontal && !vertical) return;
    window.clearTimeout(holdTimer);
    touch.swiped = true;
    touch.guarding = false;
    syncGuard();
    if (vertical) input.punch(dy < 0 ? 'uppercut' : 'belly');
    else input.dodge(dx < 0 ? 'left' : 'right');
  }

  pad.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || touch || !isActive()) return;
    event.preventDefault();
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY, swiped: false, guarding: false };
    pad.setPointerCapture(event.pointerId);
    holdTimer = window.setTimeout(() => {
      if (!touch || touch.swiped || !isActive()) return;
      touch.guarding = true;
      syncGuard();
    }, GUARD_HOLD_MS);
  });

  pad.addEventListener('pointermove', (event) => {
    if (event.pointerId === touch?.id) trySwipe(event);
  });
  pad.addEventListener('pointerup', (event) => {
    if (event.pointerId !== touch?.id) return;
    trySwipe(event);
    const tap = !touch.swiped && !touch.guarding && Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < SWIPE_DISTANCE;
    release();
    if (tap) input.punch();
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    pad.addEventListener(name, (event) => {
      if ((event as PointerEvent).pointerId === touch?.id) release();
    });
  }
  pad.addEventListener('contextmenu', (event) => event.preventDefault());
  const releaseAll = () => { shiftKeys.clear(); release(); };
  window.addEventListener('blur', releaseAll);
  window.addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });

  const attackKey = 'Space';
  window.addEventListener('keydown', (event) => {
    if (!isActive() || event.repeat || event.target instanceof HTMLButtonElement) return;
    if (event.code === attackKey) input.punch();
    else if (event.code === 'ArrowUp' || event.code === 'ArrowDown') input.punch(event.code === 'ArrowUp' ? 'uppercut' : 'belly');
    else if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') input.dodge(event.code === 'ArrowLeft' ? 'left' : 'right');
    else if (event.key === 'Shift') {
      shiftKeys.add(event.code);
      syncGuard();
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (event.key !== 'Shift') return;
    shiftKeys.delete(event.code);
    if (!event.shiftKey) shiftKeys.clear();
    syncGuard();
  });
}
