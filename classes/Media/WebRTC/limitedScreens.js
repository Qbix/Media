'use strict';
const {randomUUID}=require('node:crypto');
// Separate display-video lanes. Camera/avatar and microphone budgets are
// untouched. A queued capture is not a publication grant.
class LimitedScreens {
    constructor({limit,room,now=Date.now,schedule=setTimeout,cancel=clearTimeout,grace=5000,send,changed,allowed}){
        if(!Number.isSafeInteger(limit)||limit<0)throw Error('Invalid screen budget');
        Object.assign(this,{limit,room,now,schedule,cancel,grace,send,changed,allowed});
        this.grants=new Map();this.queue=new Map();this.plans=new Map();this.timer=null;this.closed=false;
    }
    status(p,q,state,extra={}){this.send(p,'limitedScreenStatus',{requestId:q.id,state,...extra});}
    request(p,id){if(this.closed||typeof id!=='string'||!id.length||id.length>128)return false;
        if(!this.limit||!this.room.limits.active||!this.allowed(p)){this.status(p,{id},'denied');return false;}
        const old=this.grants.get(p)||this.queue.get(p);if(old){if(old.id!==id){this.status(p,{id},'denied');return false;}if(this.grants.has(p))this.status(p,old,'granted',{generation:old.generation});else this.update();return true;}
        this.queue.set(p,{id,transitionId:randomUUID()});this.update();return true;
    }
    stop(p,id,gen){const g=this.grants.get(p),q=this.queue.get(p);if(g?.id===id&&(gen==null||g.generation===gen)){this.revoke(p,'stopped');this.update();return true;}if(q?.id===id){this.queue.delete(p);this.status(p,q,'stopped');this.update();return true;}return false;}
    revoke(p,state){const g=this.grants.get(p);if(!g)return;this.grants.delete(p);this.status(p,g,state,{generation:g.generation});}
    leave(p){this.queue.delete(p);this.grants.delete(p);this.update();}
    // The host changed the number of screen slots during the call. With fewer
    // slots, the newest screen shares over the new count are stopped now.
    setLimit(limit){if(this.closed||!Number.isSafeInteger(limit)||limit<0)return false;this.limit=limit;
        const newest=[...this.grants].sort((a,b)=>b[1].created-a[1].created);
        for(const [p] of newest.slice(0,Math.max(0,this.grants.size-limit)))this.revoke(p,'revoked');
        this.update();return true;}
    update({notify=true}={}){if(this.closed)return;this.cancel(this.timer);this.timer=null;
        for(const [p,q] of this.queue)if(!this.room.limits.active||!this.allowed(p)){this.queue.delete(p);this.status(p,q,'denied');}
        for(const p of this.grants.keys())if(!this.room.limits.active||!this.allowed(p))this.revoke(p,'revoked');
        const now=this.now(),old=this.plans,plans=new Map(),used=new Set();
        for(const [p,q] of this.queue){if(this.grants.size>=this.limit)break;this.queue.delete(p);const g={...q,generation:randomUUID(),created:now};this.grants.set(p,g);this.status(p,g,'granted',{generation:g.generation});}
        const min=Math.max(0,Number(this.room.limits.minimalTimeOfUsingSlot)||0),grace=Math.max(0,Number(this.room.limits.timeBeforeForceUserToDisconnect)||0);
        for(const [p,q] of this.queue){const candidates=[...this.grants].filter(([donor])=>!used.has(donor));if(!candidates.length)break;
            const prior=old.get(p);const keep=candidates.find(([d,g])=>prior?.donor===d&&prior.generation===g.generation);
            const [donor,g]=keep||candidates.sort((a,b)=>a[1].created-b[1].created)[0];used.add(donor);
            const previous=keep?prior:[...old.values()].find(x=>x.donor===donor&&x.generation===g.generation&&!this.queue.has(x.incoming));
            plans.set(p,{incoming:p,donor,generation:g.generation,at:previous?.at??(g.created+min>now?g.created+min:now+grace),notified:previous?.notified||false});
        }
        this.plans=plans;let next=Infinity;
        // Forecast all waiters on parallel lanes. Only real donor reservations
        // authorize prewarming; estimates never enter topology reservations.
        const lanes=[...plans.values()].map(p=>Math.max(now,p.at)+min);
        for(const [p,q] of this.queue){const plan=plans.get(p);let estimatedAt=plan?.at??null;
            if(!plan&&lanes.length){let i=0;for(let j=1;j<lanes.length;j++)if(lanes[j]<lanes[i])i=j;estimatedAt=lanes[i];lanes[i]+=min;}
            this.status(p,q,'queued',{handoffAt:plan?.at??null,estimatedAt,estimated:!plan,serverNow:now});
        }
        for(const plan of plans.values()){if(plan.at<=now&&!plan.notified){plan.notified=true;const g=this.grants.get(plan.donor);if(g?.generation===plan.generation)this.status(plan.donor,g,'ending',{generation:g.generation,handoffAt:plan.at});}next=Math.min(next,plan.at>now?plan.at:plan.at+this.grace);}
        if(notify)this.changed();if(Number.isFinite(next)){this.timer=this.schedule(()=>this.tick(),Math.min(2147483647,Math.max(1,next-now)));this.timer?.unref?.();}
    }
    tick(){if(this.closed)return;const now=this.now();for(const plan of this.plans.values())if(now>=plan.at+this.grace&&this.grants.get(plan.donor)?.generation===plan.generation)this.revoke(plan.donor,'revoked');this.update();}
    state(){return {grants:[...this.grants].map(([p,g])=>({sid:p.id,kinds:['screen'],screenGeneration:g.generation})),reservations:[...this.plans].map(([p,r])=>({id:this.queue.get(p).transitionId,kind:'screen',incoming:p.id,outgoing:r.donor.id,handoffAt:r.at}))};}
    close(){this.closed=true;this.cancel(this.timer);this.timer=null;this.grants.clear();this.queue.clear();this.plans.clear();}
}
module.exports={LimitedScreens};
