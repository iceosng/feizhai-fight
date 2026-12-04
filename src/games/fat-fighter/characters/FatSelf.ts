import { NpcFighter } from '../fighters/NpcFighter';
import { createBoxer } from './BoxerModel';

export class FatSelf extends NpcFighter {
  readonly displayName = '三个月后的你';

  protected buildModel() {
    this.boxer = createBoxer('boss');
    return this.boxer.root;
  }
}
