"""Server-planned conference -> actual transport -> real Chromium media rendering.
The peer connection double delivers cloned browser tracks and signaling events.
This deliberately does NOT test ICE, RTP codecs, real network or Qbix auth.
"""
from pathlib import Path
import json, os, subprocess, sys
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
live='--live' in sys.argv
phases=json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('unified-fixture.cjs'))]))
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
    page=browser.new_page();page.set_content('<main></main>');page.on('pageerror',lambda e:print('PAGE ERROR',e))
    page.evaluate('''(live)=>{
      window.Q={Media:{WebRTC:{}}};window.pcs=new Map();let id=0;
      class Channel{constructor(label){this.label=label;this.readyState='connecting';this.bufferedAmount=0;}send(data){queueMicrotask(()=>this.peer?.onmessage?.({data}));}close(){this.readyState='closed';this.onclose?.();}}
      class PC{
        constructor(){this.id=++id;pcs.set(this.id,this);this.ts=[];this.remote=new Map();this.connectionState='new';this.signalingState='stable';this.ontrack=null;}
        createDataChannel(label){return this.channel=new Channel(label);}
        getTransceivers(){return this.ts;}getSenders(){return this.ts.map(t=>t.sender);}
        addTransceiver(track,opts){const t={mid:String(this.ts.length),direction:opts.direction,sender:{track,replaceTrack:async function(t){this.track=t;},setStreams(){}},receiver:{track:{kind:track.kind}}};this.ts.push(t);return t;}
        async createOffer(){return {type:'offer',sdp:String(this.id)};}async createAnswer(){return {type:'answer',sdp:String(this.id)};}
        async setLocalDescription(d){this.localDescription=d;this.signalingState=d.type==='offer'?'have-local-offer':'stable';}
        async setRemoteDescription(d){this.remoteDescription=d;const other=pcs.get(+d.sdp);if(!other||other.connectionState==='closed')throw Error('Missing peer');this.other=other;
          if(d.type==='offer'){
            this.signalingState='have-remote-offer';
            if(!this.channel){this.channel=new Channel(other.channel.label);this.channel.peer=other.channel;other.channel.peer=this.channel;this.ondatachannel?.({channel:this.channel});}
            for(const sent of other.ts){const raw=sent.sender.track;let r=this.remote.get(sent.mid);if(!r){r={mid:sent.mid,direction:'recvonly',sender:{track:null},receiver:{track:{kind:sent.receiver.track.kind}}};this.remote.set(sent.mid,r);this.ts.push(r);}
              if(r.source===raw)continue;r.receiver.track.stop?.();r.source=raw;if(raw){r.receiver.track=raw.clone();this.ontrack?.({transceiver:r,track:r.receiver.track,streams:[]});}}
          }else{this.signalingState='stable';for(const pc of [this,other]){pc.connectionState='connected';pc.onconnectionstatechange?.();if(pc.channel.readyState!=='open'){pc.channel.readyState='open';pc.channel.onopen?.();}}}
        }
        async addIceCandidate(){}close(){this.connectionState='closed';for(const r of this.remote.values())r.receiver.track.stop?.();pcs.delete(this.id);}
      }
      if(!live)window.RTCPeerConnection=PC;window.clients={};window.errors=[];window.requests=[];window.deliveries=[];window.sourceTracks=[];window.signalCount=0;window.candidateCount=0;window.holdCandidates=false;window.heldSignals=[];window.routeCommits=[];window.switches=[];window.gaps=[];window.watchContinuity=false;
      window.makeVideo=(color)=>{const c=document.createElement('canvas');c.width=160;c.height=90;const ctx=c.getContext('2d');let i=0;setInterval(()=>{ctx.fillStyle=color;ctx.fillRect(0,0,160,90);ctx.fillStyle='white';ctx.fillRect(i++%140,0,10,10);},80);const stream=c.captureStream(10);sourceTracks.push(...stream.getTracks());return stream;};
      const audio=new AudioContext();window.audio=audio;const makeAudio=()=>{const o=audio.createOscillator(),dest=audio.createMediaStreamDestination();o.connect(dest);o.start();sourceTracks.push(...dest.stream.getTracks());return dest.stream;};
      window.addClient=sid=>{const c=clients[sid]={videos:new Map(),tracks:new Map()};c.t=new Q.Media.WebRTC.LimitedTransport({selfSid:()=>sid,pcConfig:{iceServers:[]},socket:{emit(name,m){
        if(name.endsWith('/signalling')){signalCount++;if(m.type==='candidate')candidateCount++;const target=clients[m.targetSid];const e=window.snapshot.edges.find(e=>e.id===m.edgeId);if(!target||!e||m.incarnation!==snapshot.incarnation||!(e.from===sid&&e.to===m.targetSid||e.to===sid&&e.from===m.targetSid))return;const deliver=()=>target.t.onSignal({...m,fromSid:sid});if(holdCandidates&&m.type==='offer'&&e.candidateOrigins?.length)heldSignals.push(deliver);else setTimeout(deliver,0);}
        if(name.endsWith('/limitedScreenRequest'))requests.push({sid,...m});
        if(name.endsWith('/limitedData'))for(const [target,x] of Object.entries(clients))if(target!==sid&&(!m.target||m.target===x.t.selfMember()))x.t.onData({...m,origin:c.t.selfMember()});
        if(name.endsWith('/limitedRouteCommitted'))routeCommits.push({sid,...m});
      }},rosterChanged(){},onTrack(p,m,t,s){const k=p.sid+':'+m.purpose;c.tracks.set(k,t);if(m.kind==='video'){const v=document.createElement('video');v.muted=true;v.autoplay=true;v.srcObject=s;document.querySelector('main').append(v);v.play().catch(()=>{});c.videos.get(k)?.remove();c.videos.set(k,v);}},onTrackReplaced(p,m,oldTrack,newTrack,stream){const k=p.sid+':'+m.purpose;if(c.tracks.get(k)!==oldTrack&&watchContinuity)gaps.push([sid,k,'wrong-old']);const switched=()=>{c.tracks.set(k,newTrack);switches.push([sid,k,oldTrack.id,newTrack.id]);};if(m.kind!=='video'){switched();return true;}const v=c.videos.get(k);if(!v){switched();return true;}const probe=document.createElement('video');probe.muted=true;probe.autoplay=true;probe.srcObject=new MediaStream([newTrack]);document.querySelector('main').append(probe);return new Promise((resolve,reject)=>{let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);probe.srcObject=null;probe.remove();if(v.srcObject!==stream)v.srcObject=stream;switched();resolve(true);};const fail=e=>{if(done)return;done=true;clearTimeout(timer);probe.srcObject=null;probe.remove();reject(e);};const timer=setTimeout(()=>fail(Error('no decoded replacement frame')),1500);if(probe.requestVideoFrameCallback)probe.requestVideoFrameCallback(finish);else probe.addEventListener('loadeddata',finish,{once:true});probe.play().catch(fail);});},onTrackRemoved(p,m,t){if(p){const k=p.sid+':'+m.purpose;if(c.tracks.get(k)===t){if(watchContinuity)gaps.push([sid,k,'removed-selected']);c.tracks.delete(k);c.videos.get(k)?.remove();c.videos.delete(k);}}},onReady(){},onRoutable(){},onData(p,m){deliveries.push([sid,p.sid,m.type]);},onError(e){errors.push(sid+':'+String(e));}});
        if(['A','F','G'].includes(sid)){const s=makeAudio();c.t.publishTracks([{mediaStreamTrack:s.getAudioTracks()[0],stream:s}]);}
        if(sid==='B'){const s=makeVideo('red');c.t.publishTracks([{mediaStreamTrack:s.getVideoTracks()[0],stream:s}]);}
      };
      window.apply=s=>{window.snapshot=s;for(const sid of Object.keys(clients))if(!s.roster.some(p=>p.sid===sid)){clients[sid].t.close();for(const v of clients[sid].videos.values())v.remove();delete clients[sid];}for(const p of s.roster)if(!clients[p.sid])addClient(p.sid);for(const c of Object.values(clients))c.t.applyTopology(s);};
      window.startScreens=()=>{for(const [sid,color] of [['B','blue'],['F','green']])clients[sid].t.startScreen(()=>makeVideo(color),()=>{},e=>errors.push(String(e)));};
      window.grantScreens=()=>{for(const r of requests)clients[r.sid].t.onScreenStatus({requestId:r.requestId,state:'granted',generation:'screen-'+r.sid.toLowerCase()});};
      window.allReady=()=>Object.values(clients).every(c=>[...c.t.edges.values()].every(e=>e.ready));
      window.releaseCandidates=()=>{holdCandidates=false;for(const deliver of heldSignals.splice(0))setTimeout(deliver,0);};
      window.delivered=(sid,purpose)=>Object.entries(clients).every(([k,c])=>k===sid||(purpose==='mic'?c.tracks.has(sid+':mic'):c.videos.get(sid+':'+purpose)?.videoWidth>0));
      window.absent=(sid,purpose)=>Object.values(clients).every(c=>!c.tracks.has(sid+':'+purpose));
      window.selectedIds=sid=>Object.fromEntries([...clients[sid].t.received].map(([k,s])=>[k,s.track.id]));
      const pcIds=new WeakMap();let serial=0;window.connectionIds=()=>Object.fromEntries(Object.entries(clients).flatMap(([sid,c])=>[...c.t.edges].map(([id,e])=>{if(!pcIds.has(e.pc))pcIds.set(e.pc,++serial);return [sid+':'+id,pcIds.get(e.pc)];})));
    }''',live)
    for f in ['BroadcastTracks','DirectedTransport','LimitedTransport']:
        page.add_script_tag(content=(root/'web/js/tools/webrtc'/f'{f}.js').read_text())
    def apply(i):page.evaluate('s=>apply(s)',phases[i]['snapshot'])
    def wait(expr):
        try:page.wait_for_function(expr,timeout=25000 if live else 15000)
        except Exception:
            print(page.evaluate('({errors,signalCount,candidateCount,clients:Object.fromEntries(Object.entries(clients).map(([k,c])=>[k,{tracks:[...c.tracks.keys()],edges:[...c.t.edges.values()].map(e=>[e.id,e.from,e.to,e.ready,e.senders.size,e.pc.signalingState,e.pc.iceConnectionState,e.pc.iceGatheringState])}]))})'));raise
    apply(0);page.evaluate('startScreens()');wait('requests.length===2');page.evaluate('grantScreens()')
    wait('allReady() && delivered("A","mic") && delivered("F","mic") && delivered("B","camera") && delivered("B","screen") && delivered("F","screen")')
    initial=page.evaluate('connectionIds()');assert page.evaluate('absent("G","mic")')
    # Mute a relay's display clone, not the raw forwarded media.
    page.evaluate('''()=>{const c=Object.values(clients).find(c=>[...c.t.edges.values()].some(e=>[...e.senders.values()].some(s=>s.meta.purpose==='camera'&&s.meta.origin!==c.t.selfMember())));const s=[...c.t.received.values()].find(s=>s.meta.purpose==='camera');s.display.enabled=false;if(!s.track.enabled)throw Error('Display mute affected relay');}''')
    before=page.evaluate('selectedIds("G")');page.evaluate('holdCandidates=true;watchContinuity=true');apply(1)
    wait(f'heldSignals.length>={len(phases[1]["snapshot"]["routeTransitions"])}')
    assert page.evaluate('selectedIds("G")')==before
    assert page.evaluate('switches.length')==0
    assert page.evaluate('gaps')==[]
    page.evaluate('releaseCandidates()')
    wait(f'allReady() && routeCommits.length>={len(phases[1]["snapshot"]["routeTransitions"])} && delivered("A","mic") && delivered("F","mic") && delivered("B","camera") && delivered("B","screen") && delivered("F","screen")')
    assert page.evaluate('absent("G","mic")');assert page.evaluate('switches.filter(x=>x[0]==="G").length')>=len(phases[1]['snapshot']['routeTransitions']);assert page.evaluate('gaps')==[]
    warm=page.evaluate('connectionIds()');backbone=set(phases[0]['backbone']);assert all(warm[k]==v for k,v in initial.items() if k.split(':',1)[1] in backbone)
    apply(2);wait('allReady()');assert page.evaluate('gaps')==[];page.evaluate('watchContinuity=false')
    apply(3);wait('allReady() && absent("A","mic") && delivered("G","mic") && delivered("F","mic") && delivered("B","camera") && delivered("B","screen") && delivered("F","screen")')
    after=page.evaluate('connectionIds()');assert all(after[k]==v for k,v in initial.items() if k.split(':',1)[1] in backbone)
    for i in [4,5,6]:
        apply(i);wait('allReady() && delivered("G","mic") && delivered("F","mic") && delivered("B","camera") && delivered("B","screen") && delivered("F","screen")')
    apply(7);wait('allReady() && absent("F","screen") && delivered("F","mic") && delivered("B","screen") && delivered("B","camera")')
    page.evaluate('clients.I.t.send({type:"private"},clients.B.t.selfMember());clients.H.t.send({type:"all"})');assert page.evaluate('deliveries.filter(x=>x[2]==="private")')==[['B','I','private']]
    assert page.evaluate('deliveries.filter(x=>x[2]==="all").length')==7
    assert page.evaluate('errors')==[]
    page.evaluate('Object.values(clients).forEach(c=>c.t.close());sourceTracks.forEach(t=>t.stop());audio.close()');browser.close()
print(('PASS LIVE ICE/DTLS: ' if live else 'PASS simulated RTC links: ')+'unified browser pipeline: delayed direct candidate retained every old selected track, decoded-frame make-before-break switches committed with zero logical gaps; server-planned tree, eight participants, two mics, camera + two screens, unchanged backbone PCs, handoff, link failure, departure, join, screen-only stop and data routing')
