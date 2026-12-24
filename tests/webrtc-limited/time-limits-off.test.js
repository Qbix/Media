'use strict';
// limits.timeLimits === false: slot counts apply, but nobody is made to give a slot away.
// Requests wait until a holder releases a slot. Rooms without the field keep time limits.
const {test}=require('node:test');const assert=require('node:assert/strict');
const atomic=require('../../classes/Media/WebRTC/limitedAtomic');
const {LimitedScreens}=require('../../classes/Media/WebRTC/limitedScreens');
const admission=require('../../classes/Media/WebRTC/limitedAdmission');
const MIC='canITurnMicOn',CAM='canITurnCameraOn',BOTH='canITurnCameraAndMicOn';

function fixture(audio,video,n,timeLimits){let now=1000,scheduled=null;const people=[],events=[];
    const limits={active:true,audio,video,minimalTimeOfUsingSlot:20000,timeBeforeForceUserToDisconnect:10000};
    if(timeLimits!==undefined)limits.timeLimits=timeLimits;
    const room={limits,micRequestsQueue:[],cameraRequestsQueue:[],getParticipants:()=>people};
    const a=new atomic.AtomicAllocator(room,{now:()=>now,schedule:(fn,ms)=>(scheduled={fn,at:now+ms}),cancel:()=>{scheduled=null;}});
    class Track{constructor(kind){this.kind=kind;this.createdTime=now;}}
    for(let i=0;i<n;i++){const p={id:'p'+i,sid:'p'+i,tracks:[],micRequestCountdown:{},cameraRequestCountdown:{},audioTracks(){return this.tracks.filter(t=>t.kind==='audio');},videoTracks(real){return this.tracks.filter(t=>t.kind==='video'||(!real&&t.kind==='videoavatar'));},avatarTracks(){return this.tracks.filter(t=>t.kind==='videoavatar');}};people.push(p);
        a.admit({id:p.id,webrtcParticipant:p,webrtcRoom:room,limitedAtomic:true,access:{permissions:['mic','camera']},emit:(event,payload)=>events.push({sid:p.id,event,payload})},Track);}
    const req=(i,k)=>a.request(people[i],k);
    const answer=(i,k)=>events.filter(e=>e.sid===people[i].id&&e.event==='Media/webrtc/'+k&&e.payload.answerValue===true).at(-1)?.payload;
    const forced=()=>events.filter(e=>/forceTurn(Mic|Camera)Off/.test(e.event));
    const advance=to=>{let steps=0;while(scheduled&&scheduled.at<=to){assert(++steps<1000);now=scheduled.at;const f=scheduled.fn;scheduled=null;f();}now=to;};
    return {a,room,people,events,req,answer,forced,advance};
}

test('time limits off: a full room queues mic requests and never forces anyone off',()=>{const f=fixture(1,1,3,false);try{
    f.req(0,MIC);assert(f.answer(0,MIC));
    f.req(1,MIC);f.req(2,MIC);
    assert(!f.answer(1,MIC));assert.equal(f.a.plans.size,0);assert.equal(f.a.state().reservations.length,0);
    f.advance(10*60*1000);
    assert.equal(f.forced().length,0);assert.deepEqual(f.a.state().grants.map(g=>g.sid),['p0']);
    const waits=f.events.filter(e=>e.event==='Media/webrtc/requestMic').map(e=>e.payload.waitingTime);
    assert(waits.length&&waits.every(w=>w===null),'waiting time is unknown');
    // the slot goes to whoever waited longest when the holder releases it
    f.a.disable(f.people[0],'audio',f.answer(0,MIC).audioGeneration);
    assert(f.answer(1,MIC));assert(!f.answer(2,MIC));
}finally{f.a.close();}});

test('time limits off: camera and combined requests wait for a free slot too',()=>{const f=fixture(2,2,4,false);try{
    f.req(0,BOTH);f.req(1,BOTH);f.req(2,CAM);f.req(3,MIC);
    f.advance(10*60*1000);
    assert.equal(f.forced().length,0);assert(!f.answer(2,CAM));assert(!f.answer(3,MIC));
    // turning only the camera off keeps the video slot (avatar), so nothing is freed yet
    f.a.disable(f.people[0],'video',f.answer(0,BOTH).videoGeneration);
    assert(!f.answer(2,CAM));
    // leaving frees mic and video: the first request in the queue (camera) gets the video slot,
    // the mic request still needs a video slot for its avatar and keeps waiting
    f.a.leave(f.people[0]);
    assert(f.answer(2,CAM));assert(!f.answer(3,MIC));
    assert.equal(f.forced().length,0);
}finally{f.a.close();}});

test('rooms saved before the setting existed keep time limits',()=>{const f=fixture(1,1,2,undefined);try{
    f.req(0,MIC);f.req(1,MIC);assert.equal(f.a.plans.size,1);f.advance(40000);assert(f.forced().length>0);assert(f.answer(1,MIC));
}finally{f.a.close();}});

test('time limits off: screen shares wait for a free screen slot without handoff or estimate',()=>{let now=1000,timer=null;const events=[],p=[0,1,2].map(i=>({id:'p'+i}));
    const s=new LimitedScreens({limit:1,room:{limits:{active:true,timeLimits:false,minimalTimeOfUsingSlot:20000,timeBeforeForceUserToDisconnect:10000}},now:()=>now,schedule:(fn,ms)=>(timer={fn,at:now+ms}),cancel:()=>{timer=null;},send:(x,event,m)=>events.push({p:x,event,...m}),changed(){},allowed:()=>true});
    try{s.request(p[0],'r0');s.request(p[1],'r1');assert(s.grants.has(p[0]));assert.equal(s.plans.size,0);assert.equal(timer,null);
        const queued=events.filter(e=>e.p===p[1]&&e.state==='queued').at(-1);assert.equal(queued.handoffAt,null);assert.equal(queued.estimatedAt,null);
        assert(!events.some(e=>e.state==='ending'||e.state==='revoked'));
        s.stop(p[0],'r0');assert(s.grants.has(p[1]));
    }finally{s.close();}});

test('admission reports the mode of a room in progress until everyone has left',()=>{const a=admission.forNamespace({});
    assert.equal(a.mode('room'),null);assert(a.claim('room','s1','mesh'));assert.equal(a.mode('room'),'mesh');
    assert(!a.claim('room','s2','limited'));assert(a.claim('room','s2','mesh'));
    a.release('room','s1');a.release('room','s2');assert.equal(a.mode('room'),null);assert(a.claim('room','s3','limited'));});
