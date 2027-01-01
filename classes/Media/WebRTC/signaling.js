const Q = require('Q');
const verifyIdentity = require('./identity');
module.exports = function(socket, io, expressApp) {
    var _debug = Q.Config.get(['Streams', 'webrtc', 'debug'], false);
    var _debug = false;
    var WebRTC =  Q.plugins.Media.WebRTC;
    var nspName = '/webrtc';
    var webrtcNamespace = io.of(nspName);
    var roomPublisherId;
    var roomId;
    var socketRoom;
    var topology = 'mesh', joining = false, admitted = false;
    var limitedShadow = null, limitedAckTimer = null, limitedAllocator = null, limitedParticipant = null;
    const admission = require("./limitedAdmission").forNamespace(webrtcNamespace);
    function inConfiguredRooms(key) { const rooms=Q.Config.get(['Media','webrtc',key],[]);return Array.isArray(rooms)&&rooms.includes(socketRoom); }
    function rejectTopology(reason) { socket.emit('Media/webrtc/limitedError', {reason}); socket.disconnect(); }
    socket.on('Media/webrtc/joined', function (identity, cb) {
        if (!identity || typeof identity.username !== 'string' || joining) return;
        if (!verifyIdentity(socket, identity.username.split('\t')[0])) {
            console.log('Media/webrtc: refused unverified identity', identity.username.split('\t')[0]);
            return socket.disconnect();
        }
        joining = true;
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

        function onParticipantValidation(access, limitsInfo) {
            socket.access = access;

            if(!socket.sentInvite) {
                socket.sentInvite = [];
            }

            log('Participant joined to room', socketRoom);
            if(topology==='limited'){limitedAckTimer=setTimeout(()=>rejectTopology('Limited admission acknowledgement timed out'),15000);limitedAckTimer.unref?.();}

            socket.emit('Media/webrtc/joined',{
                access: access,
                limits: limitsInfo,
                topology: topology
            }, async function () {
                log('sent message Media/webrtc/joined');
                clearTimeout(limitedAckTimer);limitedAckTimer=null;

                if (!socket.connected) return;
                if (topology === 'limited') {
                    await socket.join(socketRoom);
                    if (!socket.connected) return;
                    try {
                        const allocator=limitedAllocator=require('./limitedAtomic').admit(socket, socket.limitedTrackConstructor);
                        limitedParticipant=socket.webrtcParticipant;
                        limitedShadow = require('./limitedShadow').attach(socket.webrtcRoom, socket.id, access,
                            result => console.log('[Media limited test]', result), {
                                identity:{username:socket.username,info:socket.info},
                                treeFanout: inConfiguredRooms('limitedDirectRooms') ? 0 : 3,
                                transitionVideoSlots: inConfiguredRooms('limitedPreviewRooms') ? Math.min(1,limitsInfo.video) : 0,
                                prewarmMs: Q.Config.get(['Media','webrtc','limitedStagePrewarmMs'],10000),
                                preserveStageDelay: Q.Config.get(['Media','webrtc','limitedStagePreserveDelay'],false) === true,
                                emit:(sid,event,payload)=>webrtcNamespace.to(sid).emit(event,payload)
                            });
                        if (!limitedShadow) return rejectTopology('Limited allocator unavailable');
                        admitted=true;allocator.update();
                    } catch (e) { return rejectTopology('Limited allocator unavailable'); }
                    return;
                }
                admitted=true;
                // Explicit diagnostic opt-in; existing media and signaling are unchanged.
                try {
                    const shadowRooms = Q.Config.get(['Media','webrtc','limitedShadowRooms'], []);
                    if (Array.isArray(shadowRooms) && shadowRooms.includes(socketRoom)) {
                        limitedShadow = require('./limitedShadow').attach(socket.webrtcRoom, socket.id, access,
                            result => console.log('[Media limited shadow]', result));
                    }
                } catch (e) { /* diagnostics must never prevent admission */ }
                socket.join(socketRoom, function () {
                    log(socket.id + ' now in rooms: ', socket.rooms);
                    io.of('/webrtc').in(socketRoom).allSockets().then(function (clients) {
                        log('PARTICIPANTS IN THE ROOM', clients.length);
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


            });            
        }

        var streamName = 'Media/webrtc/' + roomId;
        Q.plugins.Streams.fetchOne(socket.userPlatformId, roomPublisherId, streamName, function (err, stream) {
            if(err || !stream) {
                return;
            }

            const limitedRooms = Q.Config.get(['Media','webrtc','limitedTestRooms'], []);
            const limited = Array.isArray(limitedRooms) && limitedRooms.includes(socketRoom);
            const limits = stream.getAttribute('limits', null);
            if (limited && (!limits?.active || identity.limitedProtocol !== 5 || !['auto','limited'].includes(identity.topology))) return rejectTopology('Limited test room requires active limits and compatible client');
            topology = limited ? 'limited' : 'mesh';
            socket.limitedAtomic = limited;
            if(limited){socket.limitedScreenLimit=limits.screen;if(socket.limitedScreenLimit!=null&&(!Number.isSafeInteger(socket.limitedScreenLimit)||socket.limitedScreenLimit<0))return rejectTopology('Invalid screen slot budget');}
            socket.limitedMicQueue = false;
            if (!['auto','mesh','limited'].includes(identity.topology)) return rejectTopology('Unsupported topology');
            if (!limited && identity.topology === 'limited') return rejectTopology('Requested limited topology unavailable');
            if (limited && (!stream.testReadLevel || !stream.testReadLevel('content'))) return rejectTopology('Room access denied');
            // removed from this call or one it inherits from, or sent to this
            // call's waiting room: see Media_WebRTC::markRemoved and markWaiting
            let parents = [];
            try {
                parents = JSON.parse(stream.fields.inheritAccess || '[]').filter(function (p) {
                    return Array.isArray(p) && String(p[1]).indexOf('Media/webrtc/') === 0;
                });
            } catch (e) {}
            const calls = [[roomPublisherId, streamName]].concat(parents);
            Promise.all(calls.map(function (call, i) {
                return new Promise(function (resolve, reject) {
                    Q.plugins.Streams.Access.SELECT('*').where({
                        publisherId: call[0],
                        streamName: call[1],
                        ofUserId: socket.userPlatformId
                    }).limit(1).execute(function (err, rows) {
                        if (err) {
                            return reject(err);
                        }
                        const row = rows && rows[0] && rows[0].fields;
                        resolve(!!row && (
                            (Number(row.readLevel) === Q.plugins.Streams.READ_LEVEL['see']
                            && Number(row.writeLevel) === 0 && Number(row.adminLevel) === 0)
                            || (i === 0 && Number(row.readLevel) === 0)
                        ));
                    });
                });
            })).then(function (refusals) {
            if (!socket.connected) return;
            if (refusals.indexOf(true) !== -1) {
                socket.emit('Media/webrtc/removed');
                return socket.disconnect();
            }
            if (!admission.claim(socketRoom,socket.id,topology)) return rejectTopology('Room topology cannot change while active or test room is full');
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

                        if (topology === 'limited' && (!require('./limitedAllocatorHooks').isInstrumented(socket.webrtcRoom) || !Number.isSafeInteger(limitsInfo?.audio) || !Number.isSafeInteger(limitsInfo?.video) || limitsInfo.audio<0 || limitsInfo.video<0)) return rejectTopology('Instrumented finite allocator required');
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
                        if (err || !rows || !socket.connected) return;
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
            }).catch(function (e) {
                log('Could not check access', e && e.message);
                socket.disconnect();
            });
        });


    });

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
        if (!message || !socketRoom || !admitted) return;
        if (topology === 'limited') {
            if (!limitedShadow?.topology.canSignal(socket.id,message)) return;
        } else if (message.edgeId || !webrtcNamespace.sockets.get(message.targetSid)?.rooms.has(socketRoom)) return;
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

    // Screen video has its own bounded slots and generation-scoped lifecycle.
    function screenAllocator(m){if(!admitted||topology!=='limited'||!m||m.incarnation!==limitedShadow?.topology.incarnation)return null;limitedAllocator?.refresh();return limitedAllocator?.screens;}
    socket.on('Media/webrtc/limitedScreenRequest', m=>screenAllocator(m)?.request(socket.webrtcParticipant,m.requestId));
    socket.on('Media/webrtc/limitedScreenStop', m=>screenAllocator(m)?.stop(socket.webrtcParticipant,m.requestId,m.generation));
    socket.on('Media/webrtc/limitedData', m => {if(admitted && topology==='limited')limitedShadow?.topology.data(socket.id,m);});
    socket.on('Media/webrtc/limitedEdgeFailed', m => {if(admitted && topology==='limited')limitedShadow?.topology.failed(socket.id,m);});
    socket.on('Media/webrtc/limitedRelayStats', m => {if(admitted && topology==='limited')limitedShadow?.topology.relayStats(socket.id,m);});
    socket.on('Media/webrtc/limitedConsent', m => {if(admitted && topology==='limited')limitedShadow?.topology.consent(socket.id,m);});
    socket.on('Media/webrtc/limitedRouteCommitted', m => {if(admitted && topology==='limited')limitedShadow?.topology.commitRoute(socket.id,m);});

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

            const byMax = stream.testAdminLevel('max');
            Q.plugins.Streams.fetchOne(userId, roomPublisherId, streamName, function (err, theirs) {
            if (err || !theirs || theirs.testAdminLevel('max') || userId === roomPublisherId
            || (!byMax && theirs.testAdminLevel('manage'))) {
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
    });

    socket.on('disconnect', function() {
        log('DISCONNECT', socket.id, socket.userPlatformId, 'Media/webrtc/' + roomId);

        clearTimeout(limitedAckTimer);limitedAckTimer=null;
        admission.release(socketRoom,socket.id);
        // The legacy limits-off path may already have removed allocator listeners
        // and nulled socket.webrtcRoom. Retain the admitted participant reference.
        if(limitedAllocator){limitedAllocator.leave(limitedParticipant);limitedAllocator=null;limitedParticipant=null;}
        if(!socketRoom || !admitted) return;
        if (limitedShadow) { try { limitedShadow.remove(socket.id); } catch (e) {} limitedShadow=null; }
        log('DISCONNECT', socket.id, socket.userPlatformId, 'Media/webrtc/' + roomId);
        io.of('/webrtc').in(socketRoom).allSockets().then(function (clients) {
            log('PARTICIPANTS IN THE ROOM', clients.length);

            var streamName = 'Media/webrtc/' + roomId;
            
            Q.plugins.Streams.fetchOne(socket.userPlatformId, roomPublisherId, streamName, function (err, stream) {
                if (err || !stream) {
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

                if (topology !== 'mesh' ? clients.size === 0 : clients.length > 0) {
                    stream.setAttribute('endTime', +Date.now());
                    stream.save();
                    if ((stream.getAttribute('resumeClosed') == null || [false, "false"].includes(stream.getAttribute('resumeClosed'))) && (stream.getAttribute('closeManually') == null || [false, "false"].includes(stream.getAttribute('closeManually')))) {
                        log('DISCONNECT: Q.plugins.Streams.fetchOne: CLOSE');

                        Q.plugins.Streams.close(socket.userPlatformId, roomPublisherId, streamName);
                    }
                }
            });
        });

        if (topology === 'mesh') socket.broadcast.to(socketRoom).emit('Media/webrtc/participantDisconnected', socket.id);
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
