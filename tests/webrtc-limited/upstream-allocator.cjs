'use strict';
// Run against the ORIGINAL pinned upstream file (not an instrumented copy).
// Executes its actual init, event registration, legacy allocation and cleanup
// in a VM with Q/Socket.IO doubles; does not require a running database.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events'),{createRequire}=require('node:module');
const {transform}=require('./instrument-allocator.cjs');
const dir=path.resolve(__dirname,'../../classes/Media/WebRTC'),filename=path.resolve(process.argv[2]||dir+'/limitsManager.js');
const source=fs.readFileSync(filename),sha=crypto.createHash('sha1').update(`blob ${source.length}\0`).update(source).digest('hex');
assert.equal(sha,'80d6628e2b7a04e95621ed4efb1e8daae3d96588','Supply original pinned allocator');
const atomic=require(dir+'/limitedAtomic'),hooks=require(dir+'/limitedAllocatorHooks');
const localRequire=createRequire(dir+'/limitsManager.js');
const limits={active:true,audio:1,video:1,minimalTimeOfUsingSlot:20000,timeBeforeForceUserToDisconnect:10000};
const Q={Config:{get:(key,d)=>d},plugins:{Media:{WebRTC:{}},Streams:{fetchOne:(u,p,n,cb)=>cb(null,{getAttribute:(k,d)=>k==='limits'?{...limits}:d})}}};
const sockets=new Map(),events=[],prefix='Media/webrtc/';
const target=id=>({emit:(event,payload)=>sockets.get(id)?.emit(event,payload)});
const ns={to:target,in:()=>({fetchSockets:async()=>[...sockets.values()].filter(s=>s.connected)})},io={of:()=>ns};
const mod={exports:{}};const code=transform(source.toString('utf8'),true);
vm.runInNewContext(code,{module:mod,require:n=>n==='Q'?Q:localRequire(n),console:{log(){},error:console.error},setTimeout,clearTimeout,Date,process},{filename});
async function join(id,key,limited){const emitter=new EventEmitter();const s={id,socketSid:id,username:id+'\t1',roomPublisherId:'host',roomId:key,connected:true,adapter:{rooms:{}},limitedAtomic:limited,access:{permissions:['mic','camera','screen']},on:(...args)=>emitter.on(...args),removeListener:(...args)=>emitter.removeListener(...args),receive:(...args)=>emitter.emit(...args),emit:(event,payload)=>events.push({id,event,payload}),to:target,broadcast:{to:()=>({emit(){}})},disconnect(){if(!s.connected)return;s.connected=false;emitter.emit('disconnect');}};sockets.set(id,s);await mod.exports(s,io).init(s,io,key);assert(hooks.isInstrumented(s.webrtcRoom));if(limited)atomic.admit(s,s.limitedTrackConstructor);return s;}
const answer=(s,event)=>events.filter(e=>e.id===s.id&&e.event===prefix+event&&e.payload?.answerValue===true).at(-1)?.payload;
(async()=>{try{
 const a=await join('a','limited',true),b=await join('b','limited',true),c=await join('c','limited',true);
 a.receive(prefix+'canITurnCameraAndMicOn');assert(answer(a,'canITurnCameraAndMicOn'));b.receive(prefix+'canITurnMicOn');c.receive(prefix+'canITurnMicOn');assert(!answer(b,'canITurnMicOn'));assert.equal(atomic.get(a.webrtcRoom).queue.size,2);
 a.receive(prefix+'micDisabled',{audioGeneration:answer(a,'canITurnCameraAndMicOn').audioGeneration});assert(!answer(b,'canITurnMicOn'),'camera slot still occupied');a.receive(prefix+'cameraDisabled',{videoGeneration:answer(a,'canITurnCameraAndMicOn').videoGeneration});assert(answer(b,'canITurnMicOn'));b.disconnect();assert(answer(c,'canITurnMicOn'));assert.equal(c.webrtcParticipant.audioTracks().length,1);
 const allocator=atomic.get(c.webrtcRoom);allocator.screens.request(c.webrtcParticipant,'c-screen');assert.equal(allocator.screens.grants.size,1);assert.equal(c.webrtcParticipant.audioTracks().length,1);allocator.screens.request(a.webrtcParticipant,'a-screen');assert.equal(allocator.screens.queue.size,1);const screen=allocator.screens.grants.get(c.webrtcParticipant);allocator.screens.stop(c.webrtcParticipant,screen.id,screen.generation);assert(allocator.screens.grants.has(a.webrtcParticipant));
 const l=await join('legacy','legacy',false);l.receive(prefix+'canITurnMicOn');assert(answer(l,'canITurnMicOn'));assert.equal(answer(l,'canITurnMicOn').audioGeneration,undefined);l.receive(prefix+'micDisabled');assert.equal(l.webrtcParticipant.audioTracks().length,0);l.unsubscribeLimitsHandlers();l.receive(prefix+'canITurnMicOn');assert.equal(l.webrtcParticipant.audioTracks().length,0);
 console.log('PASS pinned upstream allocator: actual initialization, atomic mixed queue, disconnect, legacy mic grant/release');
 }finally{for(const s of sockets.values())s.disconnect();await new Promise(r=>setImmediate(r));for(const room of Q.plugins.Media.WebRTC.roomsWithLimits||[])clearTimeout(room.removeTimer);}})().catch(e=>{console.error(e);process.exitCode=1;});
