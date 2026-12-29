// One lease for the complete camera lifecycle, including asynchronous model
// initialization. It outlives preflight's modal and expires on stop/replacement.
export class CameraSession {
  private generation=0;
  begin():()=>boolean {
    const own=++this.generation;
    return ()=>this.generation===own;
  }
  end():void { ++this.generation; }
}
