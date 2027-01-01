import assert from 'node:assert/strict';
import {cameraEntryPresentation as view} from '../src/games/fat-fighter/CameraEntryPresentation';
const cases=[['body',true,'ready','full'],['body',true,'feet','arm-only'],['body',true,'stand','arm-only'],['body',true,undefined,'arm-only'],['body',false,'ready','waiting'],['upper',true,'disabled','upper'],['upper',true,undefined,'upper'],['hands',true,undefined,'hands']] as const;
for(const [mode,canStart,legs,capability]of cases){
 const x=view(mode,canStart,legs);assert.equal(x.capability,capability);assert.equal(x.label.includes('仅用拳击'),capability==='arm-only');assert.equal(x.prefix.includes('腿招和体感走动暂不可用'),capability==='arm-only');
}
console.log('CAMERA ENTRY PRESENTATION PASS: explicit full/arm-only/upper/hands/waiting states; no game admission changes');
