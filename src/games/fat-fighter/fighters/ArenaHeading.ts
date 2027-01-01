/** Independent of camera mirroring, pose recognition and fighter rigs.
 * Local +Z is forward and +X is anatomical right.
 * The shipping single-player arena uses fixed-lane; track-opponent is a
 * reserved strategy for a future free-movement arena, not a gameplay toggle.
 */
export type ArenaSide='player'|'opponent';
export type PlanarPoint={x:number;z:number};
export type ArenaHeadingStrategy='fixed-lane'|'track-opponent';
export interface ArenaHeadingInput {
 strategy:ArenaHeadingStrategy;
 side:ArenaSide;
 self?:PlanarPoint;
 target?:PlanarPoint;
 previousYaw?:number;
}
export type CombatLocalPoint={right:number;forward:number};
const valid=(p:PlanarPoint|undefined):p is PlanarPoint=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
/** Preserve the existing 90-degree lane exactly, regardless of target,
 * screen mirroring, player pose or an invalid position. */
export function fixedCombatYaw(side:ArenaSide):number{
 return side==='player'?Math.PI/2:-Math.PI/2;
}
/** Return the equivalent target angle nearest the previous heading.
 * A target crossing the +/-pi seam will not cause a full spin. */
export function nearestCombatYaw(target:number,previous:number):number{
 if(!Number.isFinite(previous))return Number.isFinite(target)?target:0;
 if(!Number.isFinite(target))return previous;
 const delta=target-previous;
 return previous+Math.atan2(Math.sin(delta),Math.cos(delta));
}
/** Resolve a root heading; never rotate the camera samples or swap limbs.
 * Degenerate/coincident positions keep the last valid heading. */
export function resolveCombatHeading(input:ArenaHeadingInput):number{
 const fixed=fixedCombatYaw(input.side);
 if(input.strategy==='fixed-lane')return fixed;
 const prior=Number.isFinite(input.previousYaw)?input.previousYaw!:fixed;
 if(!valid(input.self)||!valid(input.target))return prior;
 const dx=input.target.x-input.self.x,dz=input.target.z-input.self.z;
 if(!Number.isFinite(dx)||!Number.isFinite(dz)||Math.hypot(dx,dz)<1e-5)return prior;
 return nearestCombatYaw(Math.atan2(dx,dz),prior);
}
/** Bounded turning rate in radians/sec. A future attack can hold its
 * committed yaw until recovery instead of dragging a contact with a target. */
export function stepCombatYaw(previous:number,target:number,dt:number,maxRate:number):number{
 if(!Number.isFinite(previous))return Number.isFinite(target)?target:0;
 if(!Number.isFinite(target)||!Number.isFinite(dt)||dt<=0||!Number.isFinite(maxRate)||maxRate<=0)return previous;
 const delta=nearestCombatYaw(target,previous)-previous,limit=Math.min(Math.PI,dt*maxRate);
 return previous+Math.max(-limit,Math.min(limit,delta));
}
/** Rotate a planar local motion once. In a future free arena, use the
 * same basis for footwork, contacts and target projection. Current fixed
 * lane physics is left untouched until those systems are migrated. */
export function combatLocalToWorld(local:CombatLocalPoint,yaw:number):PlanarPoint{
 const c=Math.cos(yaw),s=Math.sin(yaw);
 return {x:local.right*c+local.forward*s,z:-local.right*s+local.forward*c};
}
export function combatWorldToLocal(delta:PlanarPoint,yaw:number):CombatLocalPoint{
 const c=Math.cos(yaw),s=Math.sin(yaw);
 return {right:delta.x*c-delta.z*s,forward:delta.x*s+delta.z*c};
}
