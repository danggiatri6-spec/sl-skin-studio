import assert from 'node:assert/strict';
import {applyLocalFeatureTps} from '../local-feature-tps.js';
const uvs=new Float32Array([.30,.20,.35,.20,.40,.20,.50,.20,.70,.20,.90,.20]);
const projected=new Float32Array(uvs.length/2*3);
for(let i=0;i<uvs.length/2;i++){projected[i*3]=uvs[i*2]*1000;projected[i*3+1]=uvs[i*2+1]*1000;projected[i*3+2]=7;}
const controls=[
 {id:'eyeLO',u:.30,v:.20,dx:4,dy:2},{id:'eyeLI',u:.40,v:.20,dx:4,dy:2},
 {id:'eyeLT',u:.35,v:.19,dx:4,dy:-2},{id:'eyeLT1',u:.39,v:.195,dx:4,dy:-1},
 {id:'eyeLT2',u:.32,v:.195,dx:4,dy:-1},{id:'eyeLB',u:.35,v:.21,dx:4,dy:3},
 {id:'eyeLL1',u:.31,v:.207,dx:4,dy:2},{id:'eyeLL2',u:.39,v:.207,dx:4,dy:2},
 {id:'browLO',u:.28,v:.15,dx:0,dy:0},{id:'browLM',u:.34,v:.14,dx:0,dy:-2},{id:'browLI',u:.42,v:.15,dx:0,dy:0}
];
const out=applyLocalFeatureTps({projected,uvs,controls});
assert.deepEqual(out.groups.map(g=>g.key),['browL','eyeL']);
assert.equal(out.groups.find(g=>g.key==='eyeL').controlCount,8);
assert.ok(out.residuals.every(r=>r.errorPx<.02),'each local TPS must interpolate its anchors');
assert.ok(Math.abs(projected[0]-304)<.1 && Math.abs(projected[1]-202)<.1,'the applied warp must place the first eye anchor at its target');
assert.equal(projected[2],7,'depth must not change');
assert.ok(Math.abs(projected[15]-900)<.1,'UV outside feature supports must remain unchanged');
console.log('Localized semantic TPS tests passed');
