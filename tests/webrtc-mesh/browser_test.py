"""Real mesh acceptance fixture; start fixture.cjs with upstream assets installed."""
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or p.chromium.executable_path,headless=True,args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'])
    pages=[]
    for name in 'ABC':
        page=b.new_page(permissions=['camera','microphone']);page.goto('http://127.0.0.1:8091');page.evaluate('(n)=>start(n)',name);pages.append(page)
    for page in pages:
        page.wait_for_function("state().length===3 && state().filter(p=>!p.local).every(p=>p.pc==='connected' && p.dc==='open' && p.tracks.includes('audio') && p.tracks.includes('video'))",timeout=30000)
        assert page.evaluate('app.limitedTransport()===null')
    pages.pop().close()
    for page in pages:
        page.wait_for_function("state().filter(p=>p.local||p.pc==='connected').length===2",timeout=15000)
    b.close()
print('PASS live mesh: three participants, audio/video, data channels, departure')
