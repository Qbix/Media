'use strict';
// Limited-room allocator: one atomic request per participant. The legacy
// allocator remains the owner of room/participant objects and ordinary calls.
const {randomUUID}=require('node:crypto');
const hooks=require('./limitedAllocatorHooks');
const {LimitedScreens}=require('./limitedScreens');
const rooms=new WeakMap(), wrappers=new WeakMap();
const prefix='Media/webrtc/';
const requestKinds={canITurnMicOn:['audio'],canITurnCameraOn:['video'],canITurnCameraAndMicOn:['audio','video']};
const kinds=['audio','video'];
const track=(p,k)=>p.tracks.find(t=>t.kind===k);
const video=p=>track(p,'video')||track(p,'videoavatar');
const count=(p,k)=>k==='audio'?!!track(p,'audio'):!!video(p);
const permitted=(socket,k)=>!!(socket.access?.isAdmin||socket.access?.permissions?.includes(k==='audio'?'mic':'camera'));
const generations=new WeakMap();
function generation(t){if(!t)return null;if(!generations.has(t))generations.set(t,randomUUID());return generations.get(t);}
class AtomicAllocator {
    constructor(room,{now=Date.now,schedule=setTimeout,cancel=clearTimeout,grace=5000,screenLimit=room.limits.video}={}){
        this.room=room;this.now=now;this.schedule=schedule;this.cancel=cancel;this.grace=grace;
        this.members=new Map();this.queue=new Map();this.plans=new Map();this.timer=null;this.closed=false;this.suspended=false;this.accessSignature=null;
        this.limits={audio:room.limits.audio,video:room.limits.video};
        if(kinds.some(k=>!Number.isSafeInteger(this.limits[k])||this.limits[k]<0))throw Error('Finite slot limits required');
        this.screens=new LimitedScreens({limit:screenLimit,room,now,schedule,cancel,grace,send:(...args)=>this.send(...args),changed:()=>hooks.changed(room),allowed:p=>{const a=this.members.get(p)?.socket.access;return !this.suspended&&!!(a?.isAdmin||a?.permissions?.includes('screen'));}});
    }
    admit(socket,Track){const p=socket.webrtcParticipant;if(this.closed||this.suspended||!p||typeof Track!=='function'||this.members.has(p)||p.tracks.length)throw Error('Invalid atomic admission');this.members.set(p,{socket,Track});}
    send(p,event,payload){const s=this.members.get(p)?.socket;if(s)s.emit(prefix+event,payload);}
    broadcast(event,payload){for(const p of this.members.keys())this.send(p,event,payload);}
    answer(p,event,ok){this.send(p,event,{type:'answer',answerValue:ok,limit:this.limits[event==='canITurnCameraOn'?'video':'audio'],...(ok?{audioGeneration:generation(track(p,'audio')),videoGeneration:generation(track(p,'video'))}:{})});}
    request(p,event){const m=this.members.get(p),wanted=requestKinds[event];if(!m||!wanted)return;
        if(this.suspended||!this.room.limits.active||kinds.some(k=>this.room.limits[k]!==this.limits[k])||wanted.some(k=>!permitted(m.socket,k)||!this.limits[k])||(wanted.includes('audio')&&!this.limits.video)){this.answer(p,event,false);return;}
        // Separate camera and mic requests may arrive in the same turn. Merge
        // intents, preserve FIFO position and resolve each original event.
        let q=this.queue.get(p);if(!q)this.queue.set(p,q={id:randomUUID(),p,wanted:new Set(),events:new Set(),added:this.now()});
        wanted.forEach(k=>q.wanted.add(k));q.events.add(event);this.update();
    }
    needed(q){return {audio:q.wanted.has('audio')&&!track(q.p,'audio')?1:0,video:!video(q.p)&&(q.wanted.has('audio')||q.wanted.has('video'))?1:0};}
    usage(){const n={audio:0,video:0};for(const p of this.members.keys())for(const k of kinds)n[k]+=Number(count(p,k));return n;}
    make(p,k){const t=new (this.members.get(p).Track)(k);p.tracks.push(t);return t;}
    grant(q){const p=q.p;this.queue.delete(p);
        if(q.wanted.has('audio')&&!track(p,'audio'))this.make(p,'audio');
        if(q.wanted.has('video')&&!track(p,'video')){const avatar=track(p,'videoavatar');if(avatar)p.tracks.splice(p.tracks.indexOf(avatar),1);this.make(p,'video');}
        if(track(p,'audio')&&!video(p))this.make(p,'videoavatar');
        for(const event of q.events)this.answer(p,event,true);
    }
    remove(p,k){const t=track(p,k);if(!t)return false;p.tracks.splice(p.tracks.indexOf(t),1);return true;}
    release(p,kind,gen,internal=false){if(!this.members.has(p))return false;const t=track(p,kind);if(!t||(!internal&&generation(t)!==gen))return false;
        this.remove(p,kind);
        if(kind==='audio')this.remove(p,'videoavatar');else if(track(p,'audio'))this.make(p,'videoavatar');
        this.broadcast(kind==='audio'?'micDisabled':'cameraDisabled',{fromSid:p.id});return true;
    }
    disable(p,kind,gen){if(this.release(p,kind,gen))this.update();}
    // The host changed the slot counts during the call (Media/webrtc/updateLimits).
    // The caller sets room.limits to the same counts first. More slots: people
    // waiting in the queue get them now. Fewer slots: the newest holders over the
    // new count are turned off now. Freeing a video slot of someone who also
    // speaks frees the audio slot too, since a speaker always holds a video
    // (camera or avatar) slot.
    setLimits(limits){
        if(this.closed||this.suspended)return false;
        const next={audio:Number(limits.audio),video:Number(limits.video)},screen=Number(limits.screen);
        if(kinds.some(k=>!Number.isSafeInteger(next[k])||next[k]<0)||!Number.isSafeInteger(screen)||screen<0)return false;
        this.limits=next;
        const held=(p,k)=>k==='audio'?track(p,'audio'):video(p);
        const turnOff=(p,kind)=>{const t=track(p,kind);if(!t)return;
            this.send(p,kind==='audio'?'forceTurnMicOff':'forceTurnCameraOff',{[kind==='audio'?'audioGeneration':'videoGeneration']:generation(t)});
            this.release(p,kind,null,true);};
        for(const k of kinds){
            const newest=[...this.members.keys()].filter(p=>count(p,k)).sort((a,b)=>held(b,k).createdTime-held(a,k).createdTime);
            for(const p of newest){if(this.usage()[k]<=next[k])break;
                turnOff(p,'audio');if(k==='video')turnOff(p,'video');}
        }
        this.screens.setLimit(screen);
        this.update();return true;
    }
    cancelRequest(p,kind){const q=this.queue.get(p);if(!q)return;
        for(const event of [...q.events])if(!kind||requestKinds[event].includes(kind)){q.events.delete(event);this.answer(p,event,false);}
        if(!q.events.size)this.queue.delete(p);else q.wanted=new Set([...q.events].flatMap(event=>requestKinds[event]));this.update();}
    leave(p){if(!this.members.has(p))return;this.queue.delete(p);this.screens.leave(p);this.release(p,'audio',null,true);this.release(p,'video',null,true);this.members.delete(p);if(!this.members.size){this.close();rooms.delete(this.room);}else this.update();}
    // Reserve all resources needed by a request together. A donor cannot be
    // promised to two requests; free capacity earmarked for an earlier request
    // cannot be consumed by a later one. No partial grants or partial tracks.
    buildPlans(){const old=this.plans,plans=new Map(),used=this.usage(),taken=new Set();
        const candidates=[...this.members.keys()];
        // Upgrades and already-held resources do not consume a new slot.
        for(const q of this.queue.values()){const n=this.needed(q);if(!n.audio&&!n.video){this.grant(q);return null;}}
        let current;
        const available=(p,k)=>p!==current&&!taken.has(p)&&!plans.has(p)&&count(p,k);
        const preferred=(p,k)=>old.get(current)?.leases.some(l=>l.p===p&&l.kind===k&&l.track===(k==='audio'?track(p,'audio'):video(p)));
        const oldest=(list,k)=>list.sort((a,b)=>Number(!!preferred(b,k))-Number(!!preferred(a,k))||Number(this.queue.has(a))-Number(this.queue.has(b))||(k==='audio'?track(a,'audio'):video(a)).createdTime-(k==='audio'?track(b,'audio'):video(b)).createdTime)[0];
        for(const q of this.queue.values()){
            current=q.p;const need=this.needed(q),virtual={...used},donors=new Map();
            const add=(p,kind)=>{let d=donors.get(p);if(!d)donors.set(p,d=new Set());
                if(kind==='video') {if(count(p,'audio')&&!d.has('audio')){d.add('audio');virtual.audio--;}
                    if(!d.has('video')){d.add('video');virtual.video--;}}
                else if(!d.has('audio')){d.add('audio');virtual.audio--;if(track(p,'videoavatar')&&!d.has('video')){d.add('video');virtual.video--;}}
            };
            // Prefer an avatar donor for a combined shortage, freeing both slots.
            if(virtual.audio+need.audio>this.limits.audio&&virtual.video+need.video>this.limits.video){const p=oldest(candidates.filter(p=>available(p,'audio')&&track(p,'videoavatar')),'audio');if(p)add(p,'audio');}
            if(virtual.audio+need.audio>this.limits.audio){const p=oldest(candidates.filter(p=>available(p,'audio')&&!donors.get(p)?.has('audio')),'audio');if(p)add(p,'audio');}
            if(virtual.video+need.video>this.limits.video){const p=oldest(candidates.filter(p=>available(p,'video')&&!donors.get(p)?.has('video')),'video');if(p)add(p,'video');}
            if(kinds.some(k=>virtual[k]+need[k]>this.limits[k]))break;
            // A later request cannot use capacity released only in a future
            // plan until the actual allocator has completed that release.
            if(!donors.size&&kinds.every(k=>this.usage()[k]+need[k]<=this.limits[k])&&plans.size===0){this.grant(q);return null;}
            const previous=old.get(q.p),now=this.now(),leases=[];
            for(const [p,ks] of donors){taken.add(p);for(const k of ks){const t=k==='audio'?track(p,'audio'):video(p);const matches=l=>l.p===p&&l.kind===k&&(l.track===t||(k==='video'&&l.track.kind==='video'&&t.kind==='videoavatar')); const prior=previous?.leases.find(matches)||[...old.values()].filter(x=>!this.queue.has(x.q.p)).flatMap(x=>x.leases).find(matches);const min=Number(this.room.limits.minimalTimeOfUsingSlot)||0,grace=Number(this.room.limits.timeBeforeForceUserToDisconnect)||0;
                leases.push({p,kind:k,track:t,at:prior?.at??(t.createdTime+Math.max(0,min)>now?t.createdTime+Math.max(0,min):now+Math.max(0,grace)),notified:prior?.notified||false});}}
            const at=leases.length?Math.max(...leases.map(l=>l.at)):null;
            plans.set(q.p,{q,leases,at});for(const k of kinds)used[k]=virtual[k]+need[k];
            // A pending requester may itself be a donor. Recompute its needs
            // after that handoff rather than planning from obsolete tracks.
            if([...donors.keys()].some(p=>this.queue.has(p)))break;
        }
        return plans;
    }
    currentAccessSignature(){return JSON.stringify([...this.members].map(([p,m])=>[p.id,m.socket.access]));}
    invalidRoom(){return !this.room.limits.active||kinds.some(k=>this.room.limits[k]!==this.limits[k])||[...this.members.values()].some(m=>m.socket.webrtcRoom!==this.room);}
    refresh(){if(this.closed||this.suspended)return;
        if(this.invalidRoom()||this.currentAccessSignature()!==this.accessSignature)this.update();
    }
    suspend(){if(this.suspended)return;this.suspended=true;this.cancel(this.timer);this.timer=null;
        for(const q of this.queue.values())for(const e of q.events)this.answer(q.p,e,false);
        this.queue.clear();this.plans.clear();
        for(const p of this.members.keys()){this.release(p,'audio',null,true);this.release(p,'video',null,true);}
        this.screens.update({notify:false});this.project();hooks.changed(this.room);
    }
    pruneAccess(){const signature=this.currentAccessSignature();if(signature===this.accessSignature)return;
        this.accessSignature=signature;
        for(const [p,m] of this.members){
            const q=this.queue.get(p);
            if(q){for(const event of [...q.events])if(requestKinds[event].some(k=>!permitted(m.socket,k))){q.events.delete(event);this.answer(p,event,false);}
                if(!q.events.size)this.queue.delete(p);else q.wanted=new Set([...q.events].flatMap(event=>requestKinds[event]));}
            for(const k of kinds)if(!permitted(m.socket,k))this.release(p,k,null,true);
        }
        // Screen grants are independent, but permission changes are part of
        // the same server-side update. Publish only the completed state.
        if(this.screens.grants.size||this.screens.queue.size)this.screens.update({notify:false});
    }
    update(){if(this.closed||this.suspended)return;this.cancel(this.timer);this.timer=null;
        // A changed runtime budget is not silently accepted. Shadow suspends
        // publication until the room is restarted with the new limits.
        if(this.invalidRoom()){this.suspend();return;}
        this.pruneAccess();
        let plans;do{plans=this.buildPlans();}while(plans===null);const old=this.plans;this.plans=plans;
        // Notify only actual reservations, never guessed deadlines. Cancel UI
        // timers for donors no longer reserved. Keep native event names.
        for(const plan of old.values())for(const l of plan.leases)if(![...plans.values()].some(p=>p.leases.some(x=>x.p===l.p&&x.kind===l.kind&&x.track===l.track)))this.send(l.p,l.kind==='audio'?'cancelForceTurnMicOffTimer':'cancelForceTurnCameraOffTimer',{});
        this.project();hooks.changed(this.room);
        const now=this.now();let next=Infinity;
        for(const plan of plans.values())if(plan.at!==null){if(plan.at<=now){for(const l of plan.leases)if(!l.notified){l.notified=true;if(l.kind==='audio'||l.track.kind==='video')this.send(l.p,l.kind==='audio'?'forceTurnMicOff':'forceTurnCameraOff',{[l.kind==='audio'?'audioGeneration':'videoGeneration']:generation(l.track)});}}next=Math.min(next,plan.at>now?plan.at:plan.at+this.grace);}
        if(Number.isFinite(next)){this.timer=this.schedule(()=>this.tick(),Math.min(2147483647,Math.max(1,next-now)));this.timer?.unref?.();}
    }
    tick(){if(this.closed||this.suspended)return;if(this.invalidRoom()){this.suspend();return;}const now=this.now();for(const plan of this.plans.values())if(plan.at!==null&&now>=plan.at+this.grace){
        // Release audio before camera so an avatar cannot survive a paired
        // release. Compare track identity to avoid revoking a new generation.
        for(const k of kinds)for(const l of plan.leases)if(l.kind===k){if(!l.notified&&(k==='audio'||l.track.kind==='video'))this.send(l.p,k==='audio'?'forceTurnMicOff':'forceTurnCameraOff',{[k==='audio'?'audioGeneration':'videoGeneration']:generation(l.track)});const current=k==='audio'?track(l.p,'audio'):video(l.p);if(current!==l.track)continue;if(k==='video'&&current.kind==='videoavatar'){if(!track(l.p,'audio'))this.remove(l.p,'videoavatar');}else this.release(l.p,k,null,true);}
    }this.update();}
    project(){const room=this.room;room.micRequestsQueue.length=0;room.cameraRequestsQueue.length=0;
        for(const p of this.members.keys())for(const field of ['micRequestCountdown','cameraRequestCountdown'])Object.assign(p[field],{timer:null,queueItem:null,userWhoRequested:null});
        let position=0;const now=this.now(),last=Math.max(now,...[...this.plans.values()].map(p=>p.at??now));
        // Parallel independent microphone lanes: estimates never become
        // reservations. Mixed-resource queues retain conservative estimates.
        const independent=[...this.queue.values()].every(q=>q.wanted.size===1&&q.wanted.has('audio'))&&this.limits.video>=this.limits.audio&&[...this.members.keys()].every(p=>!track(p,'video')||track(p,'audio'));
        const lanes=independent?[...this.plans.values()].filter(p=>p.at!==null&&p.q.wanted.has('audio')).map(p=>p.at+Math.max(0,Number(room.limits.minimalTimeOfUsingSlot)||0)):[];
        const estimates=new Map();if(lanes.length)for(const q of this.queue.values()){if(this.plans.get(q.p)?.at!=null)continue;let i=0;for(let j=1;j<lanes.length;j++)if(lanes[j]<lanes[i])i=j;estimates.set(q.p,Math.max(0,lanes[i]-now));lanes[i]+=Math.max(0,Number(room.limits.minimalTimeOfUsingSlot)||0);}
        for(const q of this.queue.values()){
            position++;const plan=this.plans.get(q.p),need=this.needed(q),requestType=q.wanted.size===2?'canITurnCameraAndMicOn':q.wanted.has('audio')?'canITurnMicOn':'canITurnCameraOn';
            for(const k of kinds){if(!need[k])continue;const donor=plan?.leases.find(l=>l.kind===k);const estimated=plan?.at==null;const waitingTime=estimated?(estimates.get(q.p)??(Math.max(0,last-now)+Math.ceil(position/Math.max(1,this.limits[k]))*(Number(room.limits.minimalTimeOfUsingSlot)||0))):Math.max(0,plan.at-now);const item={participant:q.p,requestType,timeAdded:this.now(),waitingTime,userThatWillGiveSlot:donor?.p||null};
                (k==='audio'?room.micRequestsQueue:room.cameraRequestsQueue).push(item);if(donor){const c=donor.p[k==='audio'?'micRequestCountdown':'cameraRequestCountdown'];c.queueItem=item;c.userWhoRequested=q.p;}
                this.broadcast(k==='audio'?'requestMic':'requestCamera',{fromSid:q.p.id,waitingTime,estimated,forceDisconnectUser:donor?.p.sid||null,togetherWithAvatarSlot:!q.wanted.has('video')&&!!need.video});
            }
        }
    }
    state(){const grants=[],reservations=[];for(const p of this.members.keys()){const ks=kinds.filter(k=>!!track(p,k));if(ks.length)grants.push({sid:p.id,kinds:ks});}
        for(const {q,leases,at} of this.plans.values())for(const k of kinds){if(!q.wanted.has(k)||track(q.p,k))continue;const l=leases.find(l=>l.kind===k);if(!l)continue;const avatarSlot=k==='video'&&l.track.kind==='videoavatar';reservations.push({id:q.id+':'+k,kind:k,outgoing:l.p.id,incoming:q.p.id,handoffAt:at,...(avatarSlot?{avatarSlot:true}:{})});}
        const screen=this.screens.state();for(const g of screen.grants){const existing=grants.find(x=>x.sid===g.sid);if(existing){existing.kinds.push('screen');existing.screenGeneration=g.screenGeneration;}else grants.push(g);}
        return {grants,reservations:[...reservations,...screen.reservations]};}
    close(){this.screens.close();this.closed=true;this.cancel(this.timer);this.timer=null;this.queue.clear();this.plans.clear();this.members.clear();}
}
function admit(socket,Track){const room=socket.webrtcRoom;let a=rooms.get(room);if(!a){a=new AtomicAllocator(room,{screenLimit:socket.limitedScreenLimit??room.limits.video});a.admit(socket,Track);rooms.set(room,a);}else {if(a.screens.limit!==(socket.limitedScreenLimit??room.limits.video))throw Error('Screen budget changed');a.admit(socket,Track);}return a;}
function get(room){return rooms.get(room);}
function wrap(socket,name,Track,original){let byFn=wrappers.get(socket);if(!byFn)wrappers.set(socket,byFn=new WeakMap());let byName=byFn.get(original);if(!byName)byFn.set(original,byName=new Map());if(byName.has(name))return byName.get(name);
    const fn=function(message){if(!socket.limitedAtomic)return original.apply(this,arguments);const a=get(socket.webrtcRoom),p=socket.webrtcParticipant;
        if(name==='onDisconnect'){a?.leave(p);return original.apply(this,arguments);}
        if(!a?.members.has(p))return;
        a.refresh();
        if(name==='getLimitsInfo'||name==='onControlsLoaded')return original.apply(this,arguments);
        if(requestKinds[name])return a.request(p,name);
        if(name==='onMicDisabled'||name==='onCameraDisabled')return a.disable(p,name==='onMicDisabled'?'audio':'video',message?.[name==='onMicDisabled'?'audioGeneration':'videoGeneration']);
        if(name==='onCameraRequestCanceled')return a.cancelRequest(p,'video');
        if(name==='onMicEnabled'||name==='onCameraEnabled'){if(track(p,name==='onMicEnabled'?'audio':'video'))return original.apply(this,arguments);return;}
    };byName.set(name,fn);return fn;
}
module.exports={AtomicAllocator,admit,get,wrap};
