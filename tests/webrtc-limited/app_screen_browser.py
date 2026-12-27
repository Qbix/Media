"""Actual app.js, transport and stage in Chromium with in-process signaling and capture doubles.
No network, Qbix authentication or native display chooser is exercised.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page();page.set_content('<main style="position:relative;height:600px"></main>');errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.evaluate('''()=>{
      const emitter=()=>{const m=new Map();return {on(n,f){if(!m.has(n))m.set(n,new Set());m.get(n).add(f)},off(n,f){m.get(n)?.delete(f)},dispatch(n,...args){for(const f of [...(m.get(n)||[])])f(...args)},destroy(){m.clear()}}};
      const make=()=>{const c=document.createElement('canvas');c.width=320;c.height=180;const ctx=c.getContext('2d');ctx.fillRect(0,0,320,180);return c.captureStream(10)};
      window.camera=make();window.displays=[];window.captureCalls=[];window.messages=[];window.rev=0;window.inc='room1';window.screenGeneration=null;
      Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{enumerateDevices:async()=>[],getDisplayMedia:async options=>{captureCalls.push(options);const stream=make();displays.push(stream);return stream;}}});
      const access={permissions:['mic','camera','screen']};const prefix='Media/webrtc/';
      const events=emitter();window.sock={...events,id:'a',connected:true,io:emitter(),emit(name,m){messages.push({name,m});if(name===prefix+'joined'){events.dispatch(prefix+'joined',{access,limits:{audio:1,video:1,screen:2},topology:'limited'},()=>snapshot());}else if(name===prefix+'canITurnCameraOn'){events.dispatch(name,{answerValue:true,videoGeneration:'cam'});snapshot();}else if(name===prefix+'limitedScreenRequest'){window.request=m;events.dispatch(prefix+'limitedScreenStatus',{requestId:m.requestId,state:'queued',handoffAt:8000,serverNow:1000});}else if(name===prefix+'limitedScreenStop'){screenGeneration=null;snapshot();}},disconnect(){this.connected=false;events.dispatch('disconnect');}};
      function snapshot(){events.dispatch(prefix+'limitedTopology',{incarnation:inc,revision:++rev,serverNow:1000,roster:[{sid:sock.id,memberId:sock.id,access}],edges:[],pending:[],probes:[],grants:[{sid:sock.id,kinds:screenGeneration?['video','screen']:['video'],...(screenGeneration?{screenGeneration}:{})}],previews:[],transitions:[],screenLimit:2,previewBudget:0});}
      window.grant=()=>{screenGeneration='g'+rev;events.dispatch(prefix+'limitedScreenStatus',{requestId:request.requestId,state:'granted',generation:screenGeneration});snapshot();};
      window.Q={Users:{loggedInUserId:()=> 'fixture'},Media:{WebRTC:{EventSystem:function(){return emitter()}}},info:{},Socket:{connect(ns,url,cb,o){o.earlyCallback({socket:sock});queueMicrotask(()=>events.dispatch('connect'));},getAll(){return {}}}};
    }''')
    for f in ['BroadcastTracks','DirectedTransport','LimitedTransport','LimitedStage','LimitedSnapshots','LimitedStageView','LimitedConferenceStage','app']:
        page.add_script_tag(content=(root/'web/js/tools/webrtc'/f'{f}.js').read_text())
    page.evaluate('''()=>{window.app=Q.Media.WebRTCRoomClient({topology:'limited',username:'Alice\\t1',roomName:'room',roomPublisher:'host',streams:[camera],startWith:{video:true},notForUsingTracks:[],logger:()=>{}});window.stage=new Q.Media.WebRTC.LimitedConferenceStage({app,container:document.querySelector('main')});app.init(()=>{});}''')
    page.wait_for_function("app.limitedTransport()?.snapshot && app.localParticipant()?.tracks.some(t=>t.kind==='video'&&!t.screensharing)",timeout=5000)
    page.get_by_role('button',name='Share screen',exact=True).click()
    page.wait_for_function("window.request && app.limitedTransport().screenCapture?.requested")
    assert page.evaluate("app.localParticipant().tracks.filter(t=>t.screensharing).length") == 0
    assert page.evaluate("captureCalls[0].audio===false")
    page.evaluate('grant()')
    page.wait_for_function("app.localParticipant().tracks.some(t=>t.screensharing)")
    assert page.evaluate("app.localParticipant().tracks.filter(t=>t.kind==='video').length") == 2
    page.get_by_role('button',name='Stop sharing screen').click()
    assert page.evaluate("displays[0].getVideoTracks()[0].readyState==='ended' && camera.getVideoTracks()[0].readyState==='live'")
    page.get_by_role('button',name='Share screen',exact=True).click()
    page.wait_for_function("displays.length===2 && app.limitedTransport().screenCapture?.requested")
    page.evaluate('sock.disconnect()')
    assert page.evaluate("displays[1].getVideoTracks()[0].readyState==='ended' && app.limitedTransport().closed")
    assert page.locator('.Media_limited_conference').count()==0
    page.evaluate("sock.io.dispatch('reconnect_attempt',1);sock.id='a2';sock.connected=true;inc='room2';rev=0;screenGeneration=null;sock.dispatch('connect')")
    page.wait_for_function("app.limitedTransport()?.snapshot?.incarnation==='room2' && app.limitedTransport().initialized")
    assert page.locator('.Media_limited_conference').count()==1
    assert page.evaluate("app.localParticipant().tracks.filter(t=>t.screensharing).length===0 && camera.getVideoTracks()[0].readyState==='live'")
    assert page.evaluate("messages.filter(m=>m.name==='Media/webrtc/canITurnCameraOn').length>=2")
    assert not errors,errors
    browser.close()
print('PASS Chromium actual app.js: camera grant, private queued display, independent screen grant/stop, disconnect cleanup and reconnect (service doubles, no ICE)')
