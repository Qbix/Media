from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page()
    page.set_content('<main></main>')
    page.evaluate('window.Q={Media:{WebRTC:{}}}')
    for f in ['LimitedStage.js','LimitedSnapshots.js','LimitedStageView.js']:
        page.add_script_tag(content=(root/'web/js/tools/webrtc'/f).read_text())
    page.evaluate('''async()=>{window.t=0;window.consent=true;window.rev=0;const c=document.createElement('canvas');c.width=640;c.height=360;const ctx=c.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,640,360);window.video=document.createElement('video');video.muted=true;video.srcObject=c.captureStream(10);document.body.append(video);await video.play();window.cache=new Q.Media.WebRTC.LimitedSnapshots({document,now:()=>t,maxEntries:1,ttlMs:2000});window.view=new Q.Media.WebRTC.LimitedStageView({container:document.querySelector('main'),now:()=>t,snapshots:cache,describe:(sid,state)=>({name:sid,snapshotConsent:consent,snapshotSource:video,node:document.createElement('span')})});window.apply=(grants,transitions=[])=>view.apply({incarnation:'x',revision:++rev,serverNow:1000+t,roster:['A','B'].map(sid=>({sid})),grants,transitions});}''')
    page.wait_for_function('video.readyState>=2')
    page.evaluate("apply([{sid:'A',kinds:['audio','video']}])")
    assert page.evaluate("cache.entries.size") == 1
    page.evaluate("apply([{sid:'B',kinds:['audio']}])")
    assert page.locator('.Media_limited_recent img').count()==1
    assert page.locator('.Media_limited_recent img').evaluate('e=>e.src.startsWith("data:image/jpeg;base64,")')
    page.evaluate('consent=false;view.render()')
    assert page.locator('.Media_limited_recent img').count()==0
    assert page.evaluate('cache.entries.size')==0
    page.evaluate("consent=true;apply([{sid:'A',kinds:['audio','video']}]);apply([{sid:'B',kinds:['audio']}]);t=2001;view.render()")
    assert page.locator('.Media_limited_recent img').count()==0
    page.evaluate("apply([{sid:'A',kinds:['audio','video']}]);view.close();video.srcObject.getTracks().forEach(t=>t.stop())")
    assert page.evaluate('cache.entries.size')==0
    browser.close()
print('PASS Chromium canvas video: capture, frozen frame, consent withdrawal, expiry, cleanup')
