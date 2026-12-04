import type { PracticeMove } from './Game';

// Positions use the mirrored camera view: the player's left hand is on the left.
type Pose = [x: number, y: number, pinch?: number];
type Frame = [time: number, left: Pose, right: Pose, caption?: string];
const left: Pose = [86, 68];
const right: Pose = [214, 68];

export function gestureDemo(move: PracticeMove): { frames: Frame[]; trigger: number; release?: number } {
  const choose = (pose: Pose, other: Pose, useRight: boolean): [Pose, Pose] => useRight ? [other, pose] : [pose, other];
  if (move === 'guard') return { trigger: 1.0, release: 2.63, frames: [
    [0, left, right, '双手张开'], [0.45, left, right, '两手同时捏合'],
    [1, [86, 68, 1], [214, 68, 1], '捏住，挡下这一拳'],
    [2.63, [86, 68, 1], [214, 68, 1], '双手松开'], [3.02, left, right]
  ] };
  if (move === 'clap' || move === 'spread') {
    const nearLeft: Pose = [110, 68];
    const nearRight: Pose = [190, 68];
    const toward = move === 'clap';
    return { trigger: 1.5, frames: [
      [0, left, right, toward ? '双手张开，分开放' : '双手张开，慢慢靠近'],
      [0.72, toward ? left : nearLeft, toward ? right : nearRight, toward ? '双手快速靠拢' : '靠近后停一下'],
      [1.13, toward ? left : nearLeft, toward ? right : nearRight, toward ? '靠拢，手不要碰到' : '现在同时向外拉开'],
      [1.5, toward ? nearLeft : left, toward ? nearRight : right, toward ? '留一条缝，打出震波' : '双手向外，打出弹飞'],
      [2.02, toward ? nearLeft : left, toward ? nearRight : right, '放松，双手回到原位'],
      [2.48, left, right]
    ] };
  }
  if (move === 'circle') {
    const pinched: Pose = [86, 68, 1];
    const top: Pose = [214, 42];
    const frames: Frame[] = [
      [0, left, right, '双手张开'], [0.4, left, right, '左手捏住，右手张开'],
      [0.93, pinched, top, '右手沿圆弧画一整圈']
    ];
    for (let step = 1; step <= 12; step++) {
      const angle = -Math.PI / 2 + step * Math.PI / 6;
      frames.push([0.93 + step * 0.095, pinched, [214 + 36 * Math.cos(angle), 68 + 26 * Math.sin(angle)]]);
    }
    frames.push([2.95, pinched, top, '画完整圈后，左手松开'], [3.35, left, right]);
    return { trigger: 2.07, frames };
  }
  if (move === 'walk-left' || move === 'walk-right') {
    const pinched: Pose = [86, 68, 1];
    const direction = move === 'walk-left' ? '左' : '右';
    const far: Pose = [214 + (move === 'walk-left' ? -47 : 47), 68];
    return { trigger: 1.67, release: 2.72, frames: [
      [0, left, right, '双手张开'], [0.4, left, right, '左手捏住不动'],
      [0.83, pinched, right, `右手张开，往${direction}移`], [1.34, pinched, far, '右手停在这里'],
      [1.67, pinched, far, `稳住，肥仔向${direction}走`], [2.39, pinched, far, '右手回到中间'],
      [2.72, pinched, right, '停下，左手松开'], [3.06, left, right]
    ] };
  }

  const useRight = move.endsWith('-right');
  const home = useRight ? right : left;
  const other = useRight ? left : right;
  const hand = useRight ? '右手' : '左手';
  const closed: Pose = [home[0], home[1], 1];
  const pair = (pose: Pose) => choose(pose, other, useRight);
  if (move.startsWith('jab')) return { trigger: 1.57, frames: [
    [0, ...pair(home), `${hand}张开`], [0.45, ...pair(home), '拇指和食指轻捏'],
    [0.99, ...pair(closed), '轻捏一下'], [1.14, ...pair(closed), '松开，出拳'],
    [1.57, ...pair(home)]
  ] };
  if (move.startsWith('hook')) {
    const far: Pose = [home[0] + (useRight ? -48 : 48), 68, 1];
    return { trigger: 1.43, frames: [
      [0, ...pair(home), `${hand}张开`], [0.36, ...pair(home), `${hand}捏住`],
      [0.95, ...pair(closed), '保持捏合，横划'], [1.43, ...pair(far), '摆拳打出'],
      [1.9, ...pair(far), '松开，回到原位'], [2.34, ...pair(home)]
    ] };
  }
  const direction = { left: [-49, 0, '向左'], right: [49, 0, '向右'], uppercut: [0, -25, '向上'], belly: [0, 30, '向下'] } as const;
  const [dx, dy, cue] = direction[move as keyof typeof direction];
  const far: Pose = [home[0] + dx, home[1] + dy];
  return { trigger: 1.12, frames: [
    [0, ...pair(home), '手张开'], [0.53, ...pair(home), `保持张开，${cue}划`],
    [1.12, ...pair(far), '划到位'], [1.62, ...pair(far), '慢慢回到原位'], [2.1, ...pair(home)]
  ] };
}

export function drawGesture(ctx: CanvasRenderingContext2D, frames: Frame[], time: number): string {
  const nextIndex = frames.findIndex(([at]) => at > time);
  const index = nextIndex < 0 ? frames.length - 1 : Math.max(0, nextIndex - 1);
  const start = frames[index];
  const end = frames[index + 1] ?? start;
  const t = end[0] === start[0] ? 0 : (time - start[0]) / (end[0] - start[0]);
  const blend = t * t * (3 - 2 * t);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.save();
  ctx.scale(2, 2);
  for (const [side, color] of [[1, '#8cf0d9'], [2, '#ffbc8d']] as const) {
    const from = start[side];
    const to = end[side];
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = color + '66';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(frames[0][side][0], frames[0][side][1]);
    for (let i = 1; i < frames.length; i++) ctx.lineTo(frames[i][side][0], frames[i][side][1]);
    ctx.stroke();
    ctx.setLineDash([]);
    drawHand(ctx, from[0] + (to[0] - from[0]) * blend, from[1] + (to[1] - from[1]) * blend,
      (from[2] ?? 0) + ((to[2] ?? 0) - (from[2] ?? 0)) * blend, side === 1 ? 1 : -1, color);
  }
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8cf0d9';
  ctx.fillText('左手', 86, 124);
  ctx.fillStyle = '#ffbc8d';
  ctx.fillText('右手', 214, 124);
  ctx.restore();
  for (let i = index; i >= 0; i--) if (frames[i][3]) return frames[i][3]!;
  return '';
}

function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, pinch: number, facing: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#172437';
  ctx.lineWidth = 16;
  const fingers = [[-12, -13, -15, -26], [-6, -15, -7, -34], [1, -16, 1, -35], [8, -13, 10 + pinch * 12, -29 + pinch * 16],
    [14, 6, 30 - pinch * 8, 4 - pinch * 17]];
  for (const weight of [16, 11]) {
    ctx.lineWidth = weight;
    ctx.strokeStyle = weight === 16 ? '#172437' : color;
    for (const [baseX, baseY, tipX, tipY] of fingers) {
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-16, -16, 36, 39, 10);
  ctx.fill();
  ctx.fillStyle = '#2b4156';
  ctx.fillRect(-10, 18, 23, 9);
  if (pinch > 0.75) {
    ctx.fillStyle = '#fff5cb';
    ctx.beginPath();
    ctx.arc(22, -13, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
