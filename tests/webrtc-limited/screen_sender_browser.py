"""Actual Chromium senders for camera + screen, no ICE connection required."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page();page.set_content('<main></main>');page.evaluate('window.Q={Media:{WebRTC:{}}}')
    for f in ['BroadcastTracks','DirectedTransport','LimitedTransport']:
        page.add_script_tag(content=(root/'web/js/tools/webrtc'/f'{f}.js').read_text())
    page.evaluate('''()=>{
        const make=()=>{const c=document.createElement('canvas');c.width=320;c.height=180;return c.captureStream(10)};
        window.camera=make();window.screenStream=make();window.errors=[];window.events=[];
        window.t=new Q.Media.WebRTC.LimitedTransport({selfSid:()=> 'A',pcConfig:{iceServers:[]},socket:{emit(e,m){events.push({e,m})}},rosterChanged(){},onTrack(){},onTrackRemoved(){},onReady(){},onRoutable(){},onData(){},onError(e){errors.push(String(e));}});
        window.apply=(revision,screen)=>t.applyTopology({incarnation:'x',revision,roster:['A','B'].map(sid=>({sid,memberId:sid,access:{permissions:['mic','camera','screen']}})),edges:[{id:'ab',from:'A',to:'B',origins:['A']}],pending:[],probes:[],grants:[{sid:'A',kinds:screen?['video','screen']:['video'],...(screen?{screenGeneration:'g'}:{})}],previews:[],transitions:[],screenLimit:2});
        apply(1,false);t.publishTracks([{mediaStreamTrack:camera.getVideoTracks()[0],stream:camera}]);t.startScreen(()=>screenStream,()=>{},()=>{});
    }''')
    page.wait_for_function("t.edges.get('ab').senders.size===1 && t.screenCapture?.requested")
    page.evaluate("t.onScreenStatus({requestId:t.screenCapture.id,state:'granted',generation:'g'})")
    assert page.evaluate("t.edges.get('ab').senders.size") == 1
    page.evaluate('apply(2,true)')
    page.wait_for_function("t.edges.get('ab').senders.size===2")
    assert page.evaluate("[...t.edges.get('ab').senders.values()].map(x=>x.meta.purpose).sort().join(',')")=='camera,screen'
    assert page.evaluate("[...t.edges.get('ab').senders.values()].find(x=>x.meta.purpose==='screen').meta.screenGeneration")=='g'
    page.evaluate('apply(3,false)')
    page.wait_for_function("screenStream.getVideoTracks()[0].readyState==='ended' && t.edges.get('ab').senders.size===1")
    assert page.evaluate("camera.getVideoTracks()[0].readyState==='live' && errors.length===0")
    page.evaluate('t.close();camera.getVideoTracks()[0].stop()');browser.close()
print('PASS Chromium RTCRtpSender: independent camera and screen senders, no early publication, screen-only revocation (no ICE)')
