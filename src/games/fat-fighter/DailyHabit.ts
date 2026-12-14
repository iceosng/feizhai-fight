/** Practice dates are local calendar dates, not consecutive-day streaks or campaign gates. */
export const HABIT_GOAL = 21;
export const HABIT_MILESTONES = [
  { day: 7, title: '稳步上场', reward: '铜章与铜边纪念卡', color: '#e9a474' },
  { day: 14, title: '坚持不退', reward: '银章与银边纪念卡', color: '#b1dde7' },
  { day: 21, title: '成为自己', reward: '金章与天台纪念卡', color: '#ffda87' },
] as const;
export interface DailyHabit {
  days: string[];
  finished?: string;
}
export type HabitStatus = 'idle' | 'ready' | 'done' | 'complete' | 'clock';

export function localDay(at = new Date()): string {
  return `${String(at.getFullYear()).padStart(4, '0')}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

export function parseHabit(value: unknown): DailyHabit | undefined {
  if (!value || typeof value !== 'object' || !('days' in value) || !Array.isArray(value.days) ||
    value.days.length > HABIT_GOAL || !value.days.every((day, i, days) => isDay(day) && (i === 0 || day > days[i - 1]))) return;
  const finished = 'finished' in value ? value.finished : undefined;
  const days: string[] = [...value.days];
  const last = days[days.length - 1];
  if (finished !== undefined && (!isDay(finished) || (last && finished <= last) || days.length >= HABIT_GOAL)) return;
  return { days, ...(finished ? { finished } : {}) };
}

export function habitStatus(habit: DailyHabit | undefined, today: string): HabitStatus {
  const last = habit?.days[habit.days.length - 1];
  if (last === today) return 'done';
  if ((habit?.days.length ?? 0) >= HABIT_GOAL) return 'complete';
  if ((last && last > today) || (habit?.finished && habit.finished > today)) return 'clock';
  return habit?.finished === today ? 'ready' : 'idle';
}

export function finishDailyRound(habit: DailyHabit | undefined, today: string): DailyHabit | undefined {
  if (!isDay(today) || habitStatus(habit, today) !== 'idle') return habit;
  return { days: habit?.days ?? [], finished: today };
}

export function claimDailyStamp(habit: DailyHabit | undefined, today: string): DailyHabit | undefined {
  if (!habit || habitStatus(habit, today) !== 'ready') return habit;
  return { days: [...habit.days, today] };
}

export function currentMilestone(count: number) {
  return [...HABIT_MILESTONES].reverse().find(({ day }) => day <= count);
}

/** The card downloads locally; there is no posting or inclusion of names, photos or dates. */
export function downloadHabitCard(count: number): void {
  if (count <= 0) return;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 610;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const milestone = currentMilestone(count);
  const accent = milestone?.color ?? '#98ecd2';
  const bg = ctx.createLinearGradient(0, 0, 960, 610);
  bg.addColorStop(0, '#152138'); bg.addColorStop(1, '#304460');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 960, 610);
  ctx.strokeStyle = accent; ctx.lineWidth = 5;
  ctx.strokeRect(28, 28, 904, 554);
  ctx.strokeStyle = '#99afc587'; ctx.lineWidth = 2;
  ctx.strokeRect(42, 42, 876, 526);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#cbdce8'; ctx.font = '600 32px sans-serif';
  ctx.fillText('肥宅格斗 · 21 天习惯之路', 480, 105);
  ctx.fillStyle = accent; ctx.font = '900 100px sans-serif';
  ctx.fillText(`${count} / ${HABIT_GOAL}`, 480, 230);
  ctx.font = '800 49px sans-serif';
  ctx.fillText(milestone?.title ?? '迈出第一步', 480, 325);
  ctx.fillStyle = '#e6edf3'; ctx.font = '500 32px sans-serif';
  ctx.fillText('不是非得连续。中断了，还是可以回来。', 480, 402);
  for (let i = 0; i < HABIT_GOAL; i++) {
    ctx.beginPath(); ctx.arc(100 + i * 38, 491, 9, 0, Math.PI * 2);
    ctx.strokeStyle = '#c7ddeb'; ctx.lineWidth = 2;
    if (i < count) { ctx.fillStyle = accent; ctx.fill(); }
    else ctx.stroke();
  }
  canvas.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `肥宅格斗-习惯纪念卡-${count}天.png`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, 'image/png');
}
