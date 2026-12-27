/* Receiver-local frozen frames. Never starts capture or sends images over the network. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.Q.Media.WebRTC.LimitedSnapshots=factory();})(typeof window!=='undefined'?window:globalThis,function(){
    'use strict';
    class LimitedSnapshots {
        constructor({document,now=()=>performance.now(),maxEntries=8,ttlMs=120000,intervalMs=1000}={}){
            if(!Number.isSafeInteger(maxEntries)||maxEntries<0||!Number.isFinite(ttlMs)||ttlMs<=0||!Number.isFinite(intervalMs)||intervalMs<=0)throw Error('Invalid snapshot budget');
            Object.assign(this,{document,now,maxEntries,ttlMs,intervalMs});this.entries=new Map();
        }
        capture(sid,video,consent){
            if(consent!==true){this.remove(sid);return false;}
            this.prune();if(!this.maxEntries||!video||video.tagName!=='VIDEO'||video.readyState<2||!video.videoWidth||!video.videoHeight)return false;
            const old=this.entries.get(sid),at=this.now();if(old&&at-old.at<this.intervalMs)return false;
            try{
                const canvas=this.document.createElement('canvas');const scale=Math.min(1,320/video.videoWidth,180/video.videoHeight);
                canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
                const ctx=canvas.getContext('2d');if(!ctx)return false;ctx.drawImage(video,0,0,canvas.width,canvas.height);
                // Reject unreadable/tainted frames and keep only bounded compressed bytes.
                const url=canvas.toDataURL('image/jpeg',.65);if(!url.startsWith('data:image/jpeg;base64,')||url.length>43715)return false;
                const node=this.document.createElement('img');node.alt='Frozen video frame';node.src=url;
                this.remove(sid);this.entries.set(sid,{at,node});this.prune();return true;
            }catch(_){return false;}
        }
        get(sid){this.prune();return this.entries.get(sid)?.node||null;}
        remove(sid){const old=this.entries.get(sid);if(old){old.node.remove();old.node.removeAttribute('src');this.entries.delete(sid);}}
        prune(allowed){const now=this.now();for(const [sid,e] of this.entries)if(now-e.at>=this.ttlMs||(allowed&&!allowed.has(sid)))this.remove(sid);while(this.entries.size>this.maxEntries)this.remove(this.entries.keys().next().value);}
        close(){for(const sid of this.entries.keys())this.remove(sid);}
    }
    return LimitedSnapshots;
});
