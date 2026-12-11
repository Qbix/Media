'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const LimitedTransport=require('../../web/js/tools/webrtc/LimitedTransport');

let serial=0;
class FakeTrack extends EventTarget {
    constructor(kind,id,{muted=false}={}){super();this.kind=kind;this.id=id;this.muted=muted;this.enabled=true;this.readyState='live';}
    clone(){return new FakeTrack(this.kind,this.id+'-display-'+(++serial),{muted:this.muted});}
    unmute(){if(!this.muted)return;this.muted=false;this.dispatchEvent(new Event('unmute'));}
    stop(){this.readyState='ended';}
}
class FakeStream {
    constructor(tracks=[]){this.id='stream-'+(++serial);this.tracks=[];for(const track of tracks)this.addTrack(track);}
    addTrack(track){if(!this.tracks.includes(track))this.tracks.push(track);}
    removeTrack(track){const i=this.tracks.indexOf(track);if(i>=0)this.tracks.splice(i,1);}
    getTracks(){return this.tracks.slice();}
    getAudioTracks(){return this.tracks.filter(t=>t.kind==='audio');}
    getVideoTracks(){return this.tracks.filter(t=>t.kind==='video');}
    get active(){return this.tracks.some(t=>t.readyState==='live');}
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(predicate,timeout=1500){const end=Date.now()+timeout;while(Date.now()<end){if(predicate())return;await delay(5);}assert.fail('Timed out waiting for handoff state');}
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}

function fixture(onReplace=()=>true,overlap=2){
    const events=[],emitted=[],errors=[],logical=new Map(),origin='stage-member',transitionId='reservation:'+origin;
    const t=new LimitedTransport({
        selfSid:()=> 'listener',routeOverlapMs:overlap,pcConfig:{},socket:{connected:true,emit(name,body){emitted.push({name,body});events.push(['emit',name]);}},
        rosterChanged(){},onReady(){},onRoutable(){},onData(){},
        onTrack(p,meta,track){const k=meta.origin+':'+meta.source;logical.set(k,track);events.push(['add',k,track.id]);},
        onTrackReplaced(p,meta,oldTrack,newTrack,stream){const k=meta.origin+':'+meta.source;events.push(['replace-start',k,oldTrack.id,newTrack.id]);return Promise.resolve(onReplace({p,meta,oldTrack,newTrack,stream,events})).then(value=>{logical.set(k,newTrack);events.push(['replace-ready',k,newTrack.id]);return value;});},
        onTrackRemoved(p,meta,track){const k=meta.origin+':'+meta.source;if(logical.get(k)===track)logical.delete(k);events.push(['remove',k,track.id]);},
        onError(error){errors.push(error);events.push(['error',String(error)]);}
    });
    t.incarnation='incarnation';t.revision=0;
    t.roster=new Map([
        ['listener',{sid:'listener',memberId:'listener-member',access:{permissions:['mic','camera']}}],
        ['relay',{sid:'relay',memberId:'relay-member',access:{permissions:['mic','camera']}}],
        ['stage',{sid:'stage',memberId:origin,access:{permissions:['mic','camera']}}]
    ]);
    t.grants=new Map([['stage',new Set(['audio','video'])]]);
    const makeEdge=(id,from,origins,candidateOrigins)=>({id,from,to:'listener',origins,candidateOrigins,manifest:new Map(),remoteTracks:new Map(),senders:new Map(),chain:Promise.resolve(),closed:false,ready:true,pc:{close(){}}});
    const primary=makeEdge('primary','relay',[origin]);
    const candidate=makeEdge('candidate','stage',[],[{origin,transitionId}]);
    t.edges=new Map([[primary.id,primary],[candidate.id,candidate]]);t.active=new Set(t.edges.keys());
    t.routeTransitions=new Map([[transitionId,{id:transitionId,origin,incoming:'listener',primaryEdgeId:primary.id,candidateEdgeId:candidate.id}]]);
    function source(edge,index,kind,purpose,{muted=false}={}){
        const meta={origin,source:kind+'-'+index,group:'stage-av',purpose,kind,mid:String(index)},track=new FakeTrack(kind,edge.id+'-'+kind+'-'+index,{muted}),transceiver={mid:String(index)};
        edge.manifest.set(String(index),meta);edge.remoteTracks.set(transceiver,track);return {meta,track,key:origin+':'+meta.source};
    }
    return {t,events,emitted,errors,logical,origin,transitionId,primary,candidate,source};
}

test('candidate waits for usability, replaces before retiring, then commits once',async()=>{
    const oldMediaStream=global.MediaStream;global.MediaStream=FakeStream;
    const gate=deferred(),f=fixture(()=>gate.promise,3);
    try{
        const old=f.source(f.primary,0,'audio','mic'),next=f.source(f.candidate,0,'audio','mic',{muted:true});
        f.t.applyManifest(f.primary);await delay(0);
        const oldDisplay=f.logical.get(old.key);assert(oldDisplay);assert.equal(f.t.received.get(old.key).track,old.track);
        f.t.applyManifest(f.candidate);await delay(70);
        assert.equal(f.t.received.get(old.key).track,old.track);assert.equal(f.events.some(e=>e[0]==='replace-start'),false);assert.equal(f.emitted.length,0);
        next.track.unmute();await waitFor(()=>f.events.some(e=>e[0]==='replace-start'));
        assert.equal(f.events.filter(e=>e[0]==='replace-start').length,1);assert.equal(oldDisplay.readyState,'live');assert.equal(f.emitted.length,0);
        gate.resolve(true);await waitFor(()=>f.emitted.some(e=>e.name.endsWith('/limitedRouteCommitted')));
        const selected=f.t.received.get(old.key);assert.equal(selected.track,next.track);assert.equal(f.logical.get(old.key),selected.display);assert.equal(oldDisplay.readyState,'ended');
        const commits=f.emitted.filter(e=>e.name.endsWith('/limitedRouteCommitted'));assert.equal(commits.length,1);assert.deepEqual(commits[0].body,{transitionId:f.transitionId,edgeId:'candidate',origin:f.origin,incarnation:'incarnation'});
        assert(f.events.findIndex(e=>e[0]==='replace-ready')<f.events.findIndex(e=>e[0]==='emit'));
        f.primary.origins=[];f.candidate.origins=[f.origin];f.candidate.candidateOrigins=[];f.t.routeTransitions.clear();f.t.applyManifest(f.primary);
        assert.equal(f.logical.get(old.key),selected.display);assert.equal(f.events.filter(e=>e[0]==='remove').length,0);assert.deepEqual(f.errors,[]);
    }finally{f.t.close();global.MediaStream=oldMediaStream;}
});

test('audio and video from one speaker switch atomically before route commit',async()=>{
    const oldMediaStream=global.MediaStream;global.MediaStream=FakeStream;
    const f=fixture(()=>true,0);
    try{
        const oldAudio=f.source(f.primary,0,'audio','mic'),oldVideo=f.source(f.primary,1,'video','camera');
        const newAudio=f.source(f.candidate,0,'audio','mic',{muted:true}),newVideo=f.source(f.candidate,1,'video','camera',{muted:true});
        f.t.applyManifest(f.primary);await delay(0);assert(f.logical.has(oldAudio.key));assert(f.logical.has(oldVideo.key));
        f.t.applyManifest(f.candidate);newAudio.track.unmute();await delay(0);f.t.commitCandidate(f.transitionId);
        assert.equal(f.events.filter(e=>e[0]==='replace-start').length,0);assert.equal(f.emitted.length,0);
        newVideo.track.unmute();await waitFor(()=>f.emitted.some(e=>e.name.endsWith('/limitedRouteCommitted')));
        assert.equal(f.events.filter(e=>e[0]==='replace-ready').length,2);assert.equal(f.t.received.get(oldAudio.key).track,newAudio.track);assert.equal(f.t.received.get(oldVideo.key).track,newVideo.track);
        assert.equal(f.emitted.filter(e=>e.name.endsWith('/limitedRouteCommitted')).length,1);assert.deepEqual(f.errors,[]);
    }finally{f.t.close();global.MediaStream=oldMediaStream;}
});

test('failed replacement rolls back to the live tree route and never commits',async()=>{
    const oldMediaStream=global.MediaStream;global.MediaStream=FakeStream;
    const f=fixture(()=>Promise.reject(Error('playback blocked')),0);
    try{
        const old=f.source(f.primary,0,'audio','mic'),next=f.source(f.candidate,0,'audio','mic',{muted:true});
        f.t.applyManifest(f.primary);await delay(0);const oldDisplay=f.logical.get(old.key);
        f.t.applyManifest(f.candidate);next.track.unmute();await waitFor(()=>f.errors.length===1);
        assert.equal(f.t.received.get(old.key).track,old.track);assert.equal(f.logical.get(old.key),oldDisplay);assert.equal(oldDisplay.readyState,'live');
        assert.equal(f.emitted.filter(e=>e.name.endsWith('/limitedRouteCommitted')).length,0);assert.equal(f.errors.length,1);assert.match(String(f.errors[0]),/playback blocked/);
        const candidate=f.t.inbound.get(old.key).get('candidate');assert.equal(candidate.display.readyState,'ended');
    }finally{f.t.close();global.MediaStream=oldMediaStream;}
});

test('candidate arriving before its primary is held and reconsidered safely',async()=>{
    const oldMediaStream=global.MediaStream;global.MediaStream=FakeStream;
    const f=fixture(()=>true,0);
    try{
        const old=f.source(f.primary,0,'audio','mic'),next=f.source(f.candidate,0,'audio','mic');
        f.t.applyManifest(f.candidate);await delay(0);f.t.commitCandidate(f.transitionId);assert.equal(f.t.received.has(old.key),false);assert.equal(f.emitted.length,0);
        f.t.applyManifest(f.primary);await waitFor(()=>f.emitted.some(e=>e.name.endsWith('/limitedRouteCommitted')));
        assert.equal(f.t.received.get(old.key).track,next.track);assert.equal(f.events.filter(e=>e[0]==='replace-ready').length,1);
        assert.equal(f.emitted.filter(e=>e.name.endsWith('/limitedRouteCommitted')).length,1);assert.deepEqual(f.errors,[]);
    }finally{f.t.close();global.MediaStream=oldMediaStream;}
});
