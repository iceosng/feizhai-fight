import { Camera, Vector3 } from 'three';
import { ease } from './fighters/fighterMotion';

const THEMES = {
  swing: { time: 0.21, edge: '#80f7e1', core: '#ecfff2', reach: 54 },
  clap: { time: 0.44, edge: '#ff9d66', core: '#fff4a3', reach: 63 },
  spread: { time: 0.49, edge: '#69e7d9', core: '#f6ffac', reach: 55 },
  circle: { time: 0.39, edge: '#c3abff', core: '#f4e5ff', reach: 55 },
  dash: { time: 0.34, edge: '#72e7fa', core: '#d7fff6', reach: 54 },
  hit: { time: 0.39, edge: '#ff9b52', core: '#fff0b3', reach: 31 },
  crit: { time: 0.51, edge: '#ff6d97', core: '#fff6bb', reach: 49 },
  block: { time: 0.39, edge: '#6ecfff', core: '#e1fcff', reach: 39 },
  boba: { time: 0.58, edge: '#ff89ae', core: '#ffe1aa', reach: 34 },
  face: { time: 0.59, edge: '#ffac65', core: '#fff4a6', reach: 36 },
  belly: { time: 0.46, edge: '#ff956f', core: '#fff1bc', reach: 42 },
  launch: { time: 0.64, edge: '#87f5e1', core: '#fff3a8', reach: 53 },
  dust: { time: 0.42, edge: '#ba8e73', core: '#f6ddad', reach: 40 },
  ko: { time: 0.63, edge: '#ff8b55', core: '#fff0a1', reach: 62 }
} as const;

type EffectKind = keyof typeof THEMES;
interface Burst {
  kind: EffectKind;
  point: Vector3;
  direction: number;
  time: number;
  turn: number;
}

export class FightEffects {
  readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private ctx: CanvasRenderingContext2D;
  private bursts: Burst[] = [];
  private projected = new Vector3();
  private sequence = 0;
  private width = 0;
  private height = 0;
  private needsClear = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(width: number, height: number): void {
    const ratio = Math.min(devicePixelRatio || 1, 1.75);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  spawn(kind: EffectKind, point: Vector3, direction = 1): void {
    if (this.reducedMotion.matches && kind === 'swing') return;
    if (this.bursts.length >= 18) this.bursts.shift();
    this.bursts.push({ kind, point: point.clone(), direction, time: 0, turn: this.sequence++ * 0.48 });
  }

  render(camera: Camera, dt: number): void {
    if (!this.needsClear && this.bursts.length === 0) return;
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.needsClear = this.bursts.length > 0;
    for (let index = this.bursts.length - 1; index >= 0; index--) {
      const burst = this.bursts[index];
      const { time } = THEMES[burst.kind];
      burst.time += dt;
      if (burst.time >= time) this.bursts.splice(index, 1);
      else this.draw(burst, burst.time / time, camera);
    }
  }

  private draw(burst: Burst, t: number, camera: Camera): void {
    const { ctx } = this;
    const { kind, direction, turn } = burst;
    const { edge, core, reach } = THEMES[kind];
    const p = this.projected.copy(burst.point).project(camera);
    const scale = Math.min(1.64, Math.max(0.79, this.width / 480));
    const fade = 1 - ease(0.22, 1, t);
    const distance = reach * (0.4 + ease(0, 0.83, t) * 0.95);
    ctx.save();
    ctx.translate((p.x + 1) * 0.5 * this.width, (1 - p.y) * 0.5 * this.height);
    ctx.scale(scale * direction, scale);
    ctx.globalAlpha = fade;

    if (kind === 'face' || kind === 'belly' || kind === 'launch' || kind === 'dust') {
      this.drawReaction(kind, t, distance, edge, core, direction, turn);
      ctx.restore();
      return;
    }

    if (kind === 'swing' || kind === 'dash') {
      ctx.translate(-reach * t * 0.55, kind === 'dash' ? 4 * t : -3 * t);
      ctx.lineCap = 'round';
      for (let line = 0; line < 4; line++) {
        const y = (line - 1.4) * 8;
        const length = reach * (1 - line * 0.14);
        ctx.strokeStyle = line === 1 ? core : edge;
        ctx.lineWidth = line === 1 ? 3.8 : 2;
        ctx.beginPath();
        ctx.moveTo(-length, y + 7);
        ctx.quadraticCurveTo(-length * 0.42, y - 6, kind === 'swing' ? 5 : -10, y);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (kind === 'clap' || kind === 'spread' || kind === 'circle') {
      ctx.lineCap = 'round';
      const rings = this.reducedMotion.matches ? 1 : 3;
      for (let index = 0; index < rings; index++) {
        const radius = distance * (0.65 + index * 0.24);
        const angle = kind === 'circle' ? turn + t * 3.6 + index * 0.8 : 0;
        const y = kind === 'spread' ? -index * 12 - t * 18 : 0;
        ctx.strokeStyle = index === 0 ? core : edge;
        ctx.lineWidth = 5 - index;
        ctx.beginPath();
        ctx.ellipse(0, y, radius, radius * (kind === 'clap' ? 0.67 : 0.35), -0.12,
          angle, angle + Math.PI * (kind === 'circle' ? 1.34 : 2));
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    ctx.lineWidth = kind === 'block' ? 3.2 : 2;
    ctx.strokeStyle = edge;
    ctx.beginPath();
    if (kind === 'block') {
      ctx.ellipse(0, 0, distance * 0.72, distance, 0.08, -1.52, 1.52);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, distance * 0.91, distance * 1.11, 0.08, -0.83, 0.83);
    } else {
      ctx.ellipse(0, 0, distance * 1.16, distance * 0.78, -0.14, 0, 2 * Math.PI);
    }
    ctx.stroke();

    if (t < 0.56 && kind !== 'block' && kind !== 'boba') {
      ctx.save();
      ctx.rotate(-0.29 + turn * 0.08);
      const pop = reach * (0.47 + ease(0, 0.21, t) * 0.30);
      this.star(0, 0, pop, pop * 0.36, 8);
      ctx.fillStyle = core;
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.restore();
    }
    const count = this.reducedMotion.matches ? 4 : kind === 'hit' ? 8 : 12;
    for (let index = 0; index < count; index++) {
      const angle = index * 2.39996 + turn;
      const scatter = distance * (0.81 + (index % 3) * 0.19);
      const x = Math.cos(angle) * scatter + t * 9;
      const y = Math.sin(angle) * scatter * 0.78 + t * t * (kind === 'boba' ? 43 : 10);
      const size = (4 + index % 4) * (1 - t * 0.65);
      ctx.fillStyle = index % 2 ? edge : core;
      if (kind === 'boba') {
        ctx.fillStyle = index % 3 ? '#613356' : '#ffe1aa';
        ctx.beginPath();
        ctx.arc(x, y, size + 1.3, 0, Math.PI * 2);
      } else {
        this.star(x, y, size, size * 0.38, 4);
      }
      ctx.fill();
    }
    if (kind === 'crit' || kind === 'ko') {
      ctx.scale(direction, 1);
      ctx.rotate(-0.15);
      ctx.font = 'italic 950 27px "Microsoft YaHei", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#3c2431';
      ctx.fillStyle = core;
      const word = kind === 'ko' ? '咚！' : '砰！';
      ctx.strokeText(word, 0, -22 - distance * 0.58);
      ctx.fillText(word, 0, -22 - distance * 0.58);
    }
    ctx.restore();
  }

  private drawReaction(
    kind: 'face' | 'belly' | 'launch' | 'dust', t: number, spread: number,
    edge: string, core: string, direction: number, turn: number
  ): void {
    const { ctx } = this;
    ctx.fillStyle = core;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    if (kind === 'face') {
      ctx.beginPath();
      ctx.ellipse(3, -13 - t * 10, spread, spread * 0.33, -0.20, -Math.PI * 0.15, Math.PI * 1.35);
      ctx.stroke();
      const stars = this.reducedMotion.matches ? 3 : 5;
      for (let star = 0; star < stars; star++) {
        const angle = star * 1.32 + turn + t * 4;
        const size = (star === 1 ? 11 : 7) * (1 - t * 0.30);
        this.star(Math.cos(angle) * spread, Math.sin(angle) * spread * 0.45 - t * 22, size, size * 0.46, 5);
        ctx.stroke();
        ctx.fill();
      }
      return;
    }
    if (kind === 'belly') {
      for (let wave = 0; wave < 3; wave++) {
        const radius = spread * (0.46 + wave * 0.29);
        ctx.strokeStyle = wave === 1 ? core : edge;
        ctx.lineWidth = wave === 2 ? 2.5 : 4;
        ctx.beginPath();
        for (let step = 0; step <= 36; step++) {
          const angle = step / 36 * Math.PI * 2;
          const wobble = 1 + Math.sin(angle * 7 + t * 13 - wave) * 0.09;
          ctx.lineTo(Math.cos(angle) * radius * wobble, Math.sin(angle) * radius * 0.70 * wobble);
        }
        ctx.closePath();
        ctx.stroke();
      }
      this.reactionWord('啵～', -3, 11, core, direction);
      return;
    }
    if (kind === 'launch') {
      for (let index = 0; index < 5; index++) {
        const x = (index - 2) * 13;
        const curve = spread * (0.64 + (index % 3) * 0.19);
        const lift = 68 * t;
        ctx.strokeStyle = index % 2 ? edge : core;
        ctx.beginPath();
        ctx.moveTo(x - 12, 15 - lift);
        ctx.quadraticCurveTo(x + 5, -curve * 0.56 - lift, x + 10, -curve - lift);
        ctx.stroke();
        this.star(x + 10, -curve - lift, 5 + index % 3 * 2, 2.6, 5);
        ctx.fill();
      }
      this.reactionWord('起飞！', -8, -24 - t * 42, core, direction);
      return;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, spread, spread * 0.24, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (let puff = 0; puff < 6; puff++) {
      const x = (puff - 2.5) * spread * 0.33;
      const y = -5 - Math.sin(puff * 4) * 8 - t * 13;
      ctx.beginPath();
      ctx.ellipse(x, y, 10 * (1 - t * 0.37), 6.5, -0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private reactionWord(word: string, x: number, y: number, color: string, direction: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.scale(direction, 1);
    ctx.font = 'italic 950 23px "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#382630';
    ctx.fillStyle = color;
    ctx.strokeText(word, x * direction, y);
    ctx.fillText(word, x * direction, y);
    ctx.restore();
  }

  private star(x: number, y: number, outer: number, inner: number, points: number): void {
    this.ctx.beginPath();
    for (let index = 0; index < points * 2; index++) {
      const angle = index * Math.PI / points;
      const radius = index % 2 ? inner : outer;
      this.ctx.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
    }
    this.ctx.closePath();
  }
}
