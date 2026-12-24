'use strict';
// Ordinary (mesh) rooms without time limits (limits.timeLimits === false): runs the actual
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
test('mesh rooms without time limits queue requests FIFO and never force anyone off',async()=>{try{
 // mesh room, time limits off: mic
 const a=await join('a','off'),b=await join('b','off'),c=await join('c','off');
 a.receive(prefix+'canITurnMicOn');assert(answer(a,'canITurnMicOn'),'a gets the free slot');
 b.receive(prefix+'canITurnMicOn');c.receive(prefix+'canITurnMicOn');
 assert(!answer(b,'canITurnMicOn'));assert(!answer(c,'canITurnMicOn'));
 assert.equal(a.webrtcParticipant.micRequestCountdown.timer??null,null,'no force-off timer on the holder');
 assert.equal(a.webrtcParticipant.cameraRequestCountdown.timer??null,null);
 const waits=got(b,'requestMic').concat(got(c,'requestMic')).map(e=>e.payload.waitingTime);
 assert(waits.length>0&&waits.every(w=>w===null),'unknown waiting time: '+JSON.stringify(waits));
 assert.equal(got(a,'forceTurnMicOff').length,0);
 a.receive(prefix+'micDisabled');
 assert(answer(b,'canITurnMicOn'),'freed slot goes to the first in the queue (b)');assert(!answer(c,'canITurnMicOn'));
 assert.equal(answer(b,'canITurnMicOn').timeProvided??null,null,'no countdown for the new holder');
 b.receive(prefix+'micDisabled'); assert(answer(c,"canITurnMicOn"));

 // mesh room, time limits off: camera; the first queued camera request used to be dropped
 const d=await join('d','cams'),e=await join('e','cams');
 d.receive(prefix+'canITurnCameraOn');assert(answer(d,'canITurnCameraOn'));
 e.receive(prefix+'canITurnCameraOn');assert(!answer(e,'canITurnCameraOn'));
 assert.equal(d.webrtcRoom.cameraRequestsQueue.length,1,'first camera request is queued');
 assert.equal(got(d,'forceTurnCameraOff').length,0);
 d.receive(prefix+'cameraDisabled');assert(answer(e,'canITurnCameraOn'),'queued camera request gets the freed slot');

 // a room saved before the setting existed keeps time limits (force-off timer on the holder)
 const f=await join('f','old'),g=await join('g','old');
 f.receive(prefix+'canITurnMicOn');g.receive(prefix+'canITurnMicOn');
 assert(f.webrtcParticipant.micRequestCountdown.timer,'old rooms: the holder gets a force-off timer');
 assert.equal(typeof got(g,'requestMic').at(-1).payload.waitingTime,'number');

 // numbers saved as strings by the old settings form are read as numbers
 const h=await join('h','strings');assert.equal(h.webrtcRoom.limits.audio,2);assert.equal(h.webrtcRoom.limits.video,3);assert.equal(h.webrtcRoom.limits.timeLimits,false);
}finally{for(const s of sockets.values())s.disconnect();await new Promise(r=>setImmediate(r));for(const room of Q.plugins.Media.WebRTC.roomsWithLimits||[])clearTimeout(room.removeTimer);}});
