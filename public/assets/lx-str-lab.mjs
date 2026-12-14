import {parseSTR,markerName} from './lxdna-str-input.mjs';
import {normalizeMarkers} from './lxdna-predictor.mjs?v=1.2.1';
let lib;
export function setup(db){
 if(db.version!=='LX1'||!db.rows.length)throw Error('ملف مرجعي غير صالح');
 const names=db.markers.map(markerName);
 if(names.includes(null)||new Set(names).size!==names.length)throw Error('ترتيب غير معروف للماركرات');
 const rates=db.rates.map(x=>x>0?Math.min(3,Math.max(.5,Math.sqrt(.002/x))):1);
 lib={...db,names,rates};
}
function path(id){let p=[];while(id>=0&&p.length<200){let [s,parent]=lib.nodes[id];p.unshift(s);id=parent}return p}
function vote(list,field,threshold){
 let group=list,win=null;const mass=r=>Math.exp(-2*r[field]),total=list.reduce((s,r)=>s+mass(r),0);
 for(let i=0;i<200;i++){
  const scores=new Map();
  for(const r of group){const n=r.path[i];if(n)scores.set(n,(scores.get(n)||0)+mass(r))}
  const head=[...scores].sort((a,b)=>b[1]-a[1])[0];
  if(!head||head[1]<threshold*total)break;
  group=group.filter(r=>r.path[i]===head[0]);if(group.length<2)break;win=head[0];
 }return win;
}
export function analyze(input,kit,ancestor=''){
 const parsed=parseSTR(JSON.stringify(input)).target;
 if(parsed.snpVerified||parsed.confirmedSnp)throw Error('العينة مؤكدة بالفعل');
 const q=normalizeMarkers(parsed.markers),allKeys=Object.keys(q);
 // Markers absent from the reference panel are skipped and reported, never silently compared against the wrong column.
 const keys=allKeys.filter(k=>lib.names.includes(k)),ix=keys.map(k=>lib.names.indexOf(k)),i1=lib.names.indexOf('DYS389I');
 if(keys.length<12)throw Error('يلزم 12 موضعًا صالحًا موجودًا في المرجع على الأقل');
 const rows=[],min=Math.max(12,Math.ceil(keys.length*.7)),id=String(kit||parsed.kitId||'').trim().toUpperCase();
 if(!id)throw Error('أدخل رقم العينة لاستبعادها من المراجع');
 if(parsed.kitId&&String(parsed.kitId).trim().toUpperCase()!==id)throw Error('رقم العينة مختلف');
 const anc=ancestor.trim().toUpperCase();
 for(const [k,node,raw] of lib.rows){
  if(k.toUpperCase()===id)continue;
  const cells=raw.split(',');let n=0,d=0,w=0,wd=0;
  for(let j=0;j<ix.length;j++){
   const i=ix[j],s=cells[i],a=q[keys[j]];if(!s||s.includes('.'))continue;
   let diff=0;
   if(a.length===1){let x=Number(s);if(!Number.isInteger(x)||x<1)continue;
    if(keys[j]==='DYS389II'){if(i1<0)continue;const b=Number(cells[i1]);if(!Number.isInteger(b)||b<1||x<=b)continue;x-=b}
    diff=Math.abs(x-a[0]);
   }else{let b=s.split('-').map(Number).sort((x,y)=>x-y);if(b.length!==a.length||b.some(x=>!Number.isInteger(x)||x<1))continue;diff=a.reduce((tot,x,h)=>tot+Math.abs(x-b[h]),0)}
   n++;d+=diff;w+=lib.rates[i];wd+=diff*lib.rates[i];
  }
  if(n<min)continue;
  if(anc&&!path(node).some(x=>x.toUpperCase()===anc))continue;
  rows.push({k,node,n,d:d/n,w:wd/w});
 }
 const top=f=>rows.sort((a,b)=>a[f]-b[f]||b.n-a.n||a.k.localeCompare(b.k)).slice(0,25).map(r=>({...r,path:path(r.node)}));
 const simple=top('d'),weighted=top('w');
 const common=vote(simple,'d',.9),candidate=vote(simple,'d',.7),alt=vote(weighted,'w',.7);
 const route=candidate?simple.find(x=>x.path.includes(candidate)).path:[];
 return {count:rows.length,typed:keys.length,missingFromReference:allKeys.length-keys.length,common,candidate,alt,route:route.slice(0,route.indexOf(candidate)+1),near:simple.map(r=>({kit:r.k,branch:r.path.at(-1),n:r.n,d:+r.d.toFixed(4)}))};
}
if(typeof self!=='undefined')self.onmessage=async({data})=>{try{
 if(data.bytes){const stream=new Blob([data.bytes]).stream().pipeThrough(new DecompressionStream('gzip'));setup(await new Response(stream).json());self.postMessage({ready:lib.rows.length});return}
 if(data.lookup){const matches=lib.rows.filter(x=>x[0].toUpperCase()===data.lookup.toUpperCase());if(matches.length!==1)throw Error('رقم غير موجود أو غير فريد');const v=matches[0][2].split(',');let markers={};lib.names.forEach((k,i)=>{if(v[i]){try{parseSTR(k+'='+v[i]);markers[k]=v[i]}catch{}}});self.postMessage({lookup:matches[0][0],markers});return}
 self.postMessage({report:analyze(data.input,data.kit,data.ancestor)});
}catch(e){self.postMessage({error:e.message})}};