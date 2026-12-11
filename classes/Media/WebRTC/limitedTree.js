'use strict';
const {key,order,donor,build}=require('./WebcastTree');
// The conference uses the SAME donor tree as webcast. A stable bidirectional
// backbone (two directed PCs per link for the current transport) is independent
// of publisher grants. Direct publisher mesh is an overlay, not a new tree.
function plan(members,publishers,fanout,blocked=()=>false,state={},now=Date.now()){
    const edges=new Map();
    const add=(from,to,origin)=>{
        if(from===to||blocked(from,to))return false;
        const k=key(from,to);let e=edges.get(k);if(!e)edges.set(k,e={from,to,origins:[]});
        if(origin!=null&&!e.origins.includes(members.get(origin).memberId))e.origins.push(members.get(origin).memberId);
        return true;
    };
    const active=[...publishers].filter(s=>members.has(s));
    if(!fanout){for(const root of active)for(const to of members.keys())add(root,to,root);return edges;}
    const backbone=build(members,{root:state.root,fanout,previous:state.parents,blocked:(a,b)=>blocked(a,b)||blocked(b,a),forest:true,now});
    state.root=backbone.root;state.parents=backbone.parents;
    const neighbors=new Map([...members.keys()].map(s=>[s,[]]));
    for(const [child,parent] of backbone.parents){neighbors.get(parent).push(child);neighbors.get(child).push(parent);add(parent,child);add(child,parent);}
    const ids=order(members);
    for(const root of active){
        const reached=new Map([[root,{sid:root,depth:0,children:0,capacity:fanout+1}]]),queue=[root];
        const reach=(from,to)=>{if(reached.has(to)||!add(from,to,root))return false;const p=reached.get(from);reached.set(to,{sid:to,depth:p.depth+1,children:0,capacity:fanout+1});queue.push(to);return true;};
        // Every active/warming publisher gets the direct feed when possible.
        for(const to of active)if(to!==root)reach(root,to);
        let cursor=0;
        function spread(){while(cursor<queue.length){const from=queue[cursor++];for(const to of neighbors.get(from)){if(reach(from,to))reached.get(from).children++;}}}
        spread();
        // A blocked backbone may split into components. Use a bounded extra
        // directed link only when a reachable donor can actually bridge it.
        let progress=true;while(progress&&reached.size<members.size){progress=false;for(const to of ids){if(reached.has(to))continue;const p=donor(reached,to,blocked);if(p&&reach(p.sid,to)){p.children++;spread();progress=true;}}}
    }
    for(const e of edges.values())e.origins.sort();return edges;
}
module.exports={plan};
