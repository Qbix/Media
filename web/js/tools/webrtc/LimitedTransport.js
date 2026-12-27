/* Experimental publisher transport. Server-authoritative grants and routes. */
(function(root,factory){
    if(typeof module==='object'&&module.exports)module.exports=factory(require('./DirectedTransport'),require('./BroadcastTracks'));
    else root.Q.Media.WebRTC.LimitedTransport=factory(root.Q.Media.WebRTC.DirectedTransport,root.QbixBroadcastTracks);
})(typeof window!=='undefined'?window:globalThis,function(DirectedTransport,BroadcastTracks){
    'use strict';
    class LimitedTransport extends DirectedTransport {
        constructor(o){super(o);this.grants=new Map();this.previews=new Set();this.snapshot=null;this.previewTrack=null;this.screenGenerations=new Map();this.screenCapture=null;this.screenSequence=0;this.screenStatus=null;this.slotRequests=new Map();this.relayTimer=null;this.relayMeasuring=false;this.routeTransitions=new Map();this.routeCommitTimers=new Map();this.committingRoutes=new Set();}
        applyTopology(s){
            if(this.closed||!s||!Array.isArray(s.grants)||!Array.isArray(s.roster)||!Array.isArray(s.edges)||!Array.isArray(s.pending)||!Array.isArray(s.probes)||!Number.isSafeInteger(s.revision)||s.revision<=this.revision||(this.incarnation&&s.incarnation!==this.incarnation))return;
            this.screenGenerations=new Map(s.grants.filter(g=>g.kinds.includes('screen')).map(g=>[g.sid,g.screenGeneration]));
            this.previews=new Set(s.previews||[]);this.grants=new Map(s.grants.map(g=>[g.sid,new Set(g.kinds)]));
            this.routeTransitions=new Map((s.routeTransitions||[]).filter(r=>r&&typeof r.id==='string').map(r=>[r.id,r]));
            for(const [id,timer] of [...this.routeCommitTimers])if(!this.routeTransitions.has(id)){clearTimeout(timer);this.routeCommitTimers.delete(id);this.committingRoutes.delete(id);}
            for(const id of [...this.committingRoutes])if(!this.routeTransitions.has(id))this.committingRoutes.delete(id);
            // Update route authorization before applying incoming manifests on retained edges.
            for(const spec of s.edges){const e=this.edges.get(spec.id);if(e){e.origins=spec.origins;e.candidateOrigins=spec.candidateOrigins;}}
            if(this.previewTrack&&!this.canPreview())this.withdrawPreview();
            this.snapshot=s;super.applyTopology(s);this.syncScreen();this.watchRelay();this.o.onTransitions?.(s);
        }
        allowed(p,purpose){return ['mic','camera','screen'].includes(purpose)&&super.allowed(p,purpose)&&!!(this.grants.get(p.sid)?.has(purpose==='mic'?'audio':purpose==='screen'?'screen':'video')||(purpose==='camera'&&this.previews.has(p.sid)));}
        validMeta(m){
            if(!super.validMeta(m))return false;
            const p=this.memberById(m.origin);
            if(m.purpose==='screen')return m.previewOnly!==true&&typeof m.screenGeneration==='string'&&this.screenGenerations.get(p.sid)===m.screenGeneration;
            return m.previewOnly===true ? m.purpose==='camera'&&this.previews.has(p.sid)&&!this.grants.get(p.sid)?.has('video') : !!this.grants.get(p.sid)?.has(m.kind);
        }
        routeCandidate(e,origin){return Array.isArray(e?.candidateOrigins)?e.candidateOrigins.find(x=>x?.origin===origin):null;}
        routeRole(e,origin){return Array.isArray(e?.origins)&&e.origins.includes(origin)?'primary':this.routeCandidate(e,origin)?'candidate':null;}
        routeAllows(e,origin){return !!this.routeRole(e,origin)||(e&&!Array.isArray(e.origins)&&this.member(e.from)?.memberId===origin);}
        onSourceUsable(k,s){
            // Either side may become usable first. Reconsider every decoded
            // candidate for this logical source whenever its primary arrives.
            for(const source of this.inbound.get(k)?.values()||[]){const candidate=source.usable&&this.routeCandidate(this.edges.get(source.edgeId),source.meta.origin);if(!candidate||!this.routeTransitions.has(candidate.transitionId)||this.committingRoutes.has(candidate.transitionId))continue;
                clearTimeout(this.routeCommitTimers.get(candidate.transitionId));this.routeCommitTimers.set(candidate.transitionId,setTimeout(()=>this.commitCandidate(candidate.transitionId),50));}
        }
        commitCandidate(id){
            this.routeCommitTimers.delete(id);const t=this.routeTransitions.get(id);if(!t||this.committingRoutes.has(id))return;
            const selected=[...this.received].filter(([,s])=>s.meta.origin===t.origin);if(!selected.length)return;
            const replacements=[];
            for(const [k,current] of selected){const candidate=this.inbound.get(k)?.get(t.candidateEdgeId);if(!candidate?.usable||candidate.track.readyState!=='live')return;replacements.push([k,current,candidate]);}
            this.committingRoutes.add(id);
            Promise.all(replacements.map(([k,current,candidate])=>current===candidate?true:this.selectSource(k,candidate))).then(results=>{
                if(results.some(ok=>ok!==true)){this.committingRoutes.delete(id);return;}
                const current=this.routeTransitions.get(id),edge=this.edges.get(t.candidateEdgeId);
                if(!this.closed&&current&&current.origin===t.origin&&this.routeCandidate(edge,t.origin)?.transitionId===id){this.emit('limitedRouteCommitted',{transitionId:id,edgeId:t.candidateEdgeId,origin:t.origin});
                    // Socket.IO is ordered, but the commit has no application
                    // acknowledgement. Retry idempotently until a snapshot
                    // removes the transition.
                    if(this.routeTransitions.has(id))this.routeCommitTimers.set(id,setTimeout(()=>{this.routeCommitTimers.delete(id);this.committingRoutes.delete(id);this.commitCandidate(id);},1000));}
            }).catch(err=>{this.committingRoutes.delete(id);this.o.onError(err);});
        }
        applyManifest(e){
            if(!e.manifest)return super.applyManifest(e);
            const original=e.manifest,seen=new Set();
            e.manifest=new Map([...original].filter(([,m])=>{
                if(!this.routeAllows(e,m.origin)||!this.validMeta(m))return false;
                const key=m.origin+':'+m.purpose;if(seen.has(key))return false;seen.add(key);return true;
            }));
            try{super.applyManifest(e);}finally{e.manifest=original;}
        }
        sync(){
            const self=this.selfMember();if(!self)return;
            for(const e of this.edges.values())if(this.active.has(e.id)&&e.from===this.self()){
                const seen=new Set();
                this.syncEdge(e,self,!!this.snapshot?.treeFanout,m=>{
                    if(!this.routeAllows(e,m.origin))return false;
                    const p=this.memberById(m.origin);if(!p)return false;
                    const permitted=m.purpose==='screen'?typeof m.screenGeneration==='string'&&this.screenGenerations.get(p.sid)===m.screenGeneration:m.previewOnly===true?m.kind==='video'&&this.previews.has(p.sid)&&!this.grants.get(p.sid)?.has('video'):this.grants.get(p.sid)?.has(m.kind);
                    const key=m.origin+':'+m.purpose;if(!permitted||seen.has(key))return false;seen.add(key);return true;
                });
            }
        }
        // The browser chooser must run directly in the user's click handler.
        // Capture stays local until both the matching grant and topology arrive.
        startScreen(capture,success,failure){
            if(this.closed||!this.selfMember()||!this.snapshot?.screenLimit||!super.allowed(this.member(this.self()),'screen')||this.screenCapture){failure?.(Error('Screen sharing unavailable'));return;}
            const c={id:this.selfMember()+':'+(++this.screenSequence),success,failure,state:'choosing',requested:false,track:null,generation:null,started:false};this.screenCapture=c;this.reportScreenStatus('choosing');
            let result;try{result=capture();}catch(err){this.stopScreen(false,err);return;}
            Promise.resolve(result).then(stream=>{
                const tracks=stream.getTracks(),track=tracks.find(t=>t.kind==='video');for(const other of tracks)if(other!==track)other.stop();
                if(this.closed||this.screenCapture!==c){track?.stop();return;}
                if(!track||track.readyState!=='live'){this.stopScreen(false,Error('No display video'));return;}
                c.track=track;c.stream=stream;track.addEventListener('ended',()=>{if(this.screenCapture===c)this.stopScreen();},{once:true});
                c.requested=true;c.state='queued';this.reportScreenStatus('queued');this.emit('limitedScreenRequest',{requestId:c.id});
            }).catch(err=>{if(this.screenCapture===c)this.stopScreen(false,err);});
        }
        reportScreenStatus(state,details){this.screenStatus={state,details};this.o.onScreenStatus?.(state,details);}
        onScreenStatus(m){
            if(this.closed||!m||typeof m.requestId!=='string')return;
            const c=this.screenCapture;
            if(!c||c.id!==m.requestId){if(m.state==='granted'&&typeof m.generation==='string')this.emit('limitedScreenStop',{requestId:m.requestId,generation:m.generation});return;}
            if(m.state==='granted'&&typeof m.generation==='string'){c.generation=m.generation;this.syncScreen();}
            else if(m.state==='queued'){c.state='queued';this.reportScreenStatus('queued',m);}
            else if(m.state==='ending'&&m.generation===c.generation)this.stopScreen();
            else if(['denied','revoked','stopped'].includes(m.state))this.stopScreen(false,m.state==='denied'?Error('Screen slot unavailable'):null);
        }
        syncScreen(){const c=this.screenCapture;if(!c)return;if(!super.allowed(this.member(this.self()),'screen')){this.stopScreen();return;}if(!c.generation)return;
            const generation=this.screenGenerations.get(this.self());
            if(c.started&&generation!==c.generation){this.stopScreen(false);return;}
            if(c.started||generation!==c.generation||c.track?.readyState!=='live')return;
            c.started=true;c.state='live';this.local.set(c.track.id,{track:c.track,source:c.track.id,group:c.stream.id||c.track.id,purpose:'screen',screenGeneration:c.generation});
            try{this.o.onScreenStarted?.(c.track,c.stream);this.sync();this.reportScreenStatus('live');c.success?.();}catch(err){this.stopScreen(true,err);}
        }
        stopScreen(notify=true,error=null){const c=this.screenCapture;if(!c)return;this.screenCapture=null;
            if(notify&&c.requested)this.emit('limitedScreenStop',{requestId:c.id,generation:c.generation});
            if(c.track){this.local.delete(c.track.id);c.track.stop();this.sync();}
            if(c.started)this.o.onScreenStopped?.(c.track);else c.failure?.(error||Error('Screen sharing canceled'));
            this.reportScreenStatus('idle');
        }
        // One outstanding promise per legacy request event. Subscribe before
        // emitting, and settle it when this socket incarnation is closed.
        requestSlot(name,event){
            if(this.closed||!this.selfMember()||this.o.socket.connected===false)return Promise.resolve({answer:false});
            const existing=this.slotRequests.get(name);if(existing)return existing.promise;
            let resolve;const promise=new Promise(r=>{resolve=r;});
            const finish=m=>{event.off(name,finish);this.slotRequests.delete(name);resolve({answer:m?.answerValue===true,fromSid:m?.fromSid,limit:m?.limit});};
            this.slotRequests.set(name,{promise,finish});event.on(name,finish);
            try{this.o.socket.emit('Media/webrtc/'+name,{type:'request'});}catch(_){finish(null);}
            return promise;
        }
        // A new socket has no allocator grants. Restore only the user's
        // previously enabled local media, never reuse old generation tokens.
        async restoreLocalIntent(intent,controls){
            if(this.closed||(!intent.audio&&!intent.video))return false;
            const result=await (intent.audio&&intent.video?controls.canITurnCameraAndMicOn():intent.audio?controls.canITurnMicOn():controls.canITurnCameraOn());
            if(this.closed)return false;
            if(result?.answer===true){if(intent.audio)this.o.socket.emit('Media/webrtc/micEnabled');if(intent.video)this.o.socket.emit('Media/webrtc/cameraEnabled');return true;}
            if(intent.audio)controls.disableAudio();if(intent.video)controls.disableVideo('camera');return false;
        }
        updateAccess(sid,access){super.updateAccess(sid,access);if(sid===this.self())this.syncScreen();}
        publishTracks(tracks){super.publishTracks(tracks.filter(t=>!t.screensharing));}
        replaceLocal(track,options={}){
            if(track.kind==='video'&&!options.previousTrackId){const camera=[...this.local.values()].find(s=>s.purpose==='camera'&&!s.previewOnly);if(!camera)return;options={...options,previousTrackId:camera.track.id};}
            return super.replaceLocal(track,options);
        }
        canPreview(){return !this.closed&&this.previews.has(this.self())&&!this.grants.get(this.self())?.has('video');}
        publishPreview(track){
            if(!this.canPreview()||track?.kind!=='video'||track.readyState!=='live')return false;
            this.withdrawPreview();this.previewTrack=track;
            this.local.set(track.id,{track,source:track.id,group:track.id,purpose:'camera',previewOnly:true});this.sync();return true;
        }
        withdrawPreview(){if(!this.previewTrack)return;const t=this.previewTrack;this.previewTrack=null;this.local.delete(t.id);t.stop();this.sync();}
        consent(snapshot,preview){if(this.selfMember())this.emit('limitedConsent',{snapshot:!!snapshot,preview:!!preview});}
        watchRelay(){if(!this.snapshot?.treeFanout||this.relayTimer||this.closed)return;
            this.relayTimer=setInterval(async()=>{if(this.closed||this.relayMeasuring)return;this.relayMeasuring=true;
                try{const shared=BroadcastTracks||await DirectedTransport.sharedTracks();const sample=await shared.measure([...this.edges.values()].filter(e=>e.from===this.self()&&e.ready).map(e=>e.pc));if(sample&&!this.closed)this.emit('limitedRelayStats',sample);}catch(_){}finally{this.relayMeasuring=false;}},10000);
            this.relayTimer.unref?.();
        }
        checkReady(){if(!this.selfMember())return;const relevant=[...this.edges.values()].filter(e=>this.active.has(e.id));if(!this.initialized&&relevant.every(e=>e.ready)){this.initialized=true;this.o.onReady();}
            for(const p of this.roster.values())if(p.sid!==this.self()&&!this.routable.has(p.memberId)){this.routable.add(p.memberId);this.o.onRoutable(p);}}
        canRoute(id){return !this.closed&&!!this.memberById(id);}
        send(body,target=null){if(!this.closed&&this.selfMember())this.emit('limitedData',{body,target});}
        onData(m){if(!this.closed&&m?.incarnation===this.incarnation&&m.body&&typeof m.body.type==='string'){const p=this.memberById(m.origin);if(p&&p.sid!==this.self())this.o.onData(p,m.body);}}
        close(){clearInterval(this.relayTimer);this.relayTimer=null;for(const timer of this.routeCommitTimers.values())clearTimeout(timer);this.routeCommitTimers.clear();this.routeTransitions.clear();this.committingRoutes.clear();for(const pending of [...this.slotRequests.values()])pending.finish(null);this.stopScreen(false);this.withdrawPreview();super.close();this.snapshot=null;}
    }
    return LimitedTransport;
});
