const Q = require('Q');
const verifyIdentity = require('./identity');
module.exports = function(socket, io, expressApp) {
    var WebRTC =  Q.plugins.Media.WebRTC;

    var nspName = '/webrtc';
    var roomId;
    var socketRoom;
    var userPlatformId;
    
    socket.on('Media/webrtc/joined', function (identity, cb) {
        if (!identity || typeof identity.username !== 'string'
        || !verifyIdentity(socket, identity.username.split('\t')[0])) return;
        userPlatformId = identity.username.split('\t')[0];
        roomId = identity.room;
        socketRoom = identity.roomPublisher + '_' + identity.room;

        if(!WebRTC.rooms[socketRoom]) {
            WebRTC.rooms[socketRoom] = {};
        }

        if(!WebRTC.rooms[socketRoom][userPlatformId]) {
            WebRTC.rooms[socketRoom][userPlatformId] = {};
        }

        WebRTC.rooms[socketRoom][userPlatformId][socket.id] = socket;
    });


    socket.on('disconnect', function() {
        if(!WebRTC.rooms[socketRoom]) return;

        if (WebRTC.rooms[socketRoom][userPlatformId]) {
            delete WebRTC.rooms[socketRoom][userPlatformId][socket.id];

            if (Object.keys(WebRTC.rooms[socketRoom][userPlatformId]).length == 0) {
                delete WebRTC.rooms[socketRoom][userPlatformId]
            }
        }

        io.of('/webrtc').in(socketRoom).fetchSockets().then(function (clients) {
            if(clients.length == 0) {
                delete WebRTC.rooms[socketRoom];
            }
        });
    });
};