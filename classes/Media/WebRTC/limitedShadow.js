'use strict';
const {LimitedTopology} = require('./limitedTopology');
const {LimitedAllocatorBridge} = require('./limitedAllocatorBridge');
const {deadline} = require('./limitedHandoffClock');
const rooms = new WeakMap();
const micQueue = require('./limitedMicQueue');
const hooks = require('./limitedAllocatorHooks');
// Shadow by default; explicit test admission may supply a topology emitter. Never mutates allocator state.
class LimitedShadow {
    constructor(room, {report=()=>{}, intervalMs=250, now=Date.now, start=true, emit=()=>{}, treeFanout=0, transitionVideoSlots=0, prewarmMs=10000, preserveStageDelay=false}={}) {
        this.room=room; this.report=report; this.members=new Map(); this.last=null; this.closed=false;
        this.topology=new LimitedTopology({emit, now, audioLimit:room.limits.audio, videoLimit:room.limits.video,screenLimit:require('./limitedAtomic').get(room)?.screens.limit??0,treeFanout,transitionVideoSlots,prewarmMs,preserveStageDelay});
        this.bridge=new LimitedAllocatorBridge(this.topology);
        this.start=start;this.handoffTimer=null;
        this.unsubscribe=start?hooks.subscribe(room,()=>this.sample()):null;
        // Keep a slow diagnostic watchdog for external or asynchronous mutations.
        this.timer=start?setInterval(()=>{require('./limitedAtomic').get(room)?.refresh();this.sample();},require('./limitedAtomic').get(room)?1000:hooks.isInstrumented(room)?Math.max(5000,intervalMs):intervalMs):null;
        this.timer?.unref?.();
    }
    add(sid,access,identity={}) {
        if(this.closed)return false;
        if(!this.topology.join({sid,access,...identity}))return false;
        this.members.set(sid,access); this.last=null; this.sample(); return true;
    }
    remove(sid) {
        this.members.delete(sid); this.topology.leave(sid); this.last=null;
        if(!this.members.size)this.close(); else this.sample();
    }
    sample() {
        if(this.closed)return;
        try {
            const room=this.room, participants=room.getParticipants();
            const atomic=require('./limitedAtomic').get(room);
            if(atomic){
                // Qbix's trusted internal updateAccess endpoint replaces socket.access.
                // Copy it into the server roster, never accept a browser-supplied grant.
                for(const [p,m] of atomic.members){const member=this.topology.members.get(p.id);if(!member)continue;
                    const a=m.socket.access||{};const access={...a,permissions:Array.isArray(a.permissions)?a.permissions.slice():[]};
                    member.access=access;this.members.set(p.id,access);
                    if(!this.topology.permitted(p.id,'video'))member.previewConsent=false;
                }
                if(atomic.suspended||!room.limits.active||room.limits.audio!==atomic.limits.audio||room.limits.video!==atomic.limits.video)return this.invalidate('allocator budgets changed; restart room');
                // Slot counts changed during the call (AtomicAllocator.setLimits): follow the allocator.
                if(atomic.limits.audio!==this.topology.audioLimit||atomic.limits.video!==this.topology.videoLimit||atomic.screens.limit!==this.topology.screenLimit){
                    this.topology.setLimits({audio:atomic.limits.audio,video:atomic.limits.video,screen:atomic.screens.limit});this.last=null;}
                const state=atomic.state(), member=sid=>this.members.has(sid);
                const grants=state.grants.filter(g=>member(g.sid)), reservations=state.reservations.filter(r=>member(r.incoming)&&member(r.outgoing));
                const key=JSON.stringify([grants,reservations,[...this.members]]);if(key===this.last)return;
                this.topology.setState(grants,reservations);this.last=key;
                this.notify({status:'valid',members:this.members.size,publishers:grants.length,reservations:reservations.length,edges:this.topology.edges.size});return;
            }
            // An unobserved publisher (old client or incomplete admission) means
            // the projection is incomplete. Never report it as a valid topology.
            const online=new Set(participants.map(p=>p.id));
            if(participants.some(p=>!this.members.has(p.id)) || [...this.members.keys()].some(s=>!online.has(s)))return this.invalidate('incomplete membership');
            micQueue.reconcile(room,this.topology.now());
            clearTimeout(this.handoffTimer);this.handoffTimer=null;
            const now=this.topology.now();
            const due=participants.map(p=>deadline(p.micRequestCountdown?.timer)).filter(Number.isFinite).map(at=>at+5000).filter(at=>at>now);
            if(this.start&&due.length){this.handoffTimer=setTimeout(()=>this.sample(),Math.min(...due)-now);this.handoffTimer.unref?.();}
            const state=[];
            for(const p of participants) {
                const entry=[p.id,p.audioTracks().length,p.videoTracks(true).length,p.videoTracks().length];
                for(const [kind,field,queue] of [['audio','micRequestCountdown',room.micRequestsQueue],['video','cameraRequestCountdown',room.cameraRequestsQueue]]) {
                    const c=p[field], item=c?.queueItem;
                    const linkedAvatar=kind==='video'&&p.avatarTracks?.().length===1&&item?.requestType==='canITurnCameraAndMicOn'&&p.micRequestCountdown?.userWhoRequested===item.participant;
                    const at=deadline(c?.timer||(linkedAvatar?p.micRequestCountdown?.timer:null));
                    if(item && queue.includes(item) && Number.isFinite(at) && item.participant?.id && c.userWhoRequested===item.participant) {
                        this.bridge.reserve(item,kind,p.id,item.participant.id,at);
                        entry.push([kind,item.participant.id,at]);
                    } else if(item) this.bridge.cancel(item,kind);
                }
                state.push(entry);
            }
            const key=JSON.stringify([room.limits.active,room.limits.audio,room.limits.video,state,room.micRequestsQueue.map(q=>q.participant?.id),room.cameraRequestsQueue.map(q=>[q.participant?.id,q.requestType,!!q.linkedToParallelAudioRequest])]);
            if(key===this.last)return;
            this.bridge.sync(room); this.last=key;
            this.notify({status:'valid',members:this.members.size,publishers:this.topology.grants.size,reservations:this.topology.reservations.length,edges:this.topology.edges.size});
        } catch(e) { this.invalidate('invalid allocator state'); }
    }
    notify(value){try{this.report(value);}catch(e){/* diagnostics must not affect conference */}}
    invalidate(reason){if(this.last===reason)return;this.last=reason;this.topology.setState([],[]);this.notify({status:'unavailable',reason});}
    close(){if(this.closed)return;this.closed=true;clearInterval(this.timer);clearTimeout(this.handoffTimer);this.unsubscribe?.();this.topology.close();this.members.clear();rooms.delete(this.room);}
}
function attach(room,sid,access,report,options={}) {
    if(!room?.limits?.active)return null;
    let shadow=rooms.get(room);
    if(!shadow){shadow=new LimitedShadow(room,{report,emit:options.emit,treeFanout:options.treeFanout,transitionVideoSlots:options.transitionVideoSlots,prewarmMs:options.prewarmMs,preserveStageDelay:options.preserveStageDelay});rooms.set(room,shadow);}
    if(!shadow.add(sid,access,options.identity)){if(!shadow.members.size)shadow.close();return null;}
    return shadow;
}
module.exports={LimitedShadow,attach};
