/* Standalone stage renderer. No capture, slot changes, or transport side effects. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./LimitedStage'));else root.Q.Media.WebRTC.LimitedStageView=factory(root.Q.Media.WebRTC.LimitedStage);})(typeof window!=='undefined'?window:globalThis,function(Stage){
    'use strict';
    class LimitedStageView {
        constructor({container,describe,now,requestFrame,cancelFrame,recentTiles=8,snapshots=null,onRender=()=>{}}){
            this.snapshots=snapshots;this.onRender=onRender;this.container=container;this.describe=describe;this.model=new Stage({now,recentTiles});this.nodes=new Map();
            this.requestFrame=requestFrame||((fn)=>requestAnimationFrame(fn));this.cancelFrame=cancelFrame||((id)=>cancelAnimationFrame(id));
            this.doc=container.ownerDocument;this.frame=null;this.refreshTimer=null;this.closed=false;
            this.stage=this.doc.createElement('div');this.stage.className='Media_limited_stage';
            this.recent=this.doc.createElement('div');this.recent.className='Media_limited_recent';
            this.stage.setAttribute('aria-label','Live and upcoming speakers');this.recent.setAttribute('aria-label','Recent speakers');
            container.append(this.stage,this.recent);
        }
        apply(snapshot){if(this.closed||!this.model.apply(snapshot))return false;this.render();return true;}
        render(){if(this.closed)return;const v=this.model.view();const wanted=new Set([...v.live,...v.upcoming.map(p=>p.sid),...v.recent]);
            this.snapshots?.prune(wanted);
            for(const [sid,node] of this.nodes)if(!wanted.has(sid)){node.el.remove();this.nodes.delete(sid);}
            const update=(sid,state,progress=1,next=null,leaving=null)=>{
                let n=this.nodes.get(sid);if(!n){const el=this.doc.createElement('div'),media=this.doc.createElement('div'),label=this.doc.createElement('span'),status=this.doc.createElement('span');
                    el.className='Media_limited_tile';media.className='Media_limited_media';label.className='Media_limited_name';status.className='Media_limited_status';el.append(media,label,status);n={el,media,label,status,content:null};this.nodes.set(sid,n);}
                const d={...(this.describe(sid,state)||{})};
                if(this.snapshots){
                    if(d.snapshotConsent!==true)this.snapshots.remove(sid);
                    else if(state==='live'&&this.model.live.get(sid)?.has('video'))this.snapshots.capture(sid,d.snapshotSource,true);
                    else if(state==='recent'){const frozen=this.snapshots.get(sid);if(frozen){d.node=frozen;d.frozen=true;}}
                }
                n.el.dataset.source=sid.startsWith('screen:')?'screen':'camera';
                n.label.textContent=d.name||sid;n.status.textContent=state==='upcoming'?'Up next':state==='recent'?(d.frozen?'Frozen frame':'Recent speaker'):next?'Live · up next':leaving?(leaving.kind==='screen'?'Screen handoff':leaving.kind==='audio'?'Mic handoff':'Camera handoff'):sid.startsWith('screen:')?'Live screen':'Live speaker';
                if(!next)next=leaving;
                if(next)n.status.title='Estimated handoff in '+next.seconds+' seconds';else n.status.removeAttribute('title');
                if(next){n.el.dataset.countdown=String(next.seconds);n.status.dataset.countdown=String(next.seconds);}else{delete n.el.dataset.countdown;delete n.status.dataset.countdown;}
                n.el.dataset.state=state;n.el.style.setProperty('--stage-progress',String(progress));
                // describe supplies a dedicated display node, never the conference's existing video element.
                if(n.content!==d.node){n.media.replaceChildren();if(d.node)n.media.append(d.node);n.content=d.node;}
                const parent=state==='recent'?this.recent:this.stage;return {parent,el:n.el};
            };
            const ordered=[...v.live.map(s=>update(s,'live',1,v.liveUpcoming.get(s),v.outgoing.get(s))),...v.upcoming.map(p=>update(p.sid,'upcoming',p.progress,p)),...v.recent.map(s=>update(s,'recent'))];
            for(const parent of [this.stage,this.recent]){let cursor=parent.firstChild;for(const {el} of ordered.filter(x=>x.parent===parent)){if(el!==cursor)parent.insertBefore(el,cursor);cursor=el.nextSibling;}}
            if(this.frame!==null)this.cancelFrame(this.frame);this.frame=null;
            this.onRender(v,wanted);
            clearTimeout(this.refreshTimer);this.refreshTimer=null;
            if(v.upcoming.length||v.liveUpcoming.size||v.outgoing.size)this.frame=this.requestFrame(()=>{this.frame=null;this.render();});
            else if(v.live.length||v.recent.length||this.model.transitions.length)this.refreshTimer=setTimeout(()=>{this.refreshTimer=null;this.render();},500);
        }
        close(){this.closed=true;clearTimeout(this.refreshTimer);this.refreshTimer=null;if(this.frame!==null)this.cancelFrame(this.frame);this.frame=null;this.stage.remove();this.recent.remove();this.nodes.clear();this.snapshots?.close();}
    }
    return LimitedStageView;
});
