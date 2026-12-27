from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(reduced_motion='reduce',viewport={'width':390,'height':844})
    page.set_content('<main id="stage"></main>')
    page.evaluate('window.Q={Media:{WebRTC:{}}}')
    for f in ['LimitedStage.js','LimitedStageView.js']:
        page.add_script_tag(content=(root/'web/js/tools/webrtc'/f).read_text())
    page.add_style_tag(content=(root/'web/css/tools/webrtc/limitedStage.css').read_text())
    page.evaluate('''() => {window.t=0;window.rev=0;window.nodes={};window.view=new Q.Media.WebRTC.LimitedStageView({container:document.querySelector('main'),now:()=>t,recentTiles:1,describe:(sid,state)=>({name:sid,node:nodes[sid]??(nodes[sid]=document.createElement('span')),frozen:state==='recent'})});window.apply=(grants,transitions=[])=>view.apply({incarnation:'x',revision:++rev,serverNow:1000+t,roster:['A','B','C'].map(sid=>({sid})),grants:grants.map(sid=>({sid,kinds:['audio']})),transitions});apply(['A'],[{incoming:'B',kind:'audio',prewarmAt:1000,handoffAt:8000}]);}''')
    assert page.locator('[data-state=upcoming]').inner_text()=='B\nUp next'
    page.evaluate('t=3500;view.render()')
    assert page.locator('[data-state=upcoming]').evaluate("e=>e.style.getPropertyValue('--stage-progress')")=='0.5'
    assert page.locator('[data-state=upcoming]').evaluate('e=>getComputedStyle(e).transform')=='none'
    page.evaluate("t=7000;apply(['B'])")
    assert page.locator('.Media_limited_recent').inner_text()=='A\nFrozen frame'
    page.evaluate("apply(['C'])")
    assert page.locator('.Media_limited_recent').inner_text()=='B\nFrozen frame'
    assert page.locator('.Media_limited_tile').count()==2
    page.evaluate('view.close()')
    assert page.locator('.Media_limited_tile').count()==0
    browser.close()
print('PASS Chromium DOM: countdown, reduced motion, handoff, LRU eviction, cleanup')
