"""Real Chromium RTCRtpSender preview configuration; no ICE connection required."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page()
    page.set_content('<main></main>')
    page.evaluate('window.Q={Media:{WebRTC:{}}}')
    for f in ['BroadcastTracks','DirectedTransport','LimitedTransport']:
        page.add_script_tag(content=(root/'web/js/tools/webrtc'/f'{f}.js').read_text())
    page.evaluate('''()=>{
      const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;canvas.getContext('2d').fillRect(0,0,320,180);window.track=canvas.captureStream(10).getVideoTracks()[0];window.errors=[];
      window.t=new Q.Media.WebRTC.LimitedTransport({selfSid:()=> 'A',pcConfig:{iceServers:[]},socket:{emit(){}},rosterChanged(){},onTrack(){},onTrackRemoved(){},onReady(){},onRoutable(){},onData(){},onError(e){errors.push(String(e));}});
      window.apply=(revision,previews)=>t.applyTopology({incarnation:'x',revision,roster:['A','B'].map(sid=>({sid,memberId:sid,access:{permissions:['mic','camera']}})),edges:[{id:'ab',from:'A',to:'B',origins:['A']}],pending:[],probes:[],grants:[],previews,transitions:[]});
      apply(1,['A']);if(!t.publishPreview(track))throw Error('Preview not authorized');
    }''')
    page.wait_for_function("t.edges.get('ab').senders.size===1")
    result=page.evaluate("()=>{const x=[...t.edges.get('ab').senders.values()][0];return {kind:x.track.kind,preview:x.meta.previewOnly,enc:x.transceiver.sender.getParameters().encodings[0]}}")
    assert result['kind']=='video' and result['preview'] is True
    assert result['enc']['maxBitrate']==150000 and result['enc']['maxFramerate']==10
    page.evaluate('apply(2,[])')
    page.wait_for_function("track.readyState==='ended' && t.edges.get('ab').senders.size===0")
    assert page.evaluate('errors')==[]
    page.evaluate('t.close()')
    browser.close()
print('PASS Chromium RTCRtpSender: actual preview encoding parameters, video-only track, revocation and cleanup (no ICE)')
