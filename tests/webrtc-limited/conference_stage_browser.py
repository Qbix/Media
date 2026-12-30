"""Browser fixture for the actual conference-stage adapter, with fake app events.
No live signaling or authenticated Qbix installation is claimed."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844})
    page.set_content('<main style="position:relative;height:700px"><div id="legacy">Legacy Qbix layout</div></main>')
    page.evaluate('window.Q={Media:{WebRTC:{}}}')
    for f in ['LimitedStage','LimitedSnapshots','LimitedStageView','LimitedConferenceStage']:
        page.add_script_tag(content=(root/'web/js/tools/webrtc'/f'{f}.js').read_text())
    page.add_style_tag(content=(root/'web/css/tools/webrtc/limitedStage.css').read_text())
    page.evaluate('''()=>{
        const listeners=new Map();const event={on(n,f){if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(f)},off(n,f){listeners.get(n)?.delete(f)},dispatch(n,x){for(const f of [...(listeners.get(n)||[])])f(x)}};
        const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;const ctx=canvas.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,320,180);setInterval(()=>ctx.fillRect(0,0,320,180),100);
        window.camera=canvas.captureStream(10).getVideoTracks()[0];window.local={sid:'B',isLocal:true,username:'Bob',tracks:[]};window.remote={sid:'A',username:'Alice',tracks:[{kind:'video',mediaStreamTrack:camera}]};
        window.consent=[];window.captureCalls=[];window.lease=false;window.pendingResolve=null;window.previewTracks=[];
        const transport={self:()=> 'B',canPreview:()=>lease,consent:(...x)=>consent.push(x),publishPreview(t){this.previewTrack=t;return true},withdrawPreview(){this.previewTrack?.stop();this.previewTrack=null}};
        window.app={event,roomParticipants:()=>[local,remote],localParticipant:()=>local,limitedTransport:()=>transport};
        window.layoutChanges=0;window.stage=new Q.Media.WebRTC.LimitedConferenceStage({app,container:document.querySelector('main'),onLayoutChange:()=>layoutChanges++,capture:(constraints)=>{captureCalls.push(constraints);return new Promise(resolve=>pendingResolve=()=>{const track=camera.clone();previewTracks.push(track);resolve(new MediaStream([track]));})}});
        window.rev=0;window.apply=(grants,transitions=[],previews=[],snapshotConsent=true)=>{lease=previews.includes('B');event.dispatch('limitedStageState',{incarnation:'x',revision:++rev,serverNow:1000,roster:[{sid:'A',memberId:'a',snapshotConsent},{sid:'B',memberId:'b',snapshotConsent:false}],grants,transitions,previews,previewBudget:1});};
    }''')
    assert page.locator('.Media_limited_conference').count()==0
    page.evaluate("apply([{sid:'A',kinds:['video']}])")
    assert page.locator('.Media_limited_conference').count()==1
    assert page.locator('#legacy').count()==1
    assert page.locator('#legacy').is_hidden() #one layout at a time: the stage hides the regular tiles
    page.wait_for_function("document.querySelector('.Media_limited_tile video')?.readyState>=2")
    page.wait_for_function("stage.view.snapshots.entries.size===1")
    assert page.locator('.Media_limited_tile video').evaluate('v=>v.muted && v.srcObject.getAudioTracks().length===0')
    page.get_by_text('Allow silent camera preview when my turn approaches').click()
    assert page.evaluate('captureCalls.length')==0
    page.evaluate("apply([{sid:'A',kinds:['video']}],[{id:'v',incoming:'B',kind:'video',prewarmAt:1000,handoffAt:8000}],['B'])")
    page.wait_for_function('captureCalls.length===1')
    assert page.evaluate('captureCalls[0].audio===false')
    page.evaluate("apply([{sid:'A',kinds:['video']}]);pendingResolve()")
    page.wait_for_function("previewTracks[0]?.readyState==='ended'")
    assert page.evaluate('!app.limitedTransport().previewTrack')
    page.evaluate("apply([{sid:'A',kinds:['video']}],[{id:'v2',incoming:'B',kind:'video',prewarmAt:1000,handoffAt:8000}],['B'])")
    page.wait_for_function('captureCalls.length===2')
    page.evaluate('pendingResolve()')
    page.wait_for_function('!!app.limitedTransport().previewTrack')
    assert page.locator('[data-state=upcoming]').count()==1
    page.evaluate("apply([{sid:'B',kinds:['audio']}])")
    assert page.evaluate("previewTracks[1].readyState==='ended'")
    assert page.locator('.Media_limited_recent img[src^="data:image/jpeg"]').count()==1
    page.evaluate("apply([{sid:'B',kinds:['audio']}],[],[],false)")
    assert page.locator('.Media_limited_recent img[src^="data:image/jpeg"]').count()==0
    page.evaluate("apply([{sid:'B',kinds:['audio']}],[{id:'v3',incoming:'B',kind:'video',prewarmAt:1000,handoffAt:8000}])")
    assert page.locator('.Media_limited_stage .Media_limited_tile').count()==1
    assert page.locator('.Media_limited_stage .Media_limited_status').inner_text()=='Live · up next'
    page.get_by_role('button',name='Use standard layout').click()
    assert page.locator('.Media_limited_panel').is_hidden()
    assert page.locator('#legacy').is_visible()
    assert page.evaluate('layoutChanges')==1
    page.get_by_role('button',name='Show speaker stage').click()
    assert page.locator('.Media_limited_panel').is_visible()
    assert page.locator('#legacy').is_hidden()
    page.evaluate("app.event.dispatch('beforeDisconnect');camera.stop()")
    assert page.locator('.Media_limited_conference').count()==0
    assert page.locator('#legacy').count()==1
    assert page.locator('#legacy').is_visible()
    browser.close()
print('PASS Chromium conference adapter: negotiated mounting, consent, late capture cancellation, preview, snapshot, duplicate tile prevention, layout toggle hiding the regular layout, disconnect')
