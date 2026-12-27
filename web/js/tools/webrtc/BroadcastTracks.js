/* Shared raw-media forwarding primitives for webcast and conferencing. */
(function(root,factory){
    if(typeof module==='object'&&module.exports)module.exports=factory();
    else root.QbixBroadcastTracks=factory();
})(typeof window!=='undefined'?window:globalThis,function(){
    'use strict';
    const originKey=m=>m.origin+':'+m.source;
    const findSender=(pc,key,identify)=>pc.getSenders().find(s=>s.track&&identify(s)===key);
    function replace(sender,track,stream){
        const result=sender.replaceTrack(track);
        if(stream)return Promise.resolve(result).then(()=>sender.setStreams(stream));
        return result;
    }
    // Existing single-program webcast: retain the historical kind-based
    // slot and synchronous addTrack behavior. The callback updates its roster.
    function legacy(pc,track,onReplaced,onError){
        if(!('ontrack' in pc))return;
        const raw=track.mediaStreamTrack,sender=findSender(pc,raw.kind,s=>s.track.kind);
        if(sender){if(sender.track.id===raw.id)return;const old=sender.track.id;replace(sender,raw).then(()=>onReplaced(old)).catch(onError);}
        else if(!findSender(pc,raw.id,s=>s.track.id))pc.addTrack(raw,track.stream);
    }
    // Conference tracks use original publisher/source keys, not media kind.
    // Never relay the UI clone: its enabled state belongs to the viewer.
    async function syncDirected(edge,wanted,maxSources,onError){
        let changed=false;
        for(const [k,x] of edge.senders)if(!wanted.has(k)||wanted.get(k).track!==x.track){
            await replace(x.transceiver.sender,null);x.transceiver.direction='inactive';edge.senders.delete(k);changed=true;
        }
        for(const [k,s] of wanted){
            const existing=edge.senders.get(k);
            if(existing){if(JSON.stringify(existing.meta)!==JSON.stringify(s.meta)){existing.meta=s.meta;changed=true;}continue;}
            if(edge.senders.size>=maxSources)break;
            const stream=new MediaStream([s.track]),preview=s.meta.previewOnly===true;
            let transceiver=edge.pc.getTransceivers().find(t=>t.direction==='inactive'&&!t.sender.track&&t.receiver.track.kind===s.track.kind&&!!edge.previewTransceivers?.has(t)===preview);
            if(transceiver){await replace(transceiver.sender,s.track,stream);transceiver.direction='sendonly';}
            else if(edge.pc.getTransceivers().length<maxSources){
                transceiver=edge.pc.addTransceiver(s.track,{direction:'sendonly',streams:[stream],...(preview?{sendEncodings:[{maxBitrate:150000,maxFramerate:10}]}:{})});
                if(preview){if(!edge.previewTransceivers)edge.previewTransceivers=new WeakSet();edge.previewTransceivers.add(transceiver);}
            }else{onError(Error('Broadcast transceiver limit reached'));break;}
            edge.senders.set(k,{transceiver,meta:s.meta,track:s.track,stream});changed=true;
        }
        return changed;
    }
    // Candidate-pair estimates are advisory and may be absent on some browsers.
    async function measure(pcs){
        const samples=[];
        for(const pc of pcs){if(pc.connectionState!=='connected'||typeof pc.getStats!=='function')continue;
            try{const stats=await pc.getStats();const selected=new Set();stats.forEach(r=>{if(r.type==='transport'&&r.selectedCandidatePairId)selected.add(r.selectedCandidatePairId);});
                stats.forEach(r=>{if(r.type==='candidate-pair'&&(selected.has(r.id)||r.nominated&&r.state==='succeeded')&&Number.isFinite(r.currentRoundTripTime)&&Number.isFinite(r.availableOutgoingBitrate))samples.push({rttMs:r.currentRoundTripTime*1000,bitrate:r.availableOutgoingBitrate});});
            }catch(_){} }
        if(!samples.length)return null;
        return {rttMs:Math.max(...samples.map(s=>s.rttMs)),bitrate:Math.min(...samples.map(s=>s.bitrate))};
    }
    const pendingReports=new WeakSet();
    function reportRelay(socket,pc,event){if(!socket||pendingReports.has(socket))return;pendingReports.add(socket);
        setTimeout(async()=>{try{if(socket.connected===false)return;const sample=await measure([pc]);if(sample&&socket.connected!==false)socket.emit(event,sample);}finally{pendingReports.delete(socket);}},2500);
    }
    return {originKey,findSender,replace,legacy,syncDirected,measure,reportRelay};
});
