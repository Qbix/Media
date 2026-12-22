'use strict';
const {randomUUID}=require('node:crypto');
// Only enabled for explicitly admitted limited test rooms.
function enabled(socket) { return socket.limitedMicQueue === true; }
function pending(room,p) { return room.micRequestsQueue.some(q=>q.participant===p) || room.cameraRequestsQueue.some(q=>q.participant===p && (q.requestType==='canITurnMicOn'||q.requestType==='canITurnCameraAndMicOn'||q.linkedToParallelAudioRequest)); }
function duplicate(socket) { const p=socket.webrtcParticipant; return enabled(socket)&&socket.webrtcRoom&&p&&(p.audioTracks().length>0||pending(socket.webrtcRoom,p)); }
function next(room) {
    const online=new Set(room.getParticipants());
    const eligible=room.micRequestsQueue.filter(q=>online.has(q.participant)&&!q.participant.audioTracks().length);
    return eligible.find(q=>!q.userThatWillGiveSlot)||eligible[0];
}
function hasCapacity(room) { return room.getParticipants().reduce((n,p)=>n+p.audioTracks().length,0)<room.limits.audio; }
// Estimate only independent audio requests. Coupled camera/avatar requests
// retain the legacy estimate because their actual grant needs both resources.
function estimate(room, now=Date.now()) {
    const {deadline}=require('./limitedHandoffClock');
    const people=room.getParticipants(), online=new Set(people);
    const n=room.limits.audio, duration=room.limits.minimalTimeOfUsingSlot;
    if(!Number.isSafeInteger(n)||n<1||!Number.isFinite(duration)||duration<0)return new Map();
    if(room.cameraRequestsQueue.length)return new Map();
    const lanes=[], result=new Map();
    for(const p of people){
        if(!p.audioTracks().length)continue;
        const c=p.micRequestCountdown, item=c?.queueItem, at=deadline(c?.timer);
        if(!item||!room.micRequestsQueue.includes(item)||!online.has(item.participant)||!Number.isFinite(at))return new Map();
        const end=Math.max(now,at);result.set(item,end-now);lanes.push(end+duration);
    }
    if(lanes.length>n)return new Map();
    while(lanes.length<n)lanes.push(now);
    for(const item of room.micRequestsQueue){
        if(!online.has(item.participant)||result.has(item)||item.participant.audioTracks().length)continue;
        if(item.userThatWillGiveSlot)return new Map();
        let i=0;for(let j=1;j<lanes.length;j++)if(lanes[j]<lanes[i])i=j;
        result.set(item,lanes[i]-now);lanes[i]+=duration;
    }
    return result;
}
// Reuse the original allocator release transaction only for independent audio.
// Coupled camera/avatar allocations need their own atomic release transaction.
function beforeDisconnect(socket, release) {
    const room=socket.webrtcRoom,p=socket.webrtcParticipant;
    if(!enabled(socket)||!room||!p||p.id!==socket.id||!room.getParticipants().includes(p))return false;
    if(p.avatarTracks().length){if(!validAvatarPair(room,p))return false;release();return true;}
    if(room.cameraRequestsQueue.length)return false;
    if(room.micRequestsQueue.some(q=>q.participant===p))return false;
    const c=p.micRequestCountdown;
    if(c?.queueItem && (!room.micRequestsQueue.includes(c.queueItem)||!room.getParticipants().includes(c.queueItem.participant)||c.userWhoRequested!==c.queueItem.participant||c.queueItem.participant.audioTracks().length))return false;
    if(!p.audioTracks().length)return false;
    release();return true;
}
// Register the original release transaction, not a second allocator. Weak keys
// keep disconnected participants and their sockets collectible.
const releases=new WeakMap();
const running=new WeakSet();
function register(socket,release){
    if(enabled(socket)&&socket.webrtcParticipant)releases.set(socket.webrtcParticipant,{socket,release});
}
function unregister(socket){const p=socket.webrtcParticipant;if(releases.get(p)?.socket===socket)releases.delete(p);}
function idleRelease(socket){const p=socket.webrtcParticipant;return enabled(socket)&&p&&!p.audioTracks().length&&!p.avatarTracks().length;}
// A mic+avatar consumes two allocator resources. Reuse the original atomic
// paired transaction only when both queue entries and the next pair agree.
function pairItems(room,p){
    const a=p.micRequestCountdown,v=p.cameraRequestCountdown;
    if(p.audioTracks().length!==1||p.avatarTracks().length!==1||p.videoTracks?.(true)?.length||pending(room,p)||!a?.queueItem||!v?.queueItem)return null;
    const ai=a.queueItem,vi=v.queueItem;
    if(ai.participant!==vi.participant||a.userWhoRequested!==ai.participant||v.userWhoRequested!==vi.participant||ai.userThatWillGiveSlot!==p||vi.userThatWillGiveSlot!==p||ai.requestType!==vi.requestType||!['canITurnMicOn','canITurnCameraAndMicOn'].includes(ai.requestType))return null;
    return {a,v,ai,vi,recipient:ai.participant};
}
function emptyRecipient(p){return p&&!p.audioTracks().length&&!p.avatarTracks?.().length&&!p.videoTracks?.(true)?.length;}
function nextPair(room){
    const a=room.micRequestsQueue.find(q=>!q.userThatWillGiveSlot),v=room.cameraRequestsQueue.find(q=>!q.userThatWillGiveSlot);
    if(!a&&!v)return {empty:true};
    if(!a||!v||a.participant!==v.participant||a.requestType!==v.requestType||!['canITurnMicOn','canITurnCameraAndMicOn'].includes(a.requestType)||!room.getParticipants().includes(a.participant)||!emptyRecipient(a.participant))return null;
    return {a,v};
}
function validAvatarPair(room,p){
    const pair=pairItems(room,p);if(!pair)return false;
    return room.micRequestsQueue.includes(pair.ai)&&room.cameraRequestsQueue.includes(pair.vi)&&room.getParticipants().includes(pair.recipient)&&emptyRecipient(pair.recipient)&&!!nextPair(room);
}
function reconcileAvatar(room,p,entry,now,deadline){
    const pair=pairItems(room,p);if(!pair)return 0;
    const {a,v,ai,vi,recipient}=pair;
    const at=deadline(a.timer);
    if(!Number.isFinite(at))return 0;
    if(!room.getParticipants().includes(recipient)||!room.micRequestsQueue.includes(ai)||!room.cameraRequestsQueue.includes(vi)){
        // Do not remove a live request for only one resource; let legacy
        // cancellation handle mixed camera/microphone cases.
        if(room.getParticipants().includes(recipient))return 0;
        for(const [queue,item] of [[room.micRequestsQueue,ai],[room.cameraRequestsQueue,vi]]){const i=queue.indexOf(item);if(i>=0)queue.splice(i,1);}
        const next=nextPair(room);
        if(next&&!next.empty){
            for(const [c,item] of [[a,next.a],[v,next.v]]){item.userThatWillGiveSlot=p;item.timeAdded=now;item.waitingTime=Math.max(0,at-now);c.queueItem=item;c.userWhoRequested=item.participant;}
            next.a.linkedToParallelVideoRequest=next.v;next.v.linkedToParallelAudioRequest=next.a;
        }else{
            for(const c of [a,v]){clearTimeout(c.timer);c.timer=null;c.queueItem=null;c.userWhoRequested=null;}
            entry.socket.emit('Media/webrtc/cancelForceTurnMicOffTimer');entry.socket.emit('Media/webrtc/cancelForceTurnCameraOffTimer');return 0;
        }
    }
    if(now>=at+5000&&validAvatarPair(room,p)){entry.release();return 1;}
    return 0;
}
function reconcile(room, now=Date.now()){
    if(running.has(room))return 0;
    running.add(room);let released=0;
    try{
        const {deadline}=require('./limitedHandoffClock');
        for(const p of room.getParticipants()){
            const entry=releases.get(p), c=p.micRequestCountdown;
            if(!entry||!enabled(entry.socket)||entry.socket.webrtcRoom!==room||!p.audioTracks().length||pending(room,p)||!c?.queueItem)continue;
            if(p.avatarTracks().length){released+=reconcileAvatar(room,p,entry,now,deadline);continue;}
            if(room.cameraRequestsQueue.length)continue;
            const online=new Set(room.getParticipants()), item=c.queueItem;
            if(!room.micRequestsQueue.includes(item)||!online.has(item.participant)||item.participant.audioTracks().length){
                // Only independent reservations: never alter linked video requests.
                if(item.linkedToParallelVideoRequest||item.requestType!=='canITurnMicOn')continue;
                if(room.micRequestsQueue.includes(item))room.micRequestsQueue.splice(room.micRequestsQueue.indexOf(item),1);
                const replacement=room.micRequestsQueue.find(q=>online.has(q.participant)&&!q.participant.audioTracks().length&&!q.userThatWillGiveSlot&&!q.linkedToParallelVideoRequest&&q.requestType==='canITurnMicOn');
                if(replacement&&Number.isFinite(deadline(c.timer))){
                    replacement.timeAdded=now;replacement.waitingTime=Math.max(0,deadline(c.timer)-now);
                    replacement.userThatWillGiveSlot=p;c.queueItem=replacement;c.userWhoRequested=replacement.participant;
                }else{
                    clearTimeout(c.timer);c.timer=null;c.queueItem=null;c.userWhoRequested=null;
                    entry.socket.emit('Media/webrtc/cancelForceTurnMicOffTimer');continue;
                }
            }
            const at=deadline(c.timer), current=c.queueItem;
            if(!Number.isFinite(at)||now<at+5000||current.linkedToParallelVideoRequest||current.requestType!=='canITurnMicOn'||c.userWhoRequested!==current.participant||current.userThatWillGiveSlot!==p)continue;
            // The original transaction handles track removal, queue transfer,
            // timer cleanup and notifications. A late client ack is a no-op.
            entry.release();released++;
        }
        return released;
    }finally{running.delete(room);}
}
// The generation belongs to the allocator Track object, not the socket or
// participant. Reacquiring a microphone creates a new generation.
const generations=new WeakMap(),issued=new WeakSet(),clientWrappers=new WeakMap();
function audioTrack(p){const tracks=p?.audioTracks?.();const t=tracks?.length===1?tracks[0]:null;return t&&typeof t==='object'?t:null;}
function generation(p){const t=audioTrack(p);if(!t)return null;if(!generations.has(t))generations.set(t,randomUUID());return generations.get(t);}
function grantFields(socket,p){if(!enabled(socket))return {};const t=audioTrack(p);if(!t)return {};issued.add(t);return {audioGeneration:generation(p)};}
function emitForce(socket,p){const target=socket.to(p.id);if(enabled(socket))target.emit('Media/webrtc/forceTurnMicOff',{audioGeneration:generation(p)});else target.emit('Media/webrtc/forceTurnMicOff');}
function clientRelease(socket,release){
    let byFn=clientWrappers.get(socket);if(!byFn)clientWrappers.set(socket,byFn=new WeakMap());if(byFn.has(release))return byFn.get(release);
    const wrapped=function(message,...args){
        if(enabled(socket)){const t=audioTrack(socket.webrtcParticipant);if(t&&issued.has(t)&&message?.audioGeneration!==generation(socket.webrtcParticipant))return;}
        return release.apply(this,arguments);
    };byFn.set(release,wrapped);return wrapped;
}
module.exports={enabled,duplicate,next,hasCapacity,estimate,beforeDisconnect,register,unregister,idleRelease,reconcile,generation,grantFields,emitForce,clientRelease};
