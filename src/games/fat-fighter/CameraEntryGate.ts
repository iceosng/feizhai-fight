/** Opening the arena and starting combat are separate. For a camera entry
 * require a warm recognizer plus real framing once, even if face-only tracking
 * reports ready. Ordinary loss/recovery keeps the release; an actual capture
 * interruption or subject cut must reacquire a viable player before resuming. */
export class CameraEntryGate {
  private tracked=false;
  private framed=false;
  private entered=false;
  private released=false;
  constructor(private readonly requireFraming:boolean){}
  private update(){
    if(this.entered&&this.tracked&&(!this.requireFraming||this.framed))this.released=true;
    return this.ready;
  }
  setTracking(tracked:boolean){this.tracked=tracked;return this.update();}
  setFraming(framed:boolean){this.framed=framed;return this.update();}
  invalidate(){this.tracked=false;this.framed=false;this.released=false;return this.ready;}
  enter(){this.entered=true;return this.update();}
  get ready(){return this.tracked&&(!this.requireFraming||this.framed||this.released);}
  get waitingForFirstFraming(){return this.requireFraming&&!this.released&&!this.framed;}
}
