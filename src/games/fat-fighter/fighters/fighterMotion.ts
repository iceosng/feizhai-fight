export function ease(from: number, to: number, time: number): number {
  const t = Math.max(0, Math.min(1, (time - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function strikeMotion(time: number, contact: number, duration: number) {
  const launch = contact * 0.64;
  const extension = ease(launch, contact, time);
  return {
    windup: ease(0, launch, time) * (1 - extension),
    reach: extension * (1 - ease(contact + 0.024, duration, time))
  };
}

/** The jab starts moving earlier; the uppercut gives a readable drop before driving up. */
export function playerStrikeMotion(time: number, contact: number, duration: number, form: 'jab' | 'uppercut' | 'other') {
  if (form === 'other') return strikeMotion(time, contact, duration);
  const launch = contact * (form === 'jab' ? 0.43 : 0.53);
  const extension = ease(launch, contact, time);
  return {
    windup: ease(0, launch, time) * (1 - extension),
    reach: extension * (1 - ease(contact + (form === 'jab' ? 0.012 : 0.029), duration, time))
  };
}

export function recoilMotion(time: number, duration: number): number {
  return ease(0, 0.045, time) * (1 - ease(0.055, duration, time));
}

export function gelRebound(time: number): number {
  if (time < 0 || time >= 0.72) return 0;
  const decay = Math.max(0, time - 0.042);
  return ease(0, 0.042, time) * Math.exp(-decay * 6.1) * Math.cos(decay * 25)
    * (1 - ease(0.59, 0.72, time));
}
