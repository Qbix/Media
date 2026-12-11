/* Directed Media tree transport. Physical edges are never attached to logical participants. */
(function(root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./BroadcastTracks'));
    else root.Q.Media.WebRTC.DirectedTransport = factory(root.QbixBroadcastTracks);
})(typeof window !== 'undefined' ? window : globalThis, function(BroadcastTracks) {
    'use strict';
    const prefix='Media/webrtc/';
    const MAX_SOURCES=64;
    let sharedPromise;
    function sharedTracks(){
        if(BroadcastTracks||globalThis.QbixBroadcastTracks)return Promise.resolve(BroadcastTracks||globalThis.QbixBroadcastTracks);
        if(!sharedPromise){if(typeof globalThis.Q?.addScript!=='function')return Promise.reject(Error('Load BroadcastTracks.js before DirectedTransport.js'));
            sharedPromise=new Promise((resolve,reject)=>globalThis.Q.addScript('{{Media}}/js/tools/webrtc/BroadcastTracks.js',()=>globalThis.QbixBroadcastTracks?resolve(globalThis.QbixBroadcastTracks):reject(Error('BroadcastTracks unavailable'))));}
        return sharedPromise;
    }
    class DirectedTransport {
        constructor(opts) {
            this.o=opts;this.edges=new Map();this.roster=new Map();this.local=new Map();this.received=new Map();
            this.accessOverrides=new Map();this.displayStreams=new Map();this.revision=-1;this.incarnation=null;
            this.active=new Set();this.closed=false;this.initialized=false;this.routable=new Set();
        }
        emit(name,m) {if(!this.closed)this.o.socket.emit(prefix+name,{...m,incarnation:this.incarnation});}
        self() {return this.o.selfSid();}
        member(sid) {return this.roster.get(sid);}
        selfMember() {return this.member(this.self())?.memberId;}
        memberById(id) {return [...this.roster.values()].find(p=>p.memberId===id);}
        applyTopology(s) {
            if(this.closed||!s||!Array.isArray(s.roster)||!Array.isArray(s.edges)||!Array.isArray(s.pending)||!Array.isArray(s.probes))return;
            if(this.incarnation && this.incarnation!==s.incarnation) return;
            if(s.revision<this.revision)return;
            this.incarnation=s.incarnation;this.revision=s.revision;
            const previous=this.roster;
            this.roster=new Map(s.roster.map(p=>{
                const override=this.accessOverrides.get(p.memberId);
                const old=previous.get(p.sid);
                if(override && old && JSON.stringify(old.serverAccess)===JSON.stringify(p.access))return [p.sid,{...p,serverAccess:p.access,access:override}];
                this.accessOverrides.delete(p.memberId);
                return [p.sid,{...p,serverAccess:p.access}];
            }));
            for(const key of this.accessOverrides.keys())if(!this.memberById(key))this.accessOverrides.delete(key);
            this.o.rosterChanged([...this.roster.values()]);
            const relevant=e=>e.from===this.self()||e.to===this.self();
            const desired=new Map([...s.edges].filter(relevant).map(e=>[e.id,e]));
            const oldActive=this.active;this.active=new Set(s.edges.map(e=>e.id));
            for(const [id,e] of this.edges)if(!desired.has(id))this.closeEdge(e);
            for(const [id,e] of desired)if(!this.edges.has(id))this.makeEdge(e);
            for(const [key,s] of this.received)if(!this.active.has(s.edgeId)||!this.memberById(s.meta.origin))this.removeReceived(key);
            for(const e of this.edges.values())if(this.active.has(e.id)&&e.to===this.self())this.applyManifest(e);
            for(const e of this.edges.values())if(this.active.has(e.id)&&!oldActive.has(e.id)&&!e.ready){
                clearTimeout(e.failureTimer);e.failureTimer=setTimeout(()=>{if(!e.closed&&(e.pc.connectionState!=='connected'||e.channel?.readyState!=='open'))this.emit('limitedEdgeFailed',{edgeId:e.id});},3000);
            }
            this.sync();this.checkReady();
        }
        makeEdge(spec) {
            const pc=new RTCPeerConnection(this.o.pcConfig);
            const e={...spec,pc,senders:new Map(),manifest:new Map(),candidates:[],remoteTracks:new Map(),chain:Promise.resolve(),dirty:false,closed:false,ready:false};
            this.edges.set(e.id,e);
            pc.onicecandidate=({candidate})=>{if(candidate)this.signal(e,'candidate',{candidate:candidate.toJSON?candidate.toJSON():candidate});};
            pc.onconnectionstatechange=()=>{
                if(pc.connectionState==='connected'){clearTimeout(e.failureTimer);this.linkReady(e);}
                if(['failed','disconnected'].includes(pc.connectionState)){
                    e.ready=false;
                    clearTimeout(e.failureTimer);
                    e.failureTimer=setTimeout(()=>{if(!e.closed&&pc.connectionState!=='connected')this.emit('limitedEdgeFailed',{edgeId:e.id});},pc.connectionState==='failed'?0:3000);
                }
            };
            pc.ontrack=ev=>{e.remoteTracks.set(ev.transceiver,ev.track);this.applyManifest(e);};
            pc.ondatachannel=({channel})=>{
                if(e.from===this.self()||channel.label!=='media-limited-tree-v1')return channel.close();
                this.bindChannel(e,channel);
            };
            if(e.from===this.self()) {
                this.bindChannel(e,pc.createDataChannel('media-limited-tree-v1',{ordered:true}));
                pc.onnegotiationneeded=()=>this.schedule(e);
                this.schedule(e);
            }
            return e;
        }
        bindChannel(e,ch) {
            e.channel=ch;
            ch.onopen=()=>{
                this.linkReady(e);
            };
            ch.onclose=()=>{e.ready=false;if(!e.closed)this.emit('limitedEdgeFailed',{edgeId:e.id});this.checkReady();};
        }
        linkReady(e) {
            if(e.closed||e.ready||e.pc.connectionState!=='connected'||e.channel?.readyState!=='open')return;
            e.ready=true;this.checkReady();
        }
        signal(e,type,body) {this.emit('signalling',{...body,type,edgeId:e.id,targetSid:e.from===this.self()?e.to:e.from});}
        task(e,fn) {
            e.chain=e.chain.then(()=>{if(!e.closed&&!this.closed)return fn();}).catch(err=>{if(!e.closed&&!this.closed){this.o.onError(err);this.emit('limitedEdgeFailed',{edgeId:e.id});}});
            return e.chain;
        }
        schedule(e) {
            e.dirty=true;
            if(e.scheduled)return;
            e.scheduled=true;
            this.task(e,async()=>{
                e.scheduled=false;
                if(e.pc.signalingState!=='stable'||!e.dirty)return;
                e.dirty=false;
                await e.pc.setLocalDescription(await e.pc.createOffer());
                const manifest=[...e.senders.values()].map(x=>({...x.meta,mid:x.transceiver.mid}));
                this.signal(e,'offer',{sdp:e.pc.localDescription.sdp,manifest});
            });
        }
        async flushIce(e) {for(const c of e.candidates.splice(0))await e.pc.addIceCandidate(c);}
        onSignal(m) {
            const e=this.edges.get(m.edgeId);
            if(!e||m.incarnation!==this.incarnation||m.fromSid!==(e.from===this.self()?e.to:e.from))return;
            this.task(e,async()=>{
                if(m.type==='candidate'){
                    if(!e.pc.remoteDescription){if(e.candidates.length<128)e.candidates.push(m.candidate);return;}
                    await e.pc.addIceCandidate(m.candidate);return;
                }
                if(m.type==='offer'&&e.to===this.self()){
                    const manifest=Array.isArray(m.manifest)?m.manifest:[];
                    if(manifest.length>MAX_SOURCES)throw Error('Media manifest too large');
                    e.manifest=new Map(manifest.filter(x=>x&&x.mid!=null).map(x=>[String(x.mid),x]));
                    await e.pc.setRemoteDescription({type:'offer',sdp:m.sdp});
                    for(const t of e.pc.getTransceivers())t.direction='recvonly';
                    await e.pc.setLocalDescription(await e.pc.createAnswer());
                    this.signal(e,'answer',{sdp:e.pc.localDescription.sdp});
                    await this.flushIce(e);this.applyManifest(e);
                }else if(m.type==='answer'&&e.from===this.self()){
                    await e.pc.setRemoteDescription({type:'answer',sdp:m.sdp});await this.flushIce(e);
                    if(e.dirty)this.schedule(e);
                }
            });
        }
        updateAccess(sid, access) {
            const p=this.member(sid);if(!p)return;
            p.access=access;this.accessOverrides.set(p.memberId,access);
            for(const e of this.edges.values())if(e.to===this.self()&&this.active.has(e.id))this.applyManifest(e);
            this.sync();
        }
        allowed(p,purpose) {
            const permission={camera:'camera',mic:'mic',screen:'screen',screenAudio:'screen'}[purpose];
            return !!permission&&!!(p?.access?.isAdmin||p?.access?.permissions?.includes(permission));
        }
        validMeta(m){
            if(!m||typeof m.origin!=='string'||typeof m.source!=='string'||m.source.length>128||typeof m.group!=='string'||m.group.length>128||m.mid==null)return false;
            const p=this.memberById(m.origin);if(!p||m.origin===this.selfMember())return false;
            return m.kind===(m.purpose==='mic'||m.purpose==='screenAudio'?'audio':'video')&&this.allowed(p,m.purpose);
        }
        key(m){return (BroadcastTracks||globalThis.QbixBroadcastTracks)?.originKey(m)??(m.origin+':'+m.source);}
        applyManifest(e) {
            if(e.closed||!this.active.has(e.id)||e.to!==this.self())return;
            const want=new Map();
            for(const [t,track] of e.remoteTracks){
                const m=e.manifest.get(String(t.mid));
                if(m&&this.validMeta(m)&&track.kind===m.kind&&track.readyState==='live')want.set(this.key(m),{track,meta:m});
            }
            for(const [k,s] of this.received)if(s.edgeId===e.id&&!want.has(k))this.removeReceived(k);
            for(const [k,s] of want) {
                const prev=this.received.get(k);if(prev?.track===s.track&&prev.edgeId===e.id)continue;
                if(prev)this.removeReceived(k);
                if(this.received.size>=MAX_SOURCES)break;
                const display=s.track.clone(),group=s.meta.origin+':'+s.meta.group;
                let stream=this.displayStreams.get(group);
                if(!stream)this.displayStreams.set(group,stream=new MediaStream());
                stream.addTrack(display);
                this.received.set(k,{...s,display,stream,group,edgeId:e.id});
                s.track.addEventListener('ended',()=>{if(this.received.get(k)?.track===s.track){this.removeReceived(k);this.sync();}},{once:true});
                this.o.onTrack(this.memberById(s.meta.origin),s.meta,display,stream);
            }
            this.sync();
        }
        removeReceived(k){
            const s=this.received.get(k);if(!s)return;
            this.received.delete(k);s.stream.removeTrack(s.display);
            this.o.onTrackRemoved(this.memberById(s.meta.origin),s.meta,s.display);s.display.stop();
            if(!s.stream.getTracks().length)this.displayStreams.delete(s.group);
        }
        publishTracks(tracks) {
            for(const t of tracks){
                const track=t.mediaStreamTrack;if(!track||track.readyState==='ended'||this.local.has(track.id))continue;
                const purpose=t.screensharing?(track.kind==='audio'?'screenAudio':'screen'):(track.kind==='audio'?'mic':'camera');
                this.local.set(track.id,{track,source:track.id,group:t.stream?.id||track.id,purpose});
                track.addEventListener('ended',()=>{this.local.delete(track.id);this.sync();},{once:true});
            }
            this.sync();
        }
        withdrawLocal(tracks) {
            if(!tracks)this.local.clear();
            else for(const t of tracks)this.local.delete(t.mediaStreamTrack?.id||t.id);
            this.sync();
        }
        replaceLocal(track, options={}) {
            const old=[...this.local.values()].find(s=>s.track.kind===track.kind&&(options.previousTrackId?s.track.id===options.previousTrackId:!['screen','screenAudio'].includes(s.purpose)));
            if(old){this.local.delete(old.track.id);this.local.set(track.id,{...old,track,source:track.id});track.addEventListener('ended',()=>{this.local.delete(track.id);this.sync();},{once:true});}
            this.sync();return old?.track.id;
        }
        syncEdge(e,self,relay,accept=()=>true) {
            this.task(e,async()=>{
                const wanted=new Map();
                for(const s of this.local.values())if(s.track.readyState==='live'&&this.allowed(this.member(this.self()),s.purpose)) {
                    const meta={origin:self,source:s.source,group:s.group,purpose:s.purpose,kind:s.track.kind,...(s.previewOnly?{previewOnly:true}:{}),...(s.screenGeneration?{screenGeneration:s.screenGeneration}:{})};
                    if(accept(meta))wanted.set(this.key(meta),{track:s.track,meta});
                }
                const target=this.member(e.to)?.memberId;
                if(relay)for(const [k,s] of this.received)if(s.meta.origin!==target&&s.meta.origin!==self&&s.track.readyState==='live'&&this.validMeta(s.meta)&&accept(s.meta))wanted.set(k,s);
                const shared=await sharedTracks();if(e.closed||this.closed)return;
                const changed=await shared.syncDirected(e,wanted,MAX_SOURCES,this.o.onError);
                if(changed)this.schedule(e);
            });
        }
        closeEdge(e){
            e.closed=true;clearTimeout(e.failureTimer);this.edges.delete(e.id);
            for(const [k,s] of this.received)if(s.edgeId===e.id)this.removeReceived(k);
            if(e.channel)e.channel.close();e.pc.close();
        }
        close(){
            this.closed=true;for(const e of [...this.edges.values()])this.closeEdge(e);
            this.local.clear();this.received.clear();this.roster.clear();this.accessOverrides.clear();
        }
    }
    DirectedTransport.sharedTracks=sharedTracks;
    return DirectedTransport;
});
