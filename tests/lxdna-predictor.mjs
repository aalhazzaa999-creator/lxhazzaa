import assert from "node:assert/strict";
import {test} from "node:test";
import {normalizeMarkers,compareSTR,predictYSTR} from "../public/assets/lxdna-predictor.mjs";

const base={
 DYS393:13,DYS390:24,DYS19:14,DYS391:10,DYS385:"11-14",
 DYS426:12,DYS388:12,DYS439:12,DYS389I:13,DYS389II:29,
 DYS392:11,DYS437:14,DYS438:10,DYS448:19,DYS456:15,
 DYS458:17,DYS635:23,DYS447:25,DYS449:28,DYS460:11,
 DYS481:22,DYS533:12,DYS570:17,DYS576:18
};
const ref=(id,terminal,markers=base)=>({
 kitId:id,path:["J-M172",terminal],snpVerified:true,markers
});

test("DYS389II is converted into the independent segment once",()=>{
 assert.equal(normalizeMarkers(base).DYS389II[0],16);
 assert.equal(compareSTR(base,base).distance,0);
 assert.equal(compareSTR({DYS389I:13,DYS389II:29},{DYS389I:13,DYS389II:30}).totalDifferences,1);
});
test("Multi-copy alleles match irrespective of order",()=>{
 assert.equal(compareSTR({DYS385:"11-14"},{DYS385:"14-11"}).distance,0);
});
test("High-support candidates still have null probability",()=>{
 const modified={...base,DYS393:18,DYS390:28,DYS19:18,DYS391:12,DYS458:23};
 const refs=[ref("A1","J-M47"),ref("A2","J-M47"),ref("A3","J-M47"),
   ref("B1","J-M67",modified),ref("B2","J-M67",modified)];
 const x=predictYSTR({target:{markers:base},references:refs,k:5});
 assert.equal(x.proposedHaplogroup,"J-M47");
 assert.equal(x.supportLevel,"candidate");
 assert.equal(x.probability,null);
 assert.equal(x.referenceKits,5);
});
test("A tie does not invent a terminal branch",()=>{
 const refs=[ref("A1","J-M47"),ref("A2","J-M47"),ref("B1","J-M67"),ref("B2","J-M67")];
 const x=predictYSTR({target:{markers:base},references:refs,k:4});
 assert.equal(x.proposedHaplogroup,"J-M172");
 assert.equal(x.supportLevel,"limited");
});
test("Unverified STR profiles do not become reference truth",()=>{
 const x=predictYSTR({target:base,references:[{...ref("A1","J-M47"),snpVerified:false}]});
 assert.equal(x.status,"unresolved");
});
test("Conflicting duplicate kit is excluded rather than counted twice",()=>{
 const x=predictYSTR({target:base,references:[
   ref("A1","J-M47"),ref("A1","J-M67"),ref("B1","J-M47")]});
 assert.equal(x.referenceKits,1);
 assert.equal(x.warnings.length,1);
});
test("An existing SNP result is never overridden",()=>{
 const x=predictYSTR({target:{markers:base,snpVerified:true},references:[ref("A1","J-M47")]});
 assert.equal(x.status,"unresolved");
 assert.equal(x.proposedHaplogroup,null);
});
test("Known SNP ancestor filters incompatible references",()=>{
 const x=predictYSTR({target:base,knownAncestor:"J-M47",references:[
   ref("A1","J-M47"),ref("A2","J-M47"),ref("A3","J-M47"),ref("B1","J-M67")]});
 assert.equal(x.referenceKits,3);
 assert.equal(x.proposedHaplogroup,"J-M47");
 assert.equal(x.supportLevel,"limited");
});
test("Too few loci must be unresolved",()=>{
 const x=predictYSTR({target:{DYS393:13,DYS390:24},references:[ref("A1","J-M47")]});
 assert.equal(x.status,"unresolved");
});


test("Descent retains dissenting parent votes in its cumulative support",()=>{
 const refs=Array.from({length:10},(_,i)=>({...ref("CUM"+i,"J-M47"),path:i<5?["J-M172","J-M47","J-Z1"]:i<7?["J-M172","J-M47","J-Z2"]:["J-M172","J-M67"]}));
 const result=predictYSTR({target:{markers:base},references:refs,k:10});
 assert.equal(result.proposedHaplogroup,"J-M47");
 assert.equal(result.audit.at(-1).cumulativeShare,0.5);
 assert.equal(result.probability,null);
});
test("Short reference paths cannot inflate support by abstaining at deeper levels",()=>{
 const refs=Array.from({length:10},(_,i)=>({...ref("SHORT"+i,"J-M47"),path:i<3?["J-M172","J-M47"]:["J-M172"]}));
 const result=predictYSTR({target:{markers:base},references:refs,k:10});
 assert.equal(result.proposedHaplogroup,"J-M172");
 assert.equal(result.audit.at(-1).cumulativeShare,0.3);
});

test('marker names bind values regardless of object order; swapped loci are not realigned',()=>{const reversed=Object.fromEntries(Object.entries(base).reverse());assert.equal(compareSTR(base,reversed).distance,0);const swapped={...base,DYS393:base.DYS390,DYS390:base.DYS393};assert(compareSTR(base,swapped).distance>0);assert.equal(compareSTR({DYS393:13},{DYS390:13}).overlap,0);});
test('direct engine input excludes alias collisions and incorrect copy counts',()=>{const r=normalizeMarkers({DYS19:14,DYS394:14,DYS385:11,DYS459:'9-10-11',DYS393:13});assert.equal(r.DYS19,undefined);assert.equal(r.DYS385,undefined);assert.equal(r.DYS459,undefined);assert.deepEqual(r.DYS393,[13]);});
test('target self-match is excluded even when the stored kit id differs only in letter case',()=>{
 const m=Object.fromEntries(['DYS393','DYS390','DYS19','DYS391','DYS385','DYS426','DYS388','DYS439','DYS389I','DYS392','DYS389II','DYS458'].map(n=>[n,n==='DYS385'?[11,14]:[13]]));const r=predictYSTR({target:{kitId:'abc',markers:m},references:[{kitId:'ABC',path:['J-M172','J-M47'],snpVerified:true,markers:m}]});assert.equal(r.referenceKits,0);
});
test('same kit on the same branch keeps the more complete reading',()=>{
 const names=['DYS393','DYS390','DYS19','DYS391','DYS385','DYS426','DYS388','DYS439','DYS389I','DYS392','DYS389II','DYS458','DYS449','DYS437'];
 const v=n=>n==='DYS385'?[11,14]:n==='DYS389II'?[29]:[13];
 const full=Object.fromEntries(names.map(n=>[n,v(n)]));
 const partial=Object.fromEntries(names.slice(0,12).map(n=>[n,v(n)]));
 const r=predictYSTR({target:{kitId:'T',markers:full},references:[
  {kitId:'K1',path:['J-M172','J-M47'],snpVerified:true,markers:full},
  {kitId:'K1',path:['J-M172','J-M47'],snpVerified:true,markers:partial}]});
 assert.equal(r.referenceKits,1);
 assert.equal(r.neighbors[0].overlap,14);
});
test('same kit on conflicting branches is still excluded',()=>{
 const m=Object.fromEntries(['DYS393','DYS390','DYS19','DYS391','DYS385','DYS426','DYS388','DYS439','DYS389I','DYS392','DYS389II','DYS458'].map(n=>[n,n==='DYS385'?[11,14]:[13]]));
 const r=predictYSTR({target:{kitId:'T',markers:m},references:[ref('K2',['J-M172','J-M47']),{kitId:'K2',path:['J-M172','J-M67'],snpVerified:true,markers:m}]});
 assert.equal(r.referenceKits,0);
});
