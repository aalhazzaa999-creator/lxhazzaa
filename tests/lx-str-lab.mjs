import test from 'node:test';import assert from 'node:assert/strict';
import {setup,analyze} from '../public/assets/lx-str-lab.mjs';
// Column order deliberately puts DYS389I at index 1, not 8, so a hard-coded column would fail this test.
const markers=['DYS393','DYS389I','DYS390','DYS19','DYS391','DYS426','DYS388','DYS439','DYS389II','DYS392','DYS458','DYS449'];
const values={DYS393:13,DYS389I:13,DYS390:24,DYS19:14,DYS391:10,DYS426:12,DYS388:12,DYS439:12,DYS389II:29,DYS392:11,DYS458:17,DYS449:29};
const raw=(v)=>markers.map(m=>m==='DYS389II'?v:values[m]).join(',');
const db={version:'LX1',markers,rates:markers.map(()=>0.002),nodes:[[ 'Y-ROOT',-1],['J-M172',0],['J-M47',1],['R-M269',0]],
 rows:[['REF-A',2,raw(29)],['REF-B',2,raw(20)],['REF-C',3,raw(29)]]};
setup(db);
test('lab compares DYS389II against the reference DYS389I column wherever it sits',()=>{
 const r=analyze({markers:{...values,DYS437:14}},'TARGET');
 assert.equal(r.count,3);
 assert.equal(r.near[0].kit,'REF-A');
 assert.equal(r.near[0].d,0);
});
test('markers absent from the reference panel are skipped and reported, not fatal',()=>{
 const r=analyze({markers:{...values,DYS437:14}},'TARGET');
 assert.equal(r.missingFromReference,1);
 assert.equal(r.typed,12);
});
test('the target record is excluded regardless of letter case',()=>{
 const r=analyze({markers:values},'ref-a');
 assert.equal(r.near.some(x=>x.kit==='REF-A'),false);
});
