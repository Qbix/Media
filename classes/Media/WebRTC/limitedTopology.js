'use strict';
const {randomUUID}=require('node:crypto');
const tree=require('./limitedTree');
const {key,updateRelay}=require('./WebcastTree');
const prefix='Media/webrtc/';
// Only trusted server-side slot allocation code may call setState. Never
// derive grants from client media-enabled notifications or queue estimates.
class LimitedTopology {
    constructor({emit, now=Date.now, prewarmMs=10000, preserveStageDelay=false, maxMembers=20, audioLimit, videoLimit, screenLimit=0, transitionVideoSlots=0, treeFanout=0}) {
        if(!Number.isSafeInteger(audioLimit)||audioLimit<0||!Number.isSafeInteger(videoLimit)||videoLimit<0)throw Error('Explicit finite media budgets required');
        if(!Number.isSafeInteger(screenLimit)||screenLimit<0)throw Error('Invalid screen budget');
        if(!Number.isSafeInteger(transitionVideoSlots)||transitionVideoSlots<0||transitionVideoSlots>videoLimit)throw Error('Invalid preview budget');
        if(!Number.isSafeInteger(treeFanout)||treeFanout<0||treeFanout>4)throw Error('Invalid tree fanout');
        if(!Number.isSafeInteger(prewarmMs)||prewarmMs<0||prewarmMs>60000)throw Error('Invalid stage prewarm');
        if(typeof preserveStageDelay!=='boolean')throw Error('Invalid stage delay option');
        Object.assign(this,{emit,now,prewarmMs,preserveStageDelay,maxMembers,audioLimit,videoLimit,screenLimit,transitionVideoSlots,treeFanout});
        this.configuredTransitionVideoSlots=transitionVideoSlots;
        this.failedLinks=new Map();this.distribution={};
        this.incarnation=randomUUID();this.revision=0;this.members=new Map();this.grants=new Map();this.screenGenerations=new Map();this.edges=new Map();this.reservations=[];this.previews=[];this.timer=null;this.closed=false;
        this.routeTransitions=new Map();this.routeCommits=new Set();
    }
    join(p){if(this.closed||this.members.has(p.sid)||this.members.size>=this.maxMembers)return false;
        this.members.set(p.sid,{...p,memberId:randomUUID(),snapshotConsent:false,previewConsent:false});this.reconcile();return true;}
    leave(sid){if(!this.members.delete(sid))return;this.grants.delete(sid);this.screenGenerations.delete(sid);for(const key of this.failedLinks.keys())if(JSON.parse(key).includes(sid))this.failedLinks.delete(key);this.reservations=this.reservations.filter(r=>r.incoming!==sid&&r.outgoing!==sid);this.reconcile();}
    // Slot counts changed during the call. The allocator has already taken away
    // the slots over the new counts; the next setState publishes the new budgets.
    setLimits({audio,video,screen}){
        if(!Number.isSafeInteger(audio)||audio<0||!Number.isSafeInteger(video)||video<0||!Number.isSafeInteger(screen)||screen<0)throw Error('Explicit finite media budgets required');
        this.audioLimit=audio;this.videoLimit=video;this.screenLimit=screen;
        this.transitionVideoSlots=Math.min(this.configuredTransitionVideoSlots,video);
    }
    permitted(sid,kind){const a=this.members.get(sid)?.access;return !!(a?.isAdmin||a?.permissions?.includes(kind==='audio'?'mic':kind==='screen'?'screen':'camera'));}
    setState(grants,reservations=[]){
        if(this.closed)return;
        const next=new Map();const counts={audio:0,video:0,screen:0},generations=new Map();
        for(const g of grants){if(!this.members.has(g.sid)||next.has(g.sid))throw Error('Invalid grant member');
            const kinds=[...new Set(g.kinds)];for(const k of kinds){if(!['audio','video','screen'].includes(k)||!this.permitted(g.sid,k))throw Error('Invalid grant kind');counts[k]++;if(k==='screen'){if(typeof g.screenGeneration!=='string'||!g.screenGeneration||g.screenGeneration.length>128)throw Error('Invalid screen generation');generations.set(g.sid,g.screenGeneration);}}if(kinds.length)next.set(g.sid,kinds);}
        if(counts.audio>this.audioLimit||counts.video>this.videoLimit||counts.screen>this.screenLimit)throw Error('Slot budget exceeded');
        const ids=new Set(), reserved=new Set();
        const valid=reservations.map(r=>{if(typeof r.id!=='string'||ids.has(r.id)||!Number.isFinite(r.handoffAt)||r.incoming===r.outgoing||!this.members.has(r.incoming)||!this.members.has(r.outgoing)||!['audio','video','screen'].includes(r.kind)||!this.permitted(r.incoming,r.kind)||(!next.get(r.outgoing)?.includes(r.kind)&&!(r.kind==='video'&&r.avatarSlot===true&&next.get(r.outgoing)?.includes('audio')))||next.get(r.incoming)?.includes(r.kind))throw Error('Invalid reservation');
            for(const sid of [r.incoming,r.outgoing]){const key=sid+':'+r.kind;if(reserved.has(key))throw Error('Duplicate reservation');reserved.add(key);}ids.add(r.id);return {...r};});
        this.grants=next;this.screenGenerations=generations;this.reservations=valid;this.reconcile();
    }
    reconcile(){if(this.closed)return;clearTimeout(this.timer);this.timer=null;
        const now=this.now();const warm=this.reservations.filter(r=>r.handoffAt-this.prewarmMs<=now && r.handoffAt+5000>now);
        this.previews=warm.filter(r=>r.kind==='video'&&this.members.get(r.incoming)?.previewConsent===true&&r.handoffAt>now).sort((a,b)=>a.handoffAt-b.handoffAt||a.id.localeCompare(b.id)).slice(0,this.transitionVideoSlots).map(r=>r.incoming);
        const effective=this.effectiveGrants(now);
        // Microphone requesters are receive-priority participants until the
        // allocator grants them audio. Video/screen warming keeps its existing
        // preview behavior; it never creates an audio publication grant.
        const publishers=new Set([...effective.keys(),...warm.filter(r=>r.kind!=='audio').map(r=>r.incoming)]);
        for(const [key,at] of this.failedLinks)if(at<=now)this.failedLinks.delete(key);
        const next=new Map(),blocked=(from,to)=>this.failedLinks.has(JSON.stringify([from,to]));
        const planned=tree.plan(this.members,publishers,this.treeFanout,blocked,this.distribution,now);
        const transitions=new Map(),validCommits=new Set();
        // Keep the normal tree path as the primary route while a direct route
        // is prepared. A commit replaces only the incoming participant's last
        // hop; descendants and the stable membership backbone do not move.
        for(const r of warm.filter(r=>r.kind==='audio'&&!this.preserveStageDelay).sort((a,b)=>a.handoffAt-b.handoffAt||a.id.localeCompare(b.id))){
            for(const root of effective.keys()){
                if(root===r.incoming||blocked(root,r.incoming))continue;
                const origin=this.members.get(root)?.memberId;if(!origin)continue;
                const primary=[...planned.entries()].find(([,e])=>e.to===r.incoming&&e.origins.includes(origin));
                if(!primary)continue;
                const directKey=key(root,r.incoming);
                if(primary[0]===directKey)continue;
                const transitionId=r.id+':'+origin;validCommits.add(transitionId);
                let direct=planned.get(directKey);
                if(!direct)planned.set(directKey,direct={from:root,to:r.incoming,origins:[]});
                if(this.routeCommits.has(transitionId)){
                    primary[1].origins=primary[1].origins.filter(id=>id!==origin);
                    if(!direct.origins.includes(origin))direct.origins.push(origin);
                }else{
                    if(!direct.candidateOrigins)direct.candidateOrigins=[];
                    direct.candidateOrigins.push({origin,transitionId});
                    transitions.set(transitionId,{id:transitionId,reservationId:r.id,incoming:r.incoming,outgoing:r.outgoing,origin,originSid:root,primaryKey:primary[0],candidateKey:directKey,handoffAt:r.handoffAt});
                }
            }
        }
        for(const id of [...this.routeCommits])if(!validCommits.has(id))this.routeCommits.delete(id);
        for(const [key,spec] of planned){
            const old=this.edges.get(key);
            // A changed origin set must be reflected even on a reused PC.
            spec.origins.sort();if(spec.candidateOrigins)spec.candidateOrigins.sort((a,b)=>a.origin.localeCompare(b.origin)||a.transitionId.localeCompare(b.transitionId));
            next.set(key,{...spec,id:old?.id||randomUUID()});
        }
        for(const t of transitions.values()){t.primaryEdgeId=next.get(t.primaryKey)?.id;t.candidateEdgeId=next.get(t.candidateKey)?.id;delete t.primaryKey;delete t.candidateKey;}
        this.routeTransitions=transitions;this.edges=next;this.revision++;
        for(const sid of this.members.keys())this.snapshot(sid);
        const future=[...this.reservations.flatMap(r=>[r.handoffAt-this.prewarmMs,r.handoffAt,r.handoffAt+5000]),...this.failedLinks.values()].filter(t=>t>now);
        if(future.length){this.timer=setTimeout(()=>this.reconcile(),Math.min(...future)-now);this.timer.unref?.();}
    }
    // Expired audio reservations revoke publication at receivers even if the
    // legacy allocator is still waiting for a client acknowledgment.
    effectiveGrants(now=this.now()){
        const expired=new Set(this.reservations.filter(r=>['audio','screen'].includes(r.kind)&&r.handoffAt+5000<=now).map(r=>r.outgoing+':'+r.kind));
        return new Map([...this.grants].map(([sid,kinds])=>[sid,kinds.filter(k=>!expired.has(sid+':'+k))]).filter(([,kinds])=>kinds.length));
    }
    snapshot(sid){if(!this.members.has(sid))return;const now=this.now();this.emit(sid,prefix+'limitedTopology',{
        incarnation:this.incarnation,revision:this.revision,serverNow:now,roster:[...this.members.values()].map(({relayQuality,...p})=>p),
        edges:[...this.edges.values()],pending:[],probes:[],grants:[...this.effectiveGrants(now)].map(([sid,kinds])=>({sid,kinds,...(kinds.includes('screen')?{screenGeneration:this.screenGenerations.get(sid)}:{})})),
        screenLimit:this.screenLimit,previewBudget:this.transitionVideoSlots,treeFanout:this.treeFanout,preserveStageDelay:this.preserveStageDelay,previews:this.previews.slice(),transitions:this.reservations.map(r=>({...r,prewarmAt:r.handoffAt-this.prewarmMs})),routeTransitions:[...this.routeTransitions.values()]});}
    relayStats(sid,m){return !!(m&&m.incarnation===this.incarnation&&updateRelay(this.members.get(sid),m,this.now()));}
    consent(sid,m){
        const p=this.members.get(sid);
        if(!p||!m||m.incarnation!==this.incarnation||typeof m.snapshot!=='boolean'||typeof m.preview!=='boolean')return false;
        const preview=m.preview&&this.transitionVideoSlots>0&&this.permitted(sid,'video');
        if(p.snapshotConsent===m.snapshot&&p.previewConsent===preview)return true;
        p.snapshotConsent=m.snapshot;p.previewConsent=preview;this.reconcile();return true;
    }
    failed(sid,m){
        if(!m||m.incarnation!==this.incarnation)return false;
        const entry=[...this.edges].find(([,e])=>e.id===m.edgeId&&(e.from===sid||e.to===sid));
        if(!entry)return false;
        this.failedLinks.set(entry[0],this.now()+10000);this.reconcile();return true;
    }
    commitRoute(sid,m){
        if(!m||m.incarnation!==this.incarnation||typeof m.transitionId!=='string'||m.transitionId.length>512||typeof m.edgeId!=='string'||typeof m.origin!=='string'||JSON.stringify(m).length>2048)return false;
        const t=this.routeTransitions.get(m.transitionId);
        if(!t||t.incoming!==sid||t.candidateEdgeId!==m.edgeId||t.origin!==m.origin||!this.members.has(sid))return false;
        this.routeCommits.add(t.id);this.reconcile();return true;
    }
    canSignal(sid,m){if(!m||m.incarnation!==this.incarnation||!this.members.has(sid)||!this.members.has(m.targetSid)||!['offer','answer','candidate'].includes(m.type)||JSON.stringify(m).length>262144)return false;
        const e=[...this.edges.values()].find(e=>e.id===m.edgeId);if(!e)return false;const f=e.from===sid&&e.to===m.targetSid,b=e.to===sid&&e.from===m.targetSid;return m.type==='offer'?f:m.type==='answer'?b:f||b;}
    data(sid,m){if(!this.members.has(sid)||!m||m.incarnation!==this.incarnation||!m.body||typeof m.body.type!=='string'||JSON.stringify(m).length>65536)return false;
        const origin=this.members.get(sid).memberId;const target=m.target==null?null:[...this.members.values()].find(p=>p.memberId===m.target);if(m.target!=null&&!target)return false;
        for(const p of this.members.values())if(p.sid!==sid&&(!target||target.sid===p.sid))this.emit(p.sid,prefix+'limitedData',{incarnation:this.incarnation,origin,body:m.body});return true;}
    close(){this.closed=true;clearTimeout(this.timer);this.members.clear();this.edges.clear();this.grants.clear();this.screenGenerations.clear();this.reservations=[];this.failedLinks.clear();this.routeTransitions.clear();this.routeCommits.clear();this.distribution={};}
}
module.exports={LimitedTopology};
