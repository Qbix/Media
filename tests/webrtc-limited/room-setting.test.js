'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {EventEmitter}=require('node:events');
const dir=path.resolve(__dirname,'../../classes/Media/WebRTC');
const atomic=require(dir+'/limitedAtomic'),hooks=require(dir+'/limitedAllocatorHooks');
const prefix='Media/webrtc/';
// Exercise the actual signaling.js and allocator dispatcher against in-process
// Q/Socket.IO doubles. No claim of an authenticated network call.
function fixture({configured=false,limitedMode=true}={}){const screenLimit=null,direct=false,mesh=false,preserveDelay=false;const sockets=new Map(),people=[],events=[];const limits={active:true,audio:1,video:1,minimalTimeOfUsingSlot:20000,timeBeforeForceUserToDisconnect:10000,limitedMode};const room={limits,micRequestsQueue:[],cameraRequestsQueue:[],getParticipants:()=>people.filter(p=>p.online)};
 const ns={sockets,to(id){return {emit:(event,payload)=>sockets.get(id)?.emit(event,payload)};},in(key){return {fetchSockets:async()=>[...sockets.values()].filter(s=>s.rooms.has(key)),allSockets:async()=>new Set([...sockets.values()].filter(s=>s.rooms.has(key)).map(s=>s.id))};}};const io={of:()=>ns};
 const stream={getAttribute:(key,fallback)=>key==='limits'?(mesh?null:limits):fallback,testReadLevel:()=>true,testAdminLevel:()=>false,getAllPermissions:()=>['mic','camera','screen'],get:(_,d)=>d,fields:{publisherId:'host'},post:(u,m,cb)=>cb(),leave:(u,cb)=>cb(),setAttribute(){},save(){}};
 const Q={Config:{get:(key,d)=>key.at(-1)==='limitedStagePreserveDelay'?preserveDelay:((configured&&key.at(-1)==='limitedTestRooms')||((direct&&key.at(-1)==='limitedDirectRooms')))?['host_room']:d},plugins:{Media:{WebRTC:{}},Streams:{fetchOne:(u,p,n,cb)=>cb(null,stream),Access:{SELECT:()=>({where:()=>({limit:()=>({execute:cb=>cb(null,[])})})})},close(){}}}};
 class Track{constructor(kind){this.kind=kind;this.createdTime=Date.now();}}
 function limitsManager(s){return {init:async()=>{const p={id:s.id,sid:s.id,online:true,tracks:[],micRequestCountdown:{},cameraRequestCountdown:{},audioTracks(){return this.tracks.filter(t=>t.kind==='audio');},videoTracks(real){return this.tracks.filter(t=>t.kind==='video'||(!real&&t.kind==='videoavatar'));}};people.push(p);s.webrtcRoom=room;s.webrtcParticipant=p;s.limitedTrackConstructor=Track;hooks.mark(room);
 for(const [event,name] of [['canITurnMicOn','canITurnMicOn'],['canITurnCameraOn','canITurnCameraOn'],['canITurnCameraAndMicOn','canITurnCameraAndMicOn'],['micDisabled','onMicDisabled'],['cameraDisabled','onCameraDisabled']])s.on(prefix+event,hooks.wrap(s,atomic.wrap(s,name,Track,()=>assert.fail('legacy mutation'))));
 s.on('disconnect',hooks.wrap(s,atomic.wrap(s,'onDisconnect',Track,()=>{if(s.webrtcRoom)p.online=false;})));return limits;}};}
 const mod={exports:{}};vm.runInNewContext(fs.readFileSync(dir+'/signaling.js','utf8'),{module:mod,require:n=>n==='Q'?Q:n==='./limitsManager'?limitsManager:n==='./identity'?()=>true:require(path.resolve(dir,n)),console:{log(){}},process,setTimeout,clearTimeout});
 function socket(id){const handlers=new EventEmitter();const s={id,data:{},connected:true,rooms:new Set([id]),on:(...args)=>handlers.on(...args),receive:(...args)=>handlers.emit(...args),emit(event,payload,ack){events.push({id,event,payload,ack});},join:async (key,cb)=>{s.rooms.add(key);cb?.();},to:ns.to,disconnect(){if(!s.connected)return;s.connected=false;s.rooms.clear();handlers.emit('disconnect');}};s.broadcast={to:()=>({emit(){}})};sockets.set(id,s);mod.exports(s,io);return s;}
 const latest=(s,event)=>events.filter(e=>e.id===s.id&&e.event===prefix+event).at(-1);const flush=()=>new Promise(resolve=>setImmediate(resolve));
 async function join(s,protocol=5,ack=true,topology='limited'){s.receive(prefix+'joined',{username:s.id+'\t1',sid:s.id,room:'room',roomPublisher:'host',topology,limitedProtocol:protocol,info:{}});await flush();if(ack){latest(s,'joined')?.ack();await flush();}}
 return {socket,latest,join,flush,events,room,limits};}

// Limited mode turned on in the room's limits settings (limits.limitedMode), not in the config list.
test('room setting turns limited mode on for clients that send topology auto',async()=>{const f=fixture(),a=f.socket('a');try{await f.join(a,5,true,'auto');assert.equal(f.latest(a,'joined').payload.topology,'limited');assert(f.latest(a,'limitedTopology'));}finally{a.disconnect();await f.flush();}});
test('without the room setting or config entry the room is an ordinary mesh',async()=>{const f=fixture({limitedMode:false}),a=f.socket('a');try{await f.join(a,5,true,'auto');assert.equal(f.latest(a,'joined').payload.topology,'mesh');}finally{a.disconnect();await f.flush();}});
test('a room in progress keeps its mode; a changed setting applies after everyone has left',async()=>{const f=fixture({limitedMode:false}),a=f.socket('a'),b=f.socket('b'),c=f.socket('c');try{
  await f.join(a,5,true,'auto');assert.equal(f.latest(a,'joined').payload.topology,'mesh');
  f.limits.limitedMode=true;await f.join(b,5,true,'auto');assert(b.connected);assert.equal(f.latest(b,'joined').payload.topology,'mesh');
  a.disconnect();b.disconnect();await f.flush();
  await f.join(c,5,true,'auto');assert.equal(f.latest(c,'joined').payload.topology,'limited');
}finally{a.disconnect();b.disconnect();c.disconnect();await f.flush();}});
test('a limited room in progress stays limited when the setting is turned off',async()=>{const f=fixture(),a=f.socket('a'),b=f.socket('b');try{
  await f.join(a,5,true,'auto');f.limits.limitedMode=false;await f.join(b,5,true,'auto');assert.equal(f.latest(b,'joined').payload.topology,'limited');
}finally{a.disconnect();b.disconnect();await f.flush();}});
