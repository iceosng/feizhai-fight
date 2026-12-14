import type { Pattern } from '../Signatures';

/** x travel, lift, depth shift, pitch, yaw, roll; attack-facing x is negative. */
type Body = readonly [number,number,number,number,number,number];
/** Hand drift away from chest, lift, reach. */
type Hand = readonly [number,number,number];
export type NpcTrail = 'swing'|'hook'|'uppercut'|'diagonal'|'kick'|'dash';
export type Accent = 'dust'|'ribbon'|'spark'|'scan'|'paper'|'bead'|'ring'|'glass';
export interface Choreography {
  readonly prep: Body; readonly hit: Body; readonly exit: Body;
  readonly cock: Hand; readonly send: Hand;
  readonly together:number; readonly prop:number;
  readonly gait: 'brace'|'slide'|'hop'|'plant'|'turn';
  readonly trail:NpcTrail; readonly accent:Accent; readonly sourceY:number;
}
const b=(x:number,y:number,z:number,pitch:number,yaw:number,roll:number):Body=>[x,y,z,pitch,yaw,roll];
const h=(side:number,y:number,z:number):Hand=>[side,y,z];
const c=(prep:Body,hit:Body,exit:Body,cock:Hand,send:Hand,together:number,prop:number,gait:Choreography['gait'],
  trail:NpcTrail,accent:Accent,sourceY:number):Choreography=>({prep,hit,exit,cock,send,together,prop,gait,trail,accent,sourceY});

export const NPC_CHOREOGRAPHY:Record<Pattern,Choreography> = {
  // A low skid and lid kick; wide wrap; overhead pendulum chop.
  slide:c(b(.22,-.11,0,.14,.11,-.16), b(-1.06,-.08,.19,.24,-.20,.28), b(-.51,-.045,.21,.13,-.15,.12), h(.15,-.18,-.27),h(.14,-.40,.70),.65,1.25,'slide','kick','dust',.55),
  wrap:c(b(.13,-.07,-.12,-.12,.19,-.19), b(-.57,.17,.13,-.25,-.42,.15),b(-.22,.02,.11,.13,-.17,-.19),h(.43,.36,-.04),h(-.32,.44,.71),1,1.1,'hop','hook','ribbon',1.48),
  drop:c(b(.12,.06,.05,-.24,-.11,-.08),b(-.31,-.07,0,.37,.07,.17),b(-.03,-.04,0,.09,0,.05),h(.11,.65,-.13),h(-.13,-.26,.67),.7,1.35,'plant','diagonal','spark',2.04),
  shutter:c(b(.15,.05,-.24,-.06,.25,-.19),b(-.57,.07,.29,.04,-.51,.13),b(-.32,.03,.21,0,-.38,.06),h(.31,.52,-.12),h(-.37,-.20,.60),.28,1.45,'turn','diagonal','scan',1.65),
  press:c(b(.10,.15,0,-.18,0,-.07),b(-.38,-.06,0,.28,-.08,.10),b(-.12,-.06,0,.18,0,.07),h(.17,.53,-.18),h(-.08,-.37,.64),1,.85,'plant','diagonal','spark',1.91),
  scatter:c(b(.13,-.06,.1,-.22,.17,-.18),b(-.20,.13,-.08,.31,-.21,.08),b(-.05,.04,.04,-.17,.05,-.13),h(.18,.34,-.15),h(-.10,.27,.57),.57,1.47,'hop','swing','bead',1.44),
  decoy:c(b(.23,.06,-.29,-.11,.51,-.17),b(-.63,.05,.29,.09,-.58,.19),b(-.29,.05,-.08,0,.19,-.12),h(.39,.19,-.15),h(-.30,.17,.75),.31,1.35,'turn','hook','paper',1.42),
  sweep:c(b(.14,-.02,.16,.11,.36,-.23),b(-.55,.035,-.21,.05,-.53,.18),b(-.25,.01,-.15,-.10,-.32,.13),h(.38,.39,-.18),h(-.20,.22,.62),.76,1.1,'turn','hook','ring',1.64),
  pulse:c(b(.06,-.035,-.11,-.19,.10,-.1),b(-.42,.12,.13,.22,-.19,.19),b(-.13,.025,.11,-.06,.06,-.12),h(.27,.23,-.03),h(.12,.27,.55),1,1.65,'hop','uppercut','ring',1.52),
  paper:c(b(.14,.05,.1,-.17,.14,-.06),b(-.25,.02,-.10,.26,-.28,.14),b(-.07,.01,-.12,.08,-.17,.07),h(.28,.43,-.19),h(-.18,.27,.54),.53,.91,'brace','diagonal','paper',1.43),
  split:c(b(.18,.02,-.14,-.19,.24,-.13),b(-.39,.06,.14,.17,-.26,.15),b(-.12,.015,.09,.08,-.17,-.02),h(.05,.25,-.20),h(-.16,.15,.85),.24,1.13,'plant','swing','paper',1.25),
  reverse:c(b(.38,.07,-.24,-.16,.35,-.24),b(-.66,.11,.22,-.11,-.35,.20),b(-.16,.04,-.21,.05,.23,-.15),h(.12,.35,-.35),h(-.26,.34,.73),.19,1.42,'turn','uppercut','ring',1.22),
  boost:c(b(.25,-.10,.12,.25,.19,-.12),b(-1.07,.02,-.18,.27,-.34,.24),b(-.59,-.03,-.12,.14,-.25,.13),h(.12,-.14,-.30),h(.22,.07,.61),.48,.95,'slide','dash','spark',.77),
  stomp:c(b(.11,.31,.07,-.22,.11,-.15),b(-.46,-.065,0,.29,-.10,.08),b(-.15,-.03,0,.11,0,-.09),h(.18,.58,-.11),h(-.16,-.42,.61),1,1.37,'plant','diagonal','spark',1.77),
  dispense:c(b(.14,-.065,-.16,-.17,.13,-.09),b(-.25,.12,.12,-.24,-.18,.13),b(-.10,.03,.04,.17,0,-.13),h(.23,-.035,-.11),h(.22,.57,.66),.58,1.1,'hop','uppercut','bead',1.26),
  roll:c(b(.27,-.14,-.12,-.30,.13,-.13),b(-.93,-.13,.11,-.58,-.10,.21),b(-.64,-.11,.10,-.22,.09,.12),h(.10,-.25,-.10),h(.23,-.37,.53),.85,1.49,'slide','kick','dust',.41),
  page:c(b(.10,.045,.12,-.13,.38,-.17),b(-.40,.055,-.13,.17,-.53,.15),b(-.13,.03,-.08,-.12,-.16,-.12),h(.39,.32,-.17),h(-.19,.23,.79),.52,1.87,'turn','hook','paper',1.55),
  beam:c(b(.09,.04,-.035,-.19,.31,-.15),b(-.24,.025,.13,.07,-.40,.10),b(-.10,.02,.06,-.13,-.18,.03),h(-.08,.23,-.21),h(.16,.11,.40),.52,1.74,'brace','diagonal','scan',1.58),
  doors:c(b(.10,.035,.025,.02,.13,-.06),b(-.52,-.045,0,.12,-.08,.13),b(-.22,-.020,0,.08,-.05,.03),h(.57,.23,.06),h(-.48,.21,.68),1,1.25,'plant','hook','glass',1.34),
  wipe:c(b(.19,-.075,-.19,.18,.32,-.14),b(-.84,-.11,.26,.29,-.47,.24),b(-.53,-.10,.25,.19,-.21,.14),h(.31,-.16,-.09),h(-.19,-.26,.73),.55,1.38,'slide','kick','dust',.53),
  reflect:c(b(.18,-.035,-.15,-.13,.38,-.18),b(-.70,.11,.18,.10,-.51,.22),b(-.23,.04,-.15,-.10,.27,-.13),h(.12,.46,-.33),h(-.16,.49,.75),.20,1.54,'turn','uppercut','glass',1.73),
};
