'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const hooks=require('../../classes/Media/WebRTC/limitedAllocatorHooks');
const {LimitedShadow}=require('../../classes/Media/WebRTC/limitedShadow');
const {transform,handlers}=require('./instrument-allocator.cjs');
test('observer runs synchronously after mutation, preserves receiver, return and exception',()=>{
    const room={},socket={webrtcRoom:room},calls=[];const stop=hooks.subscribe(room,()=>calls.push(room.value));
    const receiver={value:42};const fn=hooks.wrap(socket,function(x){assert.equal(this,receiver);room.value=x;return this.value;});
    assert.equal(fn.call(receiver,7),42);assert.deepEqual(calls,[7]);
    const err=Error('original');assert.throws(hooks.wrap(socket,()=>{room.value=8;throw err;}),e=>e===err);assert.deepEqual(calls,[7,8]);stop();hooks.changed(room);assert.deepEqual(calls,[7,8]);
});
test('observer failures isolated and rooms independent',()=>{const a={},b={};let count=0;const x=hooks.subscribe(a,()=>{throw Error('diagnostic');});const y=hooks.subscribe(a,()=>count++);const z=hooks.subscribe(b,()=>count+=100);hooks.changed(a);assert.equal(count,1);x();y();z();});
test('instrumentation refuses missing or duplicate anchors and preserves native timer shape',()=>{
    const source=["const Q = require('Q');",'socket.webrtcRoom.addParticipant(socket.webrtcParticipant);',...handlers.map(n=>`socket.on('event', ${n});`),...Array.from({length:13},(_,i)=>`p${i}.micRequestCountdown.timer = setTimeout(function () {}, 100);`)].join('\n');
    const out=transform(source);assert.equal((out.match(/limitedAllocatorHooks.wrap/g)||[]).length,11);assert.equal((out.match(/limitedHandoffClock.schedule/g)||[]).length,13);assert.throws(()=>transform(out));assert.throws(()=>transform(source.replace("socket.on('event', onDisconnect);",'')));assert.throws(()=>transform(source+'\nsocket.on(\'event\', onDisconnect);'));
});
test('instrumented room shadow observes handoff immediately and unsubscribes on close',()=>{
    const ps=['A','B'].map(id=>({id,tracks:[],audioTracks(){return this.tracks;},videoTracks(){return [];},micRequestCountdown:{},cameraRequestCountdown:{}}));const room={limits:{active:true,audio:1,video:1},getParticipants:()=>ps,micRequestsQueue:[],cameraRequestsQueue:[]};hooks.mark(room);const reports=[];const shadow=new LimitedShadow(room,{report:r=>reports.push(r)});try{for(const p of ps)shadow.add(p.id,{permissions:['mic']});const socket={webrtcRoom:room};hooks.wrap(socket,()=>{ps[0].tracks=['audio'];})();assert.deepEqual([...shadow.topology.grants.keys()],['A']);hooks.wrap(socket,()=>{ps[0].tracks=[];ps[1].tracks=['audio'];})();assert.deepEqual([...shadow.topology.grants.keys()],['B']);shadow.close();const n=reports.length;hooks.changed(room);assert.equal(reports.length,n);}finally{shadow.close();}
});
test('generation installer transforms all grant and force sites and keeps legacy listener identity',()=>{
    const base=["const Q = require('Q');",'function fixture(socket) {','socket.webrtcRoom.addParticipant(socket.webrtcParticipant);',...handlers.map(n=>`socket.on('event', ${n});`),...handlers.map(n=>`socket.removeListener('event', ${n});`),...Array.from({length:13},(_,i)=>`p${i}.micRequestCountdown.timer = setTimeout(function () {}, 100);`),
        'function canITurnCameraAndMicOn() {}','function canITurnMicOn() {}','function onMicDisabled() {}','function onDisconnect() {}','socket.unsubscribeLimitsHandlers = function () {};',
        'function giveAudioSlotToNextUser() { let firstUserInQueue = socket.webrtcRoom.micRequestsQueue[socket.webrtcRoom.micRequestsQueue.length - 1]; }',
        'function recalculateAllMicTimers(timeDiff) { let newWaitingTime = (waitingTime - timePassed) - timeDiff; }',
        ...Array.from({length:10},()=>"socket.to(p.id).emit('Media/webrtc/canITurnMicOn', { answerValue: true });"),...Array.from({length:7},()=>"socket.to(p.id).emit('Media/webrtc/forceTurnMicOff');"),'}'].join('\n');
    const out=transform(base,true);assert.equal((out.match(/limitedMicQueue.grantFields/g)||[]).length,10);assert.equal((out.match(/limitedMicQueue.emitForce/g)||[]).length,7);assert.equal((out.match(/limitedMicQueue.clientRelease\(socket, onMicDisabled\)/g)||[]).length,2);assert.doesNotThrow(()=>new (require('node:vm').Script)(out));
    assert.throws(()=>transform(base.replace("socket.to(p.id).emit('Media/webrtc/forceTurnMicOff');",''),true),/generation anchors/);
});
