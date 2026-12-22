'use strict';
const fs=require('node:fs');const crypto=require('node:crypto');
const path='classes/Media/WebRTC/limitsManager.js';
const expected='80d6628e2b7a04e95621ed4efb1e8daae3d96588';
const handlers=['onControlsLoaded','getLimitsInfo','canITurnCameraAndMicOn','canITurnCameraOn','canITurnMicOn','onCameraDisabled','onMicDisabled','onCameraEnabled','onMicEnabled','onCameraRequestCanceled','onDisconnect'];
function transform(source, strict=false){
    let count=0;
    let next=source.replace(/(^[^\r\n]*Countdown\.timer = [^\r\n]*?)setTimeout\(function \(\) \{/gm,(_,prefix)=>{count++;return prefix+'limitedHandoffClock.schedule(function () {';});
    if(count!==13)throw Error('Expected 13 countdown timer sites; got '+count);
    // Bind observer notification to the existing callback, including timer callbacks.
    // Timer bodies only send force-off requests; the actual release is handled by micDisabled/cameraDisabled.
    for(const name of handlers){
        const re=new RegExp("(socket\\.on\\('[^']+', )"+name+"(\\);)",'g');
        const legacyCallback=name==='onMicDisabled'?'limitedMicQueue.clientRelease(socket, '+name+')':name;
        const callback='limitedAtomic.wrap(socket, '+JSON.stringify(name)+', WebRTC.Track, '+legacyCallback+')';
        let n=0;next=next.replace(re,(_,a,b)=>{n++;return a+'limitedAllocatorHooks.wrap(socket, '+callback+')'+b;});
        if(n!==1)throw Error('Expected one registration for '+name+'; got '+n);
        const remove=new RegExp("(socket\\.removeListener\\('[^']+', )"+name+"(\\);)",'g');
        let removed=0;next=next.replace(remove,(_,a,b)=>{removed++;return a+'limitedAllocatorHooks.wrap(socket, '+callback+')'+b;});
        if(strict&&removed!==1)throw Error('Expected one removal for '+name+'; got '+removed);
    }
    const mark='socket.webrtcRoom.addParticipant(socket.webrtcParticipant);';
    if(next.split(mark).length!==2)throw Error('Unexpected admission anchor');
    next=next.replace(mark,mark+'\n                limitedAllocatorHooks.mark(socket.webrtcRoom);\n                socket.limitedTrackConstructor = WebRTC.Track;');
    // Guarded changes apply only to the explicit limited test mode.
    const edits=[
        ['function canITurnMicOn() {','function canITurnMicOn() {\n                if (limitedMicQueue.duplicate(socket)) return;'],
        ['function giveAudioSlotToNextUser() {','function giveAudioSlotToNextUser() {\n            if (limitedMicQueue.enabled(socket) && !limitedMicQueue.hasCapacity(socket.webrtcRoom)) return;'],
        ['let firstUserInQueue = socket.webrtcRoom.micRequestsQueue[socket.webrtcRoom.micRequestsQueue.length - 1];','let firstUserInQueue = limitedMicQueue.enabled(socket) ? limitedMicQueue.next(socket.webrtcRoom) : socket.webrtcRoom.micRequestsQueue[socket.webrtcRoom.micRequestsQueue.length - 1];']
    ];
    // Synthetic anchor tests exercise the original instrumentation separately.
    if (strict || next.includes('function giveAudioSlotToNextUser() {')) {
        for (const [before,after] of edits) {
            if(next.split(before).length!==2)throw Error('Unexpected mic queue anchor: '+before);
            next=next.replace(before,after);
        }
    }
    if(strict || next.includes('function canITurnCameraAndMicOn() {')) {
        const anchor='function canITurnCameraAndMicOn() {';
        if(next.split(anchor).length!==2)throw Error('Unexpected combined request anchor');
        next=next.replace(anchor,anchor+'\n                if (limitedMicQueue.duplicate(socket)) return;');
        const estimateAnchor='let newWaitingTime = (waitingTime - timePassed) - timeDiff;';
        // This expression also occurs in camera timer recalculation; scope to mic.
        const start=next.indexOf('function recalculateAllMicTimers(timeDiff) {');
        if(start<0||next.slice(start).split(estimateAnchor).length!==2)throw Error('Unexpected mic estimate anchor');
        next=next.slice(0,start)+next.slice(start).replace('function recalculateAllMicTimers(timeDiff) {','function recalculateAllMicTimers(timeDiff) {\n            const limitedEstimates = limitedMicQueue.enabled(socket) ? limitedMicQueue.estimate(socket.webrtcRoom) : null;').replace(estimateAnchor,estimateAnchor+'\n                if (limitedEstimates?.has(queueItem)) newWaitingTime = limitedEstimates.get(queueItem);');
    }
    const disconnectAnchor="function onDisconnect() {";
    if(next.includes(disconnectAnchor)) {
        if(next.split(disconnectAnchor).length!==2)throw Error('Unexpected disconnect anchor');
        next=next.replace(disconnectAnchor,disconnectAnchor+'\n                try { limitedMicQueue.beforeDisconnect(socket, onMicDisabled); } catch (err) { console.error("Limited audio disconnect release failed", err); }');
    }
    const requestAnchor='function addMeToMicQueue(options) {';
    if(next.includes(requestAnchor))next=next.replace(requestAnchor,requestAnchor+'\n            if (limitedMicQueue.enabled(socket)) options = Object.assign({requestType: \"canITurnMicOn\"}, options || {});');
    const releaseAnchor='function onMicDisabled() {';
    const unsubscribeAnchor='socket.unsubscribeLimitsHandlers = function () {';
    if(next.includes(releaseAnchor)&&next.includes(unsubscribeAnchor)){
        next=next.replace(releaseAnchor,releaseAnchor+'\n                if (limitedMicQueue.idleRelease(socket)) return;');
        next=next.replace(unsubscribeAnchor,'limitedMicQueue.register(socket, onMicDisabled);\n            '+unsubscribeAnchor+'\n                limitedMicQueue.unregister(socket);');
    }else if(strict && next.includes('function onDisconnect() {'))throw Error('Missing forced release anchors');
    // Tag successful mic grants and force-off notifications without changing
    // legacy payloads. The guarded client handler is separate from internal release.
    if(next.includes('function onMicDisabled() {')){
        let grants=0,forces=0;
        next=next.replace(/socket(?:\.to\(([\w.]+)\.id\))?\.emit\('Media\/webrtc\/(?:canITurnMicOn'|canITurnCameraAndMicOn'|' \+ [\w.]+\.requestType), \{/g,(match,p)=>{grants++;return match+' ...limitedMicQueue.grantFields(socket, '+(p||'socket.webrtcParticipant')+'),';});
        next=next.replace(/socket\.to\(([\w.]+)\.id\)\.emit\('Media\/webrtc\/forceTurnMicOff'\)/g,(_,p)=>{forces++;return 'limitedMicQueue.emitForce(socket, '+p+')';});
        if(strict&&(grants!==10||forces!==7))throw Error('Unexpected generation anchors: '+grants+' grants, '+forces+' force events');
    }
    const configAnchor="socket.webrtcRoom.limits = _globalWebRTCOptions['limits'];";
    if(next.includes(configAnchor))next=next.replace(configAnchor,"socket.webrtcRoom.limits = socket.limitedAtomic ? Object.assign({}, _globalWebRTCOptions['limits']) : _globalWebRTCOptions['limits'];");
    const header="const Q = require('Q');";
    if(!next.startsWith(header))throw Error('Unexpected header');
    return next.replace(header,header+"\nconst limitedHandoffClock = require('./limitedHandoffClock');\nconst limitedAllocatorHooks = require('./limitedAllocatorHooks');\nconst limitedMicQueue = require('./limitedMicQueue');\nconst limitedAtomic = require('./limitedAtomic');");
}
if(require.main===module){
    const source=fs.readFileSync(path);const hash=crypto.createHash('sha1').update(`blob ${source.length}\0`).update(source).digest('hex');
    if(hash!==expected)throw Error('Unverified allocator revision: '+hash);
    const output=transform(source.toString('utf8'),true);
    new (require('node:vm').Script)(output,{filename:path});
    if(process.argv.includes('--check'))console.log('Verified 13 timer sites and 11 allocator handlers');
    else{fs.writeFileSync(path,output);console.log('Instrumented 13 timers and 11 allocator handlers');}
}
module.exports={transform,handlers};
