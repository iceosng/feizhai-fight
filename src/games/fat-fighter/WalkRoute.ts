import { CAMPAIGN, checkInStatus, type Progress } from './Campaign';

export const DISTRICTS = [
  { label: '家与院子', color: 0xeeb56d },
  { label: '河畔夜市', color: 0xd48ff0 },
  { label: '雨巷坡道', color: 0x7ccfe0 },
  { label: '习惯中心', color: 0x88d5ad },
  { label: '日落坡顶', color: 0xffad87 }
] as const;
export interface RoadPoint { x: number; z: number }
export interface GatePoint extends RoadPoint {
  row: number; index: number; spawn: RoadPoint; place: string;
}
export const IN_BOUNDS = { minX: -22, maxX: 22, minZ: -57, maxZ: 8 } as const;
export const REACH = 2.28;
type XY = readonly [number, number];
const spot = (p: XY): RoadPoint => ({x:p[0], z:p[1]});
type Site = readonly [XY, XY, number, string];

// The encounter anchors live in believable places, not at building entrances.
const sites: readonly Site[] = [
  [[-11,2.7],[-11,4.65],0,'自家门外'],
  [[-4.8,-7.6],[-6.64,-7.85],0,'家里 · 卧室床边'],
  [[5.2,-11.8],[5.2,-9.8],0,'院外 · 停摆钟楼'],
  [[15.3,-8.3],[15.3,-6.32],0,'院东 · 露天直播棚'],
  [[14.5,-17.7],[14.5,-15.7],0,'校园 · 满分考场'],
  [[6.5,-23.3],[6.5,-21.32],1,'河畔夜市 · 奶茶摊'],
  [[-1.25,-21.4],[-1.25,-19.42],1,'巷口 · 复印作坊'],
  [[-8.6,-24.8],[-8.6,-22.82],1,'露天剧院 · 舞台前'],
  [[-16.3,-21.3],[-16.3,-19.32],1,'河堤 · 地铁站台'],
  [[-17.4,-30.4],[-17.4,-28.42],1,'小市场 · 账单收银台'],
  [[-5.5,-32.6],[-5.5,-30.62],2,'快递站 · 分拣货台'],
  [[1.3,-36.6],[1.3,-34.62],2,'雨巷 · 台阶下'],
  [[9.2,-33.2],[9.2,-31.22],3,'习惯中心 · 电量急诊'],
  [[16.6,-30.7],[16.6,-28.72],3,'习惯中心 · 办事大厅'],
  [[17.2,-39.1],[17.2,-37.12],3,'庭院转角 · 售货机'],
  [[10.8,-43.1],[10.8,-41.12],3,'球馆 · 保龄球道'],
  [[2.9,-42.1],[2.9,-40.12],4,'坡脚 · 档案室'],
  [[-4.8,-46.1],[-4.8,-44.12],4,'坡脚 · 比较放映厅'],
  [[-13.2,-41.9],[-13.2,-39.92],4,'坡西平台 · 电梯前'],
  [[-16.7,-49.8],[-16.7,-47.82],4,'坡西 · 日历长廊'],
  [[-6.1,-53.2],[-6.1,-51.22],4,'落日公寓 · 三楼天台']
];
export const WALK_ROUTE: readonly GatePoint[] = sites.map(([p, spawn, row, place], index)=>({...spot(p),spawn:spot(spawn),row,index,place}));

const bends: readonly (readonly XY[])[] = [
  [[-12.03,4.65],[-12.03,1.22],[-11,0.45],[-11,-3.7],[-7.45,-3.7],[-7.45,-6.15],[-7.45,-7.85]],
  [[-6.65,-8.3],[-6.65,-8.95],[-3.05,-8.95],[-1.4,-8.95],[1.9,-8.95],[3.5,-9.8]],
  [[8.1,-9.8],[9.5,-6.32],[12.1,-6.32]],
  [[17.7,-6.32],[19.1,-10],[19.1,-14.7],[16.5,-15.7]],
  [[10.6,-16.7],[8.5,-19],[7.5,-21.32]],
  [[3.1,-21.32],[0.4,-19.42]],
  [[-3.6,-19.42],[-5.7,-20.2],[-6.6,-22.82]],
  [[-10.8,-22.82],[-12.1,-20.35],[-14.1,-19.32]],
  [[-19.6,-19.32],[-20,-22],[-20,-25.6],[-19.4,-28.42]],
  [[-14,-28.42],[-11.1,-29.2],[-9,-30.62]],
  [[-2.2,-30.62],[-0.7,-32.4],[-0.35,-34.62]],
  [[3.9,-34.62],[5.9,-32.1],[7.3,-31.22]],
  [[12.1,-31.22],[13.2,-28.72]],
  [[19.6,-28.72],[20.1,-33.1],[20.1,-35.9],[19.5,-37.12]],
  [[14.9,-37.12],[14.2,-39.6],[12.7,-41.12]],
  [[8,-41.12],[7,-39],[4.5,-39]],
  [[2.9,-41.0],[0.9,-41.0],[-0.4,-43.2],[-2.2,-44.12]],
  [[-7.2,-44.12],[-9.4,-41.4],[-11.1,-39.92]],
  [[-16,-39.92],[-18.8,-42],[-19.5,-45],[-18.9,-47.82]],
  [[-13.8,-47.82],[-11.2,-47.82],[-11.2,-49.0],[-11.2,-54.96],[-9.0,-54.96],[-7.64,-54.96],[-7.64,-51.22]]
];
export const WALK_LINKS = bends.map((via,i)=>[WALK_ROUTE[i].spawn,...via.map(spot),WALK_ROUTE[i+1].spawn]);
export const SIDE_PATHS = [
  [[-11,-3.7],[-12.75,-3.7],[-12.75,-2.4],[-11,-2.4],[-11,-3.7]],
  [[1.9,-8.95],[1.8,-4.8],[6.6,-3.4],[9.5,-6.32]],
  [[-3.6,-19.42],[-8,-17.1],[-13,-16.5],[-14.1,-19.32]],
  [[-2.2,-30.62],[2,-28.3],[6.4,-28.3],[7.3,-31.22]],
  [[7,-39],[5.5,-36.8],[5.1,-34.55],[3.9,-34.62]],
  [[1.8,-4.8],[1.10,-1.2],[0.4,3.5],[-4.4,4.65],[-11,4.65]]
].map(line=>line.map(([x,z])=>({x,z})));

export function nearGate(position: RoadPoint, canSee:(site:GatePoint)=>boolean = () => true): GatePoint | undefined {
  let closest: GatePoint | undefined;
  let distance = REACH;
  for (const gate of WALK_ROUTE) {
    const d = Math.hypot(position.x - gate.x, position.z - gate.z);
    if (d <= distance && canSee(gate)) { distance = d; closest = gate; }
  }
  return closest;
}

export function gateUnlocks(progress: Progress, gate: GatePoint | undefined): boolean {
  return Boolean(gate && gate.index < CAMPAIGN.length && checkInStatus(progress, gate.index) !== 'locked');
}
