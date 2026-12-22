"""Real Chromium sender regression for the original single-program webcast."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
    page=browser.new_page();page.set_content('<main></main>')
    page.add_script_tag(content=(root/'web/js/tools/webrtc/BroadcastTracks.js').read_text())
    result=page.evaluate('''async()=>{
      const pc=new RTCPeerConnection({iceServers:[]}),old=[],errors=[],sources=[];
      function video(color){const c=document.createElement('canvas');c.width=160;c.height=90;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,160,90);const stream=c.captureStream(10);sources.push(...stream.getTracks());return {mediaStreamTrack:stream.getVideoTracks()[0],stream};}
      const audio=new AudioContext(),osc=audio.createOscillator(),dest=audio.createMediaStreamDestination();osc.connect(dest);osc.start();sources.push(...dest.stream.getTracks());const mic={mediaStreamTrack:dest.stream.getAudioTracks()[0],stream:dest.stream};
      const a=video('red'),b=video('blue'),send=t=>QbixBroadcastTracks.legacy(pc,t,id=>old.push(id),e=>errors.push(String(e)));
      send(a);send(mic);send(a);const first=pc.getSenders().find(s=>s.track.kind==='video');send(b);
      for(let i=0;i<20&&!old.length;i++)await new Promise(r=>setTimeout(r,25));
      const result={count:pc.getSenders().length,reused:pc.getSenders().includes(first)&&first.track===b.mediaStreamTrack,old:old[0]===a.mediaStreamTrack.id,mic:pc.getSenders().some(s=>s.track===mic.mediaStreamTrack),errors};pc.close();sources.forEach(t=>t.stop());await audio.close();return result;
    }''')
    assert result=={'count':2,'reused':True,'old':True,'mic':True,'errors':[]},result
    browser.close()
print('PASS Chromium actual legacy webcast senders: one audio and one video sender, same-kind replacement, duplicate suppression and independent microphone (no ICE)')
