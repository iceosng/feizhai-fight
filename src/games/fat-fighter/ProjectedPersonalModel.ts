import type {MotionLabel,MotionSide} from './PersonalMotionModel';
import type {ProjectedCandidate} from './ProjectedArmTracker';
type Example={side:MotionSide;label:MotionLabel;features:number[];sizeObserved:boolean};
const allowed=new Set<MotionLabel>(['punch','hook','uppercut','slash','none']);
/** Fit by confirmed examples only. Standardize on calibration data, not
 * evaluation repetitions. No network, raw recordings, or auto-learning. */
export class ProjectedPersonalModel {
  private samples:Example[]=[];
  private scales:Record<MotionSide,number[]>={left:[],right:[]};
  private radii:Record<MotionSide,number>={left:0,right:0};
  add(side:MotionSide,label:MotionLabel,features:readonly number[],sizeObserved=true){
    if(!['left','right'].includes(side)||!allowed.has(label)||features.length!==17||!features.every(Number.isFinite))return false;
    if(this.samples.filter(s=>s.side===side&&s.label===label).length>=32)return false;
    this.samples.push({side,label,features:[...features],sizeObserved});for(const hand of ['left','right'] as const)if(this.samples.some(x=>x.side===hand))this.fit(hand);return true;
  }
  private distance(side:MotionSide,a:readonly number[],b:readonly number[],sizeObserved:boolean){
    return Math.sqrt(a.reduce((s,x,i)=>s+(i===8&&!sizeObserved?0:((x-b[i])/this.scales[side][i])**2),0)/(a.length-(sizeObserved?0:1)));
  }
  private fit(side:MotionSide){
    const own=this.samples.filter(s=>s.side===side);
    this.scales[side]=own[0].features.map((_,i)=>{
      const values=this.samples.filter(s=>i!==8||s.sizeObserved).map(s=>s.features[i]);
      if(!values.length)return 1;
      const mean=values.reduce((a,b)=>a+b,0)/values.length;
      return Math.max(.16,Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/values.length));
    });
    const same=own.filter(s=>s.label!=='none').flatMap(a=>{
      const near=own.filter(b=>b!==a&&b.label===a.label).map(b=>this.distance(side,a.features,b.features,a.sizeObserved&&b.sizeObserved));
      return near.length?[Math.min(...near)]:[];
    }).sort((a,b)=>a-b);
    this.radii[side]=same.length?Math.max(.55,same[Math.floor(same.length/2)]*2.5):0;
  }
  clear(){this.samples=[];this.scales={left:[],right:[]};this.radii={left:0,right:0};}
  predict(c:ProjectedCandidate):MotionLabel|undefined{
    if(c.features.length!==17||!c.features.every(Number.isFinite))return;
    const own=this.samples.filter(s=>s.side===c.side);
    if(new Set(own.filter(s=>s.label!=='none').map(s=>s.label)).size<2||!this.radii[c.side])return;
    const nearest=own.map(s=>({label:s.label,d:this.distance(c.side,c.features,s.features,c.sizeObserved&&s.sizeObserved)})).sort((a,b)=>a.d-b.d);
    const best=nearest[0];
    if(best.d>this.radii[c.side])return;
    if(best.label==='none')return 'none';
    const other=nearest.find(s=>s.label!==best.label);
    if(other&&best.d>other.d*.94)return;
    return best.label;
  }
}
