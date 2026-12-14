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
