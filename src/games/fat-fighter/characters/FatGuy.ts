import { NpcFighter } from '../fighters/NpcFighter';
import { createBoxer } from './BoxerModel';

export class FatGuy extends NpcFighter {
  readonly displayName = '肥宅勇士';

  protected buildModel() {
    this.boxer = createBoxer('rival');
    return this.boxer.root;
  }
}
