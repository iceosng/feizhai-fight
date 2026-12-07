import assert from 'node:assert/strict';
import { encodeBackup, decodeBackup, MAX_BACKUP_BYTES } from '../src/games/fat-fighter/BetaSave';
import { readProgress } from '../src/games/fat-fighter/Campaign';

for (const p of [
  {next:0,cleared:false,look:'original'},
  {next:6,cleared:false,look:'original'},
  {next:20,cleared:true,look:'cool'},
  {next:12,cleared:false,look:'bright',carry:true}
] as const) assert.deepEqual(decodeBackup(encodeBackup(p,new Date(0))),p);
const base=JSON.parse(encodeBackup({next:6,cleared:false,look:'original'}));
for(const p of [
  {next:-1},{next:21},{next:1.5},{next:'4'},{next:9,cleared:true},
  {next:8,carry:true,look:'bright'},{cleared:'true'},{look:'unknown'},
  {look:'cool'},{version:99},{carry:false}
]) assert.throws(()=>decodeBackup(JSON.stringify({...base,progress:{...base.progress,...p}})));
for(const input of ['invalid','{"next":1}', 'x'.repeat(MAX_BACKUP_BYTES+1), '{"format":"__proto__"}']) {
  assert.throws(()=>decodeBackup(input));
}
assert.deepEqual(decodeBackup(encodeBackup(readProgress('{"next":12,"cleared":true,"look":"bright"}'))),
  {next:12,cleared:false,look:'bright',carry:true});
assert.equal(decodeBackup('\uFEFF'+JSON.stringify(base)).next,6);
console.log('Beta backups: clean round trip, old 13-stage migration, malformed/future/negative/oversize rejected.');
