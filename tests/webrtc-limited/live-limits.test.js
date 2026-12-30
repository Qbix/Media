'use strict';
// Slot counts changed by the host during a Limited-mode call (Media/webrtc/updateLimits).
const {test}=require('node:test');const assert=require('node:assert/strict');
const atomic=require('../../classes/Media/WebRTC/limitedAtomic');
const {attach}=require('../../classes/Media/WebRTC/limitedShadow');
const {LimitedScreens}=require('../../classes/Media/WebRTC/limitedScreens');
const MIC='canITurnMicOn',BOTH='canITurnCameraAndMicOn';

function fixture(audio,video,n){let now=1000,scheduled=null;const people=[],events=[];
    const room={limits:{active:true,audio,video,minimalTimeOfUsingSlot:20000,timeBeforeForceUserToDisconnect:10000},micRequestsQueue:[],cameraRequestsQueue:[],getParticipants:()=>people};
    const a=new atomic.AtomicAllocator(room,{now:()=>now,schedule:(fn,ms)=>(scheduled={fn,at:now+ms}),cancel:()=>{scheduled=null;}});
    class Track{constructor(kind){this.kind=kind;this.createdTime=now;}}
    const sockets=[];
    for(let i=0;i<n;i++){
        const p={id:'p'+i,sid:'p'+i,tracks:[],micRequestCountdown:{},cameraRequestCountdown:{},
            audioTracks(){return this.tracks.filter(t=>t.kind==='audio');},
            videoTracks(real){return this.tracks.filter(t=>t.kind==='video'||(!real&&t.kind==='videoavatar'));},
            avatarTracks(){return this.tracks.filter(t=>t.kind==='videoavatar');}};
        people.push(p);
        const socket={id:p.id,webrtcParticipant:p,webrtcRoom:room,limitedAtomic:true,access:{permissions:['mic','camera','screen']},emit:(event,payload)=>events.push({sid:p.id,event,payload})};
        sockets.push(socket);a.admit(socket,Track);
    }
    const kinds=i=>people[i].tracks.map(t=>t.kind).sort().join('+');
    const sent=(i,event)=>events.filter(e=>e.sid===people[i].id&&e.event==='Media/webrtc/'+event);
    // what the Node updateLimits handler does
    const setLimits=(audio,video,screen=video)=>{room.limits={...room.limits,audio,video,screen};return a.setLimits({audio,video,screen});};
    return {a,room,people,sockets,events,kinds,sent,setLimits,tick:ms=>{now+=ms;},close:()=>a.close()};
}

test('more slots during the call: the person waiting gets on stage at once, nobody is turned off',()=>{
    const f=fixture(1,1,3);
    try{
        f.req=(i,k)=>f.a.request(f.people[i],k);
        f.req(0,BOTH);f.tick(1000);f.req(1,BOTH);
        assert.equal(f.kinds(0),'audio+video');assert.equal(f.kinds(1),'');assert.equal(f.a.queue.size,1);
        assert.equal(f.setLimits(2,2),true);
        assert.equal(f.kinds(0),'audio+video');assert.equal(f.kinds(1),'audio+video');
        assert.equal(f.a.queue.size,0);assert.equal(f.a.suspended,false);
        assert.equal(f.sent(0,'forceTurnMicOff').length+f.sent(0,'forceTurnCameraOff').length,0);
        assert.equal(f.sent(1,BOTH).at(-1).payload.answerValue,true);
    }finally{f.close();}
});

test('fewer slots during the call: the newest holder is turned off, the earlier one keeps the slots',()=>{
    const f=fixture(2,2,3);
    try{
        f.a.request(f.people[0],BOTH);f.tick(1000);f.a.request(f.people[1],BOTH);
        assert.equal(f.kinds(0),'audio+video');assert.equal(f.kinds(1),'audio+video');
        assert.equal(f.setLimits(1,1),true);
        assert.equal(f.kinds(0),'audio+video');assert.equal(f.kinds(1),'');
        assert.equal(f.sent(1,'forceTurnMicOff').length,1);assert.equal(f.sent(1,'forceTurnCameraOff').length,1);
        assert.equal(f.sent(0,'forceTurnMicOff').length,0);
        assert.equal(f.a.suspended,false);assert.deepEqual(f.a.usage(),{audio:1,video:1});
    }finally{f.close();}
});

test('fewer audio slots only: a camera-only holder keeps the camera; a speaker loses audio and avatar',()=>{
    const f=fixture(2,3,3);
    try{
        f.a.request(f.people[0],'canITurnCameraOn');f.tick(1000);
        f.a.request(f.people[1],MIC);f.tick(1000);
        f.a.request(f.people[2],MIC);
        assert.equal(f.kinds(1),'audio+videoavatar');assert.equal(f.kinds(2),'audio+videoavatar');
        assert.equal(f.setLimits(1,3),true);
        assert.equal(f.kinds(0),'video');assert.equal(f.kinds(1),'audio+videoavatar');assert.equal(f.kinds(2),'');
        assert.deepEqual(f.a.usage(),{audio:1,video:2});
    }finally{f.close();}
});

test('invalid counts are refused and change nothing',()=>{
    const f=fixture(2,2,2);
    try{
        f.a.request(f.people[0],BOTH);
        assert.equal(f.a.setLimits({audio:-1,video:2,screen:2}),false);
        assert.equal(f.a.setLimits({audio:1.5,video:2,screen:2}),false);
        assert.deepEqual(f.a.limits,{audio:2,video:2});assert.equal(f.kinds(0),'audio+video');
    }finally{f.close();}
});

test('fewer screen slots: the newest screen share is stopped',()=>{
    let now=1000;const statuses=[];
    const room={limits:{active:true,minimalTimeOfUsingSlot:20000,timeBeforeForceUserToDisconnect:10000}};
    const s=new LimitedScreens({limit:2,room,now:()=>now,schedule:()=>null,cancel:()=>{},send:(p,e,m)=>statuses.push([p.id,m.state]),changed:()=>{},allowed:()=>true});
    const a={id:'a'},b={id:'b'};
    s.request(a,'ra');now+=1000;s.request(b,'rb');
    assert.equal(s.grants.size,2);
    assert.equal(s.setLimit(1),true);
    assert.deepEqual([...s.grants.keys()].map(p=>p.id),['a']);
    assert.deepEqual(statuses.at(-1),['b','revoked']);
    s.close();
});

test('routing follows the new counts instead of suspending the room',()=>{
    const f=fixture(1,1,2);f.close();
    const room=f.room,reports=[],snapshots=[];let shadow=null,a=null;
    // as on the server: the allocator is registered for the room, then the routing is attached
    class Track{constructor(kind){this.kind=kind;this.createdTime=Date.now();}}
    try{
        for(const s of f.sockets){a=atomic.admit(s,Track);shadow=attach(room,s.id,s.access,r=>reports.push(r),{emit:(sid,event,m)=>snapshots.push(m)});}
        const setLimits=(audio,video)=>{room.limits={...room.limits,audio,video,screen:video};return a.setLimits({audio,video,screen:video});};
        a.request(f.people[0],BOTH);shadow.sample();
        assert.equal(reports.at(-1).status,'valid');assert.equal(shadow.topology.audioLimit,1);
        a.request(f.people[1],BOTH);
        assert.equal(setLimits(2,2),true);shadow.sample();
        assert.equal(reports.at(-1).status,'valid');
        assert.equal(shadow.topology.audioLimit,2);assert.equal(shadow.topology.videoLimit,2);assert.equal(shadow.topology.screenLimit,2);
        assert.deepEqual([...shadow.topology.grants.keys()].sort(),['p0','p1']);
        assert.equal(snapshots.at(-1).screenLimit,2);
        f.people[1].tracks.forEach(t=>{t.createdTime+=1;}); //p1 got the slots later
        assert.equal(setLimits(1,1),true);shadow.sample();
        assert.equal(reports.at(-1).status,'valid');assert.deepEqual([...shadow.topology.grants.keys()],['p0']);
    }finally{shadow?.close();a?.close();}
});
