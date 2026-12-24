const Q = require('Q');
module.exports = function(socket, io, expressApp) {
    var _debug = Q.Config.get(['Media', 'webrtc', 'debug'], false);
    var WebRTC =  Q.plugins.Media.WebRTC;
    var nspName = '/webrtc';
    var webrtcNamespace = io.of(nspName);
    var roomPublisherId;
    var roomId;
    var socketRoom;
    //how long to wait for answer from user's other connection before considering it dead
    var presencePingTimeout = Q.Config.get(['Media', 'webrtc', 'presencePingTimeout'], 5000);
    socket.on('Media/webrtc/joined', function (identity, cb) {
        log('Got message: joined ', identity, socket.id);
        socket.socketSid = identity.sid;
        socket.username = identity.username;
        socket.userPlatformId = identity.username.split('\t')[0];
        socket.startTime = identity.username.split('\t')[1];
        socket.info = identity.info;
        socket.roomStartTime = identity.roomStartTime;
        socket.roomPublisherId = roomPublisherId = identity.roomPublisher;
        socket.roomId = roomId = identity.room;
        socket.socketRoom = socketRoom = identity.roomPublisher + '_' + identity.room;
        //clients that can answer Media/webrtc/presencePing (see removeStaleConnectionsOfUser)
        socket.presencePing = identity.presencePing === true;
        //socket.data is available also for sockets on other nodes (fetchSockets returns RemoteSocket there)
        socket.data.userPlatformId = socket.userPlatformId;
        socket.data.presencePing = socket.presencePing;

        function onParticipantValidation(access, limitsInfo) {
            socket.access = access;

            if(!socket.sentInvite) {
                socket.sentInvite = [];
            }

            log('Participant joined to room', socketRoom);

            socket.emit('Media/webrtc/joined',{
                access: access,
                limits: limitsInfo
            }, async function () {
                log('sent message Media/webrtc/joined');

                socket.join(socketRoom, function () {
                    log(socket.id + ' now in rooms: ', socket.rooms);
                    io.of('/webrtc').in(socketRoom).allSockets().then(function (clients) {
                        log('PARTICIPANTS IN THE ROOM', clients.size);
                    });
                })

                /* for (let c in clients) {
                    let socketClient = clients[c];
                    if (socketClient.client.id == socket.client.id || (socketClient.sentInvite && socketClient.sentInvite.indexOf(socket.client.id) != -1)) {
                        continue;
                    }
                    socket.sentInvite.push(socketClient.client.id);
                    log('allSockets clients: send invite');

                    socket.to(nspName + '#' + socketClient.client.id).emit('Media/webrtc/participantConnected', {
                        username: identity.username,
                        sid: socket.client.id,
                        info: identity.info,
                        fromSid: identity.sid,
                        oldSids: identity.oldSids ? identity.oldSids.map(function (sid) { return sid.replace(nspName + '#', '') }) : null,
                        access: access
                    });

                } */

                socket.broadcast.to(socketRoom).emit('Media/webrtc/participantConnected', {
                    username:identity.username,
                    sid:socket.id,
                    info:identity.info,
                    fromSid:identity.sid,
                    oldSids:identity.oldSids ? identity.oldSids.map(function(sid){return sid.replace(nspName + '#', '')}) : null,
                    access: access
                });

                const clients = await webrtcNamespace.in(socketRoom).fetchSockets();

                log('allSockets clients', clients.length);

                var participantsList = [];
                for (var i in clients) {
                    if (socket.id != clients[i].id) {
                        participantsList.push({ sid: clients[i].id });
                    }
                }
                socket.emit('Media/webrtc/roomParticipants', participantsList);

                //done after participantConnected was broadcasted, so clients already renamed reconnected participant
                //(by oldSids) and the following participantDisconnected for his old socket id doesn't remove his screens
                removeStaleConnectionsOfUser(identity);


            });            
        }

        var streamName = 'Media/webrtc/' + roomId;
        Q.plugins.Streams.fetchOne(socket.userPlatformId, roomPublisherId, streamName, function (err, stream) {
            if(err || !stream) {
                return;
            }

            stream.post(socket.userPlatformId, {
                type: 'Media/webrtc/joined'
            }, function (err) {
                if (err) {
                    console.log('Something went wrong when posting Media/webrtc/joined')
                    return;
                }
                let limitsConfig = stream.getAttribute('limits', null)
                if(limitsConfig != null && limitsConfig.active) {
                    let limitsManager = require('./limitsManager')(socket, io);

                    limitsManager.init(socket, io, socketRoom, identity).then(function (limitsInfo) {
                        log('INIT LIMITS')

                        getAccessAndProceed(limitsInfo);
                    });
                } else {
                    getAccessAndProceed();
                }

                function getAccessAndProceed(limitsInfo) {
                    Q.plugins.Streams.Access.SELECT('*').where({
                        'publisherId': roomPublisherId,
                        'streamName': streamName,
                        'ofUserId': socket.userPlatformId
                    }).limit(1).execute(function (err, rows) {
                        var permissions = [];
                        var personalAccess = false;
                        if (rows.length != 0 && rows[0].fields.permissions != null) {
                            permissions = JSON.parse(rows[0].fields.permissions);
                            personalAccess = true;
                        } else {
                            permissions = stream.getAllPermissions();
                        }
                        let isAdmin = stream.testAdminLevel('max') || stream.fields.publisherId == socket.userPlatformId;
                        let isCohost = stream.testAdminLevel('manage');
                        onParticipantValidation({
                            'readLevel': stream.get('readLevel', 0),
                            'writeLevel': stream.get('writeLevel', 0),
                            'adminLevel': stream.get('adminLevel', 0),
                            'permissions': isAdmin ? ['mic', 'camera', 'screen'] : permissions,
                            'personalAccess': personalAccess,
                            'isAdmin': isAdmin,
                            'isCohost': isCohost
                        }, limitsInfo);
                    });
                }
                
            });            
        });


    });

    function socketUserId(client) {
        return (client.data && client.data.userPlatformId) || client.userPlatformId;
    }

    /**
     * When user joins the room, checks his other connections in this room:
     * - connection which id is in identity.oldSids is previous connection of the same client (it reconnected),
     *   so it is dead and is disconnected immediately;
     * - other connection is pinged: if it doesn't answer in presencePingTimeout, it is dead (e.g. user lost network and
     *   reloaded the page) and is disconnected, so other participants remove its screen without waiting for socket.io
     *   heartbeat timeout. If it answers, user is connected from another device (e.g. phone and PC) and it's kept.
     * Disconnecting triggers 'disconnect' handler of that socket that notifies room (Media/webrtc/participantDisconnected).
     * @method removeStaleConnectionsOfUser
     * @param {Object} identity data of Media/webrtc/joined message
     */
    async function removeStaleConnectionsOfUser(identity) {
        var oldSids = Array.isArray(identity.oldSids) ? identity.oldSids.map(function (sid) {
            return String(sid).replace(nspName + '#', '');
        }) : [];
        var clients;
        try {
            clients = await webrtcNamespace.in(socketRoom).fetchSockets();
        } catch (e) {
            log('removeStaleConnectionsOfUser: fetchSockets failed', e);
            return;
        }

        clients.forEach(function (client) {
            if (client.id === socket.id || socketUserId(client) !== socket.userPlatformId) return;

            if (oldSids.indexOf(client.id) !== -1) {
                log('removeStaleConnectionsOfUser: previous connection of reconnected client, disconnect', client.id);
                client.disconnect(true);
                return;
            }

            var canAnswerPing = (client.data && client.data.presencePing) || client.presencePing;
            //older clients can't answer the ping; such connection is left for socket.io heartbeat to detect
            if (!canAnswerPing) return;

            client.timeout(presencePingTimeout).emit('Media/webrtc/presencePing', {}, function (err) {
                if (!err) {
                    log('removeStaleConnectionsOfUser: connection is online (another device), keep', client.id);
                    return;
                }
                log('removeStaleConnectionsOfUser: connection did not answer, disconnect', client.id);
                //if connection is actually alive (answer was just late), client gets this message before being
                //disconnected and reconnects by himself (socket.io client doesn't reconnect after server-side disconnect)
                client.emit('Media/webrtc/staleConnection');
                client.disconnect(true);
            });
        });
    }

    socket.on('Media/webrtc/confirmOnlineStatus', function(message) {
        log('confirmOnlineStatus', message);
        message.fromSid = socket.id;
        //socket.to(nspName + '#' + message.targetSid).emit('Media/webrtc/confirmOnlineStatus', message);
        socket.to(message.targetSid).emit('Media/webrtc/confirmOnlineStatus', message);

    });

    socket.on('Media/webrtc/canISendOffer', function(message) {
        log('canISendOffer', message);
        message.fromSid = socket.id;
        //socket.to(nspName + '#' + message.targetSid).emit('Media/webrtc/canISendOffer', message);
        socket.to(message.targetSid).emit('Media/webrtc/canISendOffer', message);

    });

    socket.on('Media/webrtc/signalling', function(message) {
        log('SIGNALLING MESSAGE', message.type, message.name, message.targetSid, socket.id);
        log('SIGNALLING message.targetSid', message.targetSid);
        message.fromSid = socket.id;
        if(message.type == 'offer') {
            message.info = socket.info;
            message.access = socket.access;
            if(message.oldSids) {
                message.oldSids = message.oldSids.map(function(sid){return sid.replace(nspName + '#', '')})
            }
        }
        //webrtcNamespace.in(socketRoom).to(message.targetSid).emit('Media/webrtc/signalling', message);
        socket.to(message.targetSid).emit('Media/webrtc/signalling', message);
    });

    socket.on('Media/webrtc/putInWaitingRoom', function(message) {
        log('putInWaitingRoom', message);
        if(message.userId == null || socket.userPlatformId == null) {
            return;
        }
        var userId = message.userId;
        var streamName = 'Media/webrtc/' + roomId;
        Q.plugins.Streams.fetchOne(socket.userPlatformId, roomPublisherId, streamName, function (err, stream) {
            log('PUT IN WAITING ROOM: fetchOne');

            if(err || !stream) {
                return;
            }

            if(!stream.testAdminLevel('manage')) {
                log('No permissions to do action');
                return;
            }

            stream.post(socket.userPlatformId, {
                type: 'Media/webrtc/left'
            }, function (err) {
                if (err) {
                    console.log('Something went wrong when posting Media/webrtc/left')
                    return;
                }
            });  

            stream.leave({ userId: message.userId }, async function () {
                if (_debug) log('PUT IN WAITING ROOM: LEAVE STREAM');


                const clients = await webrtcNamespace.in(socketRoom).fetchSockets();

                for (let i in clients) {
                    let socketClient = clients[i];
                    if (socketClient.userPlatformId == userId) {
                        log('PUT IN WAITING ROOM: disconnect', socketClient.client.id, socketClient.userPlatformId);
                        socket.to(socketClient.id).emit('Media/webrtc/leave');
                        socket.broadcast.to(socketRoom).emit('Media/webrtc/participantDisconnected', socketClient.client.id);
                        socket.emit('Media/webrtc/participantDisconnected', socketClient.client.id);
                        socketClient.disconnect();
                    }
                }
            });
        });
    });

    socket.on('disconnect', function() {
        log('DISCONNECT', socket.id, socket.userPlatformId, 'Media/webrtc/' + roomId);

        if(!socketRoom) return;
        log('DISCONNECT', socket.id, socket.userPlatformId, 'Media/webrtc/' + roomId);
        io.of('/webrtc').in(socketRoom).allSockets().then(function (clients) {
            log('PARTICIPANTS IN THE ROOM', clients.size);

            var streamName = 'Media/webrtc/' + roomId;
            
            Q.plugins.Streams.fetchOne(socket.userPlatformId, roomPublisherId, streamName, function (err, stream) {
                if (err || !stream) {
                    return;
                }

                //if user is still in the room with another connection (he reconnected or is connected from
                //another device), he didn't leave the stream
                webrtcNamespace.in(socketRoom).fetchSockets().then(function (roomSockets) {
                    var userHasOtherConnections = roomSockets.some(function (client) {
                        return client.id !== socket.id && socketUserId(client) === socket.userPlatformId;
                    });
                    if (userHasOtherConnections) {
                        log('DISCONNECT: user has other connections in the room, skip leaving stream');
                        return;
                    }

                    stream.leave({ userId: socket.userPlatformId }, function () {
                        log('DISCONNECT: LEAVE STREAM');
                    });

                    stream.post(socket.userPlatformId, {
                        type: 'Media/webrtc/left'
                    }, function (err) {
                        if (err) {
                            console.log('Something went wrong when posting Media/webrtc/left')
                            return;
                        }
                    });
                }).catch(function (e) {
                    console.log('DISCONNECT: fetchSockets failed', e);
                });

                //allSockets() returns a Set (has no .length); disconnected socket has already left the room here,
                //so size is the number of remaining connections. Last participant left: room session ended
                if (clients.size === 0) {
                    stream.setAttribute('endTime', +Date.now());
                    stream.save();
                    if ((stream.getAttribute('resumeClosed') == null || [false, "false"].includes(stream.getAttribute('resumeClosed'))) && (stream.getAttribute('closeManually') == null || [false, "false"].includes(stream.getAttribute('closeManually')))) {
                        log('DISCONNECT: Q.plugins.Streams.fetchOne: CLOSE');

                        Q.plugins.Streams.close(socket.userPlatformId, roomPublisherId, streamName);
                    }
                }
            });
        });

        socket.broadcast.to(socketRoom).emit('Media/webrtc/participantDisconnected', socket.id);
    });

    function log() {
        if(_debug === false) return;
        var args = arguments

        args = Array.prototype.slice.call(args);
        var params = [];
        let fileName = 'Signaling';
        if (process) {
            let time = process.hrtime()[0];
            var now = (time / 1000).toFixed(3);
            params.push(time + ": " + fileName + ': ' + args.splice(0, 1));
            params = params.concat(args);
            console.log.apply(console, params);
        } else {
            params = params.concat(args);
            console.log.apply(console, params);
        }        
    }
};