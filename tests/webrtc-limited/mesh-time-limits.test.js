'use strict';
// Ordinary (mesh) rooms: time limits are always on, a stored limits.timeLimits === false is ignored. Runs the actual
// classes/Media/WebRTC/limitsManager.js with Q/Socket.IO doubles, as upstream-allocator.cjs does.
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events'),{createRequire}=require('node:module');
const dir=path.resolve(__dirname,'../../classes/Media/WebRTC'),filename=dir+'/limitsManager.js';
const localRequire=createRequire(filename);
const roomLimits={
  off:{active:true,audio:1,video:1,minimalTimeOfUsingSlot:20000,timeBeforeForceUserToDisconnect:10000,timeLimits:false},
  cams:{active:true,audio:1,video:1,minimalTimeOfUsingSlot:20000,timeBeforeForceUserToDisconnect:10000,timeLimits:false},
  old:{active:true,audio:1,video:1,minimalTimeOfUsingSlot:20000,timeBeforeForceUserToDisconnect:10000},
  strings:{active:true,audio:'2',video:'3',minimalTimeOfUsingSlot:'20000',timeBeforeForceUserToDisconnect:'10000',timeLimits:false}
};
const Q={Config:{get:(key,d)=>d},plugins:{Media:{WebRTC:{}},Streams:{fetchOne:(u,p,n,cb)=>cb(null,{getAttribute:(k,d)=>k==='limits'?{...roomLimits[n.split('/')[2]]}:d})}}};
const sockets=new Map(),events=[],prefix='Media/webrtc/';
const target=id=>({emit:(event,payload)=>sockets.get(id)?.emit(event,payload)});
const ns={to:target,in:()=>({fetchSockets:async()=>[...sockets.values()].filter(s=>s.connected)})},io={of:()=>ns};
const mod={exports:{}};
vm.runInNewContext(fs.readFileSync(filename,'utf8'),{module:mod,require:n=>n==='Q'?Q:localRequire(n),console:{log(){},error:console.error},setTimeout,clearTimeout,Date,process},{filename});
async function join(id,key){const emitter=new EventEmitter();const s={id,socketSid:id,username:id+'\t1',roomPublisherId:'host',roomId:key,connected:true,adapter:{rooms:{}},limitedAtomic:false,access:{permissions:['mic','camera','screen']},on:(...a)=>emitter.on(...a),removeListener:(...a)=>emitter.removeListener(...a),receive:(...a)=>emitter.emit(...a),emit:(event,payload)=>events.push({id,event,payload}),to:target,broadcast:{to:()=>({emit(){}})},disconnect(){if(!s.connected)return;s.connected=false;emitter.emit('disconnect');}};sockets.set(id,s);await mod.exports(s,io).init(s,io,'host_'+key,{});return s;}
const answer=(s,event)=>events.filter(e=>e.id===s.id&&e.event===prefix+event&&e.payload?.answerValue===true).at(-1)?.payload;
const got=(s,event)=>events.filter(e=>e.id===s.id&&e.event===prefix+event);
test('mesh rooms: a stored timeLimits:false is ignored, holders are forced off after the set time',async()=>{try{
 // timeLimits:false saved by the old settings form: the holder still gets a force-off timer
 const a=await join('a','off'),b=await join('b','off');
 a.receive(prefix+'canITurnMicOn');assert(answer(a,'canITurnMicOn'),'a gets the free slot');
 b.receive(prefix+'canITurnMicOn');assert(!answer(b,'canITurnMicOn'));
 assert.equal(a.webrtcRoom.limits.timeLimits,true,'stored false is ignored');
 assert(a.webrtcParticipant.micRequestCountdown.timer,'the holder gets a force-off timer');
 assert.equal(typeof got(b,'requestMic').at(-1).payload.waitingTime,'number');

 // camera, the same
 const d=await join('d','cams'),e=await join('e','cams');
 d.receive(prefix+'canITurnCameraOn');assert(answer(d,'canITurnCameraOn'));
 e.receive(prefix+'canITurnCameraOn');assert(!answer(e,'canITurnCameraOn'));
 assert(d.webrtcParticipant.cameraRequestCountdown.timer,'the camera holder gets a force-off timer');

 // a room saved without the field: the same
 const f=await join('f','old'),g=await join('g','old');
 f.receive(prefix+'canITurnMicOn');g.receive(prefix+'canITurnMicOn');
 assert(f.webrtcParticipant.micRequestCountdown.timer,'old rooms: the holder gets a force-off timer');
 assert.equal(typeof got(g,'requestMic').at(-1).payload.waitingTime,'number');

 // numbers saved as strings by the old settings form are read as numbers
 const h=await join('h','strings');assert.equal(h.webrtcRoom.limits.audio,2);assert.equal(h.webrtcRoom.limits.video,3);assert.equal(h.webrtcRoom.limits.timeLimits,true);
}finally{for(const s of sockets.values())s.disconnect();await new Promise(r=>setImmediate(r));for(const room of Q.plugins.Media.WebRTC.roomsWithLimits||[])clearTimeout(room.removeTimer);}});
