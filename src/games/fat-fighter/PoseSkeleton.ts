import type { JointName } from '../../core/types';
import type { PoseSample } from '../../core/runtime/HumanRuntime';
import type { BodyFrame } from './BodyRecognition';

const BODY_BONES = [
  ['left_shoulder','right_shoulder'], ['left_hip','right_hip'],
  ['left_shoulder','left_elbow'], ['left_elbow','left_wrist'],
  ['right_shoulder','right_elbow'], ['right_elbow','right_wrist'],
  ['left_shoulder','left_hip'], ['right_shoulder','right_hip'],
  ['left_hip','left_knee'], ['left_knee','left_ankle'], ['left_ankle','left_heel'], ['left_ankle','left_foot'],
  ['right_hip','right_knee'], ['right_knee','right_ankle'], ['right_ankle','right_heel'], ['right_ankle','right_foot']
] as const satisfies readonly (readonly [JointName, JointName])[];
const BODY_POINTS = [...new Set<JointName>(['nose', ...BODY_BONES.flat()])];

export function drawPoseSkeleton(canvas:HTMLCanvasElement, ctx:CanvasRenderingContext2D,
  sample:PoseSample|null,width:number,height:number,legs:BodyFrame['legs'],visible:boolean):void {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.clearRect(0, 0, width, height);
  if (sample && visible) {
    const usable = (name: JointName) => {
      if(legs==='disabled'&&/_(hip|knee|ankle|heel|foot)$/.test(name))return false;
      const {raw, confidence} = sample.joints[name];
      return confidence >= 0.42 && Number.isFinite(raw.x) && Number.isFinite(raw.y);
    };
    ctx.lineWidth = Math.max(2, width * 0.006);
    ctx.lineCap = 'round';
    const legPoint = (name: string) => /_(knee|ankle|heel|foot)$/.test(name);
    for (const [a, b] of BODY_BONES) {
      if (!usable(a) || !usable(b)) continue;
      const start = sample.joints[a].raw;
      const end = sample.joints[b].raw;
      ctx.strokeStyle = legPoint(b) && legs === 'ready' ? '#72e7c3' : '#ffbc8d';
      ctx.beginPath();
      ctx.moveTo(start.x * width, start.y * height);
      ctx.lineTo(end.x * width, end.y * height);
      ctx.stroke();
    }
    for (const name of BODY_POINTS) {
      if (!usable(name)) continue;
      ctx.fillStyle = legPoint(name) && legs === 'ready' ? '#72e7c3' : '#ffbc8d';
      const {x, y} = sample.joints[name].raw;
      ctx.beginPath();
      ctx.arc(x * width, y * height, width * 0.006, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}
