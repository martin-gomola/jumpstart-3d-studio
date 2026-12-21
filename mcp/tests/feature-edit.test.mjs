import test from "node:test";
import assert from "node:assert/strict";
import { compileFeatureEdit, featureEditContext, linkedMirrorIds } from "../browser/feature-edit.js";
const doc = () => ({bodies:[{id:"a",role:"design",node:{t:"extrude",mode:"one",dist:10,mods:[{id:"round",t:"fillet",r:2,edges:[]},{id:"hole",t:"hole",dia:8,through:false,depth:4,at:[{p:[0,0,10],n:[0,0,1]}]}]}},{id:"ref",node:{t:"prim",kind:"box",p:{w:10,d:10,h:10}}}],sketches:[]});
test("native feature edit updates by id while preserving identity, metadata and unrelated sources",()=>{
 const before=doc(), copy=structuredClone(before), edit={bodyId:"a",featureId:"round",action:"update",values:{radius:4}};
 const result=compileFeatureEdit(before,edit);
 assert.deepEqual(before,copy);assert.equal(result.document.bodies[0].node.mods[0].r,4);assert.equal(result.document.bodies[0].id,"a");assert.deepEqual(result.document.bodies[1],before.bodies[1]);
 assert.equal(compileFeatureEdit(before,{bodyId:"a",featureId:"$base",action:"update",values:{distance:14}}).document.bodies[0].node.dist,14);
 assert.equal(compileFeatureEdit(before,{bodyId:"a",featureId:"round",action:"remove"}).document.bodies[0].node.mods.length,1);
 const moved=compileFeatureEdit(before,{bodyId:"a",featureId:"hole",action:"update",values:{position:[10,0,10],depth:6}}).document.bodies[0].node.mods[1];
 assert.deepEqual(moved.at[0],{p:[10,0,10],n:[0,0,1]});assert.equal(moved.depth,6);
});
test("native edits reject unsupported or ambiguous state rather than silently detach managed models",()=>{
 for(const edit of [{featureId:"unknown",action:"remove"},{featureId:"$base",action:"remove"},{featureId:"round",action:"update",values:{radius:0}},{featureId:"round",action:"update",values:{depth:3}},{featureId:"round",action:"remove",values:{radius:3}}]) assert.throws(()=>compileFeatureEdit(doc(),{bodyId:"a",...edit}));
 for(const mutate of [d=>d.bodies[0].locked=true,d=>d.bodies[0].mcpGridfinity={},d=>d.bodies[0].node.exprs={dist:"height"},d=>d.mcpModels=[{id:"params",bodyIds:["a"]}],d=>d.bodies[0].node.mods.push({id:"round",t:"fillet",r:3}),d=>d.bodies[1].node={t:"group",children:[{node:{t:"placed",srcBody:"a"}}]}]) {
  const d=doc();mutate(d);assert.throws(()=>compileFeatureEdit(d,{bodyId:"a",featureId:"round",action:"remove"}));
 }
 const d=doc();d.mcpModels=[{id:"params",bodyIds:["a"]}];assert.equal(featureEditContext(d,d.bodies[0]).preferredTool,"jumpstart_preview_parameters");
});
test("a screw seat edit sinks a countersink deeper and changes only the fields its hole kind owns",()=>{
 const d=doc();Object.assign(d.bodies[0].node.mods[1],{kind:"csink",csDia:6,csAngle:90});
 assert.deepEqual(featureEditContext(d,d.bodies[0]).features.find(f=>f.id==="hole").fields,["diameter","depth","position","countersinkDiameter","countersinkAngle"]);
 const seat=compileFeatureEdit(d,{bodyId:"a",featureId:"hole",action:"update",values:{countersinkDiameter:7}}).document.bodies[0].node.mods[1];
 assert.equal(seat.csDia,7);assert.equal(seat.dia,8);
 assert.throws(()=>compileFeatureEdit(d,{bodyId:"a",featureId:"hole",action:"update",values:{counterboreDepth:3}}),/requires a cbore hole/);
 assert.throws(()=>compileFeatureEdit(d,{bodyId:"a",featureId:"hole",action:"update",values:{countersinkAngle:180}}),/below 180/);
});
test("an agent removes a stray scale modifier, which has no fields to update",()=>{
 const d=doc();d.bodies[0].node.mods.push({id:"sc",t:"scale",k:[3.75,1,1],o:[0,0,0]});
 assert.equal(featureEditContext(d,d.bodies[0]).features.find(f=>f.id==="sc").editable,true);
 assert.deepEqual(compileFeatureEdit(d,{bodyId:"a",featureId:"sc",action:"remove"}).document.bodies[0].node.mods.map(m=>m.id),["round","hole"]);
 assert.throws(()=>compileFeatureEdit(d,{bodyId:"a",featureId:"sc",action:"update",values:{radius:1}}),/not supported/);
});
test("a live mirror follows its source, so it does not block a feature edit and is reported as linked",()=>{
 const d=doc();d.bodies.push({id:"m",node:{t:"mirror",srcBody:"a",plane:{o:[0,0,0],n:[1,0,0]},mods:[]}});
 assert.equal(featureEditContext(d,d.bodies[0]).editable,true);
 assert.deepEqual(linkedMirrorIds(d,"a"),["m"]);
 const result=compileFeatureEdit(d,{bodyId:"a",featureId:"round",action:"update",values:{radius:1}});
 assert.equal(result.document.bodies[0].node.mods[0].r,1);assert.deepEqual(result.document.bodies[2],d.bodies[2]);
});
test("a tab reloads only for a different build, and only when it is idle", async () => {
 const { buildReloadDecision } = await import("../browser/build-reload.js");
 assert.deepEqual(buildReloadDecision({ known: null, build: "a-1", idle: true }), { known: "a-1", reload: false });
 assert.deepEqual(buildReloadDecision({ known: "a-1", build: "a-1", idle: true }), { known: "a-1", reload: false });
 assert.deepEqual(buildReloadDecision({ known: "a-1", build: "b-2", idle: false }), { known: "a-1", reload: false });
 assert.deepEqual(buildReloadDecision({ known: "a-1", build: "b-2", idle: true }), { known: "a-1", reload: true });
 assert.deepEqual(buildReloadDecision({ known: "a-1", build: undefined, idle: true }), { known: "a-1", reload: false });
});
