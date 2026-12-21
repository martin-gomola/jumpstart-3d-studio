import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPasses, inspectGeometry, measureParallelChannels } from '../browser/inspection/inspection.js';
import { bedDirectionFromPose, inspectPrintability, rankPrintOrientations, rotationToBed } from '../shared/geometry.js';

// Independently construct a stepped solid from exposed grid-cell faces, without CAD plans.
function groovedMesh() {
 const xs=[-12,12], ys=[-10,-7,-5,-1,1,5,7,10], zs=[0,3,6], vertices=[],triangles=[];
 const solid=(x,y,z)=>x===0&&y>=0&&y<ys.length-1&&z>=0&&z<2&&(z===0||y%2===0);
 const quad=(points)=>{const at=vertices.length/3;vertices.push(...points.flat());triangles.push(at,at+1,at+2,at,at+2,at+3);};
 for(let y=0;y<ys.length-1;y++)for(let z=0;z<2;z++)if(solid(0,y,z)) {
  const [a,b]=xs,[c,d]=ys.slice(y,y+2),[e,f]=zs.slice(z,z+2);
  quad([[a,c,e],[a,c,f],[a,d,f],[a,d,e]]);quad([[b,c,e],[b,d,e],[b,d,f],[b,c,f]]);
  if(!solid(0,y-1,z))quad([[a,c,e],[b,c,e],[b,c,f],[a,c,f]]);
  if(!solid(0,y+1,z))quad([[a,d,e],[a,d,f],[b,d,f],[b,d,e]]);
  if(!solid(0,y,z-1))quad([[a,c,e],[a,d,e],[b,d,e],[b,c,e]]);
  if(!solid(0,y,z+1))quad([[a,c,f],[b,c,f],[b,d,f],[a,d,f]]);
 }
 return {vertices,triangles};
}
function blindSocketArrayMesh() {
 const xs=[-10,-6.5,-1.5,1.5,6.5,10],ys=[-10,-6.5,-1.5,1.5,6.5,10],zs=[0,4,8],vertices=[],triangles=[];
 const solid=(i,j,k)=>k===1||!([1,3].includes(i)&&[1,3].includes(j));
 const quad=(points)=>{const at=vertices.length/3;vertices.push(...points.flat());triangles.push(at,at+1,at+2,at,at+2,at+3);};
 for(let i=0;i<xs.length-1;i++)for(let j=0;j<ys.length-1;j++)for(let k=0;k<zs.length-1;k++)if(solid(i,j,k)){
  const [x0,x1]=xs.slice(i,i+2),[y0,y1]=ys.slice(j,j+2),[z0,z1]=zs.slice(k,k+2);
  if(i===0||!solid(i-1,j,k))quad([[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]]);
  if(i===xs.length-2||!solid(i+1,j,k))quad([[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1]]);
  if(j===0||!solid(i,j-1,k))quad([[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]]);
  if(j===ys.length-2||!solid(i,j+1,k))quad([[x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0]]);
  if(k===0||!solid(i,j,k-1))quad([[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[x1,y0,z0]]);
  if(k===zs.length-2||!solid(i,j,k+1))quad([[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]]);
 }
 return {vertices,triangles};
}
test('channel measurements derive from triangle intersections, with wrong expected values failing',()=>{
 const mesh=groovedMesh(),actual=measureParallelChannels(mesh,{axis:'Y',crossAt:0});
 assert.equal(actual.count,3);assert.deepEqual(actual.widths,[2,2,2]);assert.deepEqual(actual.spacings,[6,6]);assert.equal(actual.depth,3);assert.equal(actual.floor,3);assert.equal(actual.openEnds,true);assert.equal(actual.symmetric,true);
 const check={id:'grooves',kind:'channels',axis:'Y',crossAt:0,expected:{count:3,width:2,depth:3,floor:3,spacing:6,symmetric:true,openEnds:true},tolerance:.01};
 assert.equal(inspectGeometry(mesh,{checks:[check]}).checks[0].pass,true);
 assert.equal(inspectGeometry(mesh,{checks:[{...check,expected:{width:4}}]}).checks[0].pass,false);
 assert.equal(inspectGeometry(mesh,{checks:[{...check,expected:{count:4},tolerance:1}]}).checks[0].pass,false);
 assert.equal(inspectGeometry(mesh,{checks:[{id:'x',kind:'dimension',axis:'X',expected:25,tolerance:.01}]}).checks[0].pass,false);
});
test('socket-array checks measure declared centers, X/Y spans and blind depth from the mesh',()=>{
 const centers=[[-4,-4],[-4,4],[4,-4],[4,4]];
 const check={id:'stud-sockets',kind:'socketArray',side:'min',centers,widthX:5,widthY:5,depth:4,tolerance:.01};
 const result=inspectGeometry(blindSocketArrayMesh(),{checks:[check]});
 assert.equal(result.geometricRequirements,'passed');
 assert.equal(result.checks[0].measured.count,4);
 assert.ok(result.checks[0].measured.sockets.every(s=>Math.abs(s.widthX-5)<1e-9&&Math.abs(s.widthY-5)<1e-9&&Math.abs(s.depth-4)<1e-9));
 assert.equal(inspectGeometry(blindSocketArrayMesh(),{checks:[{...check,widthX:5.2}]}).checks[0].pass,false);
 assert.equal(inspectGeometry(blindSocketArrayMesh(),{checks:[{...check,depth:3.5}]}).checks[0].pass,false);
 assert.equal(inspectGeometry(blindSocketArrayMesh(),{checks:[{...check,centers:[[0,0]]}]}).checks[0].pass,null);
});
test('unsupported sections fail explicitly rather than trusting submitted dimensions',()=>{
 assert.throws(()=>measureParallelChannels(groovedMesh(),{axis:'Z'}),/supports/);
 const result=inspectGeometry(groovedMesh(),{checks:[{id:'outside',kind:'channels',axis:'Y',crossAt:30,expected:{count:3}}]});
 assert.equal(result.checks[0].pass,null);assert.equal(result.geometricRequirements,'unknown');assert.equal(result.physicalFit,'unverified');
 const mesh=groovedMesh();
 assert.throws(()=>inspectGeometry({...mesh,triangles:Array.from({length:600000},()=>0)},{checks:[{kind:'channels'}]}),/budget/);
});
// Outward-wound closed boxes, each [[x0,y0,z0],[x1,y1,z1]].
function boxes(...extents) {
 const vertices=[],triangles=[];
 const quad=(points)=>{const at=vertices.length/3;vertices.push(...points.flat());triangles.push(at,at+1,at+2,at,at+2,at+3);};
 for(const [[a,c,e],[b,d,f]] of extents) {
  quad([[a,c,e],[a,d,e],[b,d,e],[b,c,e]]);quad([[a,c,f],[b,c,f],[b,d,f],[a,d,f]]);
  quad([[a,c,e],[b,c,e],[b,c,f],[a,c,f]]);quad([[a,d,e],[a,d,f],[b,d,f],[b,d,e]]);
  quad([[a,c,e],[a,c,f],[a,d,f],[a,d,e]]);quad([[b,c,e],[b,d,e],[b,d,f],[b,c,f]]);
 }
 return {vertices,triangles};
}
test('printability measures downward overhangs above the bed and thin walls from the mesh',()=>{
 const grounded=boxes([[0,0,0],[10,10,10]]);
 assert.equal(inspectPrintability(grounded).overhangArea,0);
 const floating=inspectPrintability(boxes([[0,0,0],[10,10,1]],[[20,0,5],[30,10,6]]),{minWall:2});
 assert.ok(Math.abs(floating.overhangArea-100)<1e-9);assert.deepEqual(floating.overhangBounds,{min:[20,0,5],max:[30,10,5]});
 assert.ok(Math.abs(floating.thinWallArea-400)<1e-9);assert.ok(Math.abs(floating.thinnestWall-1)<1e-9);
 assert.equal(inspectPrintability(grounded,{minWall:2}).thinWallArea,0);
 const inverted=boxes([[0,0,0],[10,10,1]],[[20,0,5],[30,10,6]]);
 for(let i=0;i<inverted.triangles.length;i+=3)[inverted.triangles[i+1],inverted.triangles[i+2]]=[inverted.triangles[i+2],inverted.triangles[i+1]];
 assert.ok(Math.abs(inspectPrintability(inverted,{minWall:2}).overhangArea-100)<1e-9); // Separate overhangs come back as separate regions, largest first, each with its centre and height.
 const two=inspectPrintability(boxes([[0,0,0],[40,40,1]],[[20,0,5],[30,10,6]],[[0,20,3],[4,24,4]]));
 assert.equal(two.overhangRegionCount,2);
 assert.deepEqual(two.overhangRegions.map(r=>Math.round(r.area)),[100,16]);
 assert.deepEqual(two.overhangRegions[0].center.map(v=>Math.round(v*1e6)/1e6),[25,5,5]);
 assert.deepEqual(two.overhangRegions[1].aboveBed,[3,3]);
});
test('print orientations lay each candidate on the bed and rank by overhang, bed contact and height',()=>{
 const brick=rankPrintOrientations(boxes([[0,0,0],[10,20,30]]));
 assert.equal(brick.candidates.length,6);
 assert.ok(brick.candidates.every(c=>c.overhangArea===0));
 assert.deepEqual(brick.candidates[0].down.map(Math.abs),[1,0,0]);
 assert.ok(Math.abs(brick.candidates[0].bedContactArea-600)<1e-9);assert.ok(Math.abs(brick.candidates[0].height-10)<1e-9);
 const upright=brick.candidates.find(c=>c.current);assert.ok(Math.abs(upright.height-30)<1e-9);
 for(const {down,rotation:m} of brick.candidates){const z=[m[2]*down[0]+m[6]*down[1]+m[10]*down[2]];assert.ok(Math.abs(z[0]+1)<1e-9);}
 const tee=rankPrintOrientations(boxes([[4,4,0],[8,8,10]],[[0,0,10],[12,12,12]]));
 const best=tee.candidates[0],current=tee.candidates.find(c=>c.current);
 assert.deepEqual(best.down,[0,0,1]);
 assert.ok(Math.abs(current.overhangArea-144)<1e-9);assert.ok(Math.abs(best.overhangArea-16)<1e-9);
 // Per pose regions are given in the part's own coordinates: upside down, the stem box's 4 x 4 top
 // (z = 10, where it meets the cap) is the one face left looking down.
 assert.deepEqual(best.overhangRegions[0].center.map(v=>Math.round(v*1e6)/1e6+0),[6,6,10]);
 assert.deepEqual(best.overhangRegions[0].aboveBed,[2,2]);
 assert.throws(()=>rankPrintOrientations({vertices:[0,0,0,1,0,0,0,1,0],triangles:[0,1,2]}),/closed/);
});
test('printability separates base overhangs and measures bed contact and proportions',()=>{
 const base=inspectPrintability(boxes([[0,0,0],[10,10,5]],[[20,0,0.3],[22,2,0.8]]));
 assert.equal(base.overhangArea,0);assert.ok(Math.abs(base.baseOverhangArea-4)<1e-9);assert.ok(Math.abs(base.bedContactArea-100)<1e-9);
 assert.ok(Math.abs(inspectPrintability(boxes([[0,0,0],[10,10,5]],[[20,0,0.3],[22,2,0.8]]),{baseZone:0}).overhangArea-4)<1e-9);
 const tower=inspectPrintability(boxes([[0,0,0],[5,5,30]]));
 assert.equal(tower.slenderness,6);assert.equal(tower.thinnestDimension,5);assert.ok(Math.abs(tower.bedContactArea-25)<1e-9);
 const notes=inspectGeometry(boxes([[0,0,0],[5,5,30]]),{checks:[{id:'print',kind:'printability',maxOverhangArea:0}]}).checks[0];
 assert.equal(notes.pass,true);assert.deepEqual(notes.notes.map(n=>[n.code,n.severity]),[['slender','warn'],['bed_contact','warn']]);
 assert.ok(notes.notes.every(n=>n.fix));
});
test('printability notes carry fixes and mark threshold failures as errors',()=>{
 const mesh=boxes([[0,0,0],[10,10,1]],[[20,0,5],[30,10,6]]);
 const result=inspectGeometry(mesh,{checks:[{id:'print',kind:'printability',maxOverhangArea:50,minWall:2}]}).checks[0];
 const byCode=Object.fromEntries(result.notes.map(n=>[n.code,n]));
 assert.equal(byCode.overhang.severity,'error');assert.match(byCode.overhang.message,/worst at 90°.*5\.0 mm above the bed/);
 assert.equal(byCode.thin_wall.severity,'error');assert.match(byCode.thin_wall.fix,/at least 2 mm/);
 assert.equal(byCode.slender,undefined);
 const passing=inspectGeometry(mesh,{checks:[{id:'print',kind:'printability',maxOverhangArea:100}]}).checks[0];
 assert.equal(passing.pass,true);assert.equal(passing.notes.find(n=>n.code==='overhang').severity,'warn');
 assert.equal(inspectGeometry(boxes([[0,0,0],[10,10,1]]),{checks:[{id:'print',kind:'printability',maxOverhangArea:0}]}).checks[0].notes[0].code,'thin_part');
});
test('printability checks gate on thresholds and report unknown for unsupported input',()=>{
 const mesh=boxes([[0,0,0],[10,10,1]],[[20,0,5],[30,10,6]]);
 const run=(check)=>inspectGeometry(mesh,{checks:[{id:'print',kind:'printability',...check}]}).checks[0];
 assert.equal(run({maxOverhangArea:100}).pass,true);
 assert.equal(run({maxOverhangArea:50}).pass,false);
 assert.equal(run({overhangAngle:89,maxOverhangArea:0}).pass,false);
 assert.equal(run({minWall:0.5}).pass,true);
 const thin=run({minWall:2,maxThinWallArea:10});assert.equal(thin.pass,false);assert.match(thin.errors[0],/thinner than 2 mm/);
 assert.equal(run({}).pass,null);assert.equal(run({maxThinWallArea:1}).pass,null);
 const open={vertices:mesh.vertices,triangles:mesh.triangles.slice(6)};
 const result=inspectGeometry(open,{checks:[{id:'print',kind:'printability',maxOverhangArea:0}]});
 assert.equal(result.checks[0].pass,null);assert.match(result.checks[0].error,/closed/);assert.equal(result.geometricRequirements,'unknown');
});

test('declared print poses rotate inspection read-only and compose with existing placement',()=>{
 const mesh=boxes([[4,4,0],[8,8,10]],[[0,0,10],[12,12,12]]);
 mesh.matrix=[1,0,0,0,0,1,0,0,0,0,1,0,20,30,40,1];
 const before=structuredClone(mesh),run=printPose=>inspectGeometry(mesh,{checks:[{id:'pose',kind:'printability',maxOverhangArea:20,...(printPose===undefined?{}:{printPose})}]}).checks[0];
 assert.equal(run().pass,false);
 for(const pose of ['+Z',[0,0,1]]){
  const result=run(pose);
  assert.equal(result.pass,true);assert.deepEqual(result.expected.printPose,pose);
  assert.deepEqual(result.measured.printPose.down,[0,0,1]);assert.equal(result.measured.printPose.current,false);
  assert.deepEqual(result.measured.dimensions,[12,12,12]);assert.equal(result.measured.bedZ,-52);
  // Reported locations and bounds map back to the input mesh's world coordinates.
  assert.ok(Math.abs(result.measured.overhangRegions[0].center[0]-26)<1e-6);
  assert.ok(Math.abs(result.measured.overhangRegions[0].center[1]-36)<1e-6);
  assert.ok(Math.abs(result.measured.overhangRegions[0].center[2]-50)<1e-6);
  assert.ok(Math.abs(result.measured.overhangBounds.min[0]-24)<1e-6&&Math.abs(result.measured.overhangBounds.max[0]-28)<1e-6);
  assert.ok(Math.abs(result.measured.overhangBounds.min[2]-50)<1e-6&&Math.abs(result.measured.overhangBounds.max[2]-50)<1e-6);
  assert.match(result.measured.limitations[0],/mapped back to input world coordinates/);
 }
 assert.deepEqual(mesh,before);assert.equal(run('-Z').measured.printPose.current,true);
 assert.equal('printPose' in inspectPrintability(mesh),false);
 const turned={...boxes([[0,0,0],[10,20,30]]),matrix:[0,0,-1,0,0,1,0,0,1,0,0,0,7,8,9,1]};
 assert.deepEqual(inspectPrintability(turned,{printPose:'+X'}).dimensions,[10,20,30]);
 // Posed stepSamples and thinnestSamples also map back to input world coordinates.
 const posedFlat=inspectPrintability({...groovedMesh(),matrix:[1,0,0,0,0,1,0,0,0,0,1,0,100,200,300,1]},{printPose:'+Z',minWall:10,bedFlatness:{maxStep:0.05,probeDepth:4}});
 assert.ok(posedFlat.bedFlatness.stepSamples.length>0);
 assert.ok(posedFlat.bedFlatness.stepSamples.every(({point:[x,y,z]})=>x>=88-1e-6&&x<=112+1e-6&&y>=190-1e-6&&y<=210+1e-6&&Math.abs(z-303)<1e-6));
 assert.ok(posedFlat.thinnestSamples.every(({point:[x,y,z]})=>x>=88-1e-6&&x<=112+1e-6&&y>=190-1e-6&&y<=210+1e-6&&z>=300-1e-6&&z<=306+1e-6));
 for(const [label,expected] of Object.entries({'+X':[1,0,0],'-X':[-1,0,0],'+Y':[0,1,0],'-Y':[0,-1,0],'+Z':[0,0,1],'-Z':[0,0,-1]})){
  const down=bedDirectionFromPose(label),m=rotationToBed(down);
  assert.deepEqual(down,expected);
  assert.ok(Math.abs(m[2]*down[0]+m[6]*down[1]+m[10]*down[2]+1)<1e-9);
 }
 assert.deepEqual(bedDirectionFromPose([3,0,4]),[0.6,0,0.8]);
 assert.ok(bedDirectionFromPose([Number.MAX_VALUE,Number.MAX_VALUE,0]).every(Number.isFinite));
 for(const invalid of ['Z','toString',null,[],[0,0,0],[1,2],[0,NaN,1],[0,Infinity,1],[0,'0',1]]){
  assert.throws(()=>inspectPrintability(mesh,{printPose:invalid}),/printPose/);
  assert.equal(run(invalid).pass,null);assert.match(run(invalid).error,/printPose/);
 }
});

test('printer fit checks measured posed dimensions, edge reserves, XY rotation and height',()=>{
 const mesh=boxes([[0,0,0],[10,20,30]]),run=options=>inspectGeometry(mesh,{checks:[{id:'fit',kind:'printability',...options}]}).checks[0];
 const direct=run({printArea:{width:14,depth:24,height:30}});
 assert.equal(direct.pass,true);assert.equal(direct.measured.printFit.rotation,0);assert.equal(direct.measured.printFit.fit,true);
 const rotated=run({printArea:{width:24,depth:14,height:30}});
 assert.equal(rotated.pass,true);assert.equal(rotated.measured.printFit.rotation,90);
 const posed=run({printPose:'+X',printArea:{width:34,depth:24,height:10}});
 assert.equal(posed.pass,true);assert.deepEqual(posed.measured.dimensions,[30,20,10]);
 for(const printArea of [{width:13,depth:24,height:30},{width:14,depth:24,height:29}]){
  const result=run({printArea});
  assert.equal(result.pass,false);assert.equal(result.measured.printFit.fit,false);assert.deepEqual(result.expected.printArea,printArea);
  assert.match(result.errors[0],/fit.*exceeds the usable printer area/);
  assert.equal(result.notes.find(n=>n.code==='print_area').severity,'error');
 }
});

test('bed flatness detects shallow step bands but excludes hits above the probe depth',()=>{
 const flat=groovedMesh(),step={...flat,vertices:flat.vertices.map((v,i)=>i%3===2?(6-v)/7.5:v)};
 const run=(mesh,extra={})=>inspectGeometry(mesh,{checks:[{id:'bed',kind:'printability',maxBedStep:0.05,...extra}]}).checks[0];
 const clean=run(flat);assert.equal(clean.pass,true);assert.equal(clean.measured.bedFlatness.onBedCount,25);
 assert.equal(clean.measured.bedFlatness.recessedCount,0);assert.deepEqual(clean.measured.bedFlatness.stepSamples,[]);
 const result=run(step),probes=result.measured.bedFlatness;
 assert.equal(result.pass,false);assert.ok(probes.recessedCount>0);assert.ok(probes.stepSamples.length>0&&probes.stepSamples.length<=5);
 assert.ok(Math.abs(probes.maxObservedStep-0.4)<1e-9);assert.ok(probes.stepSamples.every(s=>Math.abs(s.step-0.4)<1e-9));
 assert.match(result.errors[0],/worst step 0.400 mm/);assert.equal(result.expected.maxBedStep,0.05);
 const note=result.notes.find(n=>n.code==='bed_flatness');assert.equal(note.severity,'error');assert.deepEqual(note.samples,probes.stepSamples);assert.match(note.fix,/countersink/);
 assert.equal(run(step,{maxBedStep:0.4}).pass,true);
 const upper={...flat,vertices:flat.vertices.map((v,i)=>i%3===2?(6-v)*2:v)};
 const raised=run(upper,{bedProbeDepth:2});assert.equal(raised.pass,true);assert.ok(raised.measured.bedFlatness.aboveProbeDepthCount>0);
 assert.equal(raised.measured.bedFlatness.recessedCount,0);assert.equal(run(upper,{bedProbeDepth:7}).pass,false);
 const flipped=run(flat,{printPose:'+Z'});assert.equal(flipped.pass,true);assert.ok(flipped.measured.bedFlatness.aboveProbeDepthCount>0);
 assert.match(inspectPrintability(flat,{bedFlatness:true}).limitations.join(' '),/does not certify continuous flatness/);
});

test('bed probes handle no contact, missed solids, narrow footprints and shared ray budgets',()=>{
 const brick=boxes([[0,0,0],[10,10,5]]);
 const none=inspectPrintability(brick,{printPose:[1,1,1],bedFlatness:true});
 assert.equal(none.bedContactArea,0);
 assert.deepEqual(none.bedFlatness,{maxStep:0.05,grid:5,probeDepth:2,sampleCount:0,onBedCount:0,recessedCount:0,aboveProbeDepthCount:0,maxObservedStep:null,stepSamples:[]});
 const result=inspectGeometry(brick,{checks:[{id:'bed',kind:'printability',printPose:[1,1,1],maxBedStep:0}]}).checks[0];
 assert.equal(result.pass,false);assert.match(result.errors[0],/no flat bed contact/);assert.equal(result.notes.find(n=>n.code==='bed_flatness').severity,'error');
 const islands=inspectPrintability(boxes([[0,0,0],[2,2,1]],[[8,8,0],[10,10,1]]),{bedFlatness:true});
 assert.ok(islands.bedFlatness.sampleCount<25);assert.equal(islands.bedFlatness.recessedCount,0);
 const narrow=inspectPrintability(boxes([[0,0,0],[0.2,0.2,1]]),{bedFlatness:true});assert.equal(narrow.bedFlatness.sampleCount,1);
 const thin=inspectPrintability(brick,{minWall:2});
 assert.throws(()=>inspectPrintability(brick,{bedFlatness:true,maxRayTests:0}),/ray-test budget/);
 assert.throws(()=>inspectPrintability(brick,{minWall:2,bedFlatness:true,maxRayTests:thin.rayTests}),/ray-test budget/);
 const both=inspectPrintability(brick,{minWall:2,bedFlatness:true});assert.ok(both.rayTests>thin.rayTests);assert.equal(both.thinWallArea,thin.thinWallArea);
 // When bed contact exists but every grid probe misses (e.g. diamond/octagon corners with grid 2), return unknown instead of passing unmeasured.
 const diamond={vertices:[10,0,0, 20,10,0, 10,20,0, 0,10,0, 10,0,5, 20,10,5, 10,20,5, 0,10,5],
  triangles:[0,3,2,0,2,1, 4,5,6,4,6,7, 0,1,5,0,5,4, 1,2,6,1,6,5, 2,3,7,2,7,6, 3,0,4,3,4,7]};
 const missed=inspectGeometry(diamond,{checks:[{id:'bed',kind:'printability',maxBedStep:0.05,bedProbeGrid:2}]}).checks[0];
 assert.equal(missed.pass,null);assert.match(missed.error,/No bed-face flatness probe hit/);
 assert.equal(checkPasses({kind:'printability'}),4);assert.equal(checkPasses({kind:'printability',maxBedStep:0}),6);
 assert.equal(checkPasses({kind:'printability',printPose:'+Z'}),6);assert.equal(checkPasses({kind:'printability',printPose:'+Z',maxBedStep:0}),8);
});

test('flatness options are bounded and probe-only checks require a step threshold',()=>{
 const mesh=boxes([[0,0,0],[10,10,5]]);
 for(const bedFlatness of [false,null,[],{maxStep:-1},{maxStep:5.1},{maxStep:NaN},{grid:1},{grid:10},{grid:2.5},{inset:-1},{inset:11},{probeDepth:0},{probeDepth:21},{probeDepth:Infinity},{maxStep:2,probeDepth:2},{maxStep:3,probeDepth:2}]){
  assert.throws(()=>inspectPrintability(mesh,{bedFlatness}),/bedFlatness/);
 }
 assert.doesNotThrow(()=>inspectPrintability(mesh,{bedFlatness:{maxStep:0,grid:2,inset:10,probeDepth:20}}));
 assert.doesNotThrow(()=>inspectPrintability(mesh,{bedFlatness:{maxStep:5,grid:9,inset:0,probeDepth:6}}));
 assert.equal(inspectPrintability(mesh,{baseZone:5,bedFlatness:true}).bedFlatness.probeDepth,5);
 assert.equal(inspectPrintability(mesh,{bedFlatness:{maxStep:3}}).bedFlatness.probeDepth,6);
 assert.match(inspectPrintability(mesh,{bedFlatness:true}).limitations.join(' '),/Non-convex footprints/);
 // Invalid printer configuration returns unknown rather than a part-fit failure.
 const badArea=inspectGeometry(mesh,{checks:[{id:'fit',kind:'printability',printArea:{width:3,depth:3,height:10}}]}).checks[0];
 assert.equal(badArea.pass,null);assert.match(badArea.error,/usable bed area/);
 for(const extra of [{bedProbeGrid:5},{bedProbeDepth:2},{maxThinWallArea:1,printArea:{width:20,depth:20,height:20}}]){
  const result=inspectGeometry(mesh,{checks:[{id:'bad',kind:'printability',maxOverhangArea:0,...extra}]}).checks[0];
  assert.equal(result.pass,null);assert.match(result.error,/require/);
 }
});
