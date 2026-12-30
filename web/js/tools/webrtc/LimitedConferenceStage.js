/* Opt-in conference UI. Keeps the existing Qbix layout and audio controls intact. */
(function(root,factory){
    if(typeof module==='object'&&module.exports)module.exports=factory(require('./LimitedStageView'),require('./LimitedSnapshots'));
    else root.Q.Media.WebRTC.LimitedConferenceStage=factory(root.Q.Media.WebRTC.LimitedStageView,root.Q.Media.WebRTC.LimitedSnapshots);
})(typeof window!=='undefined'?window:globalThis,function(StageView,Snapshots){
    'use strict';
    class LimitedConferenceStage {
        constructor({app,container,capture,mediaStream,onLayoutChange}){
            // the user's choice between the speaker stage and the standard layout; see showStage
            this.standardLayout=false;this.onLayoutChange=onLayoutChange||(()=>{});
            this.app=app;this.container=container;this.doc=container.ownerDocument;
            this.capture=capture||((constraints)=>navigator.mediaDevices.getUserMedia(constraints));
            this.mediaStream=mediaStream||((track)=>new MediaStream([track]));
            this.nodes=new Map();this.snapshot=null;this.closed=false;this.captureEpoch=0;this.pending=false;this.previewAttempt=null;this.screenCountdownTimer=null;
            this.onState=s=>this.apply(s);this.onDisconnect=()=>this.close();this.onTransportDisconnect=()=>this.resetStage();
            this.onScreenStatus=e=>this.updateScreenButton(e.state,e.details);app.event.on('limitedScreenStatus',this.onScreenStatus);app.event.on('limitedStageState',this.onState);app.event.on('beforeDisconnect',this.onDisconnect);app.event.on('limitedTransportDisconnected',this.onTransportDisconnect);
            // A negotiated snapshot, not the requested option, activates the UI.
            const s=app.limitedTransport()?.snapshot;if(s)this.apply(s);
        }
        mount(){
            const make=(tag,cls,text)=>{const n=this.doc.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
            this.host=make('section','Media_limited_conference');this.host.setAttribute('aria-label','Speaker stage');
            this.toolbar=make('div','Media_limited_toolbar');this.panel=make('div','Media_limited_panel');
            this.toggle=make('button',null,'Use standard layout');this.toggle.type='button';this.toggle.setAttribute('aria-expanded','true');
            this.toggle.onclick=()=>{this.standardLayout=!this.panel.hidden;this.showStage(!this.standardLayout);};
            const check=(text)=>{const label=make('label');const input=make('input');input.type='checkbox';label.append(input,this.doc.createTextNode(text));input.onchange=()=>this.sendConsent();this.toolbar.append(label);return {label,input};};
            this.toolbar.append(this.toggle);this.screenButton=make('button',null,'Share screen');this.screenButton.type='button';this.screenButton.hidden=true;this.screenButton.onclick=()=>{const sharing=this.app.screenSharing;if(!sharing)return;if(sharing.isActive())sharing.stopShareScreen();else sharing.startShareScreen({video:true,audio:false},()=>{},()=>this.updateScreenButton('idle'));};this.toolbar.append(this.screenButton);this.screenCountdown=make('span','Media_limited_screen_countdown');this.screenCountdown.setAttribute('aria-live','off');this.screenCountdown.hidden=true;this.toolbar.append(this.screenCountdown);this.freeze=check('Allow frozen frames of my camera');this.preview=check('Allow silent camera preview when my turn approaches');this.preview.label.hidden=true;
            this.audience=make('span','Media_limited_audience');this.notice=make('span','Media_limited_notice');this.notice.setAttribute('role','status');this.toolbar.append(this.audience,this.notice);
            this.host.append(this.toolbar,this.panel);this.container.append(this.host);
            this.view=new StageView({container:this.panel,snapshots:new Snapshots({document:this.doc}),describe:(sid,state)=>this.describe(sid,state),onRender:(v,wanted)=>{
                this.audience.textContent=v.audience.length+' listening';
                for(const [sid,n] of this.nodes)if(!wanted.has(sid)){this.disposeNode(n);this.nodes.delete(sid);}
            }});
            this.showStage(!this.standardLayout);
        }
        // One layout at a time. While the speaker stage is shown, the conference's regular tiles in the
        // same container are hidden (CSS: .Media_limited_stageActive); "Use standard layout" collapses
        // the stage to its toolbar and shows the regular tiles again. Remote audio doesn't play from the
        // tiles (its elements are in document.body), so hiding them never mutes anyone.
        showStage(show){
            if(this.host){this.panel.hidden=!show;this.host.classList.toggle('Media_limited_collapsed',!show);
                this.toggle.textContent=show?'Use standard layout':'Show speaker stage';this.toggle.setAttribute('aria-expanded',String(show));}
            const active=!!this.host&&show;
            if(this.container.classList.contains('Media_limited_stageActive')===active)return;
            this.container.classList.toggle('Media_limited_stageActive',active);
            //the regular tiles were laid out while hidden: let the conference lay them out again
            if(!active&&!this.closed){try{this.onLayoutChange();}catch(e){console.error('Media limited:',e);}}
        }
        sendConsent(){
            if(this.closed||!this.snapshot)return;
            if(!this.freeze.input.checked)this.view.snapshots.remove(this.app.limitedTransport()?.self());
            if(!this.preview.input.checked){this.cancelCapture();this.app.limitedTransport()?.withdrawPreview?.();}
            this.app.limitedTransport()?.consent?.(this.freeze.input.checked,this.preview.input.checked&&!this.preview.label.hidden);
        }
        apply(s){
            if(this.closed||!s||!Array.isArray(s.roster)||!Array.isArray(s.grants)||!Array.isArray(s.transitions))return false;
            if(this.snapshot&&s.incarnation!==this.snapshot.incarnation){
                // Only the current transport can introduce a new room incarnation.
                // Never carry old snapshots, consent or display nodes across it.
                if(this.app.limitedTransport()?.snapshot?.incarnation!==s.incarnation)return false;
                this.resetStage();
            }
            if(this.snapshot&&s.revision<=this.snapshot.revision)return false;
            this.snapshot=s;this.roster=new Map(s.roster.map(p=>[p.sid,p]));
            if(!this.host){this.mount();const status=this.app.limitedTransport()?.screenStatus;if(status)this.updateScreenButton(status.state,status.details);}
            this.screenButton.hidden=!(s.screenLimit>0)||!this.app.screenSharing||!this.roster.get(this.app.limitedTransport()?.self())?.access?.permissions?.includes('screen')&&!this.roster.get(this.app.limitedTransport()?.self())?.access?.isAdmin;
            this.preview.label.hidden=!(s.previewBudget>0);
            if(this.preview.label.hidden)this.preview.input.checked=false;
            this.view.apply(s);this.updatePreview();return true;
        }
        updateScreenButton(state,details){if(!this.screenButton)return;
            clearInterval(this.screenCountdownTimer);this.screenCountdownTimer=null;this.screenCountdown.hidden=true;
            this.screenButton.textContent=state==='idle'?'Share screen':state==='live'?'Stop sharing screen':state==='choosing'?'Cancel screen selection':'Cancel queued screen';
            this.screenButton.title=state==='queued'?'Your selected display stays private until a slot is granted':'';
            if(state!=='queued')return;
            const at=details?.handoffAt??details?.estimatedAt,serverNow=details?.serverNow;
            if(!Number.isFinite(at)||!Number.isFinite(serverNow)){this.screenCountdown.textContent='Waiting for screen slot';this.screenCountdown.hidden=false;return;}
            const start=performance.now(),duration=Math.max(0,at-serverNow);
            const render=()=>{const sec=Math.max(0,Math.ceil((duration-(performance.now()-start))/1000));this.screenCountdown.textContent=sec?(details.estimated?'Estimated screen turn: ':'Screen turn: ')+sec+'s':'Waiting for handoff';};
            this.screenCountdown.hidden=false;render();this.screenCountdownTimer=setInterval(render,250);
        }
        resetStage(){this.cancelCapture();clearInterval(this.screenCountdownTimer);this.screenCountdownTimer=null;this.previewAttempt=null;this.view?.close();for(const n of this.nodes.values())this.disposeNode(n);this.nodes.clear();this.host?.remove();this.host=null;this.snapshot=null;this.showStage(false);}

        updatePreview(){
            const t=this.app.limitedTransport(),self=t?.self();
            const reservation=this.snapshot.transitions.find(r=>r.kind==='video'&&r.incoming===self);
            const key=reservation?.id;
            if(!this.preview.input.checked||!t?.canPreview()||!key){this.cancelCapture();t?.withdrawPreview?.();this.previewAttempt=null;return;}
            if(this.pending||t.previewTrack||this.previewAttempt===key)return;
            this.previewAttempt=key;this.pending=true;const epoch=++this.captureEpoch;
            this.notice.textContent='Preparing silent camera preview';
            Promise.resolve().then(()=>{if(this.closed||epoch!==this.captureEpoch||!t.canPreview())return null;return this.capture({audio:false,video:{width:{ideal:320,max:320},height:{ideal:180,max:180},frameRate:{ideal:10,max:10}}});}).then(stream=>{
                if(!stream)return;const tracks=stream.getTracks(),track=tracks.find(t=>t.kind==='video');
                for(const other of tracks)if(other!==track)other.stop();
                if(this.closed||epoch!==this.captureEpoch||!this.preview.input.checked||!t.canPreview()||!track||!t.publishPreview(track)){track?.stop();return;}
                this.notice.textContent='Silent camera preview active';this.view.render();
            }).catch(()=>{if(!this.closed&&epoch===this.captureEpoch)this.notice.textContent='Camera preview unavailable';}).finally(()=>{if(epoch===this.captureEpoch)this.pending=false;});
        }
        cancelCapture(){this.captureEpoch++;this.pending=false;if(this.notice)this.notice.textContent='';}
        describe(key,state){
            const screen=key.startsWith('screen:'),sid=screen?key.slice(7):key;
            const p=this.app.roomParticipants().find(p=>p.sid===sid)|| (this.app.localParticipant()?.sid===sid?this.app.localParticipant():null);
            const member=this.roster.get(sid),transport=this.app.limitedTransport();
            const name=(p?.username||p?.name||(p?.isLocal?'You':member?.username?.split('\t')[0]||'Participant'))+(screen?' · screen':'');
            let n=this.nodes.get(key);if(!n){const video=this.doc.createElement('video'),avatar=this.doc.createElement('div'),img=this.doc.createElement('img'),initial=this.doc.createElement('span');video.muted=true;video.autoplay=true;video.playsInline=true;avatar.className='Media_limited_avatar';img.alt='';avatar.append(img,initial);n={video,avatar,img,initial,track:null};this.nodes.set(key,n);}
            const src=p?.avatar?.src||null;if(src&&n.img.getAttribute('src')!==src)n.img.src=src;if(!src)n.img.removeAttribute('src');n.img.hidden=!src;n.initial.hidden=!!src;n.initial.textContent=name.slice(0,1).toUpperCase();
            const canShow=screen?this.view.model.live.get(key)?.has('screen'):this.view.model.live.get(sid)?.has('video')||this.snapshot.previews?.includes(sid);
            let track=state!=='recent'&&canShow?p?.tracks?.find(x=>x.kind==='video'&&!!x.screensharing===screen&&x.mediaStreamTrack?.readyState==='live'&&x.mediaStreamTrack.enabled!==false)?.mediaStreamTrack:null;
            if(!screen&&!track&&canShow&&state!=='recent'){
                if(sid===transport?.self())track=transport.previewTrack;
                else if(member&&transport?.received)track=[...transport.received.values()].find(r=>r.meta.origin===member.memberId&&r.meta.previewOnly===true)?.display;
            }
            if(n.track!==track){n.video.srcObject=null;n.track=track||null;if(track){n.video.srcObject=this.mediaStream(track);n.video.play().catch(()=>{});}}
            return {name,node:track?n.video:n.avatar,snapshotSource:n.video,snapshotConsent:!screen&&member?.snapshotConsent===true};
        }
        disposeNode(n){n.video.pause();n.video.srcObject=null;n.track=null;n.video.remove();n.avatar.remove();}
        close(){if(this.closed)return;this.closed=true;this.cancelCapture();this.app.limitedTransport()?.withdrawPreview?.();this.app.event.off('limitedScreenStatus',this.onScreenStatus);this.app.event.off('limitedStageState',this.onState);this.app.event.off('beforeDisconnect',this.onDisconnect);this.app.event.off('limitedTransportDisconnected',this.onTransportDisconnect);this.resetStage();}
    }
    return LimitedConferenceStage;
});
