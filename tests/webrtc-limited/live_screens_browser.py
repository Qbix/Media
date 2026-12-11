"""Live ICE/DTLS and decoded media acceptance fixture (synthetic display sources).
Run on a machine that permits local browser networking. No Qbix auth is simulated as real.
"""
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
import os
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b'<html><body></body></html>')
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
root=Path(__file__).resolve().parents[2]
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns','--autoplay-policy=no-user-gesture-required'])
        page=browser.new_page();page.goto(f'http://127.0.0.1:{server.server_port}/')
        page.evaluate('window.Q={Media:{WebRTC:{}}}')
        for f in ['BroadcastTracks','DirectedTransport','LimitedTransport']:
            page.add_script_tag(content=(root/'web/js/tools/webrtc'/f'{f}.js').read_text())
        page.evaluate('''()=>{
          const ids=['A','B','C','D'];window.clients={};window.errors=[];window.requests=[];window.rev=0;
          window.roster=ids.map(sid=>({sid,memberId:sid,access:{permissions:['mic','camera','screen']}}));
          function make(){const c=document.createElement('canvas');c.width=320;c.height=180;const ctx=c.getContext('2d');let i=0;setInterval(()=>{ctx.fillStyle=i++%2?'red':'blue';ctx.fillRect(0,0,320,180)},80);return c.captureStream(10);}
          for(const sid of ids){const c=clients[sid]={videos:new Map(),screen:make()};c.t=new Q.Media.WebRTC.LimitedTransport({selfSid:()=>sid,pcConfig:{iceServers:[]},socket:{emit(name,m){if(name.endsWith('/signalling'))setTimeout(()=>clients[m.targetSid].t.onSignal({...m,fromSid:sid}),0);if(name.endsWith('/limitedScreenRequest'))requests.push({sid,...m});}},rosterChanged(){},onTrack(p,m,t){const v=document.createElement('video');v.muted=true;v.autoplay=true;v.srcObject=new MediaStream([t]);document.body.append(v);v.play().catch(()=>{});c.videos.set(p.sid+':'+m.purpose,v)},onTrackRemoved(p,m){if(p){const k=p.sid+':'+m.purpose;c.videos.get(k)?.remove();c.videos.delete(k)}},onReady(){},onRoutable(){},onData(){},onError(e){errors.push(String(e))}});}
          window.camera=make();clients.A.t.publishTracks([{mediaStreamTrack:camera.getVideoTracks()[0],stream:camera}]);
          window.apply=(grants,warm=[])=>{const publishers=[...new Set([...grants.map(g=>g.sid),...warm])];const edges=publishers.flatMap(from=>ids.filter(to=>to!==from).map(to=>({id:from+'-'+to,from,to,origins:[from]})));const s={incarnation:'live',revision:++rev,serverNow:Date.now(),roster,edges,pending:[],probes:[],grants,previews:[],transitions:[],screenLimit:2};for(const c of Object.values(clients))c.t.applyTopology(s);};
          window.start=sid=>clients[sid].t.startScreen(()=>clients[sid].screen,()=>{},e=>errors.push(String(e)));
          window.grant=(sid,g)=>clients[sid].t.onScreenStatus({requestId:requests.find(r=>r.sid===sid).requestId,state:'granted',generation:g});
          window.decoded=(sid,purpose)=>ids.filter(x=>x!==sid).every(x=>clients[x].videos.get(sid+':'+purpose)?.videoWidth>0);
          window.connected=()=>Object.values(clients).every(c=>[...c.t.edges.values()].every(e=>e.ready));
          apply([{sid:'A',kinds:['video']}]);start('A');start('B');
        }''')
        page.wait_for_function('requests.length===2 && connected() && decoded("A","camera")',timeout=20000)
        assert page.evaluate('!decoded("A","screen") && !decoded("B","screen")')
        page.evaluate("grant('A','ga');grant('B','gb');apply([{sid:'A',kinds:['video','screen'],screenGeneration:'ga'},{sid:'B',kinds:['screen'],screenGeneration:'gb'}]);start('C')")
        page.wait_for_function('requests.length===3 && connected() && decoded("A","camera") && decoded("A","screen") && decoded("B","screen")',timeout=20000)
        page.evaluate("apply([{sid:'A',kinds:['video','screen'],screenGeneration:'ga'},{sid:'B',kinds:['screen'],screenGeneration:'gb'}],['C'])")
        page.wait_for_function('connected()',timeout=20000)
        assert page.evaluate('!decoded("C","screen")')
        page.evaluate("grant('C','gc');apply([{sid:'A',kinds:['video','screen'],screenGeneration:'ga'},{sid:'C',kinds:['screen'],screenGeneration:'gc'}])")
        page.wait_for_function('connected() && decoded("A","camera") && decoded("A","screen") && decoded("C","screen")',timeout=20000)
        assert page.evaluate("clients.B.screen.getVideoTracks()[0].readyState==='ended' && Object.values(clients).every(c=>!c.videos.has('B:screen')) && errors.length===0")
        page.evaluate('Object.values(clients).forEach(c=>c.t.close());camera.getVideoTracks()[0].stop()');browser.close()
    print('PASS live ICE: four peers, two concurrent screen publishers, camera coexistence, private queued display, warm handoff and revocation')
finally:
    server.shutdown()
