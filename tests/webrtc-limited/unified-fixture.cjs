'use strict';
// Produce real server topology snapshots for both browser acceptance fixtures.
const {LimitedTopology}=require('../../classes/Media/WebRTC/limitedTopology');
const {key}=require('../../classes/Media/WebRTC/WebcastTree');
let now=1000;const latest=new Map();const t=new LimitedTopology({emit:(sid,event,s)=>latest.set(sid,s),now:()=>now,audioLimit:2,videoLimit:3,screenLimit:2,treeFanout:3});
const phases=[];const join=sid=>t.join({sid,username:sid,access:{permissions:['mic','camera','screen']}});
function save(name){phases.push({name,snapshot:latest.get([...t.members.keys()][0]),backbone:[...t.distribution.parents].flatMap(([c,p])=>[t.edges.get(key(c,p)).id,t.edges.get(key(p,c)).id])});}
const b={sid:'B',kinds:['video','screen'],screenGeneration:'screen-b'},f={sid:'F',kinds:['audio','screen'],screenGeneration:'screen-f'};
try{
 for(const sid of 'ABCDEFGH')join(sid);
 t.setState([{sid:'A',kinds:['audio']},b,f]);save('initial');
 t.setState([{sid:'A',kinds:['audio']},b,f],[{id:'handoff',kind:'audio',incoming:'G',outgoing:'A',handoffAt:8000}]);save('prewarm');
 const warm=latest.get('G');for(const route of warm.routeTransitions)t.commitRoute('G',{incarnation:t.incarnation,transitionId:route.id,edgeId:route.candidateEdgeId,origin:route.origin});save('routeCommit');
 now=8000;t.setState([b,f,{sid:'G',kinds:['audio']}]);save('handoff');
 const failed=[...t.edges.values()].find(e=>e.to==='H'&&e.origins.includes(t.members.get('B').memberId));
 t.failed(failed.to,{incarnation:t.incarnation,edgeId:failed.id});save('failure');
 t.leave('C');save('departure');join('I');save('join');
 t.setState([b,{sid:'F',kinds:['audio']},{sid:'G',kinds:['audio']}]);save('screenStop');
 console.log(JSON.stringify(phases));
}finally{t.close();}
