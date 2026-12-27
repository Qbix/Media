"""Real Chromium RTC transport fixture; no Qbix/Socket.IO authentication."""
from pathlib import Path
import os
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from threading import Thread
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.send_header("Content-Type","text/html"); self.end_headers(); self.wfile.write(b"<html><body></body></html>")
server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection','--autoplay-policy=no-user-gesture-required'])
    page=browser.new_page()
    page.goto(f'http://127.0.0.1:{server.server_port}/')
    page.evaluate('window.Q={Media:{WebRTC:{}}}')
    for f in ['BroadcastTracks','DirectedTransport','LimitedTransport','LimitedStage']:
        page.add_script_tag(path=str(root/'web/js/tools/webrtc'/f'{f}.js'))
    page.evaluate('''() => {
      const ids=['A','B','C','D'];window.clients={};window.errors=[];window.deliveries=[];
      window.roster=ids.map(sid=>({sid,memberId:sid,access:{permissions:['mic','camera']}}));
      for(const sid of ids){
        const c=clients[sid]={tracks:new Map(),videos:new Map()};
        c.transport=new Q.Media.WebRTC.LimitedTransport({selfSid:()=>sid,pcConfig:{iceServers:[]},socket:{emit(name,m){
          if(name.endsWith('/signalling'))setTimeout(()=>clients[m.targetSid].transport.onSignal({...m,fromSid:sid}),0);
          if(name.endsWith('/limitedData'))for(const target of ids)if(target!==sid&&(!m.target||target===m.target))setTimeout(()=>clients[target].transport.onData({...m,origin:sid}),0);
        }},rosterChanged(){},onTrack(p,m,t,s){c.tracks.set(p.sid+':'+m.kind,t);if(m.kind==='video'){const v=document.createElement('video');v.muted=true;v.autoplay=true;v.srcObject=s;document.body.append(v);v.play().catch(()=>{});c.videos.set(p.sid,v);}},onTrackRemoved(p,m){if(p){c.tracks.delete(p.sid+':'+m.kind);c.videos.get(p.sid)?.remove();c.videos.delete(p.sid);}},onReady(){},onRoutable(){},onData(p,m){deliveries.push([sid,p.sid,m.type]);},onError(e){errors.push(String(e));}});
        const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90;const ctx=canvas.getContext('2d');let i=0;setInterval(()=>{ctx.fillStyle=i++%2?'red':'blue';ctx.fillRect(0,0,160,90);},80);const stream=canvas.captureStream(10);c.transport.publishTracks([{mediaStreamTrack:stream.getVideoTracks()[0],stream}]);
      }
      window.apply=(rev,grants,warm=[])=>{const publishers=[...new Set([...grants.map(g=>g.sid),...warm])];const edges=publishers.flatMap(from=>ids.filter(to=>to!==from).map(to=>({id:from+'-'+to,from,to})));for(const c of Object.values(clients))c.transport.applyTopology({incarnation:'fixture',revision:rev,roster,edges,pending:[],probes:[],grants,transitions:[]});};
      window.connected=()=>Object.values(clients).every(c=>[...c.transport.edges.values()].every(e=>e.ready));
      window.decoded=(source)=>ids.filter(s=>s!==source).every(s=>clients[s].videos.get(source)?.videoWidth>0);
      apply(1,[{sid:'A',kinds:['video']}]);
    }''')
    try:
        page.wait_for_function('connected() && decoded("A")',timeout=10000)
    except Exception:
        print(page.evaluate('({errors,clients:Object.fromEntries(Object.entries(clients).map(([k,c])=>[k,{tracks:[...c.tracks.keys()],edges:[...c.transport.edges.values()].map(e=>[e.id,e.pc.connectionState,e.pc.iceConnectionState,e.pc.signalingState,e.channel?.readyState,e.senders.size])}]))})'))
        raise
    assert page.evaluate('Object.values(clients).map(c=>c.transport.edges.size)')==[3,1,1,1]
    page.evaluate('apply(2,[{sid:"A",kinds:["video"]}],["B"])')
    page.wait_for_function('connected()',timeout=20000)
    assert page.evaluate('Object.values(clients).every(c=>!c.tracks.has("B:video"))')
    page.evaluate('apply(3,[{sid:"B",kinds:["video"]}])')
    page.wait_for_function('connected() && decoded("B")',timeout=20000)
    assert page.evaluate('Object.values(clients).every(c=>!c.tracks.has("A:video"))')
    page.evaluate('clients.C.transport.send({type:"targeted"},"D");clients.D.transport.send({type:"broadcast"})')
    page.wait_for_function('deliveries.length===4')
    assert page.evaluate('deliveries.filter(x=>x[2]==="targeted")')==[['D','C','targeted']]
    assert page.evaluate('errors')==[]
    page.evaluate('Object.values(clients).forEach(c=>c.transport.close())')
    browser.close()
print('PASS: four Chromium peers; decoded video, warm connection, strict handoff, listener data')
