/** Height profile in map units. Street, home and courtyard are level, then the
 * route rises in three stretches, with flat landings around the encounter sites. */
const profile = [
  [-58, 5.85], [-50, 5.85], [-46, 5.05], [-39.5, 4.35],
  [-35.2, 3.45], [-32, 2.65], [-27.5, 1.20], [-25, 0.62],
  [-20, 0.62], [-16.2, 0], [14, 0],
] as const;

export function groundY(_x: number, z: number): number {
  if (z <= profile[0][0]) return profile[0][1];
  for (let i=1;i<profile.length;i++) {
    const [a,y0]=profile[i-1], [b,y1]=profile[i];
    if(z<=b)return y0+(y1-y0)*(z-a)/(b-a);
  }
  return 0;
}

/** Shared dimensions: mesh, route, collision and camera use the same coordinates. */
export const SUNSET_HOUSE = {
  roof: {x0:-8.75,x1:-2.25,z0:-57.65,z1:-49.84},
  stair: {x0:-12.68,x1:-9.74,z0:-54.25,z1:-48.65},
  landing: {x0:-12.68,x1:-8.65,z0:-55.72,z1:-54.25},
  roofY:10.75,
  risers:21,
} as const;

type Rect={x0:number;x1:number;z0:number;z1:number};
export function inside(x:number,z:number,r:Rect):boolean {
  return x>=r.x0 && x<=r.x1 && z>=r.z0 && z<=r.z1;
}
export function stairSurfaceY(z:number):number {
  const {stair,roofY,risers}=SUNSET_HOUSE;
  const p=Math.max(0,Math.min(risers,(stair.z1-z)*risers/(stair.z1-stair.z0)));
  // Two intermediate landings; same profile drives the visual steps and the feet.
  const pause=(a:number)=>Math.max(0,Math.min(1,p-a));
  const climbed=(p-pause(6)-pause(13))/(risers-2);
  const bottom=groundY(stair.x0,stair.z1);
  return bottom+(roofY-bottom)*climbed;
}
export function walkSurfaceY(x:number,z:number):number {
  const {roof,roofY,stair,landing}=SUNSET_HOUSE;
  if(inside(x,z,roof)||inside(x,z,landing))return roofY;
  if(inside(x,z,stair))return stairSurfaceY(z);
  return groundY(x,z);
}
