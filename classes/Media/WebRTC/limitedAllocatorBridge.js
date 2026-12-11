'use strict';
const {randomUUID}=require('node:crypto');
// Called only by the server allocator, after its synchronous mutations.
// Never infer a deadline from a client's countdown or from queue waitingTime.
class LimitedAllocatorBridge {
    constructor(topology){this.topology=topology;this.deadlines=new WeakMap();}
    reserve(item,kind,outgoing,incoming,handoffAt){
        if(!item||typeof item!=='object'||!['audio','video'].includes(kind)||!Number.isFinite(handoffAt))throw Error('Invalid allocator reservation');
        let byKind=this.deadlines.get(item);if(!byKind)this.deadlines.set(item,byKind=new Map());
        const old=byKind.get(kind);byKind.set(kind,{id:old?.id||randomUUID(),kind,outgoing,incoming,handoffAt});
    }
    cancel(item,kind){this.deadlines.get(item)?.delete(kind);}
    sync(room){
        const t=this.topology;
        if(!room?.limits?.active||room.limits.audio!==t.audioLimit||room.limits.video!==t.videoLimit)throw Error('Allocator budgets changed; suspend experimental topology');
        const participants=room.getParticipants();const grants=[];const reservations=[];
        for(const p of participants){if(!t.members.has(p.id))continue;
            const audio=p.audioTracks().length, video=p.videoTracks(true).length, occupiedVideo=p.videoTracks().length;
            if(audio>1||video>1||occupiedVideo>1)throw Error('Duplicate allocator tracks');
            // An occupied slot is not necessarily a completed grant: the
            // legacy allocator can reserve audio while awaiting camera/avatar.
            const waitingAudio=room.micRequestsQueue.some(q=>q.participant===p);
            const waitingVideo=room.cameraRequestsQueue.some(q=>q.participant===p);
            const coupled=room.cameraRequestsQueue.some(q=>q.participant===p&&(q.requestType==='canITurnMicOn'||q.requestType==='canITurnCameraAndMicOn'||q.linkedToParallelAudioRequest));
            const kinds=[];if(audio&&!waitingAudio&&!coupled)kinds.push('audio');if(video&&!waitingVideo)kinds.push('video');
            if(kinds.length)grants.push({sid:p.id,kinds});
        }
        if(participants.reduce((n,p)=>n+p.audioTracks().length,0)>t.audioLimit||participants.reduce((n,p)=>n+p.videoTracks().length,0)>t.videoLimit)throw Error('Allocator slot budget exceeded');
        const bySid=new Map(grants.map(g=>[g.sid,g.kinds]));
        for(const [kind,queue,field] of [['audio',room.micRequestsQueue,'micRequestCountdown'],['video',room.cameraRequestsQueue,'cameraRequestCountdown']]){
            for(const p of participants){const countdown=p[field];const item=countdown?.queueItem;
                if(!queue.includes(item))continue;
                const avatarSlot=kind==='video'&&p.avatarTracks?.().length===1&&item?.requestType==='canITurnCameraAndMicOn'&&p.micRequestCountdown?.userWhoRequested===item.participant&&bySid.get(p.id)?.includes('audio');
                if(!countdown?.timer&&!avatarSlot)continue;
                const r=this.deadlines.get(item)?.get(kind);
                if(!r||r.outgoing!==p.id||r.incoming!==item.participant?.id||!t.members.has(r.incoming)||(!bySid.get(p.id)?.includes(kind)&&!avatarSlot)||bySid.get(r.incoming)?.includes(kind))continue;
                // Preview remains disabled until explicit consent is wired.
                reservations.push(avatarSlot?{...r,avatarSlot:true}:r);
            }
        }
        t.setState(grants,reservations);
    }
}
module.exports={LimitedAllocatorBridge};
