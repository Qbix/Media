'use strict';
// Guarded extraction from the pinned, existing Qbix webcast implementation.
// The combined installer checks each original Git blob before any write.
function once(source,before,after){if(source.split(before).length!==2)throw Error('Unexpected webcast anchor: '+before.slice(0,100));return source.replace(before,after);}
function server(source){
    source=once(source,'function WebcastServer(socket) {',"const WebcastTree = require('./WebcastTree');\nfunction WebcastServer(socket) {");
    source=once(source,'this.maxRootChildren = 2;','this.maxRootChildren = 3;');
    source=once(source,'this.maxChildren = 1;','this.maxChildren = 3;');
    const statsAnchor="        socket.on('permissionReqResult', function (message) {";
    source=once(source,statsAnchor,`        socket.on('Media/broadcast/relayStats', function (message) {
            if (localParticipant && broadcastRoom && broadcastRoom.participants.includes(localParticipant)) WebcastTree.updateRelay(localParticipant, message);
        });

`+statsAnchor);
    const start='        function findReceiver(donorParticipant) {',end='        async function askPermissionToConnect(roomParticipant) {';
    if(source.split(start).length!==2||source.split(end).length!==2||source.indexOf(start)>source.indexOf(end))throw Error('Unexpected webcast donor functions');
    return source.slice(0,source.indexOf(start))+`        // Both join directions and relay departure use the common tree.
        function reconcileDistribution() {
            return WebcastTree.reconcileWebcast(broadcastRoom, function (sid, event, payload) {
                broadcastNamespace.to(sid).emit('Media/broadcast/' + event, payload);
            });
        }
        function findReceiver(donorParticipant) { return reconcileDistribution(); }
        function findDonor(receiverParticipant) { return reconcileDistribution(); }

`+source.slice(source.indexOf(end));
}
function client(source){
    const anchor='            function addOrReplaceTrackInPeerConnection(RTCPeerConnection) {';
    source=once(source,anchor,anchor+`
                // Normal Qbix loaders provide the same sender lifecycle used
                // by conferences. Preserve standalone legacy script users.
                if (window.QbixBroadcastTracks) {
                    return window.QbixBroadcastTracks.legacy(RTCPeerConnection, track, function (oldTrackid) {
                        for (let i = localParticipant.tracks.length - 1; i >= 0; i--) {
                            if (localParticipant.tracks[i].mediaStreamTrack.id == oldTrackid) localParticipant.tracks.splice(i, 1);
                        }
                    }, function (e) { console.error(e.name + ': ' + e.message); });
                }
`);
    const a="                    log('socketParticipantConnected: onconnectionstatechange = ' + newPeerConnection.connectionState)";
    const b="                    log('offerReceived: onconnectionstatechange: ' + newPeerConnection.connectionState)";
    const report="\n                    if (newPeerConnection.connectionState === 'connected') window.QbixBroadcastTracks?.reportRelay(socket, newPeerConnection, 'Media/broadcast/relayStats');";
    source=once(source,a,a+report);return once(source,b,b+report);
}
function loader(source){return once(source,"Q.addScript('{{Media}}/js/tools/webrtc/broadcast.js', function () {","Q.addScript(['{{Media}}/js/tools/webrtc/BroadcastTracks.js', '{{Media}}/js/tools/webrtc/broadcast.js'], function () {");}
module.exports={server,client,loader};
