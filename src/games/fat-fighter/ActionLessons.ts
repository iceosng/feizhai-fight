import type { GameEvent } from '../../core/types';
import type { PracticeMove } from './Game';

export type TrainingMode = 'touch' | 'hand' | 'body' | 'upper';
export type Lesson = readonly [id: string, label: string, motion: string, steps: readonly [string, string, string]];
const BASE_LESSONS: Record<Exclude<TrainingMode,'upper'>, readonly Lesson[]> = {
  touch: [
    ['jab', '轻点攻击', '●', ['手指放在练习操作区上方', '轻点后松开；键盘按空格', '松手后才算完成，不用连点']],
    ['guard', '格挡', '◉', ['手指放到练习操作区', '按住不滑动；键盘按 Shift', '看到确认后再松开']],
    ['left', '向左闪避', '←', ['从练习操作区中间开始', '快速向左划；键盘按 ←', '划完松手，回到中间']],
    ['right', '向右闪避', '→', ['从练习操作区中间开始', '快速向右划；键盘按 →', '划完松手，回到中间']],
    ['uppercut', '上勾拳', '↑', ['从练习操作区中间开始', '快速向上划；键盘按 ↑', '划完即可松手']],
    ['belly', '打肚皮', '↓', ['从练习操作区中间开始', '快速向下划；键盘按 ↓', '划完即可松手']]
  ],
  hand: [
    ['jab-left', '左刺拳', '●', ['左手张开，放在画面左侧', '左手拇指和食指轻捏一下', '马上松开；不要同时捏右手']],
    ['jab-right', '右直拳', '●', ['右手张开，放在画面右侧', '右手拇指和食指轻捏一下', '马上松开；不要同时捏左手']],
    ['guard', '格挡', '◉', ['两只手都张开入镜', '两手拇指和食指同时捏住', '看到确认后再松开']],
    ['left', '向左闪避', '←', ['在画面中间张开一只手', '保持张开，沿屏幕向左快速划', '划完回中，不要捏手']],
    ['right', '向右闪避', '→', ['在画面中间张开一只手', '保持张开，沿屏幕向右快速划', '划完回中，不要捏手']],
    ['uppercut', '上勾拳', '↑', ['张开一只手，手腕入镜', '保持张开，快速向上划', '划完回到中间']],
    ['belly', '打肚皮', '↓', ['张开一只手，手腕入镜', '保持张开，快速向下划', '划完回到中间']],
    ['hook-left', '左摆拳', '→', ['左手张开，另一手不捏', '左手捏住，再朝画面中间横划', '划到以后再松开']],
    ['hook-right', '右摆拳', '←', ['右手张开，另一手不捏', '右手捏住，再朝画面中间横划', '划到以后再松开']],
    ['clap', '合掌震波', '⇥ ⇤', ['双手张开、分开入镜', '两只手同时快速向中间靠拢', '留一条缝，不用碰到']],
    ['spread', '弹簧弹飞', '⇤ ⇥', ['两只手张开，靠近停一下', '同时快速向两侧拉开', '不要捏手，拉开后放松']],
    ['circle', '旋风拳', '⟳', ['一只手捏住不动', '另一手张开，在镜头前画一整圈', '画完再松开捏住的手']],
    ['walk-left', '往左走', '←', ['一只手捏住不动', '另一只手张开向画面左边移', '在左边稳住，确认后回中']],
    ['walk-right', '往右走', '→', ['一只手捏住不动', '另一只手张开向画面右边移', '在右边稳住，确认后回中']]
  ],
  body: [
    ['jab-left', '左直拳', '◎', ['正对镜头，左手收在胸前，肩、肘、手腕都入镜', '只用左手，朝镜头轻轻伸一下，别伸到镜头外', '收回胸前再做下一次；命中训练靶扣 8']],
    ['jab-right', '右直拳', '◎', ['右手收在胸前，左手先不动', '只用右手，朝镜头轻轻伸一下', '收回胸前；命中扣 8']],
    ['hook-left', '左摆拳', '→', ['左手放在左肩外一点，肘轻微弯曲', '沿胸口高度往身体中线横划，保持另一手不动', '收回左手；命中扣 14']],
    ['hook-right', '右摆拳', '←', ['右手放在右肩外一点，肘轻微弯曲', '沿胸口高度往身体中线横划，别往上抬', '收回右手；命中扣 14']],
    ['uppercut-left', '左上勾拳', '↑', ['左手放低到胸口以下，肘微屈', '只把左手快速往上带过肩，不用发力', '落回胸前；命中扣 16']],
    ['uppercut-right', '右上勾拳', '↑', ['右手放低到胸口以下，肘微屈', '只把右手快速往上带过肩，左手别一起抬', '落回胸前；命中扣 16']],
    ['push', '双手前推', '⇈', ['两手都收在胸前，不要举到脸旁', '两手一起往镜头方向轻轻推出，不要往上甩', '两手一起收回；命中扣 15']],
    ['kick-left', '左前踢', '↗', ['清空身边空间，双脚入镜并站稳', '左膝稍抬，轻轻把左脚向前伸，不必踢高', '脚收回并落地；命中扣 16']],
    ['kick-right', '右前踢', '↗', ['清空身边空间，双脚入镜并站稳', '右膝稍抬，轻轻把右脚向前伸', '脚收回并落地；命中扣 16']],
    ['knee-left', '左抬膝', '↑', ['双脚站稳，双膝和鞋都要入镜', '左膝抬起停约四分之一秒，不把脚往前伸', '左脚落地再做下一次；命中扣 14']],
    ['knee-right', '右抬膝', '↑', ['双脚站稳，双膝和鞋都要入镜', '右膝抬起停约四分之一秒，不把脚往前伸', '右脚落地再做下一次；命中扣 14']],
    ['slash-left', '左手斜挥', '↘', ['左手抬到左肩上方偏外，停一小拍', '左手朝身体中线斜向下挥，别平着扫；右手保持不动', '左手收回胸前；命中扣 18']],
    ['slash-right', '右手斜挥', '↙', ['右手抬到右肩上方偏外，停一小拍', '右手朝身体中线斜向下挥，别平着扫；左手保持不动', '右手收回胸前；命中扣 18']],
    ['guard', '举手格挡', '⬆ ⬆', ['两手从胸前开始，正对镜头', '双手举到脸前，靠近并保持不动', '看到格挡确认再放下；实战中保持到对手打过来']],
    ['left', '向左闪避', '←', ['居中站好，上半身完整入镜', '按镜像预览方向轻轻往左侧移', '做完回到中间；实战等预警窗口再闪']],
    ['right', '向右闪避', '→', ['居中站好，上半身完整入镜', '按镜像预览方向轻轻往右侧移', '做完回到中间；实战等预警窗口再闪']],
    ['down', '压低闪避', '↓', ['两脚站稳，脸和髋部入镜', '稍屈膝让头与身体降下去，不用深蹲', '站回原位；招牌技写了可以蹲才用']],
    ['up', '跳跃闪避', '↑', ['清空身边空间，双脚入镜并站稳', '原地轻轻跳一下，不用跳高', '落地站稳；空间不够或不适合跳就跳过']]
  ]
};

export const LESSONS:Record<TrainingMode,readonly Lesson[]> = {
  ...BASE_LESSONS,upper:BASE_LESSONS.body.filter(([id])=>!/^(kick|knee)-/.test(id)&&id!=='up')
    .map(lesson=>lesson[0]==='down'?[lesson[0],lesson[1],lesson[2],
      ['先坐稳或站稳，让脸和双肩入镜','稍微把头和肩膀一起压低','回到中间，再做下一次']]:lesson)
};

export function bodyLessonAction(event: GameEvent): string | undefined {
  if (event.name === 'jump') return 'up';
  if (event.name === 'dodge') {
    const direction = event.payload.direction;
    if (direction === 'left' || direction === 'right' || direction === 'down' || direction === 'up') return direction;
  }
  if (event.name.startsWith('punch_')) return event.name.replace('punch_', 'jab-');
  if (/^(uppercut|hook|slash|kick|knee)_(left|right)$/.test(event.name)) return event.name.replace('_', '-');
  if (event.name === 'stab') return 'push';
  return undefined; // Guard state comes from the same held input as the fight.
}

export function avatarMove(id: string): PracticeMove {
  return (id === 'jab' ? 'jab-left' : id) as PracticeMove;
}

export function drawControl(ctx: CanvasRenderingContext2D, mode: 'touch' | 'body', lesson: Lesson, time: number): void {
  const [id, , symbol] = lesson;
  const amount = Math.max(0, Math.min(1, (time - 0.35) / 0.65, (2.08 - time) / 0.60));
  ctx.clearRect(0, 0, 600, 260);
  ctx.save();
  ctx.scale(2, 2);
  ctx.strokeStyle = '#75d9c7'; ctx.fillStyle = '#75d9c7'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 4;
  const line = (points: number[][]) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
    ctx.stroke();
  };
  const circle = (x: number, y: number, radius: number, fill = false) => {
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (fill) ctx.fill(); else ctx.stroke();
  };
  if (mode === 'touch') {
    const dx = id === 'left' ? -72 : id === 'right' ? 72 : 0;
    const dy = id === 'uppercut' ? -34 : id === 'belly' ? 34 : 0;
    ctx.strokeStyle = '#49616b';
    line([[55, 14], [245, 14], [245, 116], [55, 116], [55, 14]]);
    ctx.setLineDash([3, 7]);
    if (dx || dy) line([[150, 64], [150 + dx, 64 + dy]]);
    ctx.setLineDash([]);
    ctx.strokeStyle = '#75d9c7';
    circle(150 + dx * amount, 64 + dy * amount, 10 + (id === 'guard' ? amount * 10 : 0), false);
    circle(150 + dx * amount, 64 + dy * amount, 3, true);
  } else {
    const x = 142 + (id === 'left' ? -42 : id === 'right' ? 42 : 0) * amount;
    const y = (id === 'down' ? 18 : id === 'up' ? -13 : 0) * amount;
    circle(x, 29 + y, 10);
    line([[x, 40 + y], [x, 79 + y]]);
    line([[x - 15, 47 + y], [x + 15, 47 + y]]);
    for (const side of [-1, 1]) {
      const lifted = id.endsWith(side < 0 ? '-left' : '-right') && /^(kick|knee)-/.test(id);
      const lift = lifted ? amount : 0;
      const ext = lifted && id.startsWith('kick') ? amount : 0;
      ctx.strokeStyle = lifted ? '#ffbc8d' : '#75d9c7';
      line([[x, 79 + y], [x + side * (11 + Math.max(0, y) * .3 + lift * 14), 95 + y * .5 - lift * 22],
        [x + side * (18 + lift * 6 + ext * 27), 112 + Math.min(0, y) - lift * 16 - ext * 11]]);
    }
    ctx.strokeStyle = '#75d9c7';
    for (const side of [-1, 1]) {
      const current = side < 0 ? 'left' : 'right';
      const reaching = id === `jab-${current}` || id === 'push';
      const rising = id === 'guard' || id === `uppercut-${current}` || (id === 'uppercut' && side < 0);
      const sweeping = id === `hook-${current}` || id === `slash-${current}`;
      const diagonal = id.startsWith('slash-') && sweeping;
      const attack = reaching || sweeping || (rising && id !== 'guard');
      if (attack) ctx.strokeStyle = '#ffbc8d';
      const hx = x + side * (29 - (sweeping ? 44 : rising ? 10 : reaching ? 16 : 0) * amount);
      const hy = 64 + y - (rising ? 32 : reaching ? 13 : diagonal ? -18 : sweeping ? 8 : 0) * amount;
      line([[x + side * 15, 47 + y], [x + side * (22 - (reaching ? 5 : 0) * amount), 65 + y - (reaching ? 11 : 0) * amount], [hx, hy]]);
      if (reaching) circle(hx, hy, 2 + 6 * amount);
      if (rising || sweeping) circle(hx, hy, 2, true);
      ctx.strokeStyle = '#75d9c7';
    }
    ctx.fillStyle = '#ffbc8d';
    ctx.font = 'bold 20px system-ui';
    ctx.fillText(symbol, 214, 70);
  }
  ctx.restore();
}
