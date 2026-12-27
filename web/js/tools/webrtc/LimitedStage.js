/* Presentation-only state: never activates capture or grants media. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.Q.Media.WebRTC.LimitedStage=factory();})(typeof window!=='undefined'?window:globalThis,function(){
    'use strict';
    const screenKey=sid=>'screen:'+sid;
    const owner=key=>key.startsWith('screen:')?key.slice(7):key;
    class LimitedStage {
        constructor({recentTiles=8,now=()=>performance.now()}={}){this.limit=recentTiles;this.now=now;this.revision=-1;this.incarnation=null;this.recent=new Map();this.live=new Map();this.roster=new Set();this.transitions=[];this.sequence=0;}
        apply(s){if(!s||!Number.isSafeInteger(s.revision)||s.revision<=this.revision||(this.incarnation&&s.incarnation!==this.incarnation))return false;
            this.incarnation=s.incarnation;this.revision=s.revision;this.serverNow=s.serverNow;this.receivedAt=this.now();this.roster=new Set(s.roster.map(p=>p.sid));
            const next=new Map();for(const g of s.grants){const camera=g.kinds.filter(k=>k!=='screen');if(camera.length)next.set(g.sid,new Set(camera));if(g.kinds.includes('screen'))next.set(screenKey(g.sid),new Set(['screen']));}
            for(const [sid,kinds] of [...this.live].sort((a,b)=>Number(a[1].has('audio'))-Number(b[1].has('audio'))))if(!next.has(sid)&&this.roster.has(owner(sid)))this.recent.set(sid,++this.sequence);
            for(const [sid,kinds] of next)this.recent.delete(sid);
            for(const sid of this.recent.keys())if(!this.roster.has(owner(sid)))this.recent.delete(sid);
            while(this.recent.size>this.limit)this.recent.delete(this.recent.keys().next().value);
            this.live=next;this.transitions=s.transitions.filter(r=>this.roster.has(r.incoming)).map(r=>r.kind==='screen'?{...r,incoming:screenKey(r.incoming),outgoing:r.outgoing?screenKey(r.outgoing):null}:r);return true;}
        view(){const now=this.serverNow+Math.max(0,this.now()-this.receivedAt);const upcoming=new Map(),outgoing=new Map();
            for(const r of this.transitions)if(now>=r.prewarmAt&&now<r.handoffAt+5000&&!this.live.get(r.incoming)?.has(r.kind)){const progress=Math.max(0,Math.min(1,(now-r.prewarmAt)/Math.max(1,r.handoffAt-r.prewarmAt)));const old=upcoming.get(r.incoming);if(!old||r.handoffAt<old.handoffAt)upcoming.set(r.incoming,{sid:r.incoming,progress,handoffAt:r.handoffAt,seconds:Math.max(0,Math.ceil((r.handoffAt-now)/1000))});}
            for(const r of this.transitions)if(r.outgoing&&this.live.has(r.outgoing)&&now>=r.prewarmAt&&now<r.handoffAt+5000){const old=outgoing.get(r.outgoing);if(!old||r.handoffAt<old.handoffAt)outgoing.set(r.outgoing,{kind:r.kind,handoffAt:r.handoffAt,seconds:Math.max(0,Math.ceil((r.handoffAt-now)/1000))});}
            const recent=[...this.recent].filter(([sid])=>!this.live.has(sid)&&!upcoming.has(sid)).sort((a,b)=>b[1]-a[1]).slice(0,this.limit).map(([sid])=>sid);
            return {live:[...this.live.keys()],outgoing,upcoming:[...upcoming.values()].filter(p=>!this.live.has(p.sid)),liveUpcoming:new Map([...upcoming].filter(([sid])=>this.live.has(sid))),recent,audience:[...this.roster].filter(sid=>!this.live.has(sid)&&!this.live.has(screenKey(sid))&&!upcoming.has(sid)&&!upcoming.has(screenKey(sid))&&!recent.includes(sid)&&!recent.includes(screenKey(sid)))};}
    }
    return LimitedStage;
});
