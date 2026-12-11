'use strict';
// Shared donor/receiver topology for the original webcast and conference.
// Membership, not the current media grant, owns the distribution backbone.
const key=(from,to)=>JSON.stringify([from,to]);
const mobile=p=>!!(p?.info?.isMobile||p?.info?.isTablet);
// Reports are advisory, never a grant or a reason to exceed fanout.
function updateRelay(member,report,now=Date.now()){
    if(!member||!report||!Number.isFinite(report.rttMs)||report.rttMs<0||report.rttMs>60000||!Number.isFinite(report.bitrate)||report.bitrate<0||report.bitrate>1e10)return false;
    if(member.relayQuality&&now-member.relayQuality.at<2000)return false;
    member.relayQuality={rttMs:report.rttMs,bitrate:report.bitrate,at:now};return true;
}
function quality(member,now){const q=member?.relayQuality;return q&&now-q.at<=60000?q:null;}
function better(a,b){if(a.depth!==b.depth)return a.depth<b.depth;if(a.mobile!==b.mobile)return Number(a.mobile)<Number(b.mobile);
    if(a.quality&&b.quality){if(a.quality.bitrate!==b.quality.bitrate)return a.quality.bitrate>b.quality.bitrate;return a.quality.rttMs<b.quality.rttMs;}
    return false; // Unknown measurements are not treated as zero capacity.
}
function order(members){return [...members.keys()].sort((a,b)=>Number(mobile(members.get(a)))-Number(mobile(members.get(b))));}
// Select the shallowest reachable donor with spare capacity. Stable order
// breaks ties; previous links are preferred when their depth remains bounded.
function donor(nodes,child,blocked,maxDepth=Infinity,preferred){
    const usable=p=>p.sid!==child&&p.children<p.capacity&&p.depth<maxDepth&&!blocked(p.sid,child);
    if(preferred!=null){const p=nodes.get(preferred);if(p&&usable(p))return p;}
    let best;
    for(const p of nodes.values())if(usable(p)&&(!best||better(p,best)))best=p;
    return best;
}
function build(members,{root,fanout=3,rootFanout=fanout,previous=new Map(),blocked=()=>false,forest=false,now=Date.now()}={}){
    if(!Number.isSafeInteger(fanout)||fanout<1||!Number.isSafeInteger(rootFanout)||rootFanout<1)throw Error('Invalid webcast fanout');
    const ids=order(members),parents=new Map(),nodes=new Map(),pending=new Set(ids),roots=[];
    if(!members.has(root))root=ids[0];
    if(root==null)return {root,parents,nodes,roots};
    const maxDepth=fanout>1?Math.ceil(Math.log(Math.max(1,ids.length))/Math.log(fanout))+1:Infinity;
    const children=new Map();for(const [child,parent] of previous)if(members.has(child)&&members.has(parent)&&child!==root&&child!==parent&&!blocked(parent,child)){
        if(!children.has(parent))children.set(parent,[]);children.get(parent).push(child);
    }
    function add(sid,p){pending.delete(sid);if(p){parents.set(sid,p.sid);p.children++;}else roots.push(sid);
        const n={sid,depth:p?p.depth+1:0,children:0,capacity:p?fanout:rootFanout,mobile:mobile(members.get(sid)),quality:quality(members.get(sid),now)};nodes.set(sid,n);return n;}
    // Restore connected branches first, then attach orphan branches or new
    // members. Do not reparent an intact branch just because someone speaks.
    function restore(start){const queue=[start];for(let i=0;i<queue.length;i++){const p=queue[i];for(const child of children.get(p.sid)||[]){if(p.children>=p.capacity||p.depth>=maxDepth)break;if(pending.has(child))queue.push(add(child,p));}}}
    restore(add(root));
    while(pending.size){let progress=false;
        for(const child of [...pending]){if(!pending.has(child))continue;const old=previous.get(child);
            // Try the top of each orphan subtree before its descendants.
            if(pending.has(old)&&children.get(old)?.includes(child))continue;
            const p=donor(nodes,child,blocked,maxDepth,old);if(!p)continue;restore(add(child,p));progress=true;}
        if(progress)continue;
        // Sparse/failed links may require a deeper path. Never claim a depth
        // guarantee on an arbitrary disconnected network.
        for(const child of pending){const p=donor(nodes,child,blocked);if(p){restore(add(child,p));progress=true;break;}}
        if(progress)continue;
        if(!forest)break;
        restore(add(pending.values().next().value));
    }
    return {root,parents,nodes,roots};
}
// Legacy WebcastServer adapter. Its wire protocol stays the same: the donor
// gets participantConnected; a retired physical link gets the existing
// participantDisconnected notification at its two endpoints only.
function reconcileWebcast(room,emit){
    const people=room.participants.filter(p=>p.online!==false&&(p.role==='receiver'||p===room.publisherParticipant)),members=new Map(people.map(p=>[p.id,p]));
    const publisher=members.get(room.publisherParticipant?.id);
    if(!publisher||publisher.role!=='publisher')return;
    const previous=new Map(),old=new Map();
    for(const p of people)for(const d of p.donors||[])if(members.has(d.id)&&d.id!==p.id){old.set(key(d.id,p.id),[d.id,p.id]);if(!previous.has(p.id))previous.set(p.id,d.id);}
    const {parents}=build(members,{root:publisher.id,fanout:room.maxChildren,rootFanout:room.maxRootChildren,previous});
    for(const p of people){p.donors.length=0;p.receivers.length=0;}
    for(const [child,parent] of parents){const p=members.get(parent),c=members.get(child);p.receivers.push(c);c.donors.push(p);}
    for(const [parent,child] of old.values())if(parents.get(child)!==parent){emit(parent,'participantDisconnected',child);emit(child,'participantDisconnected',parent);}
    for(const [child,parent] of parents)if(!old.has(key(parent,child))){const c=members.get(child);emit(parent,'participantConnected',{broadcastRole:'receiver',username:c.username,sid:child,info:c.info,fromSid:child});}
    return parents;
}
module.exports={key,order,donor,build,reconcileWebcast,updateRelay};
