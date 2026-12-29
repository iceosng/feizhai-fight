import assert from 'node:assert/strict';
import {BodyPosePipeline} from '../src/games/fat-fighter/BodyPosePipeline';
import {syntheticReplay,frameSample} from '../src/games/fat-fighter/PoseReplays';
import {cameraFraming} from '../src/games/fat-fighter/CameraFraming';
import type {PoseProfile} from '../src/games/fat-fighter/PoseProfile';

const demos={full:syntheticReplay('full'),upper:syntheticReplay('upper')};
function rig(profile:PoseProfile,at:number,index:number,offset=0,scale=1,raise=false,metric=false){
 const sample=frameSample(demos[profile].frames[index],index,4/3)!;
 sample.timestamp=at;sample.metricExpected=metric;
 for(const j of Object.values(sample.joints)){
  if(j.confidence===0)continue;
  j.raw.x=.5+(j.raw.x-.5)*scale+offset;
  j.raw.y=.35+(j.raw.y-.35)*scale+(raise?.06:0);
  j.raw.z*=scale;
 }
 return sample;
}
let cuts=0,ghosts=0,firstReady=0,recovered=0;
for(const profile of ['full','upper'] as const){
 for(let seed=1;seed<=100;seed++){
  const pipeline=new BodyPosePipeline(profile);
  let at=1000;
  const feed=(index:number,offset=0,scale=1,raise=false)=>pipeline.step(rig(profile,at+=24+seed%19,index,offset,scale,raise),at);
  for(let i=0;i<15;i++)assert.equal(feed(0).discontinuity,undefined);
  const side=seed%2===0?1:-1,shift=side*(.24+seed%10*.008),zoom=.63+seed%7*.045;
  const index=seed%2===0?26:52; // switch to a different visible body, with an already extended fist
  for(let i=0;i<12;i++){
   const out=feed(index,shift,zoom,true);
   ghosts+=out.events.length;firstReady+=Number(i===0&&out.ready);cuts+=Number(i===0&&!out.ready);
   if(i===0)assert.equal(out.discontinuity,'relocation');
  }
  for(let i=0;i<18;i++)feed(0,shift,zoom,true);
  const after=[24,25,26].flatMap(i=>feed(i,shift,zoom,true).events).filter(e=>e.name==='punch_left');
  recovered+=Number(after.length===1);
 }
}
assert.deepEqual({cuts,ghosts,firstReady},{cuts:200,ghosts:0,firstReady:0});
assert.equal(recovered,200,'fresh intentional punch works after new stance');
console.log('SUBJECT CUT: 200 abrupt body switches, 0 phantom events, new intentional punches recover in all 200.');

for(const profile of ['full','upper'] as const){
 let at=1000;
 const pipe=new BodyPosePipeline(profile);
 for(let i=0;i<20;i++)pipe.step(rig(profile,at+=33,0),at);
 for(let i=0;i<20;i++){
  const out=pipe.step(rig(profile,at+=33,0,i%2?.35:-.35),at);
  assert(out.discontinuity==='relocation'&&!out.ready&&!out.guard&&!out.events.length&&out.walk===0&&out.pose===null,'alternating subjects never rearm');
 }
 // Reset provenance on a true camera interruption. New close framing and slow
 // weight shifts should remain available; no hip landmarks in upper mode.
 pipe.interrupt(at+=250);
 for(let i=0;i<25;i++){
  const out=pipe.step(rig(profile,at+=33,0,.005*i),at);
  assert.equal(out.discontinuity,undefined,'normal movement is not a subject cut');
  if(i>8)assert(out.ready);
 }
 // Edge rejection requires BOTH unreliable head-and-shoulder scale and extreme
 // center position. A centered small player or a close player near an edge
 // must not be rejected by this rule (ordinary framing still applies).
 for(const [offset,scale,rejected] of [[.37,.45,true],[-.37,.45,true],[0,.45,false],[.37,1,false]] as const){
  const p=new BodyPosePipeline(profile);
  for(let i=0;i<12;i++){
   const s=rig(profile,at+=33,0,offset,scale,false,true);
   const out=p.step(s,at);
   assert.equal(out.discontinuity,rejected?'peripheral':undefined);
   if(rejected){
    assert(!out.ready&&!out.events.length&&!out.pose);
    assert.equal(cameraFraming(profile,s,out,4/3).reason,'unstable-subject');
   }
  }
 }
}
console.log('SUBJECT QUALITY: alternating tracks, slow center motion, distant edge rejection, close edge/centered distant acceptance, both profiles.');
for(const profile of ['full','upper'] as const){
 let at=1000;
 const p=new BodyPosePipeline(profile);
 for(let i=0;i<15;i++)p.step(rig(profile,at+=33,0),at);
 const zoom=p.step(rig(profile,at+=33,0,0,.43),at);
 assert.equal(zoom.discontinuity,'relocation','simultaneous torso scale jump');
 p.interrupt(at+=250);
 for(let i=0;i<15;i++)p.step(rig(profile,at+=33,0),at);
 let q=rig(profile,at+=33,0);
 q.joints.left_shoulder.raw.x=.47;q.joints.right_shoulder.raw.x=.53;
 assert.equal(p.step(q,at).discontinuity,undefined,'shoulder-only turn is not a resize');
 q=rig(profile,at+=33,0);q.joints.nose.raw.x+=.15;
 assert.equal(p.step(q,at).discontinuity,undefined,'isolated fast head slip is not a subject switch');
 q=rig(profile,at+=33,0);q.imageAspect=9/16;
 assert.equal(p.step(q,at).discontinuity,'relocation','camera rotation must rewarm');
}
console.log('SUBJECT GEOMETRY: scale change, shoulder-only turn, isolated head motion, camera rotation.');

// A camera cut from a narrow side-view to a near frontal face can expand
// shoulders and head together while the torso estimator still uses old scale.
// Reproduce that geometry without using participants' raw landmarks.
for(const profile of ['full','upper'] as const){
 for(let seed=0;seed<100;seed++){
  let at=1000;const dt=25+seed%21;
  const p=new BodyPosePipeline(profile);
  const faceRig=(time:number,near:boolean,vertical=true)=>{
   const q=rig(profile,time,0,0,1,false,true),cx=near?.49:.57,cy=near?.31:.28;
   const set=(n:keyof typeof q.joints,x:number,y:number)=>{q.joints[n].raw.x=x;q.joints[n].raw.y=y;q.joints[n].confidence=.97;};
   const shoulderHalf=near?.089:.033, earHalf=near?.038:.012, eyeHalf=near?.020:.008;
   set('left_shoulder',cx+shoulderHalf,cy);set('right_shoulder',cx-shoulderHalf,cy);
   const noseY=cy-.074;set('nose',cx,noseY);
   set('left_eye',cx+eyeHalf,noseY-(near&&vertical?.031:.016));
   set('right_eye',cx-eyeHalf,noseY-(near&&vertical?.031:.016));
   set('left_ear',cx+earHalf,noseY-.012);set('right_ear',cx-earHalf,noseY-.012);
   if(profile==='full'){
    set('left_hip',cx+.04,cy+.25);set('right_hip',cx-.04,cy+.25);
   }
   return q;
  };
  for(let i=0;i<12;i++)p.step(faceRig(at+=dt,false),at);
  const cut=p.step(faceRig(at+=dt,true),at);
  assert.equal(cut.discontinuity,'relocation');assert(!cut.ready&&!cut.events.length&&!cut.pose);
  const turn=new BodyPosePipeline(profile);
  for(let i=0;i<12;i++)turn.step(faceRig(at+=dt,false),at);
  // Shoulder and horizontal face width alone can grow with a turn; lack of
  // vertical head expansion must not trigger the extra close-up cut rule.
  assert.equal(turn.step(faceRig(at+=dt,true,false),at).discontinuity,undefined);
 }
}
console.log('CLOSE-UP CUT: 200 perspective discontinuities stopped; horizontal-only face/shoulder turns retained.');

// Phase55: when a real camera cut to a low shot is partially smoothed by
// the pose model, center displacement alone may be below the ordinary
// cut threshold. All measured torso/face/world-scale factors must agree.
for(const profile of ['full','upper'] as const){
 for(let seed=0;seed<200;seed++){
  let at=1000;const dt=25+seed%31, j=(seed%15-7)*.0005;
  const fixture=(time:number,compressed:boolean,variant=-1)=>{
   const q=rig(profile,time,0,0,1,false,true);
   q.imageAspect=16/9;
   const cx=.40+j, cy=compressed?.60+j:.35+j;
   const set=(n:keyof typeof q.joints,x:number,y:number)=>{q.joints[n].raw.x=x;q.joints[n].raw.y=y;q.joints[n].confidence=.96;};
   const half=compressed?.057:.093, ear=compressed?.019:.030, gap=compressed?.047:.136;
   set('left_shoulder',cx+half,cy-(compressed?.025:0));
   set('right_shoulder',cx-half,cy+(compressed?.025:0));
   set('nose',cx+.01,cy-gap);
   set('left_ear',cx+ear,cy-gap-.02);set('right_ear',cx-ear,cy-gap-.02);
   set('left_eye',cx+.013,cy-gap-.025);set('right_eye',cx-.013,cy-gap-.025);
   set('left_hip',cx+.05,cy+(compressed?.23:.50));set('right_hip',cx-.05,cy+(compressed?.23:.50));
   q.worldJoints=structuredClone(q.joints);
   q.worldJoints.left_shoulder.raw={x:compressed?.095:.15,y:-.38,z:0};
   q.worldJoints.right_shoulder.raw={x:compressed?-.095:-.15,y:-.38,z:0};
   if(compressed&&variant===0){q.worldJoints.left_shoulder.raw.x=.15;q.worldJoints.right_shoulder.raw.x=-.15;}
   if(compressed&&variant===1){q.joints.left_ear.raw.x=cx+.030;q.joints.right_ear.raw.x=cx-.030;}
   if(compressed&&variant===2){q.joints.nose.raw.y=cy-.136;}
   if(compressed&&variant===3){q.worldJoints.left_shoulder.confidence=.55;}
   if(compressed&&variant===4)q.metricExpected=false;
   return q;
  };
  const run=(variant:number)=>{
   const pipe=new BodyPosePipeline(profile);
   for(let i=0;i<12;i++)pipe.step(fixture(at+=dt,false),at);
   return pipe.step(fixture(at+=dt,true,variant),at);
  };
  const result=run(-1);assert.equal(result.discontinuity,'relocation');assert(!result.ready&&!result.events.length&&!result.pose);
  for(let variant=0;variant<5;variant++)assert.equal(run(variant).discontinuity,undefined,'compression alone without independent corroboration is not a cut');
 }
}
console.log('DOWNWARD COMPRESSED CUT: 400 multi-stream cuts stopped, 2000 non-cut counterexamples retained, both profiles.');

// Measured public-domain video cut, numeric pose only.
import {PoseContinuity} from '../src/games/fat-fighter/PoseContinuity';
import type {PoseSample} from '../src/core/runtime/HumanRuntime';
const obliqueCutFrames:Pick<PoseSample,'joints'|'worldJoints'>[]=[{"joints":{"nose":{"raw":{"x":0.3272585868835449,"y":0.2872631549835205,"z":-0.6603520512580872},"confidence":0.9999680519104004},"left_eye":{"raw":{"x":0.35899341106414795,"y":0.26706457138061523,"z":-0.6418215036392212},"confidence":0.9999200105667114},"right_eye":{"raw":{"x":0.3175123333930969,"y":0.27045267820358276,"z":-0.615217924118042},"confidence":0.9999269247055054},"left_ear":{"raw":{"x":0.4012371599674225,"y":0.27670806646347046,"z":-0.44816556572914124},"confidence":0.9998587369918823},"right_ear":{"raw":{"x":0.3173423111438751,"y":0.28125840425491333,"z":-0.340402752161026},"confidence":0.999873161315918},"left_shoulder":{"raw":{"x":0.48463261127471924,"y":0.3745113015174866,"z":-0.46806833148002625},"confidence":0.9987626075744629},"right_shoulder":{"raw":{"x":0.29721367359161377,"y":0.37894752621650696,"z":-0.05007103085517883},"confidence":0.9993278384208679},"left_elbow":{"raw":{"x":0.39634066820144653,"y":0.5055925846099854,"z":-0.7057290077209473},"confidence":0.9811550378799438},"right_elbow":{"raw":{"x":0.21725527942180634,"y":0.4906942546367645,"z":-0.2900180518627167},"confidence":0.8609042167663574},"left_wrist":{"raw":{"x":0.20997847616672516,"y":0.4474850296974182,"z":-0.8322961926460266},"confidence":0.9682743549346924},"right_wrist":{"raw":{"x":0.10559780895709991,"y":0.43319037556648254,"z":-0.7509123086929321},"confidence":0.8897879123687744},"left_hip":{"raw":{"x":0.5607278943061829,"y":0.5931920409202576,"z":-0.14554943144321442},"confidence":0.9998167753219604},"right_hip":{"raw":{"x":0.45355117321014404,"y":0.6068797707557678,"z":0.14623716473579407},"confidence":0.9998232126235962},"left_knee":{"raw":{"x":0.39778512716293335,"y":0.6650979518890381,"z":-0.6696781516075134},"confidence":0.975455641746521},"right_knee":{"raw":{"x":0.2164141833782196,"y":0.6825527548789978,"z":-0.26128435134887695},"confidence":0.8835275173187256},"left_ankle":{"raw":{"x":0.5125378370285034,"y":0.86292964220047,"z":-0.41571885347366333},"confidence":0.9562987685203552},"right_ankle":{"raw":{"x":0.33061718940734863,"y":0.8590547442436218,"z":0.01226895209401846},"confidence":0.8992102742195129},"left_heel":{"raw":{"x":0.5480219721794128,"y":0.8960582613945007,"z":-0.38745826482772827},"confidence":0.8490856289863586},"right_heel":{"raw":{"x":0.37323588132858276,"y":0.8824147582054138,"z":0.033499278128147125},"confidence":0.8362756371498108},"left_foot":{"raw":{"x":0.469033420085907,"y":0.9753033518791199,"z":-0.5149024724960327},"confidence":0.9394806623458862},"right_foot":{"raw":{"x":0.23023253679275513,"y":0.9209281802177429,"z":-0.07840293645858765},"confidence":0.8790003061294556}},"worldJoints":{"nose":{"raw":{"x":-0.23510286211967468,"y":-0.5128939151763916,"z":-0.2862728536128998},"confidence":0.9999680519104004},"left_eye":{"raw":{"x":-0.2111709713935852,"y":-0.5506396293640137,"z":-0.2893007695674896},"confidence":0.9999200105667114},"right_eye":{"raw":{"x":-0.24561132490634918,"y":-0.5528808832168579,"z":-0.2784547805786133},"confidence":0.9999269247055054},"left_ear":{"raw":{"x":-0.11289802938699722,"y":-0.5435993075370789,"z":-0.19831138849258423},"confidence":0.9998587369918823},"right_ear":{"raw":{"x":-0.25769832730293274,"y":-0.5459332466125488,"z":-0.15154729783535004},"confidence":0.999873161315918},"left_shoulder":{"raw":{"x":-0.04497288540005684,"y":-0.3738013803958893,"z":-0.21437077224254608},"confidence":0.9987626075744629},"right_shoulder":{"raw":{"x":-0.288491815328598,"y":-0.3870784640312195,"z":-0.013849571347236633},"confidence":0.9993278384208679},"left_elbow":{"raw":{"x":-0.15595361590385437,"y":-0.18750111758708954,"z":-0.3017297089099884},"confidence":0.9811550378799438},"right_elbow":{"raw":{"x":-0.386742502450943,"y":-0.22855538129806519,"z":-0.11823228001594543},"confidence":0.8609042167663574},"left_wrist":{"raw":{"x":-0.3549957573413849,"y":-0.26971256732940674,"z":-0.3751671016216278},"confidence":0.9682743549346924},"right_wrist":{"raw":{"x":-0.5269891619682312,"y":-0.2686854898929596,"z":-0.31827273964881897},"confidence":0.8897879123687744},"left_hip":{"raw":{"x":0.07747194170951843,"y":-0.010777099058032036,"z":-0.06028779223561287},"confidence":0.9998167753219604},"right_hip":{"raw":{"x":-0.07879503071308136,"y":0.010727901943027973,"z":0.06071368232369423},"confidence":0.9998232126235962},"left_knee":{"raw":{"x":-0.11308956146240234,"y":0.0729311853647232,"z":-0.32146403193473816},"confidence":0.975455641746521},"right_knee":{"raw":{"x":-0.3463675081729889,"y":0.14097842574119568,"z":-0.1521608978509903},"confidence":0.8835275173187256},"left_ankle":{"raw":{"x":0.009345946833491325,"y":0.44648465514183044,"z":-0.22120808064937592},"confidence":0.9562987685203552},"right_ankle":{"raw":{"x":-0.249917134642601,"y":0.45468670129776,"z":-0.02751375548541546},"confidence":0.8992102742195129},"left_heel":{"raw":{"x":0.026897121220827103,"y":0.49063757061958313,"z":-0.20649494230747223},"confidence":0.8490856289863586},"right_heel":{"raw":{"x":-0.24177515506744385,"y":0.4917543828487396,"z":-0.018415795639157295},"confidence":0.8362756371498108},"left_foot":{"raw":{"x":-0.007680368144065142,"y":0.5767478942871094,"z":-0.24623215198516846},"confidence":0.9394806623458862},"right_foot":{"raw":{"x":-0.32220521569252014,"y":0.5716008543968201,"z":-0.06744988262653351},"confidence":0.8790003061294556}}},{"joints":{"nose":{"raw":{"x":0.16510289907455444,"y":0.4886009693145752,"z":-0.9420140981674194},"confidence":0.9998580813407898},"left_eye":{"raw":{"x":0.19548283517360687,"y":0.4560210406780243,"z":-0.9336908459663391},"confidence":0.9997822046279907},"right_eye":{"raw":{"x":0.11528456956148148,"y":0.4676041007041931,"z":-0.9077386856079102},"confidence":0.999764084815979},"left_ear":{"raw":{"x":0.24159914255142212,"y":0.452161580324173,"z":-0.7678914070129395},"confidence":0.999590277671814},"right_ear":{"raw":{"x":0.08816974610090256,"y":0.47362229228019714,"z":-0.6553192138671875},"confidence":0.9995441436767578},"left_shoulder":{"raw":{"x":0.3622764050960541,"y":0.5396335124969482,"z":-0.6884108185768127},"confidence":0.9978880286216736},"right_shoulder":{"raw":{"x":0.14911432564258575,"y":0.5394012928009033,"z":-0.44038745760917664},"confidence":0.9990778565406799},"left_elbow":{"raw":{"x":0.40179768204689026,"y":0.7028430700302124,"z":-0.8614912033081055},"confidence":0.9738940596580505},"right_elbow":{"raw":{"x":0.10187534987926483,"y":0.6620247960090637,"z":-0.6054145693778992},"confidence":0.8404530882835388},"left_wrist":{"raw":{"x":0.20710305869579315,"y":0.6703271269798279,"z":-1.0907914638519287},"confidence":0.9637932181358337},"right_wrist":{"raw":{"x":0.05489196628332138,"y":0.6614521741867065,"z":-1.0162149667739868},"confidence":0.8708941340446472},"left_hip":{"raw":{"x":0.4252864122390747,"y":0.6819920539855957,"z":-0.06343056261539459},"confidence":0.9883028268814087},"right_hip":{"raw":{"x":0.3063858449459076,"y":0.6918051838874817,"z":0.06434685736894608},"confidence":0.9882208704948425},"left_knee":{"raw":{"x":0.4151804447174072,"y":0.6982102394104004,"z":-0.13655957579612732},"confidence":0.9018517732620239},"right_knee":{"raw":{"x":0.2823760509490967,"y":0.6463801860809326,"z":0.06876388937234879},"confidence":0.8137710690498352},"left_ankle":{"raw":{"x":0.39709022641181946,"y":0.7684115171432495,"z":0.3967781364917755},"confidence":0.8707541823387146},"right_ankle":{"raw":{"x":0.3265499472618103,"y":0.6855022311210632,"z":0.5237852931022644},"confidence":0.8199638724327087},"left_heel":{"raw":{"x":0.38090088963508606,"y":0.7751607298851013,"z":0.4586503207683563},"confidence":0.7741314172744751},"right_heel":{"raw":{"x":0.3391478359699249,"y":0.6913275122642517,"z":0.576894998550415},"confidence":0.7651934027671814},"left_foot":{"raw":{"x":0.3902563452720642,"y":0.8161365985870361,"z":0.4059847593307495},"confidence":0.8556832075119019},"right_foot":{"raw":{"x":0.3195657730102539,"y":0.7184337377548218,"z":0.5449101328849792},"confidence":0.8031914234161377}},"worldJoints":{"nose":{"raw":{"x":-0.26442569494247437,"y":-0.3279789984226227,"z":-0.4592296779155731},"confidence":0.9998580813407898},"left_eye":{"raw":{"x":-0.2549701929092407,"y":-0.36291804909706116,"z":-0.46869713068008423},"confidence":0.9997822046279907},"right_eye":{"raw":{"x":-0.2885470986366272,"y":-0.3622949719429016,"z":-0.4565609097480774},"confidence":0.999764084815979},"left_ear":{"raw":{"x":-0.1520652323961258,"y":-0.38752785325050354,"z":-0.3911440074443817},"confidence":0.999590277671814},"right_ear":{"raw":{"x":-0.2865533232688904,"y":-0.3768411874771118,"z":-0.3329389989376068},"confidence":0.9995441436767578},"left_shoulder":{"raw":{"x":-0.029475713148713112,"y":-0.25682100653648376,"z":-0.33608272671699524},"confidence":0.9978880286216736},"right_shoulder":{"raw":{"x":-0.28556859493255615,"y":-0.2562026381492615,"z":-0.22174860537052155},"confidence":0.9990778565406799},"left_elbow":{"raw":{"x":-0.00595373148098588,"y":-0.05448174476623535,"z":-0.3788205087184906},"confidence":0.9738940596580505},"right_elbow":{"raw":{"x":-0.36227062344551086,"y":-0.08794697374105453,"z":-0.2620609998703003},"confidence":0.8404530882835388},"left_wrist":{"raw":{"x":-0.22460122406482697,"y":-0.05875222012400627,"z":-0.47248348593711853},"confidence":0.9637932181358337},"right_wrist":{"raw":{"x":-0.3979843556880951,"y":-0.11304920166730881,"z":-0.4453287124633789},"confidence":0.8708941340446472},"left_hip":{"raw":{"x":0.07768670469522476,"y":-0.009558459743857384,"z":-0.035732194781303406},"confidence":0.9883028268814087},"right_hip":{"raw":{"x":-0.0790337324142456,"y":0.008416230790317059,"z":0.036176323890686035},"confidence":0.9882208704948425},"left_knee":{"raw":{"x":0.09335272759199142,"y":0.0319279283285141,"z":-0.07586513459682465},"confidence":0.9018517732620239},"right_knee":{"raw":{"x":-0.07543011754751205,"y":-0.07650627195835114,"z":0.018299633637070656},"confidence":0.8137710690498352},"left_ankle":{"raw":{"x":0.04927981644868851,"y":0.17443087697029114,"z":0.21713566780090332},"confidence":0.8707541823387146},"right_ankle":{"raw":{"x":-0.04367190971970558,"y":0.001239302335307002,"z":0.28606054186820984},"confidence":0.8199638724327087},"left_heel":{"raw":{"x":0.047172605991363525,"y":0.19657376408576965,"z":0.24803414940834045},"confidence":0.7741314172744751},"right_heel":{"raw":{"x":-0.042892880737781525,"y":0.019025471061468124,"z":0.3158925473690033},"confidence":0.7651934027671814},"left_foot":{"raw":{"x":0.06753159314393997,"y":0.23038072884082794,"z":0.22788402438163757},"confidence":0.8556832075119019},"right_foot":{"raw":{"x":-0.04913829267024994,"y":0.0455361008644104,"z":0.3122260570526123},"confidence":0.8031914234161377}}}];
for(const profile of ['full','upper'] as const)for(let i=0;i<200;i++){
 const perturb=(sample:PoseSample,mirror:boolean)=>{
  for(const j of Object.values(sample.joints)){
   if(mirror)j.raw.x=1-j.raw.x;
   j.raw.x+=(i%7-3)*.00002;j.raw.y+=(i%9-4)*.00002;
  }
  return sample;
 };
 const run=(variant:number)=>{
  const pipe=new PoseContinuity(profile);
  const make=(i:number,time:number):PoseSample=>({source:'mediapipe',frame:i,timestamp:time,metricExpected:true,imageAspect:218/274,...structuredClone(obliqueCutFrames[i])});
  const a=make(0,1000),b=make(1,1067);
  if(variant===0){b.joints.left_ear.confidence=.3;b.joints.right_ear.confidence=.3;}
  if(variant===1)b.joints.nose.raw.y=b.joints.nose.raw.y-.075;
  if(variant===2){b.worldJoints!.left_shoulder.confidence=.4;b.worldJoints!.right_shoulder.confidence=.4;}
  if(variant===3){b.metricExpected=false;}
  if(variant===4){b.joints.left_eye.confidence=.3;b.joints.right_eye.confidence=.3;}
  pipe.observe(perturb(a,i%2===0),1000);
  return pipe.observe(perturb(b,i%2===0),1067);
 };
 assert.equal(run(-1),'relocation','verified oblique low cut');
 for(let k=0;k<5;k++)assert.equal(run(k),null,'missing independent evidence must not imply cut '+k);
}
console.log('OBLIQUE LOW CUT: 400 measured synthetic perturbations, 2000 counterexamples.');
