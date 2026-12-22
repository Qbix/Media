'use strict';
// Execute the actual pinned WebcastServer with Q/Socket.IO service doubles.
// No real Qbix authentication or media sockets are claimed by this harness.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events'),{blob}=require('./install.cjs'),transforms=require('./instrument-webcast.cjs');
const dir=path.resolve(__dirname,'../../classes/Media/WebRTC'),filename=path.resolve(process.argv[2]||dir+'/WebcastServer.js');
const source=fs.readFileSync(filename);assert.equal(blob(source),'39c1bfba7da7be7564a10e9711b4ec038012a2ef','Supply the original pinned WebcastServer');
const tree=require(dir+'/WebcastTree');
const prefix='Media/broadcast/',events=[],sockets=new Map(),ns=new EventEmitter();
ns.to=id=>({emit:(event,payload)=>events.push({id,event,payload})});
const Q={require:()=>({}),plugins:{Streams:{},Media:{WebRTC:{}}}};
const io={of:()=>ns},mod={exports:{}};const log=()=>{};log.register=()=>log;
vm.runInNewContext(transforms.server(source.toString('utf8')),{module:mod,require:n=>n==='Q'?Q:n==='./WebcastTree'?tree:assert.fail(n),console:{log,warn:log,error:console.error},process,setTimeout,clearTimeout},{filename});
mod.exports({io});
function join(id,role){const emitter=new EventEmitter(),s={id,adapter:{rooms:{}},on:(...args)=>emitter.on(...args),receive:(...args)=>emitter.emit(...args),join(){},to:ns.to,broadcast:{to:()=>({emit:(event,payload)=>events.push({id:'room',event,payload})})}};sockets.set(id,s);ns.emit('connection',s);s.receive(prefix+'joined',{role,room:'room',roomPublisher:'host',info:{browserName:'Chrome',browserVersion:120}});return s;}
function verify(room){const root=room.publisherParticipant,people=room.participants;let depth=0;for(const p of people){assert(p.receivers.length<=3);if(p===root){assert.equal(p.donors.length,0);continue;}assert.equal(p.donors.length,1);let cur=p,seen=new Set();while(cur!==root){assert(!seen.has(cur));seen.add(cur);cur=cur.donors[0];assert(cur&&people.includes(cur));}depth=Math.max(depth,seen.size);}return depth;}
for(let i=0;i<40;i++)join('r'+i,'receiver');assert.equal(events.filter(e=>e.event===prefix+'participantConnected').length,0);
const pub=join('pub','publisher'),room=pub.broadcastParticipant.room;assert.equal(room.participants.length,41);assert(verify(room)<=4);assert.equal(events.filter(e=>e.event===prefix+'participantConnected').length,40);
const before=new Map(room.participants.filter(p=>p.role==='receiver').map(p=>[p.id,p.donors[0].id]));join('extra','receiver');for(const p of room.participants)if(before.has(p.id))assert.equal(p.donors[0].id,before.get(p.id));
const donor=pub.broadcastParticipant.receivers[0];sockets.get(donor.id).receive('disconnect');assert(!room.participants.includes(donor));assert(verify(room)<=6);assert(events.some(e=>e.event===prefix+'participantDisconnected'&&e.payload===donor.id));
const r=room.participants.find(p=>p.role==='receiver');sockets.get(r.id).receive(prefix+'relayStats',{rttMs:30,bitrate:1000000});assert.equal(r.relayQuality.bitrate,1000000);
console.log('PASS pinned WebcastServer: receiver-first join, balanced 41-member broadcast, stable join, donor departure repair, legacy events and advisory relay report');
