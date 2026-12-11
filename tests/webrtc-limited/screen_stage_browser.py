"""Real Chromium canvas video, not a real display chooser or live call."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':800,'height':800})
    page.set_content('<main style="position:relative;height:760px"></main>')
    page.evaluate('window.Q={Media:{WebRTC:{}}}')
    for f in ['LimitedStage','LimitedSnapshots','LimitedStageView','LimitedConferenceStage']:
        page.add_script_tag(content=(root/'web/js/tools/webrtc'/f'{f}.js').read_text())
    page.add_style_tag(content=(root/'web/css/tools/webrtc/limitedStage.css').read_text())
    page.evaluate('''()=>{
        const listeners=new Map();const event={on(n,f){if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(f)},off(n,f){listeners.get(n)?.delete(f)},dispatch(n,x){for(const f of [...(listeners.get(n)||[])])f(x)}};
        const make=(color)=>{const c=document.createElement('canvas');c.width=320;c.height=180;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,320,180);setInterval(()=>x.fillRect(0,0,320,180),100);return c.captureStream(10).getVideoTracks()[0]};
        window.tracks=[make('red'),make('blue'),make('green')];window.people=[{sid:'a',username:'Alice',tracks:[{kind:'video',mediaStreamTrack:tracks[0]},{kind:'video',screensharing:true,mediaStreamTrack:tracks[1]}]},{sid:'b',username:'Bob',tracks:[{kind:'video',screensharing:true,mediaStreamTrack:tracks[2]}]},{sid:'c',username:'Carol',isLocal:true,tracks:[]}];
        let active=false;window.calls=[];const sharing={isActive:()=>active,startShareScreen(){active=true;calls.push('start');event.dispatch('limitedScreenStatus',{state:'queued'})},stopShareScreen(){active=false;calls.push('stop');event.dispatch('limitedScreenStatus',{state:'idle'})}};
        window.app={event,roomParticipants:()=>people,localParticipant:()=>people[2],limitedTransport:()=>({self:()=> 'c',consent(){}}),screenSharing:sharing};
        window.stage=new Q.Media.WebRTC.LimitedConferenceStage({app,container:document.querySelector('main')});let rev=0;
        window.apply=(grants,transitions=[])=>event.dispatch('limitedStageState',{incarnation:'x',revision:++rev,serverNow:1000,roster:people.map(p=>({sid:p.sid,memberId:p.sid,access:{permissions:['screen','camera','mic']},snapshotConsent:true})),grants,transitions,previews:[],previewBudget:0,screenLimit:2});
    }''')
    page.evaluate("apply([{sid:'a',kinds:['video','screen']},{sid:'b',kinds:['screen']}])")
    assert page.locator('.Media_limited_stage [data-source=screen]').count()==2
    assert page.locator('.Media_limited_stage [data-source=camera]').count()==1
    page.wait_for_function("[...document.querySelectorAll('.Media_limited_stage video')].length===3 && [...document.querySelectorAll('.Media_limited_stage video')].every(v=>v.readyState>=2)")
    assert page.locator('[data-source=screen] video').first.evaluate("v=>getComputedStyle(v).objectFit==='contain' && v.muted")
    page.get_by_role('button',name='Share screen',exact=True).click()
    assert page.get_by_role('button',name='Cancel queued screen').count()==1
    page.evaluate("app.event.dispatch('limitedScreenStatus',{state:'queued',details:{estimated:true,estimatedAt:41000,serverNow:1000}})")
    assert page.locator('.Media_limited_screen_countdown').inner_text()=='Estimated screen turn: 40s'
    page.evaluate("app.event.dispatch('limitedScreenStatus',{state:'queued',details:{handoffAt:8000,serverNow:1000}})")
    assert page.locator('.Media_limited_screen_countdown').inner_text()=='Screen turn: 7s'
    page.get_by_role('button',name='Cancel queued screen').click()
    assert page.evaluate('calls.join(",")')=='start,stop'
    assert page.locator('.Media_limited_screen_countdown').is_hidden()
    page.evaluate("apply([{sid:'a',kinds:['video','screen']},{sid:'b',kinds:['screen']}],[{id:'r',incoming:'c',outgoing:'a',kind:'screen',prewarmAt:1000,handoffAt:8000}])")
    assert page.locator('[data-source=screen][data-state=upcoming]').count()==1
    assert page.locator('[data-source=screen][data-state=upcoming] video').count()==0
    assert page.locator('[data-source=screen][data-state=upcoming]').get_attribute('data-countdown') in ('6','7')
    assert page.get_by_text('Screen handoff',exact=True).count()==1
    assert page.get_by_text('Screen handoff',exact=True).get_attribute('data-countdown') in ('6','7')
    page.evaluate("apply([{sid:'a',kinds:['video']},{sid:'b',kinds:['screen']},{sid:'c',kinds:['screen']}])")
    assert page.locator('.Media_limited_recent [data-source=screen]').count()==1
    assert page.locator('.Media_limited_recent [data-source=screen] img[src^="data:image/"]').count()==0
    assert page.locator('.Media_limited_recent [data-source=screen] video').count()==0
    assert page.locator('.Media_limited_stage [data-source=camera]').count()==1
    page.get_by_text('Allow frozen frames of my camera').click()
    page.evaluate("app.event.dispatch('limitedTransportDisconnected')")
    assert page.locator('.Media_limited_conference').count()==0
    page.evaluate("app.event.dispatch('limitedStageState',{incarnation:'new-room',revision:1,serverNow:1000,roster:people.map(p=>({sid:p.sid,access:{permissions:['screen']}})),grants:[],transitions:[],screenLimit:2})")
    assert page.locator('.Media_limited_conference').count()==1
    assert not page.get_by_text('Allow frozen frames of my camera').locator('input').is_checked()
    page.evaluate("app.event.dispatch('beforeDisconnect');tracks.forEach(t=>t.stop())")
    assert page.locator('.Media_limited_conference').count()==0
    browser.close()
print('PASS Chromium: two concurrent screens plus camera, real canvas video, countdown tile, stop/cancel, no retained screen frame, cleanup')
